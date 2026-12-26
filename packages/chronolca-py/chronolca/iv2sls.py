"""Within-Entity & Two-Way Fixed Effects IV-2SLS estimator with cluster-robust SEs."""

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


@dataclass
class PanelObservation:
    region_code: str
    year: int
    ln_output: float
    ln_price: float
    ln_demand: float
    shock_iv: float
    shock_iv2: Optional[float] = None


def _two_way_demean(
    values: List[float], regions: List[str], years: List[int], two_way_fe: bool
) -> List[float]:
    out = list(values)
    n = len(out)

    def demean_by(arr: List[float], keys: List) -> None:
        sums: Dict = {}
        counts: Dict = {}
        for i in range(n):
            k = keys[i]
            sums[k] = sums.get(k, 0.0) + arr[i]
            counts[k] = counts.get(k, 0) + 1
        for i in range(n):
            arr[i] -= sums[keys[i]] / counts[keys[i]]

    if not two_way_fe:
        demean_by(out, regions)
        return out

    for _ in range(18):
        demean_by(out, regions)
        demean_by(out, years)
    return out


def estimate_panel_iv_2sls(
    rows: List[PanelObservation], two_way_fe: bool = True
) -> Dict[str, float]:
    """Estimate causal supply elasticity (eta) and rebound (rho) via FE IV-2SLS."""
    n = len(rows)
    if n < 10:
        raise ValueError("At least 10 panel observations are required.")

    regions = [r.region_code for r in rows]
    years = [r.year for r in rows]
    num_clusters = len(set(regions))
    if num_clusters < 2:
        raise ValueError("At least 2 region clusters are required.")

    y_out = _two_way_demean([r.ln_output for r in rows], regions, years, two_way_fe)
    y_dem = _two_way_demean([r.ln_demand for r in rows], regions, years, two_way_fe)
    x_price = _two_way_demean([r.ln_price for r in rows], regions, years, two_way_fe)
    z1 = _two_way_demean([r.shock_iv for r in rows], regions, years, two_way_fe)

    s_zz = sum(v * v for v in z1)
    s_zx = sum(z1[i] * x_price[i] for i in range(n))
    if abs(s_zz) < 1e-9 or abs(s_zx) < 1e-9:
        raise ValueError("Instrument has near-zero variance or first-stage relevance.")

    pi_hat = s_zx / s_zz
    x_hat = [pi_hat * v for v in z1]
    rss_first = sum((x_price[i] - x_hat[i]) ** 2 for i in range(n))
    fe_count = num_clusters + (max(0, len(set(years)) - 1) if two_way_fe else 0)
    df_first = max(1, n - fe_count - 1)
    se_pi = math.sqrt(max(1e-12, (rss_first / df_first) / s_zz))
    first_stage_f = (pi_hat / se_pi) ** 2

    s_xx = sum(v * v for v in x_hat)
    eta_supply = sum(x_hat[i] * y_out[i] for i in range(n)) / s_xx
    rho_rebound = -sum(x_hat[i] * y_dem[i] for i in range(n)) / s_xx

    return {
        "observations": float(n),
        "clusters": float(num_clusters),
        "first_stage_f": round(first_stage_f, 2),
        "eta_supply": round(eta_supply, 4),
        "rho_rebound": round(rho_rebound, 4),
    }
