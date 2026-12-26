import { ForegroundProcessNode, RunConfig, SimulationResults } from '../types/lca';
import { CASE_STUDIES, IAM_SCENARIOS } from './caseStudies';

/**
 * Generates an audit-ready ISO 14040/14044 & EU PEF/CBAM Compliance Dossier (Markdown).
 */
export function generateIsoComplianceDossier(
  config: RunConfig,
  results: SimulationResults
): string {
  const cs = CASE_STUDIES[config.case_study_id];
  const iam = IAM_SCENARIOS[config.iam_scenario];
  const { summary, hybrid_audit, planetary_boundaries, evpi_priorities, validation_checks } = results;

  const pbTable = planetary_boundaries
    .map(
      (pb) =>
        `| ${pb.boundary} | ${pb.allocated_sos.toFixed(2)} ${pb.unit} | ${pb.consequential_pressure.toFixed(2)} | ${pb.sosos_pct.toFixed(1)}% | ${pb.status} |`
    )
    .join('\n');

  const evpiTable = evpi_priorities
    .map(
      (e) =>
        `| #${e.rank} | ${e.parameter} | ${e.uncertainty_type} | -${e.flip_risk_reduction_pct.toFixed(1)} pp | ${e.evpi_regret_saved.toFixed(3)} ${cs.impact_unit} | ${e.recommended_action} |`
    )
    .join('\n');

  const checksTable = validation_checks
    .map((c) => `| ${c.passed ? 'PASS' : 'FAIL'} | ${c.name} | ${c.contract} | ${c.detail} |`)
    .join('\n');

  return `# ISO 14040/14044 & EU PEF / CBAM Compliance Audit Dossier
**Run Identifier:** \`${config.run_id}\`  
**Generated Timestamp:** ${new Date().toISOString()}  
**Deterministic Random Seed:** \`${config.random_seed}\`  

---

## 1. Goal, Scope & Functional Unit (ISO 14044 §4.2)
- **Product System:** ${cs.title}
- **Functional Unit:** ${config.functional_unit.quantity} × ${config.functional_unit.unit_label} (\`${config.functional_unit.name}\`)
- **System Boundary:** Hybrid Cradle-to-Grave Foreground Process Matrix coupled with EXIOBASE MRIO Upstream Tiers (De-duplication: **${config.auto_deduplicate_mrio ? 'Enabled' : 'Disabled'}**)
- **Inventory Time Horizon:** ${config.time_horizon.start_year}–${config.time_horizon.end_year} (Dynamic Impact Convolution through ${config.time_horizon.impact_end_year})
- **Prospective Background Pathway:** ${iam.label} (${iam.model_family}; Grid ${iam.grid_co2_2025} → ${iam.grid_co2_2050} g CO2/kWh)

---

## 2. Econometric Causal Identification (Consequential LCI)
- **Active Estimator:** ${results.active_spec.title} (\`${results.active_spec.model_id}\`)
- **Instruments:** ${results.active_spec.instrument_description}
- **Sample Size:** ${results.active_spec.observations.toLocaleString()} observations across ${results.active_spec.clusters} clusters
- **First-Stage Kleibergen-Paap F:** ${results.active_spec.first_stage_f ?? 'N/A (OLS)'}
- **Identified Elasticities:**
  - Marginal Supply Elasticity (η_supply): **${config.consequential.eta_supply_override.toFixed(3)}** (SE: ${results.active_spec.eta_supply_se.toFixed(4)})
  - Market Rebound Elasticity (ρ_rebound): **${config.consequential.rho_rebound_override.toFixed(3)}** (SE: ${results.active_spec.rho_rebound_se.toFixed(4)})
  - Circular Recovery Rate (α): **${(config.consequential.circular_recovery_rate * 100).toFixed(1)}%**
  - Cholesky Parameter Correlation: **${config.correlated_mc_rho.toFixed(2)}**

---

## 3. Life Cycle Impact Assessment & Hybrid MRIO De-Duplication
- **Static Attributional Baseline (A-LCA):** ${summary.static_attributional_total.toFixed(2)} ${cs.impact_unit}
- **Causal Consequential Dynamic Net (CC-STD-LCA):** **${summary.consequential_dynamic_total.toFixed(2)} ${cs.impact_unit}** (95% CI: [${summary.consequential_ci_low.toFixed(2)}, ${summary.consequential_ci_high.toFixed(2)}])
- **Net Change vs. Static Baseline:** ${summary.net_delta_pct > 0 ? '+' : ''}${summary.net_delta_pct.toFixed(1)}%
- **GWP* Warming-Equivalent (2125):** ${summary.gwp_star_final.toFixed(2)} ${cs.impact_unit}
- **Prospective IAM Background Decarbonization Credit:** -${summary.iam_prospective_savings.toFixed(2)} ${cs.impact_unit}
- **Upstream Truncation Error Recovered via Hybrid MRIO:** ${hybrid_audit.truncation_error_recovered_pct.toFixed(1)}%
- **Double-Counted Upstream Flows Stripped:** ${hybrid_audit.double_counted_co2e.toFixed(2)} ${cs.impact_unit}
- **Maximum Elemental Mass-Balance Residual:** ${hybrid_audit.mass_balance_max_error_pct.toFixed(3)}% (${hybrid_audit.all_mass_balanced ? 'CLOSED' : 'EXCEEDS TOLERANCE'})

---

## 4. Absolute Environmental Sustainability (AESA Planetary Boundaries)
Sharing Principle: **${config.sharing_principle.replace(/_/g, ' ')}**

| Planetary Boundary | Allocated Safe Operating Space | Consequential Pressure | Share of SoS (%) | Status |
|---|---:|---:|---:|---|
${pbTable}

---

## 5. Decision-Flip Uncertainty & Value of Information (EVPI) Priorities
- **Pairwise Decision Flip Probability P(Intervention > Baseline):** **${summary.flip_probability_pct.toFixed(1)}%**
- **Epistemic vs. Aleatory Split:** ${summary.epistemic_variance_share_pct.toFixed(1)}% Epistemic / ${summary.aleatory_variance_share_pct.toFixed(1)}% Aleatory
- **Total Expected Regret (EVPI):** ${summary.total_evpi_regret.toFixed(3)} ${cs.impact_unit}

| Priority | Parameter | Type | Flip-Risk Reduction | EVPI Regret Saved | Recommended Research Action |
|---|---|---|---:|---:|---|
${evpiTable}

---

## 6. Automated Verification & Reproducibility Checks (\`pytest\`)
| Status | Invariant | Contract Scope | Diagnostic Detail |
|---|---|---|---|
${checksTable}
`;
}

