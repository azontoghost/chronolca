import { describe, expect, it } from 'vitest';
import { createDefaultRunConfig } from '../caseStudies';
import { runCCSTDLCA } from '../lcaEngine';
import { solveExergyFloor } from '../frontierEngine';
import {
  estimatePanelIv2SLS,
  generateSamplePanelCsv,
  parsePanelCsv,
} from '../econometricsSolver';
import { BACKCAST_EXPERIMENTS, evaluateBackcast } from '../backcastEngine';
import { decodeStateFromSearchParams, encodeStateToSearchParams } from '../../utils/urlState';
import { solveOperationalDispatch } from '../frontierEngine';
import { GRID_TELEMETRY_PRESETS, parseHourlyGridCsv } from '../gridTelemetryConnector';
import { parseUploadedLciProcesses } from '../interopExporters';
import {
  solveBottleneckCascade,
  solveCbamPolicyGame,
  solveEcologicalHysteresis,
  solveSyntheticControlConformal,
} from '../novelModels';

describe('ChronoLCA Scientific & Engineering Invariants', () => {
  it('enforces deterministic reproducibility and MRIO de-duplication invariants', () => {
    const cfg = createDefaultRunConfig('battery_recycling');
    const r1 = runCCSTDLCA(cfg);
    const r2 = runCCSTDLCA(cfg);
    expect(r1.summary.consequential_dynamic_total).toBe(r2.summary.consequential_dynamic_total);
    expect(r1.hybrid_audit.all_mass_balanced).toBe(true);
    expect(r1.hybrid_audit.double_counted_co2e).toBeGreaterThan(0);
    expect(r1.hybrid_audit.net_mrio_added_co2e).toBeLessThan(r1.hybrid_audit.raw_mrio_total_co2e);
  });

  it('computes multi-IAM ensemble and valid total-effect Sobol indices', () => {
    const cfg = {
      ...createDefaultRunConfig('h2_dri_steel'),
      iam_scenario: 'multi_iam_ensemble' as const,
      consequential: {
        ...createDefaultRunConfig('h2_dri_steel').consequential,
        n_uncertainty_draws: 400,
      },
    };
    const res = runCCSTDLCA(cfg);
    expect(res.summary.consequential_ci_low).toBeLessThanOrEqual(res.summary.consequential_ci_high);
    for (const sb of res.sobol) {
      expect(sb.total_effect_sti).toBeGreaterThanOrEqual(sb.first_order_si);
      expect(sb.interaction_share).toBeGreaterThanOrEqual(0);
    }
  });

  it('enforces Second-Law thermodynamic exergy feasibility across unit processes', () => {
    const cfg = createDefaultRunConfig('battery_recycling');
    const res = runCCSTDLCA(cfg);
    const exergy = solveExergyFloor(cfg, res);
    expect(exergy.total_actual_exergy_mj).toBeGreaterThanOrEqual(exergy.total_gibbs_floor_mj);
    for (const proc of exergy.processes) {
      expect(proc.actual_exergy_mj).toBeGreaterThanOrEqual(proc.gibbs_floor_mj);
    }
  });

  it('recovers causal elasticities, Hansen J, and Anderson-Rubin CIs via Two-Way FE IV-2SLS', () => {
    const csv = generateSamplePanelCsv(20261129);
    const rows = parsePanelCsv(csv);
    const est = estimatePanelIv2SLS(rows, 'sample.csv', { twoWayFe: true });
    expect(est.two_way_fe).toBe(true);
    expect(est.n_instruments).toBe(2);
    expect(est.first_stage_f).toBeGreaterThan(16.38);
    expect(est.eta_supply).toBeGreaterThan(0.4);
    expect(est.eta_supply).toBeLessThan(0.95);
    expect(est.rho_rebound).toBeGreaterThan(0.05);
    expect(est.rho_rebound).toBeLessThan(0.5);
    expect(est.hansen_j_pvalue).not.toBeNull();
    expect(est.ar_ci_eta).toBeDefined();
    expect(est.ar_ci_eta![0]).toBeLessThanOrEqual(est.eta_supply);
    expect(est.ar_ci_eta![1]).toBeGreaterThanOrEqual(est.eta_supply);
  });

  it('evaluates historical backcasts in both audited and live forward-engine modes', () => {
    const exp = BACKCAST_EXPERIMENTS.nmc_battery_2015_2024;
    const toggles = {
      enableMrioHybrid: true,
      enableCausalRebound: true,
      enableDynamicGridLearning: true,
      enableLocalThresholds: true,
    };
    const audited = evaluateBackcast(exp.records, toggles, 'audited_decomposition', exp.id);
    const forward = evaluateBackcast(exp.records, toggles, 'forward_engine', exp.id);
    expect(audited.rmse_reduction_pct).toBeGreaterThan(50);
    expect(forward.mode).toBe('forward_engine');
    expect(forward.rocv_rmse).toBeGreaterThan(0);
    expect(forward.rocv_rmse).toBeLessThan(audited.static_rmse);
  });

  it('round-trips URL shareable state encoding and decoding', () => {
    const cfg = createDefaultRunConfig('bio_pla_packaging');
    const params = encodeStateToSearchParams(
      cfg,
      {
        activeTab: 'frontier_lab',
        simulationSubTab: 'prospective',
        causalSubTab: 'econometrics',
      },
      true
    );
    const decoded = decodeStateFromSearchParams(`?${params.toString()}`);
    expect(decoded.config?.case_study_id).toBe('bio_pla_packaging');
    expect(decoded.nav.activeTab).toBe('frontier_lab');
    expect(decoded.nav.embed).toBe(true);
  });

  it('evaluates AI data-center compute case study and external grid telemetry feeds', () => {
    const cfg = createDefaultRunConfig('ai_datacenter_compute');
    const res = runCCSTDLCA(cfg);
    expect(res.hybrid_audit.all_mass_balanced).toBe(true);
    expect(res.summary.consequential_dynamic_total).toBeGreaterThan(0);

    const caiso = GRID_TELEMETRY_PRESETS[0];
    const csv = caiso.hourly_co2_g_kwh.map((v, h) => `${h},${v}`).join('\n');
    const parsed = parseHourlyGridCsv(csv);
    expect(parsed).toHaveLength(24);

    const disp = solveOperationalDispatch(cfg, {
      load_flexibility_pct: 45,
      water_weight: 0.25,
      custom_hourly_co2: parsed,
    });
    expect(disp.operational_co2_reduction_pct).toBeGreaterThan(0);
  });

  it('parses tab-separated (TSV) foreground LCI process uploads', () => {
    const tsv = [
      'id\tname\tstage\tregion_code\tmass_in_kg\tmass_out_kg\twaste_loss_kg\tenergy_mj\tdirect_co2e\tmrio_sector_code\tmrio_sector_name\traw_mrio_co2e\toverlap_co2e',
      'p1\tElectrolyzer Stack\tcore\tDEU\t10\t9.5\t0.5\t42\t14.2\tEXIO_E40\tGrid\t5.0\t1.5',
    ].join('\n');
    const procs = parseUploadedLciProcesses(tsv, 'lci_upload.tsv');
    expect(procs).toHaveLength(1);
    expect(procs[0].name).toBe('Electrolyzer Stack');
    expect(procs[0].region_code).toBe('DEU');
  });

  it('solves all 4 novel mathematical models and ?figure= journal companion routing', () => {
    const cfg = createDefaultRunConfig('battery_recycling');
    const res = runCCSTDLCA(cfg);

    const cascade = solveBottleneckCascade(cfg, res, {
      demand_growth_pct: 16,
      max_ramp_rate_pct: 11,
      lead_time_years: 4,
    });
    expect(cascade.peak_spillover_pct).toBeGreaterThan(0);
    expect(cascade.cumulative_transition_penalty).toBeGreaterThan(0);

    const hyst = solveEcologicalHysteresis(cfg, res, {
      shock_volatility: 0.12,
      restoration_effort: 0.18,
    });
    expect(hyst.hysteresis_recovery_gap).toBe(0.28);
    expect(hyst.irreversible_collapse_prob_pct).toBeGreaterThanOrEqual(0);

    const cbam = solveCbamPolicyGame(cfg, res, {
      cbam_tariff_usd_t: 85,
      domestic_subsidy_pct: 25,
      incumbent_retaliation: 0.55,
    });
    expect(cbam.minimum_anti_leakage_tariff_usd_t).toBeLessThanOrEqual(180);

    const conf = solveSyntheticControlConformal(BACKCAST_EXPERIMENTS.nmc_battery_2015_2024.records, 0.1);
    expect(conf.empirical_coverage_pct).toBeGreaterThanOrEqual(70);

    const fig5 = decodeStateFromSearchParams('?figure=fig5');
    expect(fig5.config?.case_study_id).toBe('ai_datacenter_compute');
    expect(fig5.nav.activeTab).toBe('simulation');
  });
});
