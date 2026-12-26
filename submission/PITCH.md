# Village Speed Lab — Pitch Deck (9 Slides)

**Road Safety Innovation Challenge 2027 · Theme 1: Safer Speeds on Rural Roads and Highways**  
Live demo: https://niswan028.github.io/repo-1850/

---

## Slide 1 — Title & Hook
**Village Speed Lab: Slow Down *Before* the Village**
- Rural highway crossings create sharp speed transitions in mixed traffic.
- Question: *How far before a village crossing should a speed advisory begin?*
- Open, interactive engineering prototype + reproducible Eclipse SUMO benchmark.

---

## Slide 2 — The Problem & Who Is at Risk
- Challenge brief context: **70.8%** of Indian road deaths in 2024 occurred in rural areas; overspeeding was linked to **~70%** of crashes.
- On a fast `80 km/h` approach, a `30 km/h` sign placed only `45 m` before a crossing forces sudden braking.
- Most exposed users: **pedestrians** crossing the road and **two-wheeler riders** braking sharply in mixed platoons.

---

## Slide 3 — What Makes This Different
- Most pitches add cameras or post-hoc violation alerts.
- We focus on **upstream transition placement** — testing whether an early staged advisory lowers crossing speed *without* shifting harsh braking onto approaching riders.
- Transparent, reproducible, and built for a road engineer to test assumptions live.

---

## Slide 4 — Working Interactive Prototype
- Live at `niswan028.github.io/repo-1850/` — works on desktop and mobile.
- Adjust: approach speed, target speed, inner zone, **advisory start distance**, volume, motorcycle share, compliance, and random seeds.
- Synchronized 3-treatment road animation under **identical traffic demand** per seed.
- **Two clearly separated engines:** fast *Browser Exploratory Model* (IDM-like JS) vs. offline *Verified Eclipse SUMO 1.29.0 Benchmark* (`docs/results.json`).

---

## Slide 5 — Safety Proxies Measured
- **Speed near crossing:** mean & 85th-percentile (`p85`, linear interpolation).
- **Abrupt braking:** vehicles decelerating below `−3.0 m/s²` across the entire approach (motorcycles tracked separately).
- **Proximity proxies:** `TTC < 2.0 s` and **time headway `< 2.0 s`** (separated after our code audit).
- **Uncertainty:** variation (`mean ± SD`, min–max) across multiple random seeds.

---

## Slide 6 — Verified Eclipse SUMO Benchmark (10 Seeds)
Synthetic `80 → 30 km/h` rural approach (`42%` motorcycles / `45%` cars / `13%` trucks, `100%` compliance):

| Treatment | Crossing Mean | p85 | Abrupt Braking | Moto Braking | Headway < 2 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| No treatment | 80.33 km/h | 88.47 km/h | 0.0 | 0.0 | 21.2 |
| Late slowdown (45 m) | 35.72 km/h | 45.54 km/h | **56.4** | **24.5** | 23.2 |
| Early advisory (160 m) | 34.22 km/h | 35.76 km/h | **0.6** | **0.4** | 24.4 |

*Trade-off noted honestly:* slower platooning slightly raises short time headway (`21.2 → 24.4`), while `TTC < 2 s` stays `0.0`.

---

## Slide 7 — Compliance Reality Check & Candidate Sweep
- Real highways rarely see 100% compliance. In our audited **5-seed SUMO sweep**:
  - `0%` compliance → **no change** from baseline (`80.29 km/h`).
  - `50%` compliance → early advisory mean falls to `49.87 km/h`, **but p85 stays `79.34 km/h`**.
  - `100%` compliance → `34.25 km/h` mean / `35.64 km/h` p85.
- Interactive candidate sweep shows required uniform deceleration crossing `3.0 m/s²` when the advisory starts too close.
- Exports a print/PDF **Engineer Screening Report** with inputs, charts, trade-offs, and a field-validation checklist.

---

## Slide 8 — Honest Limitations & Where the Model Fails
- Real-world context: a published Gujarat rural-road signage study found lower mean speeds at six of seven sites, but Palsana Baleshwar increased from 24.2 to 30.8 km/h. Cite the PMGSY-hosted study; do not call it validation of our model.
- **Synthetic scenario** — not measured village crash data; **no claims** of lives saved, crash reduction, or pedestrian injury prediction.
- Model blind spots: **low compliance**, **night/glare/fog**, **rain/wet pavement friction**, **curves/grades/sightlines**, **uncalibrated traffic mix** (no 3W/buses/tractors/overtaking), and **no pedestrian demand**.
- Auditing the original SUMO script caught and fixed 5 bugs (TTC/headway mislabel, offset jump, outer-edge braking gap, compliance handling, p85 floor).

---

## Slide 9 — Pilot Path & Ask
1. **Survey 1 village crossing** (geometry, classified counts, day/night speeds by class, braking/compliance).
2. **Recalibrate** `village_lab.py` and review with a road-authority engineer (IRC signage/markings).
3. **Run low-cost before/after pilot** with reflective staged signage and road markings.
- **Ask:** A state highway agency or NH concessionaire partner for **one instrumented village crossing pilot**.
- *Credits:* Eclipse SUMO (EPL-2.0), TraCI, sumolib, IDM (Treiber et al., 2000), Challenge Brief 2027.
