export type CaseStudyId =
  | 'battery_recycling'
  | 'bio_pla_packaging'
  | 'h2_dri_steel'
  | 'ai_datacenter_compute';

export type EconometricModelId =
  | 'iv_panel_rebound'
  | 'twfe_panel_baseline'
  | 'did_policy_shock'
  | 'local_proj_jorda'
  | 'custom_uploaded_iv';

export type ReboundMode = 'econometric_elasticity' | 'static_zero_rebound' | 'upper_ci_stress';

export type IamScenarioId =
  | 'ssp1_19_remind'
  | 'ssp2_45_image'
  | 'ssp5_85_fossil'
  | 'multi_iam_ensemble'
  | 'static_2025_frozen';

export type BackcastEvaluationMode = 'audited_decomposition' | 'forward_engine';

export type SharingPrincipleId = 'equal_per_capita' | 'economic_value_added' | 'grandfathering';

export type ActiveWorkspaceTab =
  | 'simulation'
  | 'frontier_lab'
  | 'hybrid_graph'
  | 'causal_risk'
  | 'pipeline';

export interface CustomIvEstimate {
  fileName: string;
  observations: number;
  clusters: number;
  first_stage_f: number;
  r_squared_within: number;
  eta_supply: number;
  eta_supply_se: number;
  rho_rebound: number;
  rho_rebound_se: number;
  cov_eta_rho: number;
  corr_eta_rho: number;
  two_way_fe?: boolean;
  n_instruments?: number;
  hansen_j_pvalue?: number | null;
  ar_ci_eta?: [number, number];
  ar_ci_rho?: [number, number];
}

export interface ForegroundProcessNode {
  id: string;
  name: string;
  stage: 'upstream' | 'core' | 'eol';
  region_code: string;
  mass_in_kg: number;
  mass_out_kg: number;
  waste_loss_kg: number;
  energy_mj: number;
  direct_co2e: number;
  mrio_sector_code: string;
  mrio_sector_name: string;
  raw_mrio_co2e: number;
  overlap_co2e: number; // Double-counted portion automatically detected
}

export interface RunConfig {
  run_id: string;
  case_study_id: CaseStudyId;
  random_seed: number;
  iam_scenario: IamScenarioId;
  sharing_principle: SharingPrincipleId;
  auto_deduplicate_mrio: boolean;
  correlated_mc_rho: number; // Cholesky correlation (-0.8..0.8) between eta & rho
  custom_iv_estimate: CustomIvEstimate | null;
  custom_processes: ForegroundProcessNode[] | null;
  functional_unit: {
    name: string;
    quantity: number;
    unit_label: string;
  };
  time_horizon: {
    start_year: number;
    end_year: number;
    impact_end_year: number;
    step_years: number;
  };
  consequential: {
    model_id: EconometricModelId;
    rebound_mode: ReboundMode;
    n_uncertainty_draws: number;
    eta_supply_override: number;
    rho_rebound_override: number;
    circular_recovery_rate: number;
    mrio_hybrid_share: number;
    local_capacity_stress_multiplier: number;
  };
}

export interface IamScenarioDefinition {
  id: IamScenarioId;
  label: string;
  model_family: string;
  description: string;
  grid_co2_2025: number; // g CO2/kWh
  grid_co2_2050: number;
  mrio_decarb_annual_rate: number;
  primary_material_decarb_rate: number;
  warming_2100_c: number;
}

export interface CausalElasticityRow {
  run_id: string;
  model_id: EconometricModelId;
  param_name: string;
  param_label: string;
  sector_code: string;
  region_code: string;
  horizon_step: number;
  estimate: number;
  std_error: number;
  ci_low: number;
  ci_high: number;
  first_stage_f: number | null;
}

export interface BaselineDemandShockRow {
  run_id: string;
  scenario_id: string;
  functional_unit_id: string;
  region_code: string;
  sector_code: string;
  year: number;
  baseline_demand: number;
  marginal_exposure_weight: number;
  shock_magnitude_pct: number;
  unit: string;
}

export interface DynamicImpactRow {
  run_id: string;
  scenario_id: 'static_attributional' | 'consequential_iv';
  draw_id: number;
  impact_category: string;
  region_code: string;
  emission_year: number;
  impact_year: number;
  impact_value: number;
}

export interface EconometricSpecSummary {
  model_id: EconometricModelId;
  title: string;
  estimator: string;
  instrument_description: string;
  observations: number;
  clusters: number;
  first_stage_f: number | null;
  hansen_j_pvalue: number | null;
  r_squared_within: number;
  eta_supply: number;
  eta_supply_se: number;
  rho_rebound: number;
  rho_rebound_se: number;
  theta_substitution: number;
  theta_substitution_se: number;
  lambda_leakage: number;
  lambda_leakage_se: number;
  lag_decay_rate: number;
}

export interface RegionCapacityProfile {
  region_code: string;
  region_name: string;
  impact_domain: string;
  unit: string;
  baseline_load_ratio: number;
  annual_growth_rate: number;
  threshold_ratio: number;
  nonlinearity_steepness: number;
  penalty_amplitude: number;
  share_of_supply_chain: number;
}