/**
 * Generates an EcoSpold2 XML (.spold) dataset compatible with SimaPro, openLCA, and ecoinvent tooling.
 */
export function generateEcoSpold2Xml(
  config: RunConfig,
  results: SimulationResults
): string {
  const cs = CASE_STUDIES[config.case_study_id];
  const processes = results.hybrid_audit.processes;
  const exchangesXml = processes
    .map(
      (p, idx) => `      <intermediateExchange id="${p.id}" unitName="kg" amount="${p.mass_in_kg.toFixed(4)}">
        <name xml:lang="en">${p.name}</name>
        <property name="energy_mj" amount="${p.energy_mj.toFixed(3)}" unitName="MJ" />
        <property name="mrio_sector_code" amount="1" unitName="${p.mrio_sector_code}" />
        <inputGroup>${idx + 1}</inputGroup>
      </intermediateExchange>
      <elementaryExchange id="ghg_${p.id}" unitName="kg CO2-eq" amount="${p.direct_co2e.toFixed(4)}">
        <name xml:lang="en">Carbon dioxide, fossil (Dynamic CC-STD-LCA)</name>
        <compartment><compartment xml:lang="en">air</compartment><subcompartment xml:lang="en">urban air close to ground</subcompartment></compartment>
        <outputGroup>4</outputGroup>
      </elementaryExchange>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ecoSpold xmlns="http://www.EcoInvent.org/EcoSpold02">
  <childActivityDataset>
    <activityDescription>
      <activity id="${config.run_id}" activityNameId="${cs.id}" specialActivityType="0">
        <activityName xml:lang="en">${cs.title} (CC-STD-LCA Consequential)</activityName>
        <generalComment>
          <text xml:lang="en" index="1">Exported from ChronoLCA. IAM Scenario: ${config.iam_scenario}. Estimator: ${results.active_spec.model_id}. Net CC-STD-LCA: ${results.summary.consequential_dynamic_total.toFixed(2)} ${cs.impact_unit}.</text>
        </generalComment>
      </activity>
      <geography geographyId="GLO">
        <shortname xml:lang="en">GLO</shortname>
      </geography>
      <timePeriod startDate="${config.time_horizon.start_year}-01-01" endDate="${config.time_horizon.end_year}-12-31" isDataValidForEntirePeriod="true" />
    </activityDescription>
    <flowData>
      <intermediateExchange id="fu_${cs.id}" unitName="${config.functional_unit.unit_label}" amount="${config.functional_unit.quantity.toFixed(4)}">
        <name xml:lang="en">${config.functional_unit.name}</name>
        <outputGroup>0</outputGroup>
      </intermediateExchange>
${exchangesXml}
    </flowData>
  </childActivityDataset>
</ecoSpold>
`;
}

/**
 * Generates a Brightway2 / openLCA JSON-LD (.jsonld) product system package.
 */
export function generateBrightwayJsonLd(
  config: RunConfig,
  results: SimulationResults
): string {
  const cs = CASE_STUDIES[config.case_study_id];
  const payload = {
    '@context': 'https://greendelta.github.io/olca-schema/context.jsonld',
    '@type': 'ProductSystem',
    '@id': `urn:chronolca:${config.run_id}`,
    name: cs.title,
    version: '1.0.0',
    functionalUnit: config.functional_unit,
    iamScenario: config.iam_scenario,
    econometricSpecification: {
      model_id: results.active_spec.model_id,
      eta_supply: config.consequential.eta_supply_override,
      rho_rebound: config.consequential.rho_rebound_override,
      first_stage_f: results.active_spec.first_stage_f,
      correlated_mc_rho: config.correlated_mc_rho,
    },
    autoDeduplicateMrio: config.auto_deduplicate_mrio,
    processes: results.hybrid_audit.processes,
    summaryMetrics: {
      static_attributional_total: results.summary.static_attributional_total,
      consequential_dynamic_total: results.summary.consequential_dynamic_total,
      flip_probability_pct: results.summary.flip_probability_pct,
      truncation_error_recovered_pct: results.hybrid_audit.truncation_error_recovered_pct,
    },
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses an uploaded Brightway/ChronoLCA JSON-LD or Foreground Process CSV into ForegroundProcessNode[].
 */
export function parseUploadedLciProcesses(content: string, fileName: string): ForegroundProcessNode[] {
  const trimmed = content.trim();
  if (fileName.toLowerCase().endsWith('.json') || fileName.toLowerCase().endsWith('.jsonld') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : parsed.processes;
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('JSON-LD file must contain a non-empty "processes" array.');
    }
    return list.map((p: Partial<ForegroundProcessNode>, i: number) => ({
      id: p.id || `proc_${i + 1}`,
      name: p.name || `Imported Process ${i + 1}`,
      stage: p.stage === 'upstream' || p.stage === 'eol' ? p.stage : 'core',
      region_code: p.region_code || 'GLO',
      mass_in_kg: Math.max(0.01, Number(p.mass_in_kg ?? 10)),
      mass_out_kg: Math.max(0, Number(p.mass_out_kg ?? 9.2)),
      waste_loss_kg: Math.max(0, Number(p.waste_loss_kg ?? 0.8)),
      energy_mj: Math.max(0, Number(p.energy_mj ?? 24)),
      direct_co2e: Math.max(0, Number(p.direct_co2e ?? 8.5)),
      mrio_sector_code: p.mrio_sector_code || 'EXIO_C24',
      mrio_sector_name: p.mrio_sector_name || 'Basic Chemicals & Materials',
      raw_mrio_co2e: Math.max(0, Number(p.raw_mrio_co2e ?? 4.2)),
      overlap_co2e: Math.max(0, Number(p.overlap_co2e ?? 1.1)),
    }));
  }

  // CSV parser: id,name,stage,region_code,mass_in_kg,mass_out_kg,waste_loss_kg,energy_mj,direct_co2e,mrio_sector_code,mrio_sector_name,raw_mrio_co2e,overlap_co2e
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV must include header row and at least one unit process.');
  }
  const firstLine = lines[0];
  const sep = firstLine.includes('\t') ? '\t' : ',';
  const headers = firstLine.split(sep).map((h) => h.trim().toLowerCase());
  const getCol = (parts: string[], name: string, fallback: string) => {
    const idx = headers.indexOf(name);
    return idx >= 0 && parts[idx] !== undefined ? parts[idx] : fallback;
  };

  return lines.slice(1).map((line, idx) => {
    const parts = line.split(sep).map((s) => s.trim());
    const stageRaw = getCol(parts, 'stage', 'core');
    return {
      id: getCol(parts, 'id', `proc_${idx + 1}`),
      name: getCol(parts, 'name', `Unit Process ${idx + 1}`),
      stage: stageRaw === 'upstream' || stageRaw === 'eol' ? stageRaw : 'core',
      region_code: getCol(parts, 'region_code', 'GLO'),
      mass_in_kg: Math.max(0.01, parseFloat(getCol(parts, 'mass_in_kg', '10')) || 10),
      mass_out_kg: Math.max(0, parseFloat(getCol(parts, 'mass_out_kg', '9.2')) || 9.2),
      waste_loss_kg: Math.max(0, parseFloat(getCol(parts, 'waste_loss_kg', '0.8')) || 0.8),
      energy_mj: Math.max(0, parseFloat(getCol(parts, 'energy_mj', '20')) || 20),
      direct_co2e: Math.max(0, parseFloat(getCol(parts, 'direct_co2e', '12')) || 12),
      mrio_sector_code: getCol(parts, 'mrio_sector_code', 'EXIO_C24'),
      mrio_sector_name: getCol(parts, 'mrio_sector_name', 'MRIO Background Sector'),
      raw_mrio_co2e: Math.max(0, parseFloat(getCol(parts, 'raw_mrio_co2e', '4.5')) || 4.5),
      overlap_co2e: Math.max(0, parseFloat(getCol(parts, 'overlap_co2e', '1.2')) || 1.2),
    };
  });
}

export function generateExecutiveHtmlBriefing(
  config: RunConfig,
  results: SimulationResults
): string {
  const cs = CASE_STUDIES[config.case_study_id];
  const s = results.summary;
  const pbRows = results.planetary_boundaries
    .map(
      (pb) =>
        `<tr><td>${pb.boundary}</td><td>${pb.allocated_sos.toFixed(2)} ${pb.unit}</td><td>${pb.consequential_pressure.toFixed(2)}</td><td>${pb.sosos_pct.toFixed(1)}%</td><td><strong>${pb.status}</strong></td></tr>`
    )
    .join('\n');
  const wfRows = results.waterfall
    .map(
      (w) =>
        `<tr><td>${w.label}</td><td>${w.category}</td><td>${w.value >= 0 ? '+' : ''}${w.value.toFixed(2)}</td><td>${w.description}</td></tr>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ChronoLCA Executive Briefing — ${cs.short_title}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; color: #0f172a; max-width: 920px; margin: 40px auto; padding: 0 24px; line-height: 1.55; }
    h1, h2 { color: #0f172a; margin-bottom: 6px; }
    .kicker { font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #9a7332; font-weight: 700; }
    .rule { height: 1px; background: #b08d57; margin: 12px 0 20px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; font-family: -apple-system, sans-serif; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #f8fafc; }
    .kpi-label { font-size: 11px; color: #475569; text-transform: uppercase; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0 28px; font-family: -apple-system, sans-serif; font-size: 13px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    .footer { border-top: 1px solid #cbd5e1; padding-top: 14px; font-size: 12px; color: #475569; font-family: -apple-system, sans-serif; }
  </style>
</head>
<body>
  <div class="kicker">ChronoLCA Executive Policy &amp; Audit Briefing</div>
  <h1>${cs.title}</h1>
  <p>${cs.subtitle}</p>
  <div class="rule"></div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Static A-LCA</div><div class="kpi-val">${s.static_attributional_total.toFixed(2)}</div></div>
    <div class="kpi"><div class="kpi-label">ChronoLCA Net</div><div class="kpi-val">${s.consequential_dynamic_total.toFixed(2)}</div></div>
    <div class="kpi"><div class="kpi-label">Flip Probability</div><div class="kpi-val">${s.flip_probability_pct.toFixed(1)}%</div></div>
    <div class="kpi"><div class="kpi-label">Peak Radiative Forcing</div><div class="kpi-val">${s.peak_rf_year}</div></div>
  </div>
  <h2>Causal &amp; Dynamic Attribution Waterfall (${cs.impact_unit})</h2>
  <table><thead><tr><th>Component</th><th>Category</th><th>Value</th><th>Mechanism</th></tr></thead><tbody>${wfRows}</tbody></table>
  <h2>Planetary Boundaries (AESA Safe Operating Space)</h2>
  <table><thead><tr><th>Boundary</th><th>Allocated SOS</th><th>Consequential Pressure</th><th>SOS %</th><th>Status</th></tr></thead><tbody>${pbRows}</tbody></table>
  <div class="footer">
    Generated by ChronoLCA · Run ID: <code>${config.run_id}</code> · Seed: <code>${config.random_seed}</code> ·
    Copyright &copy; 2026 El99Link Research and Technologies LTD, Kumasi, Ghana (AGPL-3.0-or-later / Commercial License).
  </div>
</body>
</html>`;
}

export function generateLatexSupplementaryPacket(
  config: RunConfig,
  results: SimulationResults
): string {
  const cs = CASE_STUDIES[config.case_study_id];
  const s = results.summary;
  const wfLatex = results.waterfall
    .map(
      (w) =>
        `${w.label.replace(/&/g, '\\&')} & ${w.category} & ${w.value >= 0 ? '+' : ''}${w.value.toFixed(2)} \\\\`
    )
    .join('\n');
  const sobolLatex = results.sobol
    .map(
      (sb) =>
        `${sb.parameter.replace(/&/g, '\\&')} & ${sb.uncertainty_type} & ${sb.first_order_si.toFixed(3)} & ${sb.total_effect_sti.toFixed(3)} & ${sb.interaction_share.toFixed(3)} \\\\`
    )
    .join('\n');

  return `% ChronoLCA Supplementary Information Packet
% Case Study: ${cs.title}
% Run ID: ${config.run_id} | Seed: ${config.random_seed}
% Author: Samuel Asumadu Sarkodie (El99Link Research and Technologies LTD, Kumasi, Ghana)

\\begin{table}[htbp]
\\centering
\\caption{Causal and dynamic attribution waterfall for ${cs.short_title} (${cs.impact_unit}).}
\\begin{tabular}{llr}
\\toprule
Component & Category & Contribution \\\\
\\midrule
${wfLatex}
\\bottomrule
\\end{tabular}
\\end{table}

\\begin{table}[htbp]
\\centering
\\caption{Sobol first-order ($S_i$), total-effect ($S_{Ti}$), and interaction variance decomposition (Flip Probability = ${s.flip_probability_pct.toFixed(1)}\\%).}
\\begin{tabular}{llrrr}
\\toprule
Parameter & Class & $S_i$ & $S_{Ti}$ & Interaction \\\\
\\midrule
${sobolLatex}
\\bottomrule
\\end{tabular}
\\end{table}
`;
}
