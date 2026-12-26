import random
import unittest
from chronolca import (
    PanelObservation,
    bern_co2_irf,
    carrying_capacity_multiplier,
    estimate_panel_iv_2sls,
    run_dynamic_consequential_mc,
    solve_bottleneck_cascade,
    solve_cbam_policy_game,
    solve_ecological_hysteresis,
)


class TestChronoLcaInvariants(unittest.TestCase):
    def test_bern_irf_monotone_decay(self):
        self.assertAlmostEqual(bern_co2_irf(0.0), 1.0, places=4)
        self.assertGreater(bern_co2_irf(10.0), bern_co2_irf(100.0))
        self.assertGreater(bern_co2_irf(100.0), 0.2173)

    def test_carrying_capacity_bounded_monotone(self):
        low = carrying_capacity_multiplier(0.6, threshold_ratio=1.0)
        high = carrying_capacity_multiplier(1.3, threshold_ratio=1.0)
        self.assertGreater(high, low)
        self.assertGreaterEqual(low, 1.0)

    def test_deterministic_seeded_mc(self):
        r1 = run_dynamic_consequential_mc(84.6, 51.4, 12.0, 0.67, 0.24, seed=20261129)
        r2 = run_dynamic_consequential_mc(84.6, 51.4, 12.0, 0.67, 0.24, seed=20261129)
        self.assertEqual(r1, r2)
        self.assertLessEqual(r1["ci_low"], r1["mc_mean"])
        self.assertLessEqual(r1["mc_mean"], r1["ci_high"])

    def test_twfe_iv2sls_recovers_elasticities(self):
        rng = random.Random(42)
        rows = []
        for r_idx, reg in enumerate(["CHL", "COD", "CHN", "USA", "EU27"]):
            for yr in range(2010, 2024):
                z = rng.gauss(0, 0.7)
                u_d = rng.gauss(0, 0.1)
                u_s = rng.gauss(0, 0.1)
                p = 1.2 + 0.02 * (yr - 2010) + 0.6 * z + 0.25 * u_d
                out = 2.0 + 0.3 * r_idx + 0.67 * p + u_s
                dem = 2.5 + 0.3 * r_idx - 0.24 * p + u_d
                rows.append(PanelObservation(reg, yr, out, p, dem, z))

        res = estimate_panel_iv_2sls(rows, two_way_fe=True)
        self.assertGreater(res["first_stage_f"], 16.38)
        self.assertAlmostEqual(res["eta_supply"], 0.67, delta=0.12)
        self.assertAlmostEqual(res["rho_rebound"], 0.24, delta=0.12)

    def test_novel_models_invariants(self):
        casc = solve_bottleneck_cascade(84.6, 65.4, demand_growth_pct=16.0, max_ramp_rate_pct=11.0, lead_time_years=4)
        self.assertGreater(casc["peak_spillover_pct"], 0.0)
        self.assertGreater(casc["cumulative_transition_penalty"], 0.0)

        hyst = solve_ecological_hysteresis()
        self.assertAlmostEqual(hyst["hysteresis_recovery_gap"], 0.28, places=2)
        self.assertGreaterEqual(hyst["irreversible_collapse_prob_pct"], 0.0)

        cbam = solve_cbam_policy_game()
        self.assertLessEqual(cbam["minimum_anti_leakage_tariff_usd_t"], 180.0)


if __name__ == "__main__":
    unittest.main()
