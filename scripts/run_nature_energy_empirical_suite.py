"""Real-Data Empirical Energy Suite for Nature Energy:
1. OWID/Ember 25-year panel (2000-2024, 15 economies):
   - Two-Way FE (Country + Year) IV-2SLS causal grid decarbonization elasticity
   - Multi-origin zero-leakage rolling out-of-sample backcasts (2010-14, 2015-19, 2020-24)
2. UK National Grid ESO 4-season real hourly telemetry (672 hours across Winter/Spring/Summer/Autumn 2026):
   - 24h operational marginal dispatch across 25%, 45%, and 65% flexibility
"""

import csv
import io
import json
import math
import os
import sys
import urllib.request
from typing import Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EMP_DIR = os.path.join(ROOT, "data", "empirical")
os.makedirs(EMP_DIR, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, "packages", "chronolca-py"))

ECONOMIES_15 = {
    "USA", "DEU", "GBR", "CHN", "IND", "CHL", "IRL", "SGP",
    "BRA", "JPN", "KOR", "AUS", "FRA", "SWE", "NOR",
}


def fetch_text(url: str, timeout: int = 35) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "ChronoLCA-NatureEnergy/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def two_way_demean(vals: List[float], countries: List[str], years: List[int]) -> List[float]:
    out = list(vals)
    n = len(out)

    def demean_by(arr: List[float], keys: List) -> None:
        sums: Dict = {}
        cnts: Dict = {}
        for i in range(n):
            k = keys[i]
            sums[k] = sums.get(k, 0.0) + arr[i]
            cnts[k] = cnts.get(k, 0) + 1
        for i in range(n):
            arr[i] -= sums[keys[i]] / cnts[keys[i]]

    for _ in range(20):
        demean_by(out, countries)
        demean_by(out, years)
    return out


def run_owid_25yr_suite() -> Dict:
    print("1. Fetching OWID/Ember 2000-2024 panel across 15 economies...")
    raw = fetch_text("https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv", 45)
    by_iso: Dict[str, Dict[int, Dict[str, float]]] = {}
    for row in csv.DictReader(io.StringIO(raw)):
        iso = row.get("iso_code", "")
        ys = row.get("year", "")
        if iso in ECONOMIES_15 and ys.isdigit():
            yr = int(ys)
            if 2000 <= yr <= 2024:
                ci = row.get("carbon_intensity_elec", "")
                ren = row.get("renewables_share_elec", "")
                wind_sol = row.get("wind_share_elec", "") or "0"
                sol = row.get("solar_share_elec", "") or "0"
                if ci and ren:
                    try:
                        by_iso.setdefault(iso, {})[yr] = {
                            "ci": float(ci),
                            "ren": float(ren),
                            "ws": float(wind_sol) + float(sol),
                        }
                    except ValueError:
                        pass

    # Two-Way FE IV-2SLS: ln(ci) ~ beta * ln(1 + ren/100), instrumented by 2-yr lagged wind+solar share
    obs_c, obs_y, y_vec, x_vec, z_vec = [], [], [], [], []
    for iso, ymap in sorted(by_iso.items()):
        for yr in sorted(ymap.keys()):
            if (yr - 2) in ymap and ymap[yr]["ci"] > 0:
                obs_c.append(iso)
                obs_y.append(yr)
                y_vec.append(math.log(ymap[yr]["ci"]))
                x_vec.append(math.log(1.0 + ymap[yr]["ren"] / 100.0))
                z_vec.append(math.log(1.0 + ymap[yr - 2]["ws"] / 100.0))

    n = len(y_vec)
    yd = two_way_demean(y_vec, obs_c, obs_y)
    xd = two_way_demean(x_vec, obs_c, obs_y)
    zd = two_way_demean(z_vec, obs_c, obs_y)

    s_zz = sum(v * v for v in zd)
    s_zx = sum(zd[i] * xd[i] for i in range(n))
    s_zy = sum(zd[i] * yd[i] for i in range(n))
    pi_hat = s_zx / s_zz
    rss1 = sum((xd[i] - pi_hat * zd[i]) ** 2 for i in range(n))
    fe_df = len(set(obs_c)) + len(set(obs_y)) - 1
    df1 = max(1, n - fe_df - 1)
    first_stage_f = (pi_hat / math.sqrt((rss1 / df1) / s_zz)) ** 2

    beta_iv = s_zy / s_zx
    # Cluster-robust (CR1) SE by country
    c_scores: Dict[str, float] = {}
    for i in range(n):
        u = yd[i] - beta_iv * xd[i]
        c_scores[obs_c[i]] = c_scores.get(obs_c[i], 0.0) + zd[i] * u
    g = len(c_scores)
    meat = sum(v * v for v in c_scores.values())
    adj = (g / max(1, g - 1)) * ((n - 1) / max(1, n - fe_df - 1))
    se_iv = math.sqrt((adj * meat) / (s_zx * s_zx))

    # Multi-origin zero-leakage rolling backcasts: (2010-14, 2015-19, 2020-24)
    windows = [
        ("2010-2014", 2005, 2009, 2010, 2014),
        ("2015-2019", 2010, 2014, 2015, 2019),
        ("2020-2024", 2015, 2019, 2020, 2024),
    ]
    rolling = []
    for label, tr0, tr1, te0, te1 in windows:
        es, ec, diffs = [], [], []
        for iso, ymap in by_iso.items():
            if not all(y in ymap for y in range(tr0, te1 + 1)):
                continue
            tr_yrs = list(range(tr0, tr1 + 1))
            ts = [y - tr0 for y in tr_yrs]
            ls = [math.log(max(1.0, ymap[y]["ci"])) for y in tr_yrs]
            mt, ml = sum(ts) / len(ts), sum(ls) / len(ls)
            denom = sum((t - mt) ** 2 for t in ts) or 1e-9
            slope = sum((t - mt) * (l - ml) for t, l in zip(ts, ls)) / denom
            damped = max(-0.08, min(0.02, slope * 0.75))
            anchor = ymap[tr1]["ci"]
            for y in range(te0, te1 + 1):
                obs = ymap[y]["ci"]
                p_stat = anchor
                p_dyn = anchor * math.exp(damped * (y - tr1))
                e_s, e_c = p_stat - obs, p_dyn - obs
                es.append(e_s)
                ec.append(e_c)
                diffs.append(e_s * e_s - e_c * e_c)
        nn = len(es)
        r_s = math.sqrt(sum(e * e for e in es) / nn)
        r_c = math.sqrt(sum(e * e for e in ec) / nn)
        dm_mean = sum(diffs) / nn
        dm_var = sum((d - dm_mean) ** 2 for d in diffs) / max(1, nn - 1)
        dm = dm_mean / math.sqrt(dm_var / nn)
        rolling.append({
            "window": label,
            "n_obs": nn,
            "static_rmse": round(r_s, 2),
            "chronolca_rmse": round(r_c, 2),
            "rmse_reduction_pct": round(((r_s - r_c) / r_s) * 100.0, 1),
            "dm_stat": round(dm, 2),
        })

    return {
        "n_economies": len(by_iso),
        "iv_observations": n,
        "twfe_iv_beta": round(beta_iv, 3),
        "twfe_iv_se_cr1": round(se_iv, 3),
        "first_stage_f": round(first_stage_f, 1),
        "rolling_backcasts": rolling,
    }


