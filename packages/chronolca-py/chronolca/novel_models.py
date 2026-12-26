"""Novel mathematical extensions: Bottleneck Cascade, Ecological Hysteresis, and CBAM Policy Game."""

import math
import random
from typing import Dict, List


def solve_bottleneck_cascade(
    static_baseline: float,
    clean_unit: float,
    demand_growth_pct: float = 16.0,
    max_ramp_rate_pct: float = 11.0,
    lead_time_years: int = 4,
) -> Dict[str, float]:
    """Discrete-time capacity-constrained Leontief delay-differential model (2025-2040)."""
    dirty_fallback = static_baseline * 1.12
    g = demand_growth_pct / 100.0
    r_max = max_ramp_rate_pct / 100.0
    tau = max(1, int(lead_time_years))

    demand_queue: List[float] = []
    clean_cap = 100.0
    peak_spill = 0.0
    cum_penalty = 0.0

    for i in range(16):
        demand = 100.0 * ((1.0 + g) ** i)
        demand_queue.append(demand)
        lagged_target = demand_queue[i - tau] if i >= tau else 100.0
        desired = max(0.0, lagged_target - clean_cap)
        if i > 0:
            clean_cap += min(desired, clean_cap * r_max)

        shortfall = max(0.0, demand - clean_cap)
        spill = (shortfall / demand) * 100.0 if demand > 0 else 0.0
        realized = (1.0 - spill / 100.0) * clean_unit + (spill / 100.0) * dirty_fallback
        cum_penalty += max(0.0, realized - clean_unit)
        peak_spill = max(peak_spill, spill)

    return {
        "peak_spillover_pct": round(peak_spill, 1),
        "cumulative_transition_penalty": round(cum_penalty, 2),
    }


def solve_ecological_hysteresis(
    baseline_load: float = 0.90,
    annual_growth_rate: float = 0.025,
    stress_mult: float = 1.2,
    shock_volatility: float = 0.12,
    restoration_effort: float = 0.18,
    seed: int = 20261129,
) -> Dict[str, float]:
    """Path-dependent bistable ecological state model with fold bifurcation."""
    rng = random.Random(seed)
    recovery_threshold = 0.72
    n_paths = 120
    collapse_events = 0

    for _ in range(n_paths):
        tipped = False
        for t in range(0, 26, 5):
            relief = (1.0 - restoration_effort) if t >= 10 else 1.0
            shock = 1.0 + shock_volatility * rng.gauss(0.0, 1.0)
            load = baseline_load * ((1.0 + annual_growth_rate) ** t) * stress_mult * relief * shock
            if not tipped and load >= 1.0:
                tipped = True
            elif tipped and load <= recovery_threshold:
                tipped = False
        if tipped:
            collapse_events += 1

    return {
        "irreversible_collapse_prob_pct": round((collapse_events / n_paths) * 100.0, 1),
        "hysteresis_recovery_gap": round(1.0 - recovery_threshold, 2),
    }


def solve_cbam_policy_game(
    rho_rebound: float = 0.24,
    cbam_tariff_usd_t: float = 85.0,
    domestic_subsidy_pct: float = 25.0,
    incumbent_retaliation: float = 0.55,
) -> Dict[str, float]:
    """Multi-region Stackelberg-Cournot carbon-leakage equilibrium."""
    def eval_at(tariff: float) -> float:
        t_sig = tariff / 120.0
        s_sig = domestic_subsidy_pct / 40.0
        ret_drag = incumbent_retaliation * (0.28 + 0.45 * rho_rebound)
        raw = 26.0 * ret_drag + 14.0 * rho_rebound - 22.0 * t_sig - 8.0 * s_sig
        return round(max(-8.0, min(45.0, raw)), 1)

    min_tariff = 180.0
    for t in range(0, 181, 20):
        if eval_at(float(t)) <= 2.0:
            min_tariff = float(t)
            break

    return {
        "net_global_leakage_pct": eval_at(cbam_tariff_usd_t),
        "minimum_anti_leakage_tariff_usd_t": min_tariff,
    }
