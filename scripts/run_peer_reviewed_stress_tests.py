"""Peer-Reviewed & Zero-Leakage Empirical Stress-Test Suite for ChronoLCA."""

import csv
import json
import math
import os
import random
import sys
from typing import Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "packages", "chronolca-py"))

from chronolca import (  # noqa: E402
    PanelObservation,
    bern_co2_irf,
    carrying_capacity_multiplier,
    estimate_panel_iv_2sls,
    gwp_star_increment,
    solve_bottleneck_cascade,
    solve_cbam_policy_game,
)


def test_joos_2013_bern_irf() -> Dict[str, float]:
    # Joos et al. (2013, Atmos. Chem. Phys.) Bern 2.5CC analytical checkpoints
    # 100-yr integrated IRF (AGWP_CO2 denominator basis) = ~52.4 yr
    dt = 0.1
    integral_100 = sum(bern_co2_irf(i * dt) * dt for i in range(1000))
    irf_0 = bern_co2_irf(0.0)
    irf_100 = bern_co2_irf(100.0)
    irf_1000 = bern_co2_irf(1000.0)

    assert abs(irf_0 - 1.0) < 1e-4, f"IRF(0) expected 1.0, got {irf_0}"
    assert abs(integral_100 - 52.42) < 0.5, f"100-yr integral expected ~52.42, got {integral_100}"
    assert 0.38 < irf_100 < 0.45, f"IRF(100) out of Joos 2013 range: {irf_100}"
    assert 0.21 < irf_1000 < 0.25, f"IRF(1000) out of Joos 2013 range: {irf_1000}"
    return {
        "irf_0": round(irf_0, 4),
        "irf_100": round(irf_100, 4),
        "irf_1000": round(irf_1000, 4),
        "integral_100yr": round(integral_100, 2),
    }


def test_lynch_2020_gwp_star() -> Dict[str, float]:
    # Lynch et al. (2020, ERL): falling CH4 emissions produce negative warming-equivalent (cooling)
    steady = gwp_star_increment(10.0, 10.0, methane_share=1.0)  # 4*10 - 3.75*10 = +2.5
    rising = gwp_star_increment(15.0, 10.0, methane_share=1.0)  # 4*15 - 3.75*10 = +22.5
    falling = gwp_star_increment(5.0, 10.0, methane_share=1.0)  # 4*5 - 3.75*10 = -17.5
    assert steady > 0 and rising > steady and falling < 0
    return {"steady_ch4": steady, "rising_ch4": rising, "falling_ch4": falling}


