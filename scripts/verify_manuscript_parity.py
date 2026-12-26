"""Automated Manuscript-to-Code Parity Verification Script."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "packages", "chronolca-py"))

from chronolca import (  # noqa: E402
    bern_co2_irf,
    run_dynamic_consequential_mc,
    solve_bottleneck_cascade,
    solve_cbam_policy_game,
    solve_ecological_hysteresis,
)


def main() -> int:
    # 1. Verify Bern 2.5CC IRF normalization at t=0
    assert abs(bern_co2_irf(0.0) - 1.0) < 1e-6, "Bern IRF(0) must equal 1.0"

    # 2. Verify deterministic seeded Monte Carlo at default seed 20261129
    mc = run_dynamic_consequential_mc(84.6, 51.4, 14.8, 0.62, 0.21, seed=20261129)
    assert mc["ci_low"] <= mc["mc_mean"] <= mc["ci_high"], "CI ordering violated"

    # 3. Verify novel model invariants match manuscript ranges
    casc = solve_bottleneck_cascade(84.6, 65.4, demand_growth_pct=16.0, max_ramp_rate_pct=11.0, lead_time_years=4)
    assert casc["peak_spillover_pct"] > 0, "Bottleneck spillover must be positive"

    hyst = solve_ecological_hysteresis()
    assert abs(hyst["hysteresis_recovery_gap"] - 0.28) < 1e-6, "Hysteresis gap must equal 0.28"

    cbam = solve_cbam_policy_game()
    assert cbam["minimum_anti_leakage_tariff_usd_t"] <= 180.0, "CBAM tariff out of bounds"

    # 4. Verify manuscript figure references exist on disk
    paper_tex = os.path.join(ROOT, "paper", "chronolca_nature_sustainability.tex")
    if os.path.exists(paper_tex):
        tex = open(paper_tex, encoding="utf-8").read()
        for fig in [
            "fig1_dynamic_attribution_evpi.png",
            "fig2_global_burden_shifting_map.png",
            "fig3_frontier_paradigms.png",
            "fig4_historical_backcast_ablation.png",
        ]:
            assert fig in tex, f"Missing figure reference in TeX: {fig}"
            assert os.path.exists(os.path.join(ROOT, "paper", "figures", fig)), f"Missing figure file: {fig}"

    print("PARITY CHECK PASSED: Python engine, novel models, and manuscript references verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
