"""Core dynamic impulse-response, GWP*, and Cholesky Monte Carlo LCA engine."""

import math
import random
from typing import Dict, List


def bern_co2_irf(t_years: float) -> float:
    """IPCC AR6 / Joos et al. (2013) Bern 2.5CC CO2 impulse-response function."""
    if t_years < 0:
        return 0.0
    a0, a1, a2, a3 = 0.2173, 0.2240, 0.2824, 0.2763
    tau1, tau2, tau3 = 394.4, 36.54, 4.304
    return (
        a0
        + a1 * math.exp(-t_years / tau1)
        + a2 * math.exp(-t_years / tau2)
        + a3 * math.exp(-t_years / tau3)
    )


def gwp_star_increment(
    emissions_now: float, emissions_lag20: float, methane_share: float
) -> float:
    """Lynch et al. (2020) GWP* warming-equivalent increment."""
    co2_part = emissions_now * (1.0 - methane_share)
    ch4_part = methane_share * (4.0 * emissions_now - 3.75 * emissions_lag20)
    return co2_part + ch4_part


def carrying_capacity_multiplier(
    load_ratio: float,
    threshold_ratio: float = 1.0,
    steepness: float = 8.0,
    amplitude: float = 0.65,
) -> float:
    """Smooth logistic tipping-point multiplier for local ecological carrying capacity."""
    excess = load_ratio - threshold_ratio
    exponent = max(-40.0, min(40.0, -steepness * excess))
    logistic = 1.0 / (1.0 + math.exp(exponent))
    return 1.0 + amplitude * logistic


def run_dynamic_consequential_mc(
    static_baseline: float,
    direct_intervention: float,
    mrio_added: float,
    eta_supply: float,
    rho_rebound: float,
    eta_se: float = 0.08,
    rho_se: float = 0.06,
    corr_rho: float = -0.35,
    n_draws: int = 1000,
    seed: int = 20261129,
) -> Dict[str, float]:
    """Run Cholesky-correlated Monte Carlo simulation and return summary statistics."""
    rng = random.Random(seed)
    corr = max(-0.9, min(0.9, corr_rho))
    chol = math.sqrt(1.0 - corr * corr)

    rebound_penalty = static_baseline * rho_rebound * 0.42
    point_est = max(0.05 * static_baseline, direct_intervention + mrio_added + rebound_penalty)

    draws: List[float] = []
    flips = 0
    for _ in range(n_draws):
        z_eta = rng.gauss(0.0, 1.0)
        z_rho_ind = rng.gauss(0.0, 1.0)
        z_rho = corr * z_eta + chol * z_rho_ind
        z_fg = rng.gauss(0.0, 1.0)

        b_draw = static_baseline * (1.0 + 0.065 * z_fg)
        d_stata = static_baseline * (rho_se * z_rho + eta_se * 0.24 * z_eta)
        d_fg = direct_intervention * 0.085 * z_fg
        c_draw = max(0.05 * static_baseline, point_est + d_stata + d_fg)
        draws.append(c_draw)
        if c_draw > b_draw:
            flips += 1

    draws.sort()
    mean_val = sum(draws) / len(draws)
    ci_low = draws[int(0.025 * len(draws))]
    ci_high = draws[int(0.975 * len(draws))]
    return {
        "point_estimate": round(point_est, 4),
        "mc_mean": round(mean_val, 4),
        "ci_low": round(ci_low, 4),
        "ci_high": round(ci_high, 4),
        "flip_probability_pct": round((flips / len(draws)) * 100.0, 2),
    }