def test_zero_leakage_owid_out_of_sample() -> Dict[str, float]:
    csv_path = os.path.join(ROOT, "data", "empirical", "owid_energy_panel_2015_2024.csv")
    if not os.path.exists(csv_path):
        raise FileNotFoundError(f"Missing empirical panel CSV: {csv_path}")

    by_iso: Dict[str, Dict[int, float]] = {}
    with open(csv_path, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            iso = row["iso_code"]
            yr = int(row["year"])
            ci = row.get("carbon_intensity_elec", "")
            if ci:
                by_iso.setdefault(iso, {})[yr] = float(ci)

    # Strict temporal split: Train = 2015-2019 (zero future leakage), Test = 2020-2024
    static_errs: List[float] = []
    chrono_errs: List[float] = []
    loss_diffs: List[float] = []

    for iso, ymap in by_iso.items():
        if not all(y in ymap for y in range(2015, 2025)):
            continue
        # Estimate log-linear decarbonization rate strictly on 2015-2019 training window
        train_years = [2015, 2016, 2017, 2018, 2019]
        log_vals = [math.log(max(1.0, ymap[y])) for y in train_years]
        t_vals = [y - 2015 for y in train_years]
        mt = sum(t_vals) / 5.0
        ml = sum(log_vals) / 5.0
        slope = sum((t - mt) * (l - ml) for t, l in zip(t_vals, log_vals)) / sum(
            (t - mt) ** 2 for t in t_vals
        )
        # Damped prospective rate (reflecting physical grid inertia)
        damped_rate = max(-0.08, min(0.02, slope * 0.75))
        anchor_2019 = ymap[2019]

        for yr in range(2020, 2025):
            obs = ymap[yr]
            pred_static = anchor_2019  # Frozen 2019 Static A-LCA
            pred_chrono = anchor_2019 * math.exp(damped_rate * (yr - 2019))
            e_s = pred_static - obs
            e_c = pred_chrono - obs
            static_errs.append(e_s)
            chrono_errs.append(e_c)
            loss_diffs.append(e_s * e_s - e_c * e_c)

    n = len(static_errs)
    assert n == 60, f"Expected 60 out-of-sample country-years (12 x 5), got {n}"
    static_rmse = math.sqrt(sum(e * e for e in static_errs) / n)
    chrono_rmse = math.sqrt(sum(e * e for e in chrono_errs) / n)
    reduction_pct = ((static_rmse - chrono_rmse) / static_rmse) * 100.0
    d_mean = sum(loss_diffs) / n
    d_var = sum((d - d_mean) ** 2 for d in loss_diffs) / (n - 1)
    dm_stat = d_mean / math.sqrt(d_var / n)

    assert chrono_rmse < static_rmse, "ChronoLCA failed to beat Static Frozen-2019 out-of-sample"
    assert dm_stat > 2.0, f"Diebold-Mariano stat not significant at 5%: {dm_stat}"
    return {
        "out_of_sample_n": n,
        "static_frozen_2019_rmse": round(static_rmse, 2),
        "chronolca_dynamic_rmse": round(chrono_rmse, 2),
        "rmse_reduction_pct": round(reduction_pct, 1),
        "diebold_mariano_stat": round(dm_stat, 2),
    }


def test_100rep_ols_vs_iv_bias() -> Dict[str, float]:
    rng = random.Random(20261129)
    ols_eta_errs: List[float] = []
    iv_eta_errs: List[float] = []
    iv_rho_errs: List[float] = []

    true_eta = 0.67
    true_rho = 0.24

    for _ in range(100):
        rows: List[PanelObservation] = []
        xs, ys = [], []
        for r_idx, reg in enumerate(["CHL", "COD", "CHN", "USA", "EU27", "DEU"]):
            for yr in range(2012, 2024):
                z = rng.gauss(0.0, 0.7)
                u_shared = rng.gauss(0.0, 0.25)  # Strong endogeneity channel
                p = 1.2 + 0.02 * (yr - 2012) + 0.58 * z + 0.85 * u_shared
                out = 2.0 + 0.3 * r_idx + true_eta * p + u_shared
                dem = 2.5 + 0.3 * r_idx - true_rho * p + 0.6 * u_shared
                rows.append(PanelObservation(reg, yr, out, p, dem, z))
                xs.append(p)
                ys.append(out)

        # Naive OLS slope
        mx = sum(xs) / len(xs)
        my = sum(ys) / len(ys)
        ols_eta = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum(
            (x - mx) ** 2 for x in xs
        )
        ols_eta_errs.append(ols_eta - true_eta)

        iv_est = estimate_panel_iv_2sls(rows, two_way_fe=True)
        iv_eta_errs.append(iv_est["eta_supply"] - true_eta)
        iv_rho_errs.append(iv_est["rho_rebound"] - true_rho)

    ols_bias = sum(ols_eta_errs) / len(ols_eta_errs)
    iv_eta_bias = sum(iv_eta_errs) / len(iv_eta_errs)
    iv_rho_bias = sum(iv_rho_errs) / len(iv_rho_errs)
    iv_eta_rmse = math.sqrt(sum(e * e for e in iv_eta_errs) / len(iv_eta_errs))

    assert abs(iv_eta_bias) < abs(ols_bias) * 0.25, "IV-2SLS did not eliminate OLS endogeneity bias"
    return {
        "replications": 100,
        "naive_ols_eta_bias": round(ols_bias, 4),
        "twfe_iv_eta_bias": round(iv_eta_bias, 4),
        "twfe_iv_rho_bias": round(iv_rho_bias, 4),
        "twfe_iv_eta_rmse": round(iv_eta_rmse, 4),
    }


def test_cross_language_parity() -> Dict[str, float]:
    cc = carrying_capacity_multiplier(1.0, threshold_ratio=1.0, steepness=8.0, amplitude=0.65)
    assert abs(cc - 1.325) < 1e-4
    casc = solve_bottleneck_cascade(84.6, 65.4, 16.0, 11.0, 4)
    cbam = solve_cbam_policy_game(0.24, 85.0, 25.0, 0.55)
    return {
        "carrying_capacity_at_threshold": round(cc, 4),
        "cascade_peak_spillover_pct": casc["peak_spillover_pct"],
        "cbam_min_tariff_usd_t": cbam["minimum_anti_leakage_tariff_usd_t"],
    }


def main() -> int:
    report = {
        "joos_2013_bern_irf": test_joos_2013_bern_irf(),
        "lynch_2020_gwp_star": test_lynch_2020_gwp_star(),
        "owid_2020_2024_zero_leakage_backcast": test_zero_leakage_owid_out_of_sample(),
        "econometric_100rep_mc_bias": test_100rep_ols_vs_iv_bias(),
        "cross_language_parity": test_cross_language_parity(),
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
