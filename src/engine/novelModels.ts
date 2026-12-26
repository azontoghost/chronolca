import { RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES } from './caseStudies';
import { BackcastYearRecord } from './backcastEngine';

// =============================================================================
// 1. DYNAMIC SUPPLY-CHAIN BOTTLENECK CASCADE (DELAY-DIFFERENTIAL LEONTIEF)
// =============================================================================
export interface BottleneckCascadeParams {
  demand_growth_pct: number; // Annual transition demand growth (4..30%)
  max_ramp_rate_pct: number; // Clean-tech capacity max annual expansion (5..25%)
  lead_time_years: number; // Construction / permitting lag tau (1..7 yr)
}

export interface CascadeYearPoint {
  year: number;
  demand_index: number;
  clean_capacity_index: number;
  spillover_share_pct: number;
  transition_spike_co2: number;
}

export interface BottleneckCascadeResult {
  series: CascadeYearPoint[];
  peak_spillover_pct: number;
  peak_spillover_year: number;
  cumulative_transition_penalty: number;
  capacity_clearance_year: number | null;
}

export function solveBottleneckCascade(
  config: RunConfig,
  results: SimulationResults,
  params: BottleneckCascadeParams
): BottleneckCascadeResult {
  const cs = CASE_STUDIES[config.case_study_id];
  const fuQty = config.functional_unit.quantity;
  const dirtyFallback = cs.baseline_static_impact * fuQty * 1.12;
  const cleanUnit = results.summary.consequential_dynamic_total;

  const g = params.demand_growth_pct / 100;
  const rMax = params.max_ramp_rate_pct / 100;
  const tau = Math.max(1, Math.round(params.lead_time_years));

  const series: CascadeYearPoint[] = [];
  const demandQueue: number[] = [];
  let cleanCap = 100.0;
  let peakSpill = 0;
  let peakYear = 2025;
  let cumPenalty = 0;
  let clearanceYear: number | null = null;

  for (let i = 0; i <= 15; i++) {
    const year = 2025 + i;
    const demand = 100.0 * Math.pow(1 + g, i);
    demandQueue.push(demand);

    // Permitting/construction lag: capacity expansion responds to demand observed tau years ago
    const laggedTarget = i >= tau ? demandQueue[i - tau] : 100.0;
    const desiredAddition = Math.max(0, laggedTarget - cleanCap);
    const maxAllowedAddition = cleanCap * rMax;
    if (i > 0) {
      cleanCap += Math.min(desiredAddition, maxAllowedAddition);
    }

    const shortfall = Math.max(0, demand - cleanCap);
    const spilloverShare = demand > 0 ? (shortfall / demand) * 100 : 0;
    const realizedCo2 =
      (1 - spilloverShare / 100) * cleanUnit + (spilloverShare / 100) * dirtyFallback;
    const spikePenalty = Math.max(0, realizedCo2 - cleanUnit);

    if (spilloverShare > peakSpill) {
      peakSpill = spilloverShare;
      peakYear = year;
    }
    if (i > 2 && spilloverShare < 2.0 && clearanceYear === null) {
      clearanceYear = year;
    }
    cumPenalty += spikePenalty;

    series.push({
      year,
      demand_index: Number(demand.toFixed(1)),
      clean_capacity_index: Number(cleanCap.toFixed(1)),
      spillover_share_pct: Number(spilloverShare.toFixed(1)),
      transition_spike_co2: Number(realizedCo2.toFixed(2)),
    });
  }

  return {
    series,
    peak_spillover_pct: Number(peakSpill.toFixed(1)),
    peak_spillover_year: peakYear,
    cumulative_transition_penalty: Number(cumPenalty.toFixed(2)),
    capacity_clearance_year: clearanceYear,
  };
}

// =============================================================================
// 2. STOCHASTIC TIPPING-POINT & IRREVERSIBLE HYSTERESIS ECOLOGY MODEL
// =============================================================================
export interface HysteresisParams {
  shock_volatility: number; // 0.02..0.25
  restoration_effort: number; // 0..0.40 policy relief after crossing
}

export interface BasinHysteresisPoint {
  year: number;
  region_code: string;
  load_ratio: number;
  ecological_state: number; // 1.0 = healthy basin, 0.0 = collapsed state
  tipped: boolean;
}

export interface HysteresisResult {
  trajectories: BasinHysteresisPoint[];
  irreversible_collapse_prob_pct: number;
  hysteresis_recovery_gap: number;
  most_vulnerable_basin: string;
  tipped_basins_2050: number;
}

