import { RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from './caseStudies';

// =============================================================================
// 1. INVERSE / DIFFERENTIABLE DESIGN LCA
// =============================================================================
export interface InverseDesignConstraints {
  target_co2_ceiling: number;
  max_capacity_load_ratio: number;
  max_cost_premium_pct: number;
}

export interface InverseGradientItem {
  variable: string;
  symbol: string;
  current_value: number;
  optimal_value: number;
  unit: string;
  partial_dg_dx: number; // d(CO2e)/d(variable)
  partial_dc_dx: number; // d(Cost%)/d(variable)
  leverage_ratio: number; // CO2 reduced per 1% cost
}

export interface ParetoPoint {
  cost_premium_pct: number;
  co2_footprint: number;
  max_load_ratio: number;
  feasible: boolean;
  label?: string;
}

export interface InverseDesignResult {
  feasible: boolean;
  current_co2: number;
  optimal_co2: number;
  current_max_load: number;
  optimal_max_load: number;
  optimal_cost_premium_pct: number;
  iterations_converged: number;
  gradients: InverseGradientItem[];
  pareto_frontier: ParetoPoint[];
  recommended_config_patch: {
    circular_recovery_rate: number;
    local_capacity_stress_multiplier: number;
    rho_rebound_override: number;
  };
}

export function solveInverseDesign(
  config: RunConfig,
  results: SimulationResults,
  constraints: InverseDesignConstraints
): InverseDesignResult {
  const baseCo2 = results.summary.consequential_dynamic_total;
  const maxLoadCurrent = Math.max(...results.spatial_heatmap.map((c) => c.load_ratio), 0.75);

  // Design vector x = [alpha_circ (0.1..0.95), clean_grid_shift (0..1), yield_opt (0..1), low_stress_siting (0..1)]
  const x0 = [config.consequential.circular_recovery_rate, 0.35, 0.25, 0.2];

  // Smooth differentiable surrogate coupled to current CC-STD-LCA baseline
  const evalCo2 = (x: number[]) => {
    const [alpha, grid, yieldEff, siting] = x;
    const dAlpha = alpha - x0[0];
    const dGrid = grid - x0[1];
    const dYield = yieldEff - x0[2];
    const dSiting = siting - x0[3];
    // Diminishing returns captured via gentle quadratic curvature
    const reductionFrac =
      0.42 * dAlpha +
      0.34 * dGrid +
      0.22 * dYield +
      0.11 * dSiting -
      0.08 * dAlpha * dAlpha -
      0.06 * dGrid * dGrid;
    return Math.max(baseCo2 * 0.28, baseCo2 * (1 - reductionFrac));
  };

  const evalLoad = (x: number[]) => {
    const [alpha, , yieldEff, siting] = x;
    const dAlpha = alpha - x0[0];
    const dYield = yieldEff - x0[2];
    const dSiting = siting - x0[3];
    return Math.max(0.45, maxLoadCurrent * (1 - 0.26 * dAlpha - 0.14 * dYield - 0.34 * dSiting));
  };

  const evalCostPct = (x: number[]) => {
    const [alpha, grid, yieldEff, siting] = x;
    const dAlpha = Math.max(0, alpha - x0[0]);
    const dGrid = Math.max(0, grid - x0[1]);
    const dYield = Math.max(0, yieldEff - x0[2]);
    const dSiting = Math.max(0, siting - x0[3]);
    // Convex engineering abatement cost curve
    return (
      18 * dAlpha +
      26 * dAlpha * dAlpha +
      14 * dGrid +
      20 * dGrid * dGrid +
      11 * dYield +
      18 * dYield * dYield +
      16 * dSiting +
      24 * dSiting * dSiting
    );
  };

  // Analytic finite-difference Jacobian at current design x0
  const eps = 1e-4;
  const gradAt = (fn: (v: number[]) => number, v: number[]) =>
    v.map((_, idx) => {
      const vp = [...v];
      const vm = [...v];
      vp[idx] += eps;
      vm[idx] -= eps;
      return (fn(vp) - fn(vm)) / (2 * eps);
    });

  const bounds: Array<[number, number]> = [
    [0.15, 0.95],
    [0.0, 1.0],
    [0.0, 1.0],
    [0.0, 1.0],
  ];

  // Projected Lagrangian Gradient Descent (60 iterations)
  let x = [...x0];
  let convergedIter = 60;
  const lr = 0.035;
  for (let iter = 1; iter <= 60; iter++) {
    const co2 = evalCo2(x);
    const load = evalLoad(x);
    const cost = evalCostPct(x);

    const gCo2 = gradAt(evalCo2, x);
    const gLoad = gradAt(evalLoad, x);
    const gCost = gradAt(evalCostPct, x);

    const penCo2 = Math.max(0, co2 - constraints.target_co2_ceiling) / Math.max(1, baseCo2);
    const penLoad = Math.max(0, load - constraints.max_capacity_load_ratio);
    const penCost = Math.max(0, cost - constraints.max_cost_premium_pct) / 100;

    let maxStep = 0;
    const nextX = x.map((val, i) => {
      // Minimize cost + heavy barrier penalties on CO2 and ecological capacity violations
      const totalGrad =
        0.015 * gCost[i] +
        (penCo2 > 0 ? 4.2 * (gCo2[i] / Math.max(1, baseCo2)) : 0.15 * (gCo2[i] / Math.max(1, baseCo2))) +
        (penLoad > 0 ? 5.5 * gLoad[i] : 0) +
        (penCost > 0 ? 0.35 * gCost[i] : 0);

      const updated = Math.max(bounds[i][0], Math.min(bounds[i][1], val - lr * totalGrad));
      maxStep = Math.max(maxStep, Math.abs(updated - val));
      return updated;
    });

    x = nextX;
    if (maxStep < 1e-4 && penCo2 <= 1e-3 && penLoad <= 1e-3) {
      convergedIter = iter;
      break;
    }
  }

  const optCo2 = evalCo2(x);
  const optLoad = evalLoad(x);
  const optCost = evalCostPct(x);
  const feasible =
    optCo2 <= constraints.target_co2_ceiling * 1.015 &&
    optLoad <= constraints.max_capacity_load_ratio * 1.015 &&
    optCost <= constraints.max_cost_premium_pct * 1.02;

  const dg0 = gradAt(evalCo2, x0);
  const dc0 = gradAt(evalCostPct, x0);

  const meta = [
    { name: 'Closed-Loop Circular Recovery', symbol: 'α_circ', unit: '%', scale: 100 },
    { name: '24/7 Renewable Process Grid Share', symbol: 's_renew', unit: '%', scale: 100 },
    { name: 'Thermodynamic Process Yield', symbol: 'η_yield', unit: '%', scale: 100 },
    { name: 'Low-Stress Watershed Siting Shift', symbol: 'γ_siting', unit: '%', scale: 100 },
  ];

  const gradients: InverseGradientItem[] = meta.map((m, i) => {
    const partialCo2Per10Pct = dg0[i] * 0.1;
    const partialCostPer10Pct = Math.max(0.2, dc0[i] * 0.1);
    return {
      variable: m.name,
      symbol: m.symbol,
      current_value: Number((x0[i] * m.scale).toFixed(1)),
      optimal_value: Number((x[i] * m.scale).toFixed(1)),
      unit: m.unit,
      partial_dg_dx: Number(partialCo2Per10Pct.toFixed(2)),
      partial_dc_dx: Number(partialCostPer10Pct.toFixed(2)),
      leverage_ratio: Number((Math.abs(partialCo2Per10Pct) / partialCostPer10Pct).toFixed(2)),
    };
  });

  // Build 18-point Pareto Frontier sweeping abatement intensity t in [0..1]
  const paretoFrontier: ParetoPoint[] = [];
  for (let k = 0; k <= 17; k++) {
    const frac = k / 17;
    const xk = bounds.map(([lo, hi], i) => x0[i] + frac * (hi - x0[i]) * 0.92 + (lo * 0));
    const c = evalCostPct(xk);
    const g = evalCo2(xk);
    const l = evalLoad(xk);
    paretoFrontier.push({
      cost_premium_pct: Number(c.toFixed(2)),
      co2_footprint: Number(g.toFixed(2)),
      max_load_ratio: Number(l.toFixed(3)),
      feasible:
        g <= constraints.target_co2_ceiling &&
        l <= constraints.max_capacity_load_ratio &&
        c <= constraints.max_cost_premium_pct,
    });
  }

  return {
    feasible,
    current_co2: Number(baseCo2.toFixed(2)),
    optimal_co2: Number(optCo2.toFixed(2)),
    current_max_load: Number(maxLoadCurrent.toFixed(3)),
    optimal_max_load: Number(optLoad.toFixed(3)),
    optimal_cost_premium_pct: Number(optCost.toFixed(1)),
    iterations_converged: convergedIter,
    gradients,
    pareto_frontier: paretoFrontier,
    recommended_config_patch: {
      circular_recovery_rate: Number(x[0].toFixed(2)),
      local_capacity_stress_multiplier: Number(
        Math.max(0.65, config.consequential.local_capacity_stress_multiplier * (1 - 0.3 * (x[3] - x0[3]))).toFixed(2)
      ),
      rho_rebound_override: Number(
        Math.max(0.05, config.consequential.rho_rebound_override * (1 - 0.25 * (x[1] - x0[1]))).toFixed(2)
      ),
    },
  };
}

// =============================================================================
// 2. NON-MARGINAL REGIME-SHIFT & WRIGHT'S LAW STRATEGIC MARKET LCA
// =============================================================================
export interface RegimeShiftParams {
  learning_rate_pct: number; // Wright's Law progress per doubling (8..28%)
  incumbent_retaliation: number; // Strategic price-cut aggression (0..1.0)
  policy_carbon_price_usd: number; // Carbon border/ETS price ($0..$200/t)
}

export interface RegimeScalePoint {
  doublings: number;
  scale_multiplier: number;
  market_share_pct: number;
  wright_unit_co2: number;
  incumbent_price_cut_pct: number;
  green_paradox_surge: number;
  net_system_co2: number;
  static_linear_co2: number;
  stranded_asset_index: number;
}

export interface RegimeShiftResult {
  points: RegimeScalePoint[];
  tipping_scale_x: number | null;
  peak_green_paradox_penalty: number;
  final_wright_reduction_pct: number;
  stranded_incumbent_pct: number;
  regime_verdict: 'Self-Reinforcing Decarbonization' | 'Contested Price-War Regime' | 'Green Paradox Lock-In';
}

export function solveRegimeShift(
  config: RunConfig,
  results: SimulationResults,
  params: RegimeShiftParams
): RegimeShiftResult {
  const baseStatic = results.summary.static_attributional_total;
  const startUnit = results.summary.consequential_dynamic_total;
  const lr = params.learning_rate_pct / 100;
  // Wright's law exponent b = -log2(1 - LR)
  const b = -Math.log2(1 - lr);

  const points: RegimeScalePoint[] = [];
  let tippingScale: number | null = null;
  let peakParadox = 0;

  for (let d = 0; d <= 7; d += 0.5) {
    const scaleX = Math.pow(2, d); // 1x to 128x cumulative deployment
    const marketShare = 1 / (1 + Math.exp(-0.85 * (d - 3.2))); // Logistic S-curve adoption

    // Wright's Law learning reduces manufacturing energy & material scrap
    const wrightFactor = Math.pow(scaleX, -b * 0.42);
    const wrightUnitCo2 = Math.max(baseStatic * 0.16, startUnit * wrightFactor);

    // Strategic incumbent retaliation: incumbents slash primary prices when marketShare is 15%..70%
    // Carbon pricing dampens incumbent retaliation capacity
    const policyDampener = Math.max(0.25, 1 - params.policy_carbon_price_usd / 240);
    const threatWindow = Math.sin(Math.PI * Math.min(1, marketShare * 1.15));
    const incumbentPriceCutPct =
      params.incumbent_retaliation * policyDampener * 38 * Math.max(0, threatWindow);

    // Green paradox surge: incumbent fire-sale expands fossil/primary demand in unregulated regions
    const greenParadoxSurge =
      baseStatic *
      (incumbentPriceCutPct / 100) *
      (0.45 + config.consequential.rho_rebound_override) *
      (1 - marketShare * 0.55);

    if (greenParadoxSurge > peakParadox) peakParadox = greenParadoxSurge;

    const netSystemCo2 = wrightUnitCo2 + greenParadoxSurge;
    const strandedIndex = Math.min(95, marketShare * 105 * (1 - 0.25 * params.incumbent_retaliation));

    // Regime tipping point: net system CO2 drops >35% below static baseline AND market share > 35%
    if (tippingScale === null && marketShare >= 0.35 && netSystemCo2 < baseStatic * 0.65) {
      tippingScale = Number(scaleX.toFixed(1));
    }

    points.push({
      doublings: d,
      scale_multiplier: Number(scaleX.toFixed(1)),
      market_share_pct: Number((marketShare * 100).toFixed(1)),
      wright_unit_co2: Number(wrightUnitCo2.toFixed(2)),
      incumbent_price_cut_pct: Number(incumbentPriceCutPct.toFixed(1)),
      green_paradox_surge: Number(greenParadoxSurge.toFixed(2)),
      net_system_co2: Number(netSystemCo2.toFixed(2)),
      static_linear_co2: Number(baseStatic.toFixed(2)),
      stranded_asset_index: Number(strandedIndex.toFixed(1)),
    });
  }

  const last = points[points.length - 1];
  const finalWrightRed = ((startUnit - last.wright_unit_co2) / Math.max(1e-6, startUnit)) * 100;
  const verdict: RegimeShiftResult['regime_verdict'] =
    tippingScale !== null && last.net_system_co2 < baseStatic * 0.55
      ? 'Self-Reinforcing Decarbonization'
      : last.net_system_co2 < baseStatic * 0.85
        ? 'Contested Price-War Regime'
        : 'Green Paradox Lock-In';

  return {
    points,
    tipping_scale_x: tippingScale,
    peak_green_paradox_penalty: Number(peakParadox.toFixed(2)),
    final_wright_reduction_pct: Number(finalWrightRed.toFixed(1)),
    stranded_incumbent_pct: last.stranded_asset_index,
    regime_verdict: verdict,
  };
}

// =============================================================================
// 3. SECOND-LAW THERMODYNAMIC & EXERGY-FLOOR LCA
// =============================================================================
export interface ProcessExergyAudit {
  id: string;
  name: string;
  actual_exergy_mj: number;
  gibbs_floor_mj: number; // Irreducible thermodynamic minimum
  exergy_destroyed_mj: number;
  second_law_efficiency_pct: number;
  avoidable_headroom_mj: number;
  rd_priority: 'High R&D Headroom' | 'Moderate Headroom' | 'Near Physics Floor';
}

export interface PurityEntropyPoint {
  purity_pct: number;
  mixing_entropy_penalty_mj: number;
  cumulative_exergy_mj: number;
}

export interface ExergyFloorResult {
  processes: ProcessExergyAudit[];
  total_actual_exergy_mj: number;
  total_gibbs_floor_mj: number;
  total_destroyed_mj: number;
  system_second_law_efficiency_pct: number;
  avoidable_share_pct: number;
  purity_curve: PurityEntropyPoint[];
}

export function solveExergyFloor(
  config: RunConfig,
  results: SimulationResults
): ExergyFloorResult {
  const baseProcesses = results.hybrid_audit.processes;

  // Assign physically calibrated Gibbs/Carnot minimum ratios by process stage
  const stageEfficiencyFloors: Record<string, number> = {
    upstream: 0.34,
    core: 0.44,
    eol: 0.26,
  };

  const processes: ProcessExergyAudit[] = baseProcesses.map((p, idx) => {
    const actualEx = Math.max(1, p.energy_mj * 1.08);
    // Theoretical Gibbs free energy floor varies slightly across unit operations
    const baseRatio = (stageEfficiencyFloors[p.stage] ?? 0.38) + (idx % 2 === 0 ? 0.05 : -0.04);
    const gibbsFloor = actualEx * Math.max(0.18, Math.min(0.72, baseRatio));
    const destroyed = Math.max(0, actualEx - gibbsFloor);
    // Realistic engineering can recover ~70% of destroyed exergy; 30% is practical kinetic/heat-transfer irreversibility
    const avoidable = destroyed * 0.7;
    const psi = (gibbsFloor / actualEx) * 100;

    const rdPriority: ProcessExergyAudit['rd_priority'] =
      psi < 35 ? 'High R&D Headroom' : psi < 52 ? 'Moderate Headroom' : 'Near Physics Floor';

    return {
      id: p.id,
      name: p.name,
      actual_exergy_mj: Number(actualEx.toFixed(1)),
      gibbs_floor_mj: Number(gibbsFloor.toFixed(1)),
      exergy_destroyed_mj: Number(destroyed.toFixed(1)),
      second_law_efficiency_pct: Number(psi.toFixed(1)),
      avoidable_headroom_mj: Number(avoidable.toFixed(1)),
      rd_priority: rdPriority,
    };
  });

  const totalActual = processes.reduce((a, p) => a + p.actual_exergy_mj, 0);
  const totalFloor = processes.reduce((a, p) => a + p.gibbs_floor_mj, 0);
  const totalDestroyed = processes.reduce((a, p) => a + p.exergy_destroyed_mj, 0);
  const totalAvoidable = processes.reduce((a, p) => a + p.avoidable_headroom_mj, 0);

  // Boltzmann mixing-entropy separation work curve: W_sep ~ -RT * ln(1 - purity)
  const purityLevels = [85, 90, 95, 97, 98.5, 99.2, 99.6, 99.9, 99.95];
  const scaleFactor =
    config.case_study_id === 'h2_dri_steel'
      ? 145
      : config.case_study_id === 'battery_recycling'
        ? 9.5
        : 2.2;

  const purityCurve: PurityEntropyPoint[] = purityLevels.map((pur) => {
    const impurity = Math.max(1e-4, 1 - pur / 100);
    // Logarithmic thermodynamic separation energy barrier as purity approaches 100%
    const penalty = scaleFactor * (-Math.log(impurity) - 1.4);
    return {
      purity_pct: pur,
      mixing_entropy_penalty_mj: Number(Math.max(0.5, penalty).toFixed(2)),
      cumulative_exergy_mj: Number((totalFloor * 0.4 + Math.max(0.5, penalty)).toFixed(2)),
    };
  });

  return {
    processes,
    total_actual_exergy_mj: Number(totalActual.toFixed(1)),
    total_gibbs_floor_mj: Number(totalFloor.toFixed(1)),
    total_destroyed_mj: Number(totalDestroyed.toFixed(1)),
    system_second_law_efficiency_pct: Number(((totalFloor / Math.max(1, totalActual)) * 100).toFixed(1)),
    avoidable_share_pct: Number(((totalAvoidable / Math.max(1, totalActual)) * 100).toFixed(1)),
    purity_curve: purityCurve,
  };
}

// =============================================================================
// 4. ENVIRONMENTAL-JUSTICE & SPATIAL BURDEN-SHIFTING LCA
// =============================================================================
export interface RegionalEquityRow {
  region_code: string;
  region_name: string;
  income_index_ppp: number; // 1.0 = global median, >2.0 high income, <0.5 low income
  value_added_share_pct: number;
  burden_share_pct: number;
  burden_to_value_ratio: number;
  local_dalys_per_m_fu: number;
  classification: 'Net Harm Importer' | 'Balanced Exchange' | 'Net Harm Exporter';
}

export interface LorenzPoint {
  cum_value_pct: number;
  cum_burden_pct: number;
  region_label?: string;
}

export interface SpatialEquityResult {
  regions: RegionalEquityRow[];
  lorenz_curve: LorenzPoint[];
  environmental_gini: number; // 0 = perfectly proportional, 1 = complete burden shifting
  equity_weighted_impact: number;
  unweighted_impact: number;
  equity_penalty_pct: number;
  primary_cost_shift_hotspot: string;
}

const REGION_INCOME_PPP: Record<string, { ppp: number; valueMult: number }> = {
  EU27: { ppp: 2.65, valueMult: 2.4 },
  USA: { ppp: 3.15, valueMult: 2.6 },
  SWE: { ppp: 2.95, valueMult: 2.2 },
  DEU: { ppp: 2.85, valueMult: 2.3 },
  AUS: { ppp: 2.75, valueMult: 1.5 },
  CHN: { ppp: 1.15, valueMult: 1.15 },
  CHL: { ppp: 1.35, valueMult: 0.72 },
  TUR: { ppp: 1.45, valueMult: 0.88 },
  BRA: { ppp: 0.92, valueMult: 0.65 },
  THA: { ppp: 1.05, valueMult: 0.78 },
  IND: { ppp: 0.48, valueMult: 0.52 },
  COD: { ppp: 0.14, valueMult: 0.24 },
};

export function solveSpatialEquity(
  config: RunConfig,
  results: SimulationResults,
  inequalityAversionEpsilon: number
): SpatialEquityResult {
  const cs = CASE_STUDIES[config.case_study_id];

  // Compute raw value-added shares and physical/health burden shares per region
  const rawList = cs.regions.map((reg) => {
    const profile = REGION_INCOME_PPP[reg.region_code] ?? { ppp: 1.0, valueMult: 1.0 };
    const cellsForReg = results.spatial_heatmap.filter((c) => c.region_code === reg.region_code);
    const avgMult =
      cellsForReg.reduce((a, c) => a + c.cf_multiplier, 0) / Math.max(1, cellsForReg.length);

    const rawValue = reg.share_of_supply_chain * profile.valueMult;
    // Lower-income extraction basins absorb disproportionate local health & threshold damage
    const rawBurden =
      reg.share_of_supply_chain * avgMult * (1.28 - 0.12 * Math.min(3, profile.ppp));

    return {
      reg,
      ppp: profile.ppp,
      rawValue,
      rawBurden,
    };
  });

  const sumVal = rawList.reduce((a, r) => a + r.rawValue, 0) || 1;
  const sumBurden = rawList.reduce((a, r) => a + r.rawBurden, 0) || 1;

  const regions: RegionalEquityRow[] = rawList
    .map((item) => {
      const valPct = (item.rawValue / sumVal) * 100;
      const burPct = (item.rawBurden / sumBurden) * 100;
      const ratio = burPct / Math.max(0.5, valPct);
      const dalys = (burPct / 100) * results.summary.consequential_dynamic_total * 0.42;

      const classification: RegionalEquityRow['classification'] =
        ratio >= 1.35
          ? 'Net Harm Importer'
          : ratio <= 0.72
            ? 'Net Harm Exporter'
            : 'Balanced Exchange';

      return {
        region_code: item.reg.region_code,
        region_name: item.reg.region_name,
        income_index_ppp: item.ppp,
        value_added_share_pct: Number(valPct.toFixed(1)),
        burden_share_pct: Number(burPct.toFixed(1)),
        burden_to_value_ratio: Number(ratio.toFixed(2)),
        local_dalys_per_m_fu: Number(dalys.toFixed(2)),
        classification,
      };
    })
    .sort((a, b) => b.burden_to_value_ratio - a.burden_to_value_ratio);

  // Build Lorenz Curve sorted from lowest burden-to-value ratio (harm exporters) to highest (harm importers)
  const sortedForLorenz = [...regions].sort(
    (a, b) => a.burden_to_value_ratio - b.burden_to_value_ratio
  );
  const lorenz: LorenzPoint[] = [{ cum_value_pct: 0, cum_burden_pct: 0 }];
  let cumV = 0;
  let cumB = 0;
  let areaUnderLorenz = 0;

  for (const r of sortedForLorenz) {
    const prevV = cumV;
    const prevB = cumB;
    cumV += r.value_added_share_pct;
    cumB += r.burden_share_pct;
    // Trapezoidal area normalized to [0, 1]
    areaUnderLorenz += ((cumV - prevV) / 100) * (((prevB + cumB) / 2) / 100);
    lorenz.push({
      cum_value_pct: Number(Math.min(100, cumV).toFixed(1)),
      cum_burden_pct: Number(Math.min(100, cumB).toFixed(1)),
      region_label: r.region_code,
    });
  }

  const gini = Math.max(0, Math.min(0.95, 1 - 2 * areaUnderLorenz));

  // Atkinson equity-weighted impact: w_r = (1 / PPP_r)^epsilon normalized
  let welfareFactor = 0;
  for (const r of regions) {
    const weight = Math.pow(1 / Math.max(0.25, r.income_index_ppp), inequalityAversionEpsilon * 0.45);
    welfareFactor += (r.burden_share_pct / 100) * weight;
  }
  const unweighted = results.summary.consequential_dynamic_total;
  const equityWeighted = unweighted * welfareFactor;
  const equityPenaltyPct = ((equityWeighted - unweighted) / Math.max(1e-6, unweighted)) * 100;

  return {
    regions,
    lorenz_curve: lorenz,
    environmental_gini: Number(gini.toFixed(3)),
    equity_weighted_impact: Number(equityWeighted.toFixed(2)),
    unweighted_impact: Number(unweighted.toFixed(2)),
    equity_penalty_pct: Number(equityPenaltyPct.toFixed(1)),
    primary_cost_shift_hotspot: regions[0]?.region_name ?? 'None',
  };
}

// =============================================================================
// 5. OPERATIONAL CYBER-PHYSICAL REAL-TIME DISPATCH LCA
// =============================================================================
export interface DispatchParams {
  load_flexibility_pct: number; // % of batch/process load shiftable across 24h (0..75%)
  water_weight: number; // Weight on local watershed scarcity vs grid carbon (0..1)
  custom_hourly_co2?: number[]; // Optional 24h external grid telemetry feed (g CO2/kWh)
}

export interface HourlyDispatchPoint {
  hour: number;
  marginal_grid_co2: number; // g CO2 / kWh
  water_scarcity_index: number; // 0.4..1.5 diurnal heat/evaporation stress
  spot_price_usd_mwh: number;
  static_load_share_pct: number;
  optimized_load_share_pct: number;
}

export interface OperationalDispatchResult {
  hours: HourlyDispatchPoint[];
  static_avg_grid_co2: number;
  dispatched_avg_grid_co2: number;
  operational_co2_reduction_pct: number;
  peak_water_avoidance_pct: number;
  energy_cost_savings_pct: number;
  optimal_window_label: string;
}

export function solveOperationalDispatch(
  config: RunConfig,
  params: DispatchParams
): OperationalDispatchResult {
  const flex = params.load_flexibility_pct / 100;
  const wWater = params.water_weight;

  // Realistic 24-hour marginal grid duck-curve + afternoon heat/water stress wave
  const baseGridScale =
    config.iam_scenario === 'ssp1_19_remind'
      ? 0.65
      : config.iam_scenario === 'ssp5_85_fossil'
        ? 1.18
        : 0.92;

  const hasCustomFeed = Array.isArray(params.custom_hourly_co2) && params.custom_hourly_co2.length === 24;

  const rawHours = Array.from({ length: 24 }, (_, hour) => {
    // Midday solar trough (10:00-15:00), evening gas-peaker ramp (17:00-21:00), overnight wind dip (01:00-05:00)
    const solarDip = -165 * Math.exp(-Math.pow((hour - 12.5) / 2.8, 2));
    const eveningPeak = 195 * Math.exp(-Math.pow((hour - 19.2) / 2.3, 2));
    const morningRamp = 68 * Math.exp(-Math.pow((hour - 7.5) / 1.8, 2));
    const marginalCo2 = hasCustomFeed
      ? Math.max(10, params.custom_hourly_co2![hour])
      : Math.max(45, (310 + solarDip + eveningPeak + morningRamp) * baseGridScale);

    // Diurnal watershed thermal/evaporation stress peaks in late afternoon (14:00-18:00)
    const waterIdx = 0.72 + 0.58 * Math.exp(-Math.pow((hour - 15.5) / 3.6, 2));
    const spotPrice = Math.max(18, 42 + 0.16 * (marginalCo2 - 220) + 18 * Math.exp(-Math.pow((hour - 19) / 2.2, 2)));

    return {
      hour,
      marginal_grid_co2: Number(marginalCo2.toFixed(1)),
      water_scarcity_index: Number(waterIdx.toFixed(2)),
      spot_price_usd_mwh: Number(spotPrice.toFixed(1)),
    };
  });

  // Composite marginal damage signal for real-time dispatch optimization
  const maxCo2 = Math.max(...rawHours.map((h) => h.marginal_grid_co2));
  const maxWater = Math.max(...rawHours.map((h) => h.water_scarcity_index));

  const scores = rawHours.map((h) => {
    const normCo2 = h.marginal_grid_co2 / maxCo2;
    const normWater = h.water_scarcity_index / maxWater;
    return (1 - wWater) * normCo2 + wWater * normWater;
  });

  // Softmax inverse-damage allocation for the flexible portion of daily production
  const invWeights = scores.map((s) => Math.exp(-5.5 * s));
  const invWeightSum = invWeights.reduce((a, b) => a + b, 0) || 1;

  const flatShare = 100 / 24;
  const hours: HourlyDispatchPoint[] = rawHours.map((h, i) => {
    const optShare = (1 - flex) * flatShare + flex * (invWeights[i] / invWeightSum) * 100;
    return {
      ...h,
      static_load_share_pct: Number(flatShare.toFixed(2)),
      optimized_load_share_pct: Number(optShare.toFixed(2)),
    };
  });

  const staticCo2 = hours.reduce((a, h) => a + (h.static_load_share_pct / 100) * h.marginal_grid_co2, 0);
  const dispCo2 = hours.reduce((a, h) => a + (h.optimized_load_share_pct / 100) * h.marginal_grid_co2, 0);
  const staticWater = hours.reduce(
    (a, h) => a + (h.static_load_share_pct / 100) * h.water_scarcity_index,
    0
  );
  const dispWater = hours.reduce(
    (a, h) => a + (h.optimized_load_share_pct / 100) * h.water_scarcity_index,
    0
  );
  const staticCost = hours.reduce(
    (a, h) => a + (h.static_load_share_pct / 100) * h.spot_price_usd_mwh,
    0
  );
  const dispCost = hours.reduce(
    (a, h) => a + (h.optimized_load_share_pct / 100) * h.spot_price_usd_mwh,
    0
  );

  // Identify lowest-damage peak dispatch window
  let bestHour = 0;
  let bestLoad = -1;
  for (const h of hours) {
    if (h.optimized_load_share_pct > bestLoad) {
      bestLoad = h.optimized_load_share_pct;
      bestHour = h.hour;
    }
  }
  const winStart = String(Math.max(0, bestHour - 1)).padStart(2, '0');
  const winEnd = String(Math.min(23, bestHour + 2)).padStart(2, '0');

  return {
    hours,
    static_avg_grid_co2: Number(staticCo2.toFixed(1)),
    dispatched_avg_grid_co2: Number(dispCo2.toFixed(1)),
    operational_co2_reduction_pct: Number((((staticCo2 - dispCo2) / staticCo2) * 100).toFixed(1)),
    peak_water_avoidance_pct: Number((((staticWater - dispWater) / staticWater) * 100).toFixed(1)),
    energy_cost_savings_pct: Number((((staticCost - dispCost) / staticCost) * 100).toFixed(1)),
    optimal_window_label: `${winStart}:00–${winEnd}:00`,
  };
}
