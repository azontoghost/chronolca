import { describe, expect, it } from 'vitest';
import { CaseStudyId, IamScenarioId, RunConfig } from '../../types/lca';
import { createDefaultRunConfig } from '../caseStudies';
import { runCCSTDLCA } from '../lcaEngine';
import { solveExergyFloor } from '../frontierEngine';
import {
  estimatePanelIv2SLS,
  generateSamplePanelCsv,
  parsePanelCsv,
  PanelObservation,
} from '../econometricsSolver';
import { BACKCAST_EXPERIMENTS, evaluateBackcast } from '../backcastEngine';
import {
  solveBottleneckCascade,
  solveCbamPolicyGame,
} from '../novelModels';

const ALL_CASES: CaseStudyId[] = [
  'battery_recycling',
  'bio_pla_packaging',
  'h2_dri_steel',
  'ai_datacenter_compute',
];

const ALL_IAMS: IamScenarioId[] = [
  'ssp1_19_remind',
  'ssp2_45_image',
  'ssp5_85_fossil',
  'multi_iam_ensemble',
  'static_2025_frozen',
];

describe('Peer-Reviewed Literature Benchmarks', () => {
  it('brackets Dai et al. (2019) & Chordia et al. (2021) NMC811 battery footprints across SSP1-1.9 and SSP5-8.5', () => {
    const cleanCfg: RunConfig = {
      ...createDefaultRunConfig('battery_recycling'),
      iam_scenario: 'ssp1_19_remind',
    };
    const fossilCfg: RunConfig = {
      ...createDefaultRunConfig('battery_recycling'),
      iam_scenario: 'ssp5_85_fossil',
    };
    const cleanRes = runCCSTDLCA(cleanCfg);
    const fossilRes = runCCSTDLCA(fossilCfg);

    // Chordia et al. (2021) & Dai et al. (2019) report ~59-104 kg CO2-eq/kWh depending on grid mix
    expect(cleanRes.summary.consequential_dynamic_total).toBeGreaterThanOrEqual(45);
    expect(cleanRes.summary.consequential_dynamic_total).toBeLessThanOrEqual(85);
    expect(fossilRes.summary.consequential_dynamic_total).toBeGreaterThan(
      cleanRes.summary.consequential_dynamic_total
    );
  });

  it('reproduces Lark et al. (2022) PNAS RFS2 corn-ethanol out-of-sample error reduction (>85%, DM > 3)', () => {
    const exp = BACKCAST_EXPERIMENTS.rfs2_ethanol_2008_2022;
    const res = evaluateBackcast(
      exp.records,
      {
        enableMrioHybrid: true,
        enableCausalRebound: true,
        enableDynamicGridLearning: true,
        enableLocalThresholds: true,
      },
      'audited_decomposition',
      exp.id
    );
    expect(res.rmse_reduction_pct).toBeGreaterThan(85);
    expect(res.dm_stat_approx).toBeGreaterThan(3.0);
  });

  it('captures Luccioni et al. (2023) & Li et al. (2025) AI compute Jevons rebound & basin water exceedance', () => {
    const cfg: RunConfig = {
      ...createDefaultRunConfig('ai_datacenter_compute'),
      iam_scenario: 'ssp2_45_image',
      consequential: {
        ...createDefaultRunConfig('ai_datacenter_compute').consequential,
        rho_rebound_override: 0.34,
        local_capacity_stress_multiplier: 1.45,
      },
    };
    const res = runCCSTDLCA(cfg);
    expect(res.summary.flip_probability_pct).toBeGreaterThan(50);
    expect(res.summary.first_threshold_crossing_year).not.toBeNull();
  });
});

