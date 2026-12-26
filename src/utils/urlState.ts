import {
  ActiveWorkspaceTab,
  CaseStudyId,
  EconometricModelId,
  IamScenarioId,
  ReboundMode,
  RunConfig,
  SharingPrincipleId,
} from '../types/lca';
import { createDefaultRunConfig } from '../engine/caseStudies';

export interface UrlNavState {
  activeTab: ActiveWorkspaceTab;
  simulationSubTab: 'prospective' | 'backcast';
  causalSubTab: 'econometrics' | 'uncertainty';
  embed: boolean;
}

const VALID_CASES = new Set<CaseStudyId>([
  'battery_recycling',
  'bio_pla_packaging',
  'h2_dri_steel',
  'ai_datacenter_compute',
]);
const VALID_TABS = new Set<ActiveWorkspaceTab>([
  'simulation',
  'frontier_lab',
  'hybrid_graph',
  'causal_risk',
  'pipeline',
]);
const VALID_IAMS = new Set<IamScenarioId>([
  'ssp1_19_remind',
  'ssp2_45_image',
  'ssp5_85_fossil',
  'multi_iam_ensemble',
  'static_2025_frozen',
]);
const VALID_SHARING = new Set<SharingPrincipleId>([
  'equal_per_capita',
  'economic_value_added',
  'grandfathering',
]);
const VALID_MODELS = new Set<EconometricModelId>([
  'iv_panel_rebound',
  'twfe_panel_baseline',
  'did_policy_shock',
  'local_proj_jorda',
  'custom_uploaded_iv',
]);
const VALID_REBOUND = new Set<ReboundMode>([
  'econometric_elasticity',
  'static_zero_rebound',
  'upper_ci_stress',
]);

export function encodeStateToSearchParams(
  config: RunConfig,
  nav: Omit<UrlNavState, 'embed'>,
  embed = false
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('case', config.case_study_id);
  params.set('tab', nav.activeTab);
  if (nav.activeTab === 'simulation') params.set('sub', nav.simulationSubTab);
  if (nav.activeTab === 'causal_risk') params.set('sub', nav.causalSubTab);
  params.set('iam', config.iam_scenario);
  params.set('share', config.sharing_principle);
  params.set('model', config.consequential.model_id);
  params.set('rebound', config.consequential.rebound_mode);
  params.set('draws', String(config.consequential.n_uncertainty_draws));
  params.set('eta', config.consequential.eta_supply_override.toFixed(2));
  params.set('rho', config.consequential.rho_rebound_override.toFixed(2));
  params.set('rec', config.consequential.circular_recovery_rate.toFixed(2));
  params.set('mrio', config.consequential.mrio_hybrid_share.toFixed(2));
  params.set('stress', config.consequential.local_capacity_stress_multiplier.toFixed(2));
  params.set('corr', config.correlated_mc_rho.toFixed(2));
  params.set('dedup', config.auto_deduplicate_mrio ? '1' : '0');
  if (embed) params.set('embed', 'true');
  return params;
}

