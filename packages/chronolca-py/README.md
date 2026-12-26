# chronolca

Open-core Python engine for **Causal, Consequential, and Spatio-Temporal Dynamic Life Cycle Assessment (CC-STD-LCA)** and **Two-Way Fixed Effects IV-2SLS** elasticity identification.

## Installation

```bash
pip install chronolca
```

## Quickstart

```python
from chronolca import run_dynamic_consequential_mc, bern_co2_irf

print("Bern 2.5CC IRF (100 yr):", round(bern_co2_irf(100.0), 4))
summary = run_dynamic_consequential_mc(
    static_baseline=84.6,
    direct_intervention=51.4,
    mrio_added=11.8,
    eta_supply=0.67,
    rho_rebound=0.24,
    n_draws=2000,
)
print(summary)
```

## License & Attribution

Licensed under the **Apache License, Version 2.0** (`Apache-2.0`).  
Copyright (c) 2026 **El99Link Research and Technologies LTD, Kumasi, Ghana**  
Principal Investigator: **Dr. Samuel Asumadu Sarkodie** ([ORCID: 0000-0001-5035-5983](https://orcid.org/0000-0001-5035-5983))
