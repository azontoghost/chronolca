"""ChronoLCA Open-Core Python Package (Apache-2.0)."""

from .engine import (
    bern_co2_irf,
    carrying_capacity_multiplier,
    gwp_star_increment,
    run_dynamic_consequential_mc,
)
from .iv2sls import PanelObservation, estimate_panel_iv_2sls
from .novel_models import (
    solve_bottleneck_cascade,
    solve_cbam_policy_game,
    solve_ecological_hysteresis,
)

__version__ = "1.0.0"
__all__ = [
    "bern_co2_irf",
    "carrying_capacity_multiplier",
    "gwp_star_increment",
    "run_dynamic_consequential_mc",
    "PanelObservation",
    "estimate_panel_iv_2sls",
    "solve_bottleneck_cascade",
    "solve_ecological_hysteresis",
    "solve_cbam_policy_game",
]
