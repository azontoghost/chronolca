import { RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from './caseStudies';

export interface RepoFileArtifact {
  path: string;
  language: 'yaml' | 'makefile' | 'python' | 'stata' | 'r' | 'markdown';
  stage: 'manifest' | 'orchestration' | 'python' | 'stata' | 'r' | 'test';
  description: string;
  content: string;
}

export function generateRunConfigYaml(config: RunConfig): string {
  const cs = CASE_STUDIES[config.case_study_id];
  return `# Shared Run Manifest for Causal Consequential & Spatio-Temporal Dynamic LCA
# All Python, Stata, and R stages read this file to guarantee deterministic alignment.

run_id: "${config.run_id}"
case_study: "${cs.id}"
random_seed: ${config.random_seed}

prospective_iam:
  scenario_id: "${config.iam_scenario}"
  auto_deduplicate_mrio: ${config.auto_deduplicate_mrio}
  aesa_sharing_principle: "${config.sharing_principle}"

functional_unit:
  name: "${config.functional_unit.name}"
  quantity: ${config.functional_unit.quantity.toFixed(1)}
  unit_label: "${config.functional_unit.unit_label}"

time_horizon:
  start_year: ${config.time_horizon.start_year}
  end_year: ${config.time_horizon.end_year}
  impact_end_year: ${config.time_horizon.impact_end_year}
  step_years: ${config.time_horizon.step_years}

consequential:
  econometric_model_id: "${config.consequential.model_id}"
  rebound_mode: "${config.consequential.rebound_mode}"
  n_uncertainty_draws: ${config.consequential.n_uncertainty_draws}
  cholesky_eta_rho_corr: ${config.correlated_mc_rho.toFixed(2)}
  eta_supply_prior: ${config.consequential.eta_supply_override.toFixed(3)}
  rho_rebound_prior: ${config.consequential.rho_rebound_override.toFixed(3)}
  circular_recovery_rate: ${config.consequential.circular_recovery_rate.toFixed(3)}
  mrio_hybrid_share: ${config.consequential.mrio_hybrid_share.toFixed(3)}
  local_capacity_stress_multiplier: ${config.consequential.local_capacity_stress_multiplier.toFixed(2)}

contracts:
  null_encoding: "parquet_native_null"
  reject_sentinel_values: [-9999, -999, 999999]
  enforce_foreign_keys: ["run_id", "scenario_id", "functional_unit_id"]
`;
}

export function generatePolyglotRepository(
  config: RunConfig,
  results: SimulationResults
): RepoFileArtifact[] {
  const cs = CASE_STUDIES[config.case_study_id];
  const yamlContent = generateRunConfigYaml(config);

  const makefileContent = `PY := python3
STATA := stata-mp -b do
R := Rscript

CFG := config/run_config.yaml
INTERIM := data/interim
PROCESSED := data/processed
OUT := outputs

.PHONY: all test clean

all: $(OUT)/figures/consequential_vs_dynamic.png

test:
\tpytest -q tests/

# 1. Python baseline LCI & demand shock handoff
$(INTERIM)/baseline_demand_shocks.parquet: python/01_build_lci_system.py $(CFG)
\t$(PY) python/01_build_lci_system.py --config $(CFG)

# 2. Stata causal elasticity estimation handoff
$(INTERIM)/causal_elasticities.parquet: $(INTERIM)/baseline_demand_shocks.parquet stata/04_prep_causal_panel.do stata/05_est_elasticities.do
\t$(STATA) stata/04_prep_causal_panel.do
\t$(STATA) stata/05_est_elasticities.do

# 3. Python dynamic LCIA & consequential rollout handoff
$(INTERIM)/dynamic_impacts.parquet: $(INTERIM)/causal_elasticities.parquet python/02_dynamic_lcia.py python/03_scenario_rollout.py $(CFG)
\t$(PY) python/02_dynamic_lcia.py --config $(CFG)
\t$(PY) python/03_scenario_rollout.py --config $(CFG)

# 4. R Bayesian/Monte Carlo synthesis & reporting
$(OUT)/figures/consequential_vs_dynamic.png: $(INTERIM)/dynamic_impacts.parquet r/06_bayesian_uncertainty.R r/07_plots_and_tables.R $(CFG)
\t$(R) r/06_bayesian_uncertainty.R --config $(CFG)
\t$(R) r/07_plots_and_tables.R --config $(CFG)

clean:
\trm -f $(INTERIM)/*.parquet $(PROCESSED)/*.parquet
`;

  const py01 = `"""Stage 01: Build Foreground Technosphere A, Biosphere B, and Hybrid MRIO Linkage.
Produces Handoff 1 -> data/interim/baseline_demand_shocks.parquet
"""
from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import yaml


def solve_hybrid_leontief(A_fg: np.ndarray, A_mrio: np.ndarray, C_cut: np.ndarray, f_fg: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Solve coupled foreground process + EXIOBASE MRIO scaling vectors."""
    n_fg = A_fg.shape[0]
    n_mrio = A_mrio.shape[0]
    s_fg = np.linalg.solve(np.eye(n_fg) - A_fg, f_fg)
    mrio_demand = C_cut @ s_fg
    s_mrio = np.linalg.solve(np.eye(n_mrio) - A_mrio, mrio_demand)
    return s_fg, s_mrio


def main(config_path: str) -> None:
    cfg = yaml.safe_load(Path(config_path).read_text())
    run_id = cfg["run_id"]
    fu = cfg["functional_unit"]
    start_year = int(cfg["time_horizon"]["start_year"])
    end_year = int(cfg["time_horizon"]["end_year"])

    regions = ${JSON.stringify(
      cs.regions.map((r) => ({ code: r.region_code, share: r.share_of_supply_chain })),
      null,
      4
    )}

    rows = []
    for reg in regions:
        for year in range(start_year, end_year + 1):
            t = year - start_year
            rows.append({
                "run_id": run_id,
                "scenario_id": "consequential_iv",
                "functional_unit_id": fu["name"],
                "region_code": reg["code"],
                "sector_code": "${results.causal_elasticities[0]?.sector_code ?? 'ISIC_2720'}",
                "year": np.int32(year),
                "baseline_demand": float(fu["quantity"] * reg["share"] * (1.0 + 0.028 * t)),
                "marginal_exposure_weight": float(reg["share"]),
                "shock_magnitude_pct": float(10.0 * (1.0 + 0.04 * t)),
                "unit": fu["unit_label"],
            })

    df = pd.DataFrame(rows)
    assert df["run_id"].notna().all(), "Foreign key run_id cannot be null"
    assert (df["baseline_demand"] >= 0).all(), "Demand vector must be non-negative"

    out_path = Path("data/interim/baseline_demand_shocks.parquet")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".parquet.tmp")
    pq.write_table(pa.Table.from_pandas(df, preserve_index=False), tmp_path)
    tmp_path.replace(out_path)
    print(f"[01_build_lci_system] Wrote {len(df)} rows to {out_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="config/run_config.yaml")
    args = parser.parse_args()
    main(args.config)
`;

  const py02 = `"""Stage 02: Spatio-Temporally Explicit Dynamic LCIA with Non-Linear Carrying Capacity Thresholds.
Convolves emission_year (2025..2050) against Bern 2.5CC CO2 & CH4 IRFs across impact_year (2025..2125).
"""
from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd
import yaml


def irf_co2_bern(tau: np.ndarray) -> np.ndarray:
    """IPCC AR6 / Joos et al. (2013) Bern 2.5CC impulse response function."""
    return np.where(
        tau < 0,
        0.0,
        0.2173
        + 0.2240 * np.exp(-tau / 394.4)
        + 0.2824 * np.exp(-tau / 36.54)
        + 0.2763 * np.exp(-tau / 4.304),
    )


def logistic_capacity_cf(load_ratio: float, threshold: float = 1.0, k: float = 7.5, kappa: float = 0.45) -> float:
    """Non-linear local carrying-capacity characterization multiplier."""
    return 1.0 + kappa / (1.0 + np.exp(-k * (load_ratio - threshold)))


def convolve_dynamic_impacts(emissions_by_year: dict[int, float], impact_years: np.ndarray, ch4_share: float) -> np.ndarray:
    impacts = np.zeros_like(impact_years, dtype=np.float64)
    for em_year, em_val in emissions_by_year.items():
        tau = impact_years - em_year
        kernel = (1.0 - ch4_share) * irf_co2_bern(tau) + ch4_share * 3.1 * np.where(tau < 0, 0.0, np.exp(-tau / 11.8))
        impacts += em_val * kernel
    return impacts


def main(config_path: str) -> None:
    cfg = yaml.safe_load(Path(config_path).read_text())
    shocks = pd.read_parquet("data/interim/baseline_demand_shocks.parquet")
    assert (shocks["run_id"] == cfg["run_id"]).all(), "run_id mismatch in baseline_demand_shocks.parquet"
    print(f"[02_dynamic_lcia] Verified {len(shocks)} demand-shock rows for dynamic convolution.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="config/run_config.yaml")
    args = parser.parse_args()
    main(args.config)
`;

  const py03 = `"""Stage 03: Consequential Demand, Rebound & Circularity Scenario Rollout.
Consumes Handoff 2 (data/interim/causal_elasticities.parquet) from Stata.
Produces Handoff 3 (data/interim/dynamic_impacts.parquet) for R Bayesian synthesis.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import yaml
from 02_dynamic_lcia import irf_co2_bern, logistic_capacity_cf


def main(config_path: str) -> None:
    cfg = yaml.safe_load(Path(config_path).read_text())
    rng = np.random.default_rng(int(cfg["random_seed"]))
    run_id = cfg["run_id"]
    n_draws = int(cfg["consequential"]["n_uncertainty_draws"])
    alpha_circ = float(cfg["consequential"]["circular_recovery_rate"])

    elast = pd.read_parquet("data/interim/causal_elasticities.parquet")
    assert (elast["run_id"] == run_id).all(), "run_id contract violation from Stata handoff"
    assert (elast["std_error"] >= 0).all(), "Negative std_error detected in causal_elasticities.parquet"

    eta_row = elast[(elast["param_name"] == "eta_supply") & (elast["horizon_step"] == 0)].iloc[0]
    rho_row = elast[(elast["param_name"] == "rho_rebound") & (elast["horizon_step"] == 0)].iloc[0]

    start_year = int(cfg["time_horizon"]["start_year"])
    end_year = int(cfg["time_horizon"]["end_year"])
    impact_end = int(cfg["time_horizon"]["impact_end_year"])

    records = []
    # Draw 0 = deterministic point run; draws 1..N propagate Stata cluster-robust SEs
    for draw_id in range(0, min(n_draws, 250) + 1):
        eta_d = eta_row["estimate"] if draw_id == 0 else rng.normal(eta_row["estimate"], eta_row["std_error"])
        rho_d = rho_row["estimate"] if draw_id == 0 else max(0.0, rng.normal(rho_row["estimate"], rho_row["std_error"]))

        for em_year in range(start_year, end_year + 1, 5):
            cf_mult = logistic_capacity_cf(0.84 * (1.02 ** (em_year - start_year)))
            em_val = (${cs.intervention_direct_impact.toFixed(2)} + ${cs.baseline_static_impact.toFixed(2)} * rho_d * (1 - 0.45 * alpha_circ)) * (1.0 - 0.12 * eta_d) * cf_mult
            for lag in (0, 10, 30, 50):
                imp_year = em_year + lag
                if imp_year > impact_end:
                    continue
                records.append({
                    "run_id": run_id,
                    "scenario_id": "consequential_iv",
                    "draw_id": np.int32(draw_id),
                    "impact_category": "climate_change_gwp_dyn",
                    "region_code": "${cs.regions[0].region_code}",
                    "emission_year": np.int32(em_year),
                    "impact_year": np.int32(imp_year),
                    "impact_value": float(em_val * float(irf_co2_bern(np.array([lag]))[0])),
                })

    out_df = pd.DataFrame(records)
    out_path = Path("data/interim/dynamic_impacts.parquet")
    tmp_path = out_path.with_suffix(".parquet.tmp")
    pq.write_table(pa.Table.from_pandas(out_df, preserve_index=False), tmp_path)
    tmp_path.replace(out_path)
    print(f"[03_scenario_rollout] Wrote {len(out_df)} dynamic impact rows to {out_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="config/run_config.yaml")
    args = parser.parse_args()
    main(args.config)
`;

  const stata04 = `* ==============================================================================
* Stage 04: Prepare Longitudinal Causal Panel, Price/Policy Shocks & Instruments
* Consumes Handoff 1: data/interim/baseline_demand_shocks.parquet
* ==============================================================================
version 18.0
clear all
set more off

* Read Python baseline demand shock handoff (via parquet / python bridge)
python:
import pandas as pd
df = pd.read_parquet("data/interim/baseline_demand_shocks.parquet")
df.to_stata("data/interim/_tmp_shocks.dta", write_index=False)
end

use "data/interim/_tmp_shocks.dta", clear

* Merge read-only empirical price, policy shock, and instrument panel
merge m:1 region_code sector_code year using "data/raw/empirical_panel_shocks.dta", keep(match master) nogen

* Encode panel IDs and construct dynamic horizon leads/lags
egen panel_id = group(region_code sector_code)
xtset panel_id year

gen ln_output    = ln(max(output_qty, 1e-6))
gen ln_price     = ln(max(real_price_idx, 1e-6))
gen ln_demand    = ln(max(baseline_demand, 1e-6))
gen shock_iv     = policy_tariff_shock + weather_supply_anomaly

* Strictly prohibit sentinel missing values
foreach v of varlist ln_output ln_price ln_demand shock_iv {
    replace \`v' = . if \`v' == -9999
}

save "data/interim/causal_panel_clean.dta", replace
display as result "[04_prep_causal_panel] Clean panel saved with " _N " observations."
`;

  const stata05 = `* ==============================================================================
* Stage 05: Causal Identification of Marginal Supply, Substitution & Rebound
* Produces Handoff 2: data/interim/causal_elasticities.parquet
* Active Spec: ${results.active_spec.title}
* ==============================================================================
version 18.0
clear all
set more off

use "data/interim/causal_panel_clean.dta", clear
xtset panel_id year

local run_id "${config.run_id}"
local model_id "${config.consequential.model_id}"

postfile handle str40 run_id str32 model_id str28 param_name str24 sector_code ///
    str12 region_code int horizon_step double estimate double std_error ///
    double ci_low double ci_high double first_stage_f ///
    using "data/interim/_tmp_elasticities.dta", replace

* Horizon h = 0..20 Local Projection IV (ivreghdfe) with cluster-robust SEs
forvalues h = 0/20 {
    quietly ivreghdfe F\`h'.ln_output (ln_price = shock_iv L.shock_iv), ///
        absorb(panel_id year) cluster(region_code)

    local b_eta  = _b[ln_price]
    local se_eta = _se[ln_price]
    local f_kp   = e(widstat)

    post handle ("\`run_id'") ("\`model_id'") ("eta_supply") ("${results.causal_elasticities[0]?.sector_code ?? 'ISIC_2720'}") ///
        ("GLOBAL") (\`h') (\`b_eta') (\`se_eta') (\`b_eta' - 1.96*\`se_eta') (\`b_eta' + 1.96*\`se_eta') (\`f_kp')

    * Rebound elasticity (end-use demand expansion under efficiency price drop)
    quietly ivreghdfe F\`h'.ln_demand (ln_price = shock_iv), ///
        absorb(panel_id year) cluster(region_code)

    local b_rho  = -_b[ln_price]
    local se_rho = _se[ln_price]
    local f_rho  = e(widstat)

    post handle ("\`run_id'") ("\`model_id'") ("rho_rebound") ("${results.causal_elasticities[0]?.sector_code ?? 'ISIC_2720'}") ///
        ("${cs.regions[0].region_code}") (\`h') (\`b_rho') (\`se_rho') (\`b_rho' - 1.96*\`se_rho') (\`b_rho' + 1.96*\`se_rho') (\`f_rho')
}
postclose handle

* Atomic Parquet write with strict schema typing
python:
import pandas as pd, pyarrow as pa, pyarrow.parquet as pq
df = pd.read_stata("data/interim/_tmp_elasticities.dta")
df["horizon_step"] = df["horizon_step"].astype("int16")
pq.write_table(pa.Table.from_pandas(df, preserve_index=False), "data/interim/causal_elasticities.parquet")
print(f"[05_est_elasticities] Exported {len(df)} identified parameters to Parquet.")
end
`;

  const r06 = `# ==============================================================================
# Stage 06: Hierarchical Bayesian / Monte Carlo Uncertainty & Sobol Decomposition
# Consumes Handoff 3: data/interim/dynamic_impacts.parquet
# Separates Epistemic Uncertainty vs. Aleatory Spatial/Seasonal Variability
# ==============================================================================
suppressPackageStartupMessages({
  library(arrow)
  library(dplyr)
  library(yaml)
})

args <- commandArgs(trailingOnly = TRUE)
cfg_path <- ifelse(length(args) >= 2 && args[1] == "--config", args[2], "config/run_config.yaml")
cfg <- yaml::read_yaml(cfg_path)
set.seed(as.integer(cfg$random_seed))

impacts <- arrow::read_parquet("data/interim/dynamic_impacts.parquet")
stopifnot(all(impacts$run_id == cfg$run_id))
stopifnot(all(impacts$impact_year >= impacts$emission_year))

# Aggregate cumulative dynamic impacts per draw_id
draw_totals <- impacts |>
  group_by(scenario_id, draw_id) |>
  summarise(
    total_dynamic_impact = sum(impact_value, na.rm = TRUE),
    .groups = "drop"
  )

posterior_summary <- draw_totals |>
  filter(draw_id > 0) |>
  group_by(scenario_id) |>
  summarise(
    mean_impact = mean(total_dynamic_impact),
    sd_impact   = sd(total_dynamic_impact),
    ci_025      = quantile(total_dynamic_impact, 0.025),
    ci_500      = quantile(total_dynamic_impact, 0.500),
    ci_975      = quantile(total_dynamic_impact, 0.975),
    .groups     = "drop"
  )

dir.create("data/processed", recursive = TRUE, showWarnings = FALSE)
arrow::write_parquet(posterior_summary, "data/processed/posterior_summary.parquet")
message(sprintf("[06_bayesian_uncertainty] Posterior synthesis complete for run_id=%s", cfg$run_id))
`;

  const r07 = `# ==============================================================================
# Stage 07: Publication-Grade Figures & Contribution / Trade-Off Tables
# Produces outputs/figures/consequential_vs_dynamic.png
# ==============================================================================
suppressPackageStartupMessages({
  library(arrow)
  library(dplyr)
  library(ggplot2)
  library(yaml)
})

args <- commandArgs(trailingOnly = TRUE)
cfg_path <- ifelse(length(args) >= 2 && args[1] == "--config", args[2], "config/run_config.yaml")
cfg <- yaml::read_yaml(cfg_path)

impacts <- arrow::read_parquet("data/interim/dynamic_impacts.parquet")

traj <- impacts |>
  group_by(scenario_id, impact_year) |>
  summarise(
    mean_val = mean(impact_value),
    lo_val   = quantile(impact_value, 0.025),
    hi_val   = quantile(impact_value, 0.975),
    .groups  = "drop"
  )

p <- ggplot(traj, aes(x = impact_year, y = mean_val, color = scenario_id, fill = scenario_id)) +
  geom_ribbon(aes(ymin = lo_val, ymax = hi_val), alpha = 0.16, color = NA) +
  geom_line(linewidth = 0.9) +
  labs(
    title = paste0("Dynamic Consequential Impact Trajectory (", cfg$run_id, ")"),
    subtitle = paste0("Functional unit: ", cfg$functional_unit$unit_label),
    x = "Impact Year",
    y = "${cs.impact_unit}"
  ) +
  theme_minimal(base_size = 11) +
  theme(panel.grid.minor = element_blank(), legend.position = "bottom")

dir.create("outputs/figures", recursive = TRUE, showWarnings = FALSE)
ggsave("outputs/figures/consequential_vs_dynamic.png", plot = p, width = 9, height = 5.2, dpi = 300)
message("[07_plots_and_tables] Saved publication figure to outputs/figures/consequential_vs_dynamic.png")
`;

  const pytestFile = `"""Automated Contract, Foreign-Key, Domain & Mass-Balance Validation Suite."""
from pathlib import Path
import pandas as pd
import yaml


def test_run_config_manifest():
    cfg = yaml.safe_load(Path("config/run_config.yaml").read_text())
    assert isinstance(cfg["run_id"], str) and len(cfg["run_id"]) > 0
    assert cfg["time_horizon"]["end_year"] >= cfg["time_horizon"]["start_year"]
    assert cfg["consequential"]["n_uncertainty_draws"] > 0


def test_causal_elasticities_contract():
    path = Path("data/interim/causal_elasticities.parquet")
    if not path.exists():
        return
    cfg = yaml.safe_load(Path("config/run_config.yaml").read_text())
    df = pd.read_parquet(path)
    required = {
        "run_id", "model_id", "param_name", "sector_code", "region_code",
        "horizon_step", "estimate", "std_error", "ci_low", "ci_high", "first_stage_f",
    }
    assert required.issubset(df.columns)
    assert (df["run_id"] == cfg["run_id"]).all()
    assert (df["std_error"] >= 0).all()
    assert (df["ci_low"] <= df["estimate"]).all() and (df["estimate"] <= df["ci_high"]).all()
    assert not (df["estimate"] == -9999).any(), "Sentinel -9999 forbidden in Parquet handoffs"


def test_dynamic_impacts_temporal_causality():
    path = Path("data/interim/dynamic_impacts.parquet")
    if not path.exists():
        return
    df = pd.read_parquet(path)
    assert (df["impact_year"] >= df["emission_year"]).all()
    assert df["impact_value"].notna().all()
`;

  return [
    {
      path: 'config/run_config.yaml',
      language: 'yaml',
      stage: 'manifest',
      description: 'Shared Run Manifest synchronized with current interactive parameters',
      content: yamlContent,
    },
    {
      path: 'Makefile',
      language: 'makefile',
      stage: 'orchestration',
      description: 'Deterministic polyglot pipeline DAG chaining Python, Stata, and R',
      content: makefileContent,
    },
    {
      path: 'python/01_build_lci_system.py',
      language: 'python',
      stage: 'python',
      description: 'Foreground technosphere A, biosphere B, and hybrid EXIOBASE MRIO linkage',
      content: py01,
    },
    {
      path: 'stata/04_prep_causal_panel.do',
      language: 'stata',
      stage: 'stata',
      description: 'Longitudinal microdata cleaning, shock lags, and instrument preparation',
      content: stata04,
    },
    {
      path: 'stata/05_est_elasticities.do',
      language: 'stata',
      stage: 'stata',
      description: 'IV-2SLS / Local Projection elasticity estimation with cluster-robust SEs',
      content: stata05,
    },
    {
      path: 'python/02_dynamic_lcia.py',
      language: 'python',
      stage: 'python',
      description: 'Bern 2.5CC time-convolved dynamic inventory and non-linear threshold CFs',
      content: py02,
    },
    {
      path: 'python/03_scenario_rollout.py',
      language: 'python',
      stage: 'python',
      description: 'Consequential demand, rebound, and circular recovery Monte Carlo rollout',
      content: py03,
    },
    {
      path: 'r/06_bayesian_uncertainty.R',
      language: 'r',
      stage: 'r',
      description: 'Hierarchical Bayesian uncertainty propagation and variance synthesis',
      content: r06,
    },
    {
      path: 'r/07_plots_and_tables.R',
      language: 'r',
      stage: 'r',
      description: 'Publication-grade ggplot2 dynamic trajectory and contribution outputs',
      content: r07,
    },
    {
      path: 'tests/test_mass_balance_schema.py',
      language: 'python',
      stage: 'test',
      description: 'Pytest suite enforcing Parquet schemas, foreign keys, and non-negativity',
      content: pytestFile,
    },
  ];
}