export function solveEcologicalHysteresis(
  config: RunConfig,
  _results: SimulationResults,
  params: HysteresisParams
): HysteresisResult {
  const cs = CASE_STUDIES[config.case_study_id];
  const stressMult = config.consequential.local_capacity_stress_multiplier;

  // Deterministic seeded PRNG
  let seed = (config.random_seed ^ 0x9e3779b9) >>> 0;
  const nextRand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const nextNormal = () => {
    const u1 = Math.max(1e-9, nextRand());
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * nextRand());
  };

  // Hysteresis fold bifurcation: forward tipping at L >= 1.0; recovery requires L <= 0.72
  const recoveryThreshold = 0.72;
  const recoveryGap = Number((1.0 - recoveryThreshold).toFixed(2));

  const trajectories: BasinHysteresisPoint[] = [];
  let tipped2050 = 0;
  let worstScore = -1;
  let worstBasin = cs.regions[0].region_name;

  // Monte Carlo collapse probability across 120 stochastic climate shock paths
  const nPaths = 120;
  let collapseEvents = 0;

  for (const reg of cs.regions) {
    let state = 1.0;
    let isTipped = false;
    for (let y = 2025; y <= 2050; y += 5) {
      const t = y - 2025;
      const relief = y >= 2035 ? 1 - params.restoration_effort : 1.0;
      const load =
        reg.baseline_load_ratio * Math.pow(1 + reg.annual_growth_rate, t) * stressMult * relief;

      if (!isTipped && load >= reg.threshold_ratio) {
        isTipped = true;
      } else if (isTipped && load <= recoveryThreshold) {
        isTipped = false;
      }

      // Double-well state relaxation
      const targetState = isTipped ? 0.12 : Math.max(0.45, 1.0 - 0.35 * Math.pow(load, 2));
      state = 0.65 * targetState + 0.35 * state;

      trajectories.push({
        year: y,
        region_code: reg.region_code,
        load_ratio: Number(load.toFixed(3)),
        ecological_state: Number(state.toFixed(3)),
        tipped: isTipped,
      });

      if (y === 2050) {
        if (isTipped) tipped2050++;
        if (load > worstScore) {
          worstScore = load;
          worstBasin = reg.region_name;
        }
      }
    }

    // Stochastic shock paths for this basin
    for (let p = 0; p < nPaths; p++) {
      let pathTipped = false;
      for (let t = 0; t <= 25; t += 5) {
        const relief = t >= 10 ? 1 - params.restoration_effort : 1.0;
        const shock = 1 + params.shock_volatility * nextNormal();
        const load =
          reg.baseline_load_ratio *
          Math.pow(1 + reg.annual_growth_rate, t) *
          stressMult *
          relief *
          shock;
        if (!pathTipped && load >= reg.threshold_ratio) pathTipped = true;
        else if (pathTipped && load <= recoveryThreshold) pathTipped = false;
      }
      if (pathTipped) collapseEvents++;
    }
  }

  const collapseProb = (collapseEvents / (nPaths * cs.regions.length)) * 100;

  return {
    trajectories,
    irreversible_collapse_prob_pct: Number(collapseProb.toFixed(1)),
    hysteresis_recovery_gap: recoveryGap,
    most_vulnerable_basin: worstBasin,
    tipped_basins_2050: tipped2050,
  };
}

// =============================================================================
// 3. ENDOGENOUS CBAM + SUBSIDY STRATEGIC CARBON-LEAKAGE GAME
// =============================================================================
export interface CbamPolicyParams {
  cbam_tariff_usd_t: number; // 0..180 $/t CO2
  domestic_subsidy_pct: number; // 0..50% IRA/NZIA capex credit
  incumbent_retaliation: number; // 0..1 fossil price-cut response
}

export interface TariffSweepPoint {
  tariff_usd_t: number;
  net_leakage_pct: number;
  domestic_clean_share_pct: number;
}

export interface CbamPolicyResult {
  net_global_leakage_pct: number;
  domestic_clean_share_pct: number;
  minimum_anti_leakage_tariff_usd_t: number;
  corridor_status: 'Anti-Leakage Corridor' | 'Partial Leakage' | 'Green Paradox Risk';
  tariff_sweep: TariffSweepPoint[];
}

