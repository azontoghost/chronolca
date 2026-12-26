import { CaseStudyId, IamScenarioId, ReboundMode } from '../types/lca';

export interface PolicyNarrativePreset {
  id: string;
  title: string;
  tagline: string;
  narrative: string;
  case_study_id: CaseStudyId;
  iam_scenario: IamScenarioId;
  rebound_mode: ReboundMode;
  rho_rebound_override: number;
  circular_recovery_rate: number;
  local_capacity_stress_multiplier: number;
}

export const POLICY_NARRATIVE_PRESETS: PolicyNarrativePreset[] = [
  {
    id: 'battery_rebound_flip',
    title: 'Why Static LCA Gets Battery Recycling Wrong',
    tagline: 'Secondary metal price rebound + Atacama brine stress',
    narrative:
      'Demonstrates how secondary-lithium supply expansion depresses global prices and induces rebound demand while Atacama water scarcity amplifies marginal burdens.',
    case_study_id: 'battery_recycling',
    iam_scenario: 'ssp2_45_image',
    rebound_mode: 'econometric_elasticity',
    rho_rebound_override: 0.24,
    circular_recovery_rate: 0.78,
    local_capacity_stress_multiplier: 1.35,
  },
  {
    id: 'h2_green_paradox',
    title: 'Green Paradox in Hydrogen DRI Steel',
    tagline: 'Fossil-heavy grid + upper-CI market leakage',
    narrative:
      'Shows that deploying electrolytic H₂-DRI steelmaking before regional grids decarbonize—paired with upper-CI fossil-coal price leakage—can trigger net short-term warming.',
    case_study_id: 'h2_dri_steel',
    iam_scenario: 'ssp5_85_fossil',
    rebound_mode: 'upper_ci_stress',
    rho_rebound_override: 0.29,
    circular_recovery_rate: 0.62,
    local_capacity_stress_multiplier: 1.25,
  },
  {
    id: 'atacama_tipping_point',
    title: 'Atacama Hydrological Tipping Point',
    tagline: 'Non-linear basin carrying-capacity exceedance',
    narrative:
      'Models rapid 2030s lithium-brine extraction growth crossing the Atacama Basin carrying-capacity threshold, causing steep non-linear characterization penalties.',
    case_study_id: 'battery_recycling',
    iam_scenario: 'multi_iam_ensemble',
    rebound_mode: 'econometric_elasticity',
    rho_rebound_override: 0.21,
    circular_recovery_rate: 0.68,
    local_capacity_stress_multiplier: 1.85,
  },
  {
    id: 'bio_pla_iluc',
    title: 'Bio-PLA Indirect Land-Use Rebound',
    tagline: 'Agricultural displacement + EoL methane GWP*',
    narrative:
      'Captures indirect land-use change (iLUC) and landfill methane pulses under GWP*, revealing why biogenic credits alone overstate net mitigation.',
    case_study_id: 'bio_pla_packaging',
    iam_scenario: 'ssp2_45_image',
    rebound_mode: 'econometric_elasticity',
    rho_rebound_override: 0.28,
    circular_recovery_rate: 0.55,
    local_capacity_stress_multiplier: 1.4,
  },
  {
    id: 'ai_datacenter_jevons',
    title: 'Jevons Paradox in AI Data-Center Cooling',
    tagline: 'Compute efficiency rebound + Phoenix water stress',
    narrative:
      'Illustrates how hyperscale liquid cooling and lower inference costs trigger Jevons compute demand rebound (ρ=0.34) while straining semi-arid watershed capacity.',
    case_study_id: 'ai_datacenter_compute',
    iam_scenario: 'ssp2_45_image',
    rebound_mode: 'econometric_elasticity',
    rho_rebound_override: 0.34,
    circular_recovery_rate: 0.64,
    local_capacity_stress_multiplier: 1.45,
  },
];
