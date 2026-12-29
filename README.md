# ChronoLCA

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25772483.svg)](https://doi.org/10.5281/zenodo.25772483) — Causal, Inverse-Design & Spatio-Temporal Dynamic LCA

**ChronoLCA** is a reproducible Life Cycle Assessment (LCA) research workbench and polyglot modeling pipeline (TypeScript/WebAssembly-ready browser engine + Python, Stata, and R) that unifies econometrically identified consequential elasticities, prospective Integrated Assessment Model (IAM) background coupling, dynamic climate impulse-response convolution, non-linear local ecological thresholds, and five frontier sustainability paradigms.

---

## Key Capabilities

1. **Hybrid Technosphere–MRIO Coupling & De-Duplication:** Automated double-counting stripping between foreground process inventories and EXIOBASE MRIO background sectors, with live EcoSpold2/Brightway2 JSON-LD/CSV import and export.
2. **Causal Econometric Identification:** In-browser Two-Way Fixed Effects (entity + year) and Within-FE IV-2SLS estimator with cluster-robust (CR1) standard errors, Anderson–Rubin weak-instrument-robust confidence intervals, and Hansen *J* over-identification diagnostics.
3. **Prospective Dynamic Climate & Local Thresholds:** Multi-IAM structural ensemble (`REMIND`, `IMAGE`, `MESSAGE` pathways), Bern 2.5CC CO₂ impulse-response convolution, GWP\* warming-equivalent trajectories, and non-linear local carrying-capacity tipping-point penalties.
4. **Correlated Uncertainty & Sensitivity:** Cholesky-correlated Monte Carlo simulation (running off-thread in a dedicated Web Worker), first-order and Saltelli-style total-effect Sobol indices ($S_i, S_{Ti}$), and Expected Value of Perfect Information (EVPI) prioritization.
5. **Five Frontier Paradigms:**
   - Inverse Differentiable Design Optimization
   - Non-Marginal Wright's Law & Strategic Incumbent Regime Shifts
   - Second-Law Exergy & Mixing-Entropy Thermodynamic Floors
   - Spatial Environmental Lorenz–Gini & Atkinson Equity Audits
   - 24-Hour Operational Marginal Grid Dispatch Optimization
6. **Historical Natural-Experiment Backcasting:** Out-of-sample evaluation across NMC battery supply chains, US RFS2 corn-ethanol, and EU ETS steelmaking in both audited decomposition and live forward-engine modes.

---

## Local Development & Verification

**Prerequisites:** Node.js `>= 20` and Python `>= 3.10`

```bash
# 1. Install frontend dependencies
npm install

# 2. Start the interactive workbench
npm run dev

# 3. Type-check, run invariant tests, and build production bundle
npm run lint
npm run test
npm run build

# 4. Run standalone Python package invariant tests
python -m unittest discover -s packages/chronolca-py/tests -v

# 5. Run manuscript-to-code parity & empirical stress checks
python scripts/verify_manuscript_parity.py
```

---

## Verification & Stress-Test Scorecard

| Audit / Benchmark | Scope | Verified Result |
| :--- | :--- | :--- |
| **TypeScript & Vitest Suite** | 19/19 invariants, literature benchmarks & adversarial stress tests (`ST1–ST7`) | **19/19 Passed** |
| **Python Core & Novel Models** | Bern 2.5CC IRF, GWP\*, Two-Way FE IV-2SLS, Cascade, Hysteresis, CBAM | **5/5 Passed** |
| **Zero-Leakage OWID Backcast** | Train 2015–2019, Test 2020–2024 ($N=60$ country-years) | **−14.6% RMSE** (`52.91` $\to$ `45.16`, $DM=2.04$) |
| **100-Rep Econometric Bias Audit** | Severe endogeneity ($\text{Corr}(X,u)\approx 0.65$) | **98.6% bias cut** (OLS `+0.2388` $\to$ IV `-0.0034`) |
| **Bern 2.5CC Climate Physics** | Joos et al. (2013) 100-yr impulse-response integral | **52.38 yr** (`<0.1%` vs. `52.42 yr`) |

---

## Repository Layout

- `src/engine/` — Pure TypeScript dynamic LCA, econometric IV-2SLS, frontier optimization, backcast evaluation, and interoperability exporters
- `src/workers/` — Web Worker offloading Monte Carlo and sensitivity computations
- `src/components/` — Interactive workbench views, figure frames, export modals, and shareable insight card generator
- `packages/chronolca-py/` — Standalone open-core Python package (`Apache-2.0`) and quickstart notebook
- `schemas/` — JSON Schema specification for community-contributed case studies

---

## Licensing & Intellectual Property

Copyright (c) 2026 **El99Link Research and Technologies LTD, Kumasi, Ghana**  
Principal Investigator: **Dr. Samuel Asumadu Sarkodie** ([ORCID: 0000-0001-5035-5983](https://orcid.org/0000-0001-5035-5983))

- **Core Web Workbench & Modeling Engine:** Dual-licensed under `AGPL-3.0-or-later` and the **El99Link Commercial Enterprise License** (see [LICENSE](LICENSE) and [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md)).
- **Statistical & Econometric Packages (`packages/chronolca-py/`):** `Apache-2.0`.
- **Harmonized Benchmark Datasets:** `CC BY-NC 4.0`.

For commercial or enterprise licensing inquiries, contact `info@el99link.com`.

---

## Citation

> Sarkodie, S. A. (2026). *ChronoLCA: Causal, inverse-design and physically bounded life cycle assessment for sustainability transitions*. El99Link Research and Technologies LTD, Kumasi, Ghana.
