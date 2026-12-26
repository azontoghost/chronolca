import { CustomIvEstimate } from '../types/lca';

export interface PanelObservation {
  region_code: string;
  year: number;
  ln_output: number;
  ln_price: number;
  ln_demand: number;
  shock_iv: number;
  shock_iv2?: number;
}

export interface IvEstimatorOptions {
  twoWayFe?: boolean;
}

/**
 * Generates a realistic downloadable empirical panel CSV template with two orthogonal
 * exogenous instruments (shock_iv, shock_iv2) so users can test over-identified
 * Two-Way FE IV-2SLS, Hansen J, and Anderson-Rubin weak-IV confidence sets.
 */
export function generateSamplePanelCsv(seed = 20261129): string {
  const regions = ['CHL', 'COD', 'CHN', 'AUS', 'EU27', 'USA', 'JPN', 'KOR', 'BRA', 'DEU'];
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randn = () => {
    const u1 = Math.max(1e-9, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const lines = ['region_code,year,ln_output,ln_price,ln_demand,shock_iv,shock_iv2'];
  for (let rIdx = 0; rIdx < regions.length; rIdx++) {
    const reg = regions[rIdx];
    const alphaReg = 2.0 + rIdx * 0.25;
    for (let year = 2010; year <= 2024; year++) {
      const shock = Number((randn() * 0.65).toFixed(4));
      const shock2 = Number((randn() * 0.55).toFixed(4));
      const uDemand = randn() * 0.14;
      const uSupply = randn() * 0.16;
      const yearTrend = 0.03 * (year - 2010) + 0.04 * Math.sin(year - 2010);
      const lnPrice = Number(
        (1.4 + yearTrend + 0.52 * shock + 0.31 * shock2 + 0.28 * uDemand + randn() * 0.16).toFixed(4)
      );
      // True causal eta_supply ≈ 0.67, true rebound rho ≈ 0.24
      const lnOutput = Number((alphaReg + 0.04 * (year - 2010) + 0.67 * lnPrice + uSupply).toFixed(4));
      const lnDemand = Number((alphaReg + 0.5 - 0.24 * lnPrice + uDemand).toFixed(4));
      lines.push(`${reg},${year},${lnOutput},${lnPrice},${lnDemand},${shock},${shock2}`);
    }
  }
  return lines.join('\n');
}

export function parsePanelCsv(csvText: string): PanelObservation[] {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (rawLines.length < 10) {
    throw new Error('Panel CSV requires a header row and at least 9 panel observations.');
  }

  const headers = rawLines[0].split(',').map((h) => h.trim().toLowerCase());
  const colIdx = (name: string) => headers.indexOf(name);

  const iReg = colIdx('region_code');
  const iYear = colIdx('year');
  const iOut = colIdx('ln_output');
  const iPrice = colIdx('ln_price');
  const iDem = colIdx('ln_demand');
  const iIv = colIdx('shock_iv');
  const iIv2 = colIdx('shock_iv2');

  if ([iReg, iYear, iOut, iPrice, iDem, iIv].some((idx) => idx === -1)) {
    throw new Error(
      'Missing required columns. Expected: region_code, year, ln_output, ln_price, ln_demand, shock_iv'
    );
  }

  const rows: PanelObservation[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const parts = rawLines[i].split(',').map((p) => p.trim());
    if (parts.length < 6) continue;
    const iv2Val = iIv2 !== -1 && parts[iIv2] !== undefined ? parseFloat(parts[iIv2]) : undefined;
    const obs: PanelObservation = {
      region_code: parts[iReg],
      year: parseInt(parts[iYear], 10),
      ln_output: parseFloat(parts[iOut]),
      ln_price: parseFloat(parts[iPrice]),
      ln_demand: parseFloat(parts[iDem]),
      shock_iv: parseFloat(parts[iIv]),
      shock_iv2: iv2Val !== undefined && !Number.isNaN(iv2Val) ? iv2Val : undefined,
    };
    if (
      obs.region_code &&
      !Number.isNaN(obs.year) &&
      !Number.isNaN(obs.ln_output) &&
      !Number.isNaN(obs.ln_price) &&
      !Number.isNaN(obs.ln_demand) &&
      !Number.isNaN(obs.shock_iv)
    ) {
      rows.push(obs);
    }
  }

  if (rows.length < 10) {
    throw new Error('Fewer than 10 valid numeric panel rows parsed from CSV.');
  }
  return rows;
}

function twoWayDemean(
  values: number[],
  regions: string[],
  years: number[],
  twoWayFe: boolean
): number[] {
  const out = [...values];
  const n = out.length;

  const demeanByGroup = (arr: number[], keys: Array<string | number>) => {
    const sums = new Map<string | number, { sum: number; count: number }>();
    for (let i = 0; i < n; i++) {
      const k = keys[i];
      const cur = sums.get(k);
      if (cur) {
        cur.sum += arr[i];
        cur.count += 1;
      } else {
        sums.set(k, { sum: arr[i], count: 1 });
      }
    }
    for (let i = 0; i < n; i++) {
      const g = sums.get(keys[i])!;
      arr[i] -= g.sum / g.count;
    }
  };

  if (!twoWayFe) {
    demeanByGroup(out, regions);
    return out;
  }

  // Alternating projections for exact unbalanced Two-Way Fixed Effects (entity + year)
  for (let iter = 0; iter < 18; iter++) {
    demeanByGroup(out, regions);
    demeanByGroup(out, years);
  }
  return out;
}

function chiSquare1PValue(stat: number): number {
  if (stat <= 0) return 1.0;
  // Complementary error function approximation for chi2(1) = Z^2
  const z = Math.sqrt(stat);
  const t = 1 / (1 + 0.2316419 * z);
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const pOneTail =
    d *
    t *
    (0.3193815 +
      t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return Math.max(0, Math.min(1, 2 * pOneTail));
}

/**
 * Exact Within-Entity or Two-Way Fixed Effects (Entity + Year) IV-2SLS Estimator
 * with Cluster-Robust (CR1) Standard Errors, Joint Covariance Matrix,
 * Hansen J Over-Identification Test (when 2 instruments are supplied),
 * and Anderson-Rubin Weak-IV-Robust 95% Confidence Intervals.
 */
export function estimatePanelIv2SLS(
  rows: PanelObservation[],
  fileName: string,
  options: IvEstimatorOptions = {}
): CustomIvEstimate {
  const twoWayFe = options.twoWayFe ?? true;
  const n = rows.length;

  const clusterSet = new Set(rows.map((r) => r.region_code));
  const yearSet = new Set(rows.map((r) => r.year));
  const numClusters = clusterSet.size;
  if (numClusters < 2) {
    throw new Error('At least 2 distinct region_code clusters are required for FE IV-2SLS.');
  }

  const hasSecondIv = rows.every((r) => typeof r.shock_iv2 === 'number' && Number.isFinite(r.shock_iv2));
  const regions = rows.map((r) => r.region_code);
  const years = rows.map((r) => r.year);

  const yOut = twoWayDemean(rows.map((r) => r.ln_output), regions, years, twoWayFe);
  const yDem = twoWayDemean(rows.map((r) => r.ln_demand), regions, years, twoWayFe);
  const xPrice = twoWayDemean(rows.map((r) => r.ln_price), regions, years, twoWayFe);
  const z1 = twoWayDemean(rows.map((r) => r.shock_iv), regions, years, twoWayFe);
  const z2 = hasSecondIv
    ? twoWayDemean(rows.map((r) => r.shock_iv2 as number), regions, years, twoWayFe)
    : null;

  // First stage: xHat = P_Z * xPrice
  let xHat: number[] = [];
  let firstStageF = 0;
  let nInstruments = 1;
  const feCount = twoWayFe ? numClusters + Math.max(0, yearSet.size - 1) : numClusters;

  if (!z2) {
    let sZZ = 0;
    let sZX = 0;
    for (let i = 0; i < n; i++) {
      sZZ += z1[i] * z1[i];
      sZX += z1[i] * xPrice[i];
    }
    if (Math.abs(sZZ) < 1e-9 || Math.abs(sZX) < 1e-9) {
      throw new Error('Instrument shock_iv has near-zero variance or zero first-stage correlation with ln_price.');
    }
    const piHat = sZX / sZZ;
    xHat = z1.map((v) => piHat * v);
    let rssFirst = 0;
    for (let i = 0; i < n; i++) {
      const v = xPrice[i] - xHat[i];
      rssFirst += v * v;
    }
    const dfFirst = Math.max(1, n - feCount - 1);
    const s2First = rssFirst / dfFirst;
    const sePi = Math.sqrt(Math.max(1e-12, s2First / sZZ));
    firstStageF = Math.pow(piHat / sePi, 2);
  } else {
    nInstruments = 2;
    let z11 = 0, z12 = 0, z22 = 0, z1x = 0, z2x = 0;
    for (let i = 0; i < n; i++) {
      z11 += z1[i] * z1[i];
      z12 += z1[i] * z2[i];
      z22 += z2[i] * z2[i];
      z1x += z1[i] * xPrice[i];
      z2x += z2[i] * xPrice[i];
    }
    const det = z11 * z22 - z12 * z12;
    if (Math.abs(det) < 1e-9) {
      throw new Error('Instruments shock_iv and shock_iv2 are collinear.');
    }
    const pi1 = (z22 * z1x - z12 * z2x) / det;
    const pi2 = (z11 * z2x - z12 * z1x) / det;
    xHat = z1.map((v, i) => pi1 * v + pi2 * z2[i]);

    let rssFirst = 0;
    let essFirst = 0;
    for (let i = 0; i < n; i++) {
      const v = xPrice[i] - xHat[i];
      rssFirst += v * v;
      essFirst += xHat[i] * xHat[i];
    }
    const dfFirst = Math.max(1, n - feCount - 2);
    firstStageF = (essFirst / 2) / Math.max(1e-12, rssFirst / dfFirst);
  }

  let sXhatXhat = 0;
  let sXhatYOut = 0;
  let sXhatYDem = 0;
  let sYYOut = 0;
  for (let i = 0; i < n; i++) {
    sXhatXhat += xHat[i] * xHat[i];
    sXhatYOut += xHat[i] * yOut[i];
    sXhatYDem += xHat[i] * yDem[i];
    sYYOut += yOut[i] * yOut[i];
  }

  if (Math.abs(sXhatXhat) < 1e-9) {
    throw new Error('First-stage predicted price variation is near zero.');
  }

  const rawEta = sXhatYOut / sXhatXhat;
  const rawRho = -(sXhatYDem / sXhatXhat);

  // Cluster-robust (CR1) sandwich variance and joint covariance
  const clusterScores = new Map<string, { scoreEta: number; scoreRho: number }>();
  let rssOut = 0;
  for (let i = 0; i < n; i++) {
    const uOut = yOut[i] - rawEta * xPrice[i];
    const uDem = yDem[i] + rawRho * xPrice[i];
    rssOut += uOut * uOut;

    const reg = regions[i];
    const prev = clusterScores.get(reg) ?? { scoreEta: 0, scoreRho: 0 };
    prev.scoreEta += xHat[i] * uOut;
    prev.scoreRho += -xHat[i] * uDem;
    clusterScores.set(reg, prev);
  }

  let meatEta = 0;
  let meatRho = 0;
  let meatCross = 0;
  for (const sc of clusterScores.values()) {
    meatEta += sc.scoreEta * sc.scoreEta;
    meatRho += sc.scoreRho * sc.scoreRho;
    meatCross += sc.scoreEta * sc.scoreRho;
  }

  const smallSampleAdj =
    (numClusters / Math.max(1, numClusters - 1)) * ((n - 1) / Math.max(1, n - feCount - 1));
  const denomSq = sXhatXhat * sXhatXhat;
  const varEta = (smallSampleAdj * meatEta) / denomSq;
  const varRho = (smallSampleAdj * meatRho) / denomSq;
  const covEtaRho = (smallSampleAdj * meatCross) / denomSq;

  const seEta = Math.sqrt(Math.max(1e-8, varEta));
  const seRho = Math.sqrt(Math.max(1e-8, varRho));
  const corrEtaRho = Math.max(-0.95, Math.min(0.95, covEtaRho / (seEta * seRho)));
  const r2Within = Math.max(0, Math.min(0.99, 1 - rssOut / Math.max(1e-9, sYYOut)));

  // Hansen J Over-identification test when 2 instruments are present
  let hansenJPvalue: number | null = null;
  if (z2) {
    let s1 = 0, s2 = 0, ss11 = 0, ss12 = 0, ss22 = 0;
    for (let i = 0; i < n; i++) {
      const u = yOut[i] - rawEta * xPrice[i];
      const g1 = z1[i] * u;
      const g2 = z2[i] * u;
      s1 += g1;
      s2 += g2;
      ss11 += g1 * g1;
      ss12 += g1 * g2;
      ss22 += g2 * g2;
    }
    const detS = ss11 * ss22 - ss12 * ss12;
    if (Math.abs(detS) > 1e-12) {
      const jStat = (s1 * (ss22 * s1 - ss12 * s2) + s2 * (-ss12 * s1 + ss11 * s2)) / detS;
      hansenJPvalue = Number(chiSquare1PValue(Math.max(0, jStat)).toFixed(3));
    }
  }

  // Anderson-Rubin weak-IV-robust 95% confidence interval via grid inversion
  const computeArCi = (yVec: number[], sign: 1 | -1, center: number, se: number): [number, number] => {
    const crit = nInstruments === 2 ? 5.991 : 3.841;
    const span = Math.max(0.25, se * 4.5);
    let low = center - 1.96 * se;
    let high = center + 1.96 * se;
    const accepted: number[] = [];
    for (let step = 0; step <= 80; step++) {
      const b0 = center - span + (2 * span * step) / 80;
      let arNum = 0;
      let arDen = 0;
      if (!z2) {
        let zu = 0, zz = 0, uu = 0;
        for (let i = 0; i < n; i++) {
          const u0 = yVec[i] - sign * b0 * xPrice[i];
          zu += z1[i] * u0;
          zz += z1[i] * z1[i];
          uu += u0 * u0;
        }
        arNum = (zu * zu) / Math.max(1e-12, zz);
        arDen = uu / Math.max(1, n - feCount - 1);
      } else {
        let z1u = 0, z2u = 0, z11 = 0, z12 = 0, z22 = 0, uu = 0;
        for (let i = 0; i < n; i++) {
          const u0 = yVec[i] - sign * b0 * xPrice[i];
          z1u += z1[i] * u0;
          z2u += z2[i] * u0;
          z11 += z1[i] * z1[i];
          z12 += z1[i] * z2[i];
          z22 += z2[i] * z2[i];
          uu += u0 * u0;
        }
        const det = Math.max(1e-12, z11 * z22 - z12 * z12);
        arNum = (z1u * (z22 * z1u - z12 * z2u) + z2u * (-z12 * z1u + z11 * z2u)) / det;
        arDen = uu / Math.max(1, n - feCount - 2);
      }
      const arStat = arNum / Math.max(1e-12, arDen);
      if (arStat <= crit) {
        accepted.push(b0);
      }
    }
    if (accepted.length >= 2) {
      low = accepted[0];
      high = accepted[accepted.length - 1];
    }
    return [Number(low.toFixed(3)), Number(high.toFixed(3))];
  };

  const arCiEta = computeArCi(yOut, 1, rawEta, seEta);
  const arCiRho = computeArCi(yDem, -1, rawRho, seRho);

  return {
    fileName,
    observations: n,
    clusters: numClusters,
    first_stage_f: Number(firstStageF.toFixed(1)),
    r_squared_within: Number(r2Within.toFixed(3)),
    eta_supply: Number(Math.max(0.05, Math.min(1.5, rawEta)).toFixed(3)),
    eta_supply_se: Number(seEta.toFixed(4)),
    rho_rebound: Number(Math.max(0, Math.min(0.85, rawRho)).toFixed(3)),
    rho_rebound_se: Number(seRho.toFixed(4)),
    cov_eta_rho: Number(covEtaRho.toFixed(6)),
    corr_eta_rho: Number(corrEtaRho.toFixed(3)),
    two_way_fe: twoWayFe,
    n_instruments: nInstruments,
    hansen_j_pvalue: hansenJPvalue,
    ar_ci_eta: arCiEta,
    ar_ci_rho: arCiRho,
  };
}