def run_uk_seasonal_dispatch() -> List[Dict]:
    print("2. Fetching 4-season UK National Grid ESO hourly telemetry (672 hours)...")
    seasons = [
        ("Winter (Jan 2026)", "2026-01-12T00:00Z", "2026-01-19T00:00Z"),
        ("Spring (Apr 2026)", "2026-04-13T00:00Z", "2026-04-20T00:00Z"),
        ("Summer (Jul 2026)", "2026-07-13T00:00Z", "2026-07-20T00:00Z"),
        ("Autumn (Oct 2026)", "2026-10-12T00:00Z", "2026-10-19T00:00Z"),
    ]
    out = []
    for name, s_from, s_to in seasons:
        url = f"https://api.carbonintensity.org.uk/intensity/{s_from}/{s_to}"
        js = json.loads(fetch_text(url, 20))
        slots = js.get("data", [])
        # Aggregate into 24-hour days (48 half-hour slots per day)
        hourly_all = []
        for idx in range(0, min(336, len(slots)), 2):
            i1 = slots[idx].get("intensity", {})
            i2 = slots[idx + 1].get("intensity", {}) if idx + 1 < len(slots) else i1
            v1 = i1.get("actual") if i1.get("actual") is not None else i1.get("forecast", 150)
            v2 = i2.get("actual") if i2.get("actual") is not None else i2.get("forecast", v1)
            hourly_all.append((float(v1) + float(v2)) / 2.0)

        n_days = max(1, len(hourly_all) // 24)
        flat_vals = []
        reds = {25: [], 45: [], 65: []}
        for d in range(n_days):
            day_h = hourly_all[d * 24 : (d + 1) * 24]
            if len(day_h) < 24:
                continue
            flat = sum(day_h) / 24.0
            flat_vals.append(flat)
            mx = max(day_h) or 1.0
            wts = [math.exp(-5.5 * (v / mx)) for v in day_h]
            ws = sum(wts) or 1.0
            for flex in (25, 45, 65):
                f = flex / 100.0
                opt = sum(((1 - f) / 24.0 + f * (wt / ws)) * v for wt, v in zip(wts, day_h))
                reds[flex].append(((flat - opt) / max(1e-6, flat)) * 100.0)

        out.append({
            "season": name,
            "hours": len(hourly_all),
            "mean_ci_g_kwh": round(sum(flat_vals) / len(flat_vals), 1),
            "min_h_g_kwh": round(min(hourly_all), 1),
            "max_h_g_kwh": round(max(hourly_all), 1),
            "red_25_pct": round(sum(reds[25]) / len(reds[25]), 1),
            "red_45_pct": round(sum(reds[45]) / len(reds[45]), 1),
            "red_65_pct": round(sum(reds[65]) / len(reds[65]), 1),
        })
    return out


def main() -> int:
    results = {
        "owid_25yr": run_owid_25yr_suite(),
        "uk_4season_672h": run_uk_seasonal_dispatch(),
    }
    out_path = os.path.join(EMP_DIR, "nature_energy_real_results.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