export interface CaseStudyDefinition {
  id: CaseStudyId;
  short_title: string;
  title: string;
  subtitle: string;
  functional_unit_name: string;
  functional_unit_label: string;
  impact_unit: string;
  local_impact_category: string;
  local_impact_unit: string;
  baseline_static_impact: number;
  intervention_direct_impact: number;
  mrio_background_impact: number;
  biogenic_uptake_offset: number;
  methane_share: number;
  grid_decarb_annual_rate: number;
  default_circular_recovery: number;
  default_mrio_hybrid_share: number;
  aesa_budget_climate: number; // Safe operating space per FU (equal per capita)
  aesa_budget_water: number;
  aesa_budget_biogeochem: number;
  aesa_budget_land: number;
  aesa_budget_aerosol: number;
  default_processes: ForegroundProcessNode[];
  default_specs: Record<Exclude<EconometricModelId, 'custom_uploaded_iv'>, EconometricSpecSummary>;
  regions: RegionCapacityProfile[];
}

export interface TimeSeriesPoint {
  year: number;
  static_cumulative_gwp: number;
  consequential_cumulative_gwp: number;
  consequential_ci_low: number;
  consequential_ci_high: number;
  dynamic_threshold_penalty: number;
  gwp_star_warming_eq: number;
  instantaneous_rf_static: number;
  instantaneous_rf_conseq: number;
  annual_emissions_static: number;
  annual_emissions_conseq: number;
  iam_grid_intensity: number;
}

export interface PlanetaryBoundaryMetric {
  id: string;
  boundary: string;
  unit: string;
  allocated_sos: number; // Safe Operating Space per FU
  static_pressure: number;
  consequential_pressure: number;
  sosos_pct: number; // % of Safe Operating Space occupied
  status: 'Safe' | 'Zone of Uncertainty' | 'Transgressed';
}

export interface WaterfallComponent {
  id: string;
  label: string;
  value: number;
  category: 'baseline' | 'reduction' | 'penalty' | 'net';
  description: string;
}

export interface CircularCyclePoint {
  cycle: number;
  retained_material_share: number;
  cumulative_net_impact: number;
  static_linear_impact: number;
  rebound_leakage_cumulative: number;
}

export interface SobolVarianceComponent {
  id: string;
  parameter: string;
  source_language: 'Python' | 'Stata' | 'R';
  uncertainty_type: 'Epistemic' | 'Aleatory';
  first_order_si: number;
  total_effect_sti: number;
  interaction_share: number;
  flip_leverage_rank: number;
}

export interface EvpiPriorityRow {
  rank: number;
  parameter_id: string;
  parameter: string;
  uncertainty_type: 'Epistemic' | 'Aleatory';
  flip_prob_if_resolved_pct: number;
  flip_risk_reduction_pct: number;
  evpi_regret_saved: number; // kg CO2-eq / FU expected regret eliminated
  recommended_action: string;
}

export interface HybridAuditSummary {
  processes: ForegroundProcessNode[];
  foreground_total_co2e: number;
  raw_mrio_total_co2e: number;
  double_counted_co2e: number;
  net_mrio_added_co2e: number;
  truncation_error_recovered_pct: number;
  mass_balance_max_error_pct: number;
  all_mass_balanced: boolean;
}

export interface DensityPoint {
  x: number;
  baseline_density: number;
  consequential_density: number;
}

export interface SpatialHeatmapCell {
  region_code: string;
  region_name: string;
  year: number;
  load_ratio: number;
  cf_multiplier: number;
  exceeded: boolean;
}

export interface SchemaValidationCheck {
  id: string;
  name: string;
  contract: string;
  passed: boolean;
  detail: string;
}

export interface SimulationResults {
  summary: {
    static_attributional_total: number;
    consequential_dynamic_total: number;
    consequential_ci_low: number;
    consequential_ci_high: number;
    net_delta_pct: number;
    iam_prospective_savings: number;
    rebound_and_leakage_penalty: number;
    marginal_displacement_effect: number;
    non_linear_threshold_penalty: number;
    peak_rf_conseq: number;
    peak_rf_year: number;
    gwp_star_final: number;
    first_threshold_crossing_year: number | null;
    first_threshold_region: string | null;
    flip_probability_pct: number;
    epistemic_variance_share_pct: number;
    aleatory_variance_share_pct: number;
    dominant_flip_driver: string;
    total_evpi_regret: number;
  };
  time_series: TimeSeriesPoint[];
  planetary_boundaries: PlanetaryBoundaryMetric[];
  waterfall: WaterfallComponent[];
  circularity_cycles: CircularCyclePoint[];
  sobol: SobolVarianceComponent[];
  evpi_priorities: EvpiPriorityRow[];
  hybrid_audit: HybridAuditSummary;
  posterior_density: DensityPoint[];
  spatial_heatmap: SpatialHeatmapCell[];
  baseline_demand_shocks: BaselineDemandShockRow[];
  causal_elasticities: CausalElasticityRow[];
  dynamic_impacts_sample: DynamicImpactRow[];
  validation_checks: SchemaValidationCheck[];
  active_spec: EconometricSpecSummary;
}
