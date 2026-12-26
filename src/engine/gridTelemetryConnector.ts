export interface GridTelemetryFeed {
  id: string;
  label: string;
  region: string;
  source: string;
  hourly_co2_g_kwh: number[];
}

export const GRID_TELEMETRY_PRESETS: GridTelemetryFeed[] = [
  {
    id: 'caiso_solar_duck',
    label: 'CAISO (US-West Duck Curve)',
    region: 'California ISO',
    source: 'EIA-930 / CAISO OASIS',
    hourly_co2_g_kwh: [
      248, 236, 228, 224, 232, 256, 288, 302, 264, 185, 118, 86,
      74, 78, 92, 134, 215, 318, 392, 412, 386, 344, 298, 265,
    ],
  },
  {
    id: 'entsoe_de_lu',
    label: 'ENTSO-E (DE-LU Germany)',
    region: 'DE-LU Bidding Zone',
    source: 'ENTSO-E Transparency Platform',
    hourly_co2_g_kwh: [
      295, 282, 274, 268, 275, 298, 336, 368, 354, 310, 262, 228,
      214, 222, 245, 284, 332, 384, 410, 396, 368, 342, 318, 304,
    ],
  },
  {
    id: 'ercot_wind_solar',
    label: 'ERCOT (Texas Wind + Solar)',
    region: 'Texas Interconnection',
    source: 'EIA-930 / ERCOT',
    hourly_co2_g_kwh: [
      235, 218, 205, 198, 204, 226, 264, 292, 274, 230, 186, 158,
      148, 154, 178, 226, 298, 368, 418, 426, 392, 340, 288, 252,
    ],
  },
  {
    id: 'uk_national_grid',
    label: 'UK National Grid ESO',
    region: 'Great Britain',
    source: 'Carbon Intensity API / NESO',
    hourly_co2_g_kwh: [
      142, 134, 128, 125, 131, 148, 174, 196, 192, 176, 158, 146,
      142, 148, 156, 172, 198, 224, 232, 218, 196, 174, 158, 148,
    ],
  },
  {
    id: 'singapore_ema',
    label: 'Singapore EMA (CCGT Tropical)',
    region: 'Singapore',
    source: 'EMA Half-Hourly Marginal',
    hourly_co2_g_kwh: [
      378, 374, 371, 369, 370, 376, 388, 402, 412, 418, 422, 424,
      425, 424, 421, 418, 414, 408, 402, 396, 390, 386, 382, 380,
    ],
  },
];

export function parseHourlyGridCsv(csvText: string): number[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const values: number[] = [];
  for (const line of lines) {
    const parts = line.split(/[,\t;]+/).map((p) => p.trim());
    const last = parts[parts.length - 1];
    const num = parseFloat(last);
    if (Number.isFinite(num) && num >= 0 && num <= 1500) {
      values.push(num);
    }
  }
  if (values.length < 24) {
    throw new Error('Hourly grid CSV must contain at least 24 numeric CO2 intensity rows (g CO2/kWh).');
  }
  return values.slice(0, 24);
}

/**
 * Fetches today's 24-hour Great Britain grid carbon intensity from the public
 * UK Carbon Intensity API (no API key required) with graceful fallback.
 */
export async function fetchLiveUkGridIntensity(): Promise<{
  hourly: number[];
  live: boolean;
  sourceLabel: string;
}> {
  const fallback = GRID_TELEMETRY_PRESETS.find((p) => p.id === 'uk_national_grid')!;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const today = new Date().toISOString().slice(0, 10);
    const res = await fetch(`https://api.carbonintensity.org.uk/intensity/date/${today}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{ intensity?: { forecast?: number; actual?: number | null } }>;
    };
    const slots = json.data ?? [];
    if (slots.length < 24) throw new Error('Insufficient half-hour slots');

    const hourly: number[] = [];
    for (let h = 0; h < 24; h++) {
      const s1 = slots[h * 2]?.intensity;
      const s2 = slots[h * 2 + 1]?.intensity;
      const v1 = s1?.actual ?? s1?.forecast ?? fallback.hourly_co2_g_kwh[h];
      const v2 = s2?.actual ?? s2?.forecast ?? v1;
      hourly.push(Number(((v1 + v2) / 2).toFixed(1)));
    }
    return {
      hourly,
      live: true,
      sourceLabel: `UK National Grid ESO Live (${today})`,
    };
  } catch {
    return {
      hourly: fallback.hourly_co2_g_kwh,
      live: false,
      sourceLabel: `${fallback.label} (Cached Fallback)`,
    };
  }
}