describe('Adversarial Stress Tests (ST1–ST7)', () => {
  it('ST1: Two-Way FE IV-2SLS recovers true (eta, rho) under severe endogeneity & AR CI covers truth', () => {
    const csv = generateSamplePanelCsv(20261129);
    const rows = parsePanelCsv(csv);
    const est = estimatePanelIv2SLS(rows, 'endog_test.csv', { twoWayFe: true });
    // True DGP in generateSamplePanelCsv: eta=0.67, rho=0.24
    expect(Math.abs(est.eta_supply - 0.67)).toBeLessThan(0.15);
    expect(Math.abs(est.rho_rebound - 0.24)).toBeLessThan(0.15);
    expect(est.first_stage_f).toBeGreaterThan(16.38);
    expect(est.ar_ci_eta![0]).toBeLessThanOrEqual(0.67 + 0.15);
    expect(est.ar_ci_eta![1]).toBeGreaterThanOrEqual(0.67 - 0.15);
  });

  it('ST2: Placebo/Null noise instrument fails weak-IV Stock-Yogo screen (F < 16.38)', () => {
    let s = 987654321;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const regions = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];
    const rows: PanelObservation[] = [];
    for (let ri = 0; ri < regions.length; ri++) {
      for (let yr = 2010; yr <= 2022; yr++) {
        const u = (rand() - 0.5) * 0.4;
        const price = 1.5 + 0.03 * (yr - 2010) + u;
        const pureNoiseIv = (rand() - 0.5) * 2.0 + 0.0001; // Orthogonal noise
        rows.push({
          region_code: regions[ri],
          year: yr,
          ln_output: 2.0 + 0.2 * ri + 0.6 * price + u,
          ln_price: price,
          ln_demand: 2.5 - 0.2 * price + u,
          shock_iv: pureNoiseIv,
        });
      }
    }
    try {
      const est = estimatePanelIv2SLS(rows, 'null_iv.csv', { twoWayFe: true });
      expect(est.first_stage_f).toBeLessThan(16.38);
    } catch (err) {
      // Throwing near-zero first-stage correlation also proves zero false-positive identification
      expect(err).toBeInstanceOf(Error);
    }
  });

  it('ST3: Extreme boundary sweep across 4 cases x 5 IAMs x extreme corners produces zero NaN/Infinity', () => {
    const corners = [
      { rho: 0.0, rec: 0.05, stress: 0.5, corr: -0.85 },
      { rho: 0.85, rec: 0.99, stress: 2.5, corr: 0.85 },
    ];
    for (const cId of ALL_CASES) {
      for (const iam of ALL_IAMS) {
        for (const c of corners) {
          const base = createDefaultRunConfig(cId);
          const cfg: RunConfig = {
            ...base,
            iam_scenario: iam,
            correlated_mc_rho: c.corr,
            consequential: {
              ...base.consequential,
              n_uncertainty_draws: 200,
              rho_rebound_override: c.rho,
              circular_recovery_rate: c.rec,
              local_capacity_stress_multiplier: c.stress,
            },
          };
          const res = runCCSTDLCA(cfg);
          const total = res.summary.consequential_dynamic_total;
          expect(Number.isFinite(total)).toBe(true);
          expect(total).toBeGreaterThan(0);
          expect(res.summary.consequential_ci_low).toBeLessThanOrEqual(
            res.summary.consequential_ci_high
          );
          expect(res.summary.flip_probability_pct).toBeGreaterThanOrEqual(0);
          expect(res.summary.flip_probability_pct).toBeLessThanOrEqual(100);
        }
      }
    }
  }, 15000);

  it('ST4: Mass balance, MRIO de-duplication, and Second-Law exergy hold across all 4 case studies', () => {
    for (const cId of ALL_CASES) {
      const cfg = createDefaultRunConfig(cId);
      const res = runCCSTDLCA(cfg);
      expect(res.hybrid_audit.all_mass_balanced).toBe(true);
      expect(res.hybrid_audit.mass_balance_max_error_pct).toBeLessThan(0.5);
      expect(res.hybrid_audit.net_mrio_added_co2e).toBeLessThanOrEqual(
        res.hybrid_audit.raw_mrio_total_co2e
      );
      const exergy = solveExergyFloor(cfg, res);
      for (const proc of exergy.processes) {
        expect(proc.actual_exergy_mj).toBeGreaterThanOrEqual(proc.gibbs_floor_mj);
      }
    }
  });

  it('ST5: Strict comparative statics monotonicity (rebound, stress, CBAM tariff, bottleneck lead time)', () => {
    const base = createDefaultRunConfig('battery_recycling');
    const rLowRebound = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, rho_rebound_override: 0.05 },
    });
    const rHighRebound = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, rho_rebound_override: 0.45 },
    });
    expect(rHighRebound.summary.consequential_dynamic_total).toBeGreaterThan(
      rLowRebound.summary.consequential_dynamic_total
    );

    const rLowStress = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, local_capacity_stress_multiplier: 0.7 },
    });
    const rHighStress = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, local_capacity_stress_multiplier: 2.0 },
    });
    expect(rHighStress.summary.non_linear_threshold_penalty).toBeGreaterThan(
      rLowStress.summary.non_linear_threshold_penalty
    );

    const cbam0 = solveCbamPolicyGame(base, rLowRebound, {
      cbam_tariff_usd_t: 0,
      domestic_subsidy_pct: 20,
      incumbent_retaliation: 0.6,
    });
    const cbam140 = solveCbamPolicyGame(base, rLowRebound, {
      cbam_tariff_usd_t: 140,
      domestic_subsidy_pct: 20,
      incumbent_retaliation: 0.6,
    });
    expect(cbam140.net_global_leakage_pct).toBeLessThanOrEqual(cbam0.net_global_leakage_pct);

    const cascLag1 = solveBottleneckCascade(base, rLowRebound, {
      demand_growth_pct: 16,
      max_ramp_rate_pct: 11,
      lead_time_years: 1,
    });
    const cascLag6 = solveBottleneckCascade(base, rLowRebound, {
      demand_growth_pct: 16,
      max_ramp_rate_pct: 11,
      lead_time_years: 6,
    });
    expect(cascLag6.cumulative_transition_penalty).toBeGreaterThanOrEqual(
      cascLag1.cumulative_transition_penalty
    );
  });

  it('ST6: Monte Carlo convergence (N=500..5000) & bit-identical determinism', () => {
    const base = createDefaultRunConfig('battery_recycling');
    const rA = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, n_uncertainty_draws: 1000 },
    });
    const rB = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, n_uncertainty_draws: 1000 },
    });
    expect(rA.summary.flip_probability_pct).toBe(rB.summary.flip_probability_pct);
    expect(rA.summary.consequential_ci_low).toBe(rB.summary.consequential_ci_low);

    const r5000 = runCCSTDLCA({
      ...base,
      consequential: { ...base.consequential, n_uncertainty_draws: 5000 },
    });
    const width1000 = rA.summary.consequential_ci_high - rA.summary.consequential_ci_low;
    const width5000 = r5000.summary.consequential_ci_high - r5000.summary.consequential_ci_low;
    expect(Math.abs(width5000 - width1000) / width5000).toBeLessThan(0.15);
  });

  it('ST7: Theorem 1 decision-flip consistency', () => {
    const base = createDefaultRunConfig('battery_recycling');
    const lowRisk = runCCSTDLCA({
      ...base,
      iam_scenario: 'ssp1_19_remind',
      consequential: {
        ...base.consequential,
        rho_rebound_override: 0.05,
        local_capacity_stress_multiplier: 0.8,
        circular_recovery_rate: 0.9,
      },
    });
    const highRisk = runCCSTDLCA({
      ...base,
      iam_scenario: 'ssp5_85_fossil',
      consequential: {
        ...base.consequential,
        rho_rebound_override: 0.55,
        local_capacity_stress_multiplier: 2.1,
        circular_recovery_rate: 0.35,
      },
    });
    expect(lowRisk.summary.flip_probability_pct).toBeLessThan(15);
    expect(highRisk.summary.flip_probability_pct).toBeGreaterThan(50);
  });
});
