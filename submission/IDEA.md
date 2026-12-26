# Village Speed Lab — Place the Slowdown Before the Crossing

**Theme:** Safer Speeds on Rural Roads and Highways · Road Safety Innovation Challenge 2027  
**Live prototype:** https://niswan028.github.io/repo-1850/  
**Source & reproducible SUMO experiment:** https://github.com/Niswan028/repo-1850

## Problem
On rural highways passing through Indian villages, high-speed traffic meets a pedestrian crossing with very little warning. Placing a `30 km/h` restriction too close to the crossing can reduce speed only after abrupt braking — creating rear-end conflict and instability risk for motorcycles in mixed traffic.

## Solution
**Village Speed Lab** is an open, working decision-screening tool that helps a road engineer test *where* a speed advisory should begin before installing signage or markings.

- **Interactive web prototype (Browser Exploratory Model):** Engineers adjust approach speed, target crossing speed, crossing zone length, advisory start distance, traffic volume, motorcycle share, driver compliance (`0%–100%`), and random seeds, watch three treatments side by side on identical traffic demand, plot speed vs. distance and abrupt-braking locations, sweep candidate start distances, and export a printable PDF/HTML screening report with a field-validation checklist.
- **Verified offline benchmark (Eclipse SUMO 1.29.0):** `village_lab.py` reproduces the same three-treatment experiment in microscopic simulation via TraCI and saves verified outputs separately in `docs/results.json`. The hosted site clearly labels browser calculations as exploratory and never presents them as SUMO output.

## Verified Evidence (Synthetic Proxies Only)
The supplied challenge brief reports **70.8%** of Indian road deaths in 2024 occurred in rural areas and overspeeding was linked to roughly **70%** of crashes.

In our audited 10-seed Eclipse SUMO experiment (`80 → 30 km/h`, `45 m` late zone vs. `160 m` upstream advisory, synthetic mix `42%` motorcycles / `45%` cars / `13%` trucks, `100%` compliance):
- **No treatment:** `80.33 ± 1.93 km/h` mean (`p85 = 88.47 km/h`), `0.0` abrupt-braking vehicles, `21.2` short-headway (`< 2 s`) vehicles.
- **Late slowdown (45 m):** `35.72 ± 1.31 km/h` mean (`p85 = 45.54 km/h`), **`56.4 ± 7.63` abrupt-braking vehicles** (`24.5` motorcycles), `23.2` short-headway vehicles.
- **Early staged advisory (160 m):** `34.22 ± 0.45 km/h` mean (`p85 = 35.76 km/h`), **`0.6 ± 0.52` abrupt-braking vehicles** (`0.4` motorcycles), `24.4` short-headway vehicles.

In 5-seed compliance sensitivity runs, **`50%` compliance** lowers early-advisory mean speed to `49.87 km/h` but leaves **p85 at `79.34 km/h`** (and at `0%` compliance both treatments match the `80.29 km/h` baseline exactly).

## What This Prototype Does NOT Claim
These are **synthetic simulation proxies**, not real-world observations. We do **not** claim measured crash reduction, lives saved, pedestrian injury prediction, or automatic "safe to deploy" decisions. Model predictions can break down under low compliance, night/glare, wet pavement, grades/curves, uncalibrated mixed traffic, overtaking, and pedestrian crossing behavior.

## Published Indian Field Context
A [PMGSY-hosted before-and-after rural-road study](https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27) reports spot speeds for seven named Gujarat sites after signage and road-furniture improvements. Mean speeds declined at six sites, while Palsana Baleshwar rose from 24.2 to 30.8 km/h. This is external context showing why outcomes must be checked site by site. These roads and treatments are different from our synthetic village crossing, and the published aggregate table cannot validate our model.

## Path to Real-World Pilot
Partner with one state highway or NH concessionaire to survey a single village crossing, collect classified counts and day/night speeds by vehicle class, calibrate the simulator, run compliance sensitivity, conduct an engineer/IRC review, and trial low-cost reflective signage and markings before/after evaluation.