export function decodeStateFromSearchParams(search: string): {
  config: RunConfig | null;
  nav: Partial<UrlNavState>;
} {
  const params = new URLSearchParams(search);
  const fig = params.get('figure');
  const figureMap: Record<string, { caseId: CaseStudyId; tab: ActiveWorkspaceTab; sub?: 'prospective' | 'backcast' | 'econometrics' | 'uncertainty' }> = {
    fig1: { caseId: 'battery_recycling', tab: 'simulation', sub: 'prospective' },
    fig2: { caseId: 'battery_recycling', tab: 'causal_risk', sub: 'uncertainty' },
    fig3: { caseId: 'h2_dri_steel', tab: 'frontier_lab' },
    fig4: { caseId: 'battery_recycling', tab: 'simulation', sub: 'backcast' },
    fig5: { caseId: 'ai_datacenter_compute', tab: 'simulation', sub: 'prospective' },
    fig6: { caseId: 'h2_dri_steel', tab: 'frontier_lab' },
  };
  if (fig && figureMap[fig]) {
    const mapped = figureMap[fig];
    return {
      config: createDefaultRunConfig(mapped.caseId),
      nav: {
        activeTab: mapped.tab,
        simulationSubTab: mapped.sub === 'backcast' ? 'backcast' : 'prospective',
        causalSubTab: mapped.sub === 'uncertainty' ? 'uncertainty' : 'econometrics',
        embed: params.get('embed') === 'true',
      },
    };
  }

  const rawCase = params.get('case') as CaseStudyId | null;
  const hasAny = Array.from(params.keys()).length > 0;
  if (!hasAny) return { config: null, nav: {} };

  const caseId: CaseStudyId = rawCase && VALID_CASES.has(rawCase) ? rawCase : 'battery_recycling';
  const base = createDefaultRunConfig(caseId);

  const rawIam = params.get('iam') as IamScenarioId | null;
  const rawShare = params.get('share') as SharingPrincipleId | null;
  const rawModel = params.get('model') as EconometricModelId | null;
  const rawRebound = params.get('rebound') as ReboundMode | null;

  const num = (key: string, fallback: number, min: number, max: number) => {
    const v = params.get(key);
    if (v === null) return fallback;
    const parsed = parseFloat(v);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
  };

  const config: RunConfig = {
    ...base,
    iam_scenario: rawIam && VALID_IAMS.has(rawIam) ? rawIam : base.iam_scenario,
    sharing_principle: rawShare && VALID_SHARING.has(rawShare) ? rawShare : base.sharing_principle,
    auto_deduplicate_mrio:
      params.get('dedup') === null ? base.auto_deduplicate_mrio : params.get('dedup') !== '0',
    correlated_mc_rho: num('corr', base.correlated_mc_rho, -0.85, 0.85),
    consequential: {
      ...base.consequential,
      model_id:
        rawModel && VALID_MODELS.has(rawModel) && rawModel !== 'custom_uploaded_iv'
          ? rawModel
          : base.consequential.model_id,
      rebound_mode:
        rawRebound && VALID_REBOUND.has(rawRebound)
          ? rawRebound
          : base.consequential.rebound_mode,
      n_uncertainty_draws: Math.round(num('draws', base.consequential.n_uncertainty_draws, 200, 10000)),
      eta_supply_override: num('eta', base.consequential.eta_supply_override, 0.05, 1.5),
      rho_rebound_override: num('rho', base.consequential.rho_rebound_override, 0, 0.85),
      circular_recovery_rate: num('rec', base.consequential.circular_recovery_rate, 0.05, 0.99),
      mrio_hybrid_share: num('mrio', base.consequential.mrio_hybrid_share, 0.05, 0.6),
      local_capacity_stress_multiplier: num(
        'stress',
        base.consequential.local_capacity_stress_multiplier,
        0.5,
        2.5
      ),
    },
  };

  const nav: Partial<UrlNavState> = {};
  const rawTab = params.get('tab') as ActiveWorkspaceTab | null;
  if (rawTab && VALID_TABS.has(rawTab)) nav.activeTab = rawTab;
  const sub = params.get('sub');
  if (sub === 'prospective' || sub === 'backcast') nav.simulationSubTab = sub;
  if (sub === 'econometrics' || sub === 'uncertainty') nav.causalSubTab = sub;
  if (params.get('embed') === 'true') nav.embed = true;

  return { config, nav };
}

export function buildShareableUrl(
  config: RunConfig,
  nav: Omit<UrlNavState, 'embed'>,
  embed = false
): string {
  const params = encodeStateToSearchParams(config, nav, embed);
  const origin = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
  return `${origin}?${params.toString()}`;
}

export function buildEmbedIframeCode(
  config: RunConfig,
  nav: Omit<UrlNavState, 'embed'>
): string {
  const url = buildShareableUrl(config, nav, true);
  return `<iframe src="${url}" width="100%" height="760" style="border:1px solid #d6d3cb;border-radius:8px;" title="ChronoLCA Interactive Workbench" loading="lazy"></iframe>`;
}