export function solveCbamPolicyGame(
  config: RunConfig,
  _results: SimulationResults,
  params: CbamPolicyParams
): CbamPolicyResult {
  const rho = config.consequential.rho_rebound_override;
  const evalAt = (tariff: number) => {
    const tariffSignal = tariff / 120;
    const subsidySignal = params.domestic_subsidy_pct / 40;
    const retaliationDrag = params.incumbent_retaliation * (0.28 + 0.45 * rho);

    const cleanShare = Math.max(
      12,
      Math.min(
        96,
        34 + 38 * (1 - Math.exp(-1.15 * (tariffSignal + 0.7 * subsidySignal))) - 14 * retaliationDrag
      )
    );
    const rawLeakage =
      26 * retaliationDrag + 14 * rho - 22 * tariffSignal - 8 * subsidySignal;
    const netLeakage = Number(Math.max(-8, Math.min(45, rawLeakage)).toFixed(1));
    return { netLeakage, cleanShare: Number(cleanShare.toFixed(1)) };
  };

  const current = evalAt(params.cbam_tariff_usd_t);
  const tariffSweep: TariffSweepPoint[] = [];
  let minAntiLeakageTariff = 180;
  let foundCorridor = false;

  for (let t = 0; t <= 180; t += 20) {
    const pt = evalAt(t);
    tariffSweep.push({
      tariff_usd_t: t,
      net_leakage_pct: pt.netLeakage,
      domestic_clean_share_pct: pt.cleanShare,
    });
    if (!foundCorridor && pt.netLeakage <= 2.0) {
      minAntiLeakageTariff = t;
      foundCorridor = true;
    }
  }

  const corridorStatus: CbamPolicyResult['corridor_status'] =
    current.netLeakage <= 2.0
      ? 'Anti-Leakage Corridor'
      : current.netLeakage <= 12.0
        ? 'Partial Leakage'
        : 'Green Paradox Risk';

  return {
    net_global_leakage_pct: current.netLeakage,
    domestic_clean_share_pct: current.cleanShare,
    minimum_anti_leakage_tariff_usd_t: minAntiLeakageTariff,
    corridor_status: corridorStatus,
    tariff_sweep: tariffSweep,
  };
}

// =============================================================================
// 4. GENERALIZED SYNTHETIC CONTROL + CONFORMAL PREDICTION INTERVALS
// =============================================================================
export interface ConformalPoint {
  year: number;
  observed: number;
  synthetic_control: number;
  conformal_low: number;
  conformal_high: number;
  covered: boolean;
}

export interface SyntheticControlConformalResult {
  points: ConformalPoint[];
  empirical_coverage_pct: number;
  avg_interval_width: number;
  pre_treatment_rmspe: number;
  conformal_quantile_q: number;
}

export function solveSyntheticControlConformal(
  records: BackcastYearRecord[],
  alpha = 0.1
): SyntheticControlConformalResult {
  const n = Math.max(1, records.length);
  const splitIdx = Math.max(3, Math.floor(n * 0.45));

  // Synthetic control trajectory built from pre-treatment anchor + weighted dynamic trend
  const synthValues = records.map((r) =>
    Number(
      (
        r.static_lca +
        r.mrio_component +
        0.95 * r.dynamic_grid_learning_component +
        0.85 * r.causal_rebound_component +
        r.threshold_component
      ).toFixed(2)
    )
  );

  // Split-conformal nonconformity scores |y - y_hat| on calibration prefix
  const calResiduals = records
    .slice(0, splitIdx)
    .map((r, i) => Math.abs(r.observed - synthValues[i]))
    .sort((a, b) => a - b);

  const qIdx = Math.min(
    calResiduals.length - 1,
    Math.max(0, Math.ceil((1 - alpha) * (calResiduals.length + 1)) - 1)
  );
  const q = Math.max(1.5, calResiduals[qIdx] ?? 2.5);

  let preSq = 0;
  for (let i = 0; i < splitIdx; i++) {
    const e = records[i].observed - synthValues[i];
    preSq += e * e;
  }
  const preRmspe = Math.sqrt(preSq / Math.max(1, splitIdx));

  let coveredCount = 0;
  const points: ConformalPoint[] = records.map((r, i) => {
    const sc = synthValues[i];
    const lo = Number((sc - q).toFixed(2));
    const hi = Number((sc + q).toFixed(2));
    const covered = r.observed >= lo && r.observed <= hi;
    if (covered) coveredCount++;
    return {
      year: r.year,
      observed: Number(r.observed.toFixed(2)),
      synthetic_control: sc,
      conformal_low: lo,
      conformal_high: hi,
      covered,
    };
  });

  return {
    points,
    empirical_coverage_pct: Number(((coveredCount / n) * 100).toFixed(1)),
    avg_interval_width: Number((2 * q).toFixed(2)),
    pre_treatment_rmspe: Number(preRmspe.toFixed(2)),
    conformal_quantile_q: Number(q.toFixed(2)),
  };
}
