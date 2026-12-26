"""Fetch real public empirical energy & grid datasets (OWID/Ember + UK National Grid ESO)
and compute reproducible ChronoLCA empirical benchmarks.
"""

import csv
import datetime
import io
import json
import math
import os
import urllib.request
from typing import Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EMP_DIR = os.path.join(ROOT, "data", "empirical")
os.makedirs(EMP_DIR, exist_ok=True)

TARGET_ISOS = {
    "USA", "DEU", "CHN", "CHL", "IND", "IRL",
    "SGP", "GBR", "BRA", "JPN", "KOR", "AUS",
}


def fetch_text(url: str, timeout: int = 25) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "ChronoLCA-EmpiricalAudit/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def main() -> int:
    print("1. Downloading OWID/Ember global energy dataset...")
    owid_url = "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
    owid_raw = fetch_text(owid_url, timeout=45)

    panel_rows: List[Dict[str, str]] = []
    reader = csv.DictReader(io.StringIO(owid_raw))
    for row in reader:
        iso = row.get("iso_code", "")
        yr_str = row.get("year", "")
        if iso in TARGET_ISOS and yr_str.isdigit():
            yr = int(yr_str)
            if 2015 <= yr <= 2024:
                panel_rows.append(row)

    owid_panel_path = os.path.join(EMP_DIR, "owid_energy_panel_2015_2024.csv")
    keep_cols = [
        "iso_code", "country", "year", "carbon_intensity_elec",
        "electricity_generation", "renewables_share_elec",
        "fossil_share_elec", "gdp", "population",
    ]
    with open(owid_panel_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=keep_cols)
        w.writeheader()
        for r in panel_rows:
            w.writerow({k: r.get(k, "") for k in keep_cols})
    print(f"   Saved {len(panel_rows)} panel rows to {owid_panel_path}")

    # Compute 2015 vs latest observed carbon_intensity_elec (gCO2/kWh)
    by_iso: Dict[str, Dict[int, Dict[str, float]]] = {}
    for r in panel_rows:
        iso = r["iso_code"]
        yr = int(r["year"])
        ci = r.get("carbon_intensity_elec", "")
        ren = r.get("renewables_share_elec", "")
        gen = r.get("electricity_generation", "")
        if ci and ren and gen:
            try:
                by_iso.setdefault(iso, {})[yr] = {
                    "ci": float(ci),
                    "ren": float(ren),
                    "gen": float(gen),
                }
            except ValueError:
                pass

    country_benchmarks = []
    for iso in ["DEU", "GBR", "USA", "CHN", "IND", "CHL", "IRL", "SGP"]:
        yrs = sorted(by_iso.get(iso, {}).keys())
        if len(yrs) >= 2:
            y0, y1 = yrs[0], yrs[-1]
            c0, c1 = by_iso[iso][y0]["ci"], by_iso[iso][y1]["ci"]
            r0, r1 = by_iso[iso][y0]["ren"], by_iso[iso][y1]["ren"]
            cagr = ((c1 / max(1e-6, c0)) ** (1.0 / max(1, y1 - y0)) - 1.0) * 100.0
            country_benchmarks.append({
                "iso": iso,
                "start_year": y0,
                "end_year": y1,
                "ci_start": round(c0, 1),
                "ci_end": round(c1, 1),
                "ren_start_pct": round(r0, 1),
                "ren_end_pct": round(r1, 1),
                "ci_cagr_pct": round(cagr, 2),
            })

    # Fixed-effects panel elasticity: ln(ci) ~ beta * ln(1 + ren/100) within country
    xs, ys = [], []
    for iso, ymap in by_iso.items():
        if len(ymap) < 3:
            continue
        x_vals = [math.log(1.0 + v["ren"] / 100.0) for v in ymap.values()]
        y_vals = [math.log(max(1.0, v["ci"])) for v in ymap.values()]
        mx = sum(x_vals) / len(x_vals)
        my = sum(y_vals) / len(y_vals)
        for xv, yv in zip(x_vals, y_vals):
            xs.append(xv - mx)
            ys.append(yv - my)
    sxx = sum(x * x for x in xs)
    sxy = sum(x * y for x, y in zip(xs, ys))
    fe_beta = sxy / max(1e-9, sxx)
    rss = sum((y - fe_beta * x) ** 2 for x, y in zip(xs, ys))
    se_beta = math.sqrt(max(1e-12, (rss / max(1, len(xs) - len(by_iso) - 1)) / max(1e-9, sxx)))

    print("2. Fetching live UK National Grid ESO 24-hour intensity...")
    today = datetime.date.today().isoformat()
    uk_url = f"https://api.carbonintensity.org.uk/intensity/date/{today}"
    uk_json = json.loads(fetch_text(uk_url, timeout=15))
    slots = uk_json.get("data", [])
    hourly_uk: List[float] = []
    for h in range(24):
        s1 = slots[h * 2]["intensity"] if h * 2 < len(slots) else {}
        s2 = slots[h * 2 + 1]["intensity"] if h * 2 + 1 < len(slots) else s1
        v1 = s1.get("actual") if s1.get("actual") is not None else s1.get("forecast", 150)
        v2 = s2.get("actual") if s2.get("actual") is not None else s2.get("forecast", v1)
        hourly_uk.append(round((float(v1) + float(v2)) / 2.0, 1))

    uk_csv_path = os.path.join(EMP_DIR, "uk_grid_live_24h.csv")
    with open(uk_csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["hour", "carbon_intensity_g_kwh"])
        for h, val in enumerate(hourly_uk):
            w.writerow([h, val])

    # Evaluate real 45% flexible operational dispatch on live UK Grid
    max_co2 = max(hourly_uk) or 1.0
    weights = [math.exp(-5.5 * (v / max_co2)) for v in hourly_uk]
    w_sum = sum(weights) or 1.0
    flat_avg = sum(hourly_uk) / 24.0
    opt_shares = [0.55 * (1.0 / 24.0) + 0.45 * (wt / w_sum) for wt in weights]
    disp_avg = sum(s * v for s, v in zip(opt_shares, hourly_uk))
    uk_reduction_pct = ((flat_avg - disp_avg) / max(1e-6, flat_avg)) * 100.0

    summary = {
        "generated_utc": datetime.datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "owid_panel_rows": len(panel_rows),
        "owid_countries_analyzed": len(by_iso),
        "fe_grid_ren_elasticity": round(fe_beta, 3),
        "fe_grid_ren_se": round(se_beta, 3),
        "country_benchmarks": country_benchmarks,
        "uk_live_date": today,
        "uk_live_hourly_g_kwh": hourly_uk,
        "uk_flat_avg_g_kwh": round(flat_avg, 1),
        "uk_dispatched_avg_g_kwh": round(disp_avg, 1),
        "uk_dispatch_co2_reduction_pct": round(uk_reduction_pct, 1),
    }

    summary_path = os.path.join(EMP_DIR, "empirical_audit_summary.json")
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    ts_out = os.path.join(ROOT, "src", "data", "realEmpiricalBenchmarks.ts")
    with open(ts_out, "w", encoding="utf-8") as f:
        f.write("// Harmonized Empirical Benchmarks (CC BY-NC 4.0) — Generated from OWID/Ember & UK National Grid ESO\n")
        f.write(f"export const REAL_EMPIRICAL_AUDIT = {json.dumps(summary, indent=2)} as const;\n")

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
