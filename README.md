# Village Speed Lab

**Theme:** Safer Speeds on Rural Roads and Highways · Road Safety Innovation Challenge 2027  
**Live Interactive Prototype:** https://niswan028.github.io/repo-1850/

**One-line idea:** Give road engineers a transparent, interactive way to test *where* a village speed advisory should begin under mixed rural traffic — comparing crossing speeds, abrupt braking (including motorcycles), seed variation, and driver compliance — before putting signs on the ground.

## What works today

1. **Interactive Browser Lab (`docs/`):** Opens directly on the live simulator — no brochure page first. Change approach speed, target crossing speed, late/inner zone distance, advisory start distance, two-way traffic volume, motorcycle share, driver speed spread, driver compliance (`0%–100%`), and random seeds (`3–20`), then click **Run Simulation**.
2. **Synchronized 3-Treatment Road Animation:** Watch **No treatment**, **Late slowdown**, and **Early staged advisory** run simultaneously on the exact same seeded vehicle arrivals, with vehicle classes (motorcycles, cars, trucks), non-compliant markers, moving advisory signposts, glowing abrupt-braking flares (`< −3.0 m/s²`), playback speed (`0.5×–4×`), and a timeline scrubber.
3. **Engineering Plots & Candidate Comparison:** Speed-vs-distance curves with min–max seed ribbons, abrupt-braking location histogram, per-seed spread plots, and a **candidate advisory start distance sweep** comparing trade-offs and letting you click any distance to apply it.
4. **Engineer-Readable Report Export:** One-click **Export PDF / Report** opens a clean print/PDF-ready screening report containing inputs, kinematics, model label, treatment summary, embedded speed-vs-distance SVG chart, candidate sweep table, verified SUMO benchmark reference, trade-offs, failure modes, and a field-validation checklist. Raw **CSV** and **JSON** downloads are also included.
5. **Verified Eclipse SUMO Benchmark (`village_lab.py` → `docs/results.json`):** Shown in a **separate, clearly labeled section** on the site with `0%`, `50%`, and `100%` compliance tabs — never mixed with browser exploratory calculations.
6. **Your Site Data:** Name a crossing, record survey date and method, then import a local CSV of individual spot speeds from the approach and crossing. The browser fits baseline speed and, with at least 100 training approach observations, speed spread. It displays errors on independent observations. Apply the fitted inputs to the exploratory lab, save and reopen the site project, or export the baseline check. No file is uploaded.
7. **Independent Indian Traffic Baseline Check:** A published Chennai vehicle-trajectory dataset supplies a reproducible, held-out comparison of measured and simulated untreated speeds. Fitting speed spread on training vehicles reduces the downstream p85 error from **−4.60 to −0.07 km/h** on untouched vehicles; the fitted spread hits the allowed maximum and downstream mean error remains **+1.16 km/h**. This urban arterial check does not validate treatment effectiveness.
8. **Decision Support Gate:** Shows the shortest tested distance meeting explicit *prototype* speed, braking and deceleration thresholds, or states that none passes. A site-specific candidate is withheld until local survey sample size and independent baseline fit pass stated checks. Even then the result is **for engineer review**, never installation approval.

## Use measurements from your own crossing

Download `docs/survey-template.csv` and enter one row per observed vehicle:

```csv
location,vehicle_class,speed_kmh
approach,motorcycle,72
crossing,car,64
```

The two rows above illustrate the **format only**; they are not field observations. Use `approach` or `crossing` for location, and `motorcycle`, `car`, or `truck` for class. Collect at least 30 observations at each point. The import accepts independent spot-speed observations, so vehicles do not need to be matched between points. Do not include names, registration plates or other personal information. The browser holds the CSV in memory and does not send it to a server.

The tool uses 80% of **approach** observations for training and 20% as a deterministic holdout. All crossing observations remain independent because none are used to fit the model. Training approach mean selects the approach-speed setting; with at least 100 training observations, training approach p85 also selects driver speed spread. The check shows differences for held-out approach mean and p85, crossing mean and crossing p85. The file does not establish traffic volume, road geometry, driver compliance, crash outcomes or treatment effectiveness. The resulting check is **baseline-only**; it is not approval to install an advisory. The current CSV parser models motorcycles, cars and trucks only and flags other classes as unsupported. A crossing p85 estimated from fewer than 100 observations should be treated as especially uncertain.

Use **Save site project** to download a local JSON containing site details, measurements and the lab settings used for the check. **Open saved project** restores those settings and reruns the baseline check and exploratory comparison. If you change lab assumptions later, use **Recheck with current lab assumptions** before exporting the check or report.

## Reproduce the measured Indian traffic check

Download **Part 1** of [Md Shafiul Azam's reconstructed Chennai trajectory dataset](https://zenodo.org/records/18341896) (CC BY 4.0). The source is a six-lane divided urban arterial recorded on 13 February 2014, 2:45–3:00 PM. Place its workbook outside this repository, then run:

```powershell
python scripts/build_chennai_observed.py path/to/part1.xlsx docs/chennai-observed.json
node scripts/build_chennai_comparison.js
```

The extraction uses one interpolated speed per vehicle at 60 m and 155 m, accepting only intervals with unadjusted `Flag=0` endpoints. It excludes vehicle classes unsupported by the current simulator and vehicles missing either valid measurement. Vehicle ID modulo 5 puts 229 of 1,127 paired motorcycles/cars/trucks in a holdout set. The other 898 vehicles select model approach speed, speed spread and motorcycle share; the holdout contributes no fitting data. The comparison runs the **no-treatment** browser model for 10 seeds at an assumed 1,000 veh/h. Mean-only fitting underestimates downstream p85 by **4.60 km/h**. Fitting training speed spread reduces that held-out p85 error to **0.07 km/h**, while the downstream mean is **1.16 km/h too high**. The spread fit reaches the maximum 3× setting. The model's lane count, class mix and traffic volume do not match the Chennai road; this is a stress test of baseline speed behavior, not a calibration for a rural crossing or a test of advisory performance. Derived numbers and provenance are in `docs/chennai-comparison.json`; the raw workbook stays at its original source.

## Prototype decision rule

The decision panel inspects the candidate-distance sweep and chooses the shortest tested distance with model p85 no more than 5 km/h above the chosen target, at most 2 abrupt-braking vehicles per run, and at most 2 m/s² required uniform deceleration. These thresholds are transparent **prototype screening settings, not IRC standards**. With no site survey, it labels the candidate exploratory and withholds a site recommendation. For a candidate to reach *engineer review*, it also requires a named and dated local survey, at least 100 training approach speeds, 20 held-out approach speeds and 100 crossing speeds, independent baseline mean and crossing p85 errors within 5 km/h, and no model-boundary fit. Geometry, visibility, classified counts, pedestrian demand and treatment response still need an engineer's field review.

## Published field observations (separate from the model)

The [PMGSY-hosted rural-road signage study](https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27) reports before-and-after spot-speed summaries for seven named Gujarat sites. Mean speeds decreased at six sites, but **Palsana Baleshwar increased from 24.2 to 30.8 km/h** (p85: 30.6 to 36.8 km/h). The selected values and provenance are in `docs/field-evidence.json` and shown on the live site. These are real observations after signage and road-furniture work, **not measurements of this project's advisory**. The published summary lacks individual trajectories, site-level sample sizes, and treatment placement, so it cannot calibrate or validate our speed-transition simulator. It demonstrates why an after-survey is required.

## Verified Eclipse SUMO Results (10 seeds, audited)

Assumed synthetic scenario: `80 km/h` approach → `30 km/h` target crossing speed, `45 m` late zone, `160 m` upstream advisory start, `400 m` approach, `0.28 veh/s` two-way Poisson arrivals (`~1,008 veh/h`), mix `42%` motorcycles / `45%` cars / `13%` trucks, `58.8` measured vehicles/run mean.

| Treatment (100% compliance, 10 seeds) | Crossing Mean ± SD | Crossing p85 ± SD | Abrupt Braking (< −3.0 m/s²) | Motorcycle Abrupt Braking | TTC < 2 s | Headway < 2 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **No treatment** | 80.33 ± 1.93 km/h | 88.47 ± 2.58 km/h | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 | 21.2 ± 6.66 |
| **Late slowdown (45 m)** | 35.72 ± 1.31 km/h | 45.54 ± 2.64 km/h | 56.4 ± 7.63 | 24.5 ± 3.60 | 0.0 | 23.2 ± 7.07 |
| **Early advisory (160 m)** | 34.22 ± 0.45 km/h | 35.76 ± 0.46 km/h | 0.6 ± 0.52 | 0.4 ± 0.52 | 0.0 | 24.4 ± 6.54 |

Compliance sensitivity (Eclipse SUMO 1.29.0, 5 seeds):

| Compliance | Late crossing mean / p85 | Late abrupt braking | Early crossing mean / p85 | Early abrupt braking |
| --- | ---: | ---: | ---: | ---: |
| **0%** | 80.29 / 87.47 km/h | 0.0 | 80.29 / 87.47 km/h | 0.0 |
| **50%** | 52.90 / 80.70 km/h | 35.4 | 49.87 / 79.34 km/h | 2.6 |
| **100%** | 35.43 / 45.16 km/h | 57.2 | 34.25 / 35.64 km/h | 0.8 |

Notice two honest trade-offs:
1. At **50% compliance**, the **85th-percentile crossing speed stays ~79–81 km/h**, showing why passive signage alone cannot be assumed effective for non-compliant drivers.
2. As vehicles slow down into platoons, **short time headway (< 2 s)** ticks up slightly (`21.2` → `24.4` vehicles/run at 100% compliance) even though TTC `< 2 s` remained `0.0`.

## Audit Findings & Fixes Made

Before changing `village_lab.py`, the original checked-in `docs/results.json` was reproduced bit-for-bit (`EXACT MATCH: True`) with Eclipse SUMO 1.29.0. Auditing the original script uncovered five real issues, all fixed in the current version:

1. **Legacy `short_headway_vehicles` mislabel:** It actually computed `gap / closing < 2.0` (Time-To-Collision `< 2 s`), not time headway (`gap / speed < 2.0`). Fixed by reporting `ttc_under_2s_vehicles` and `short_headway_under_2s_vehicles` separately.
2. **Legacy `gradual_slowdown` distance offset bug:** It used hard-coded `offset = {"w_a": 115, "a_b": 0, "b_j": 0}`, targeting `30 km/h` 45 m early at node `b` and jumping upward on entering `b_j`. Fixed using actual compiled SUMO lane lengths (`traci.lane.getLength`).
3. **Incomplete abrupt-braking coverage:** Legacy runs skipped outer edges (`w_a`, `e_d`). Fixed to monitor the entire approach.
4. **0% compliance & step-clamp artifacts:** Using lane speed limits on `b_j` prevented non-compliant vehicles from ignoring the late limit, and hard-clamping fast motorcycles (`speedFactor=1.08`) to `22.22 m/s` caused artificial single-step braking. Fixed with per-vehicle TraCI compliance and vehicle-matched entry speeds.
5. **Truncated speeds & floor percentile:** Replaced `22.22`/`8.33` with exact `km/h / 3.6`, and replaced floor p85 indexing with standard linear interpolation (R type 7 / NumPy default).

## Architecture

- `village_lab.py` — Reproducible Eclipse SUMO (TraCI) experiment generator with CLI arguments, network/route builder, compliance sensitivity sweep, SD/min/max stats, and metadata writer.
- `docs/sim-engine.js` — Zero-dependency deterministic **browser exploratory model** (IDM-inspired longitudinal car-following, Mulberry32 seeded PRNG, identical demand across treatments, candidate distance sweep). **Clearly labeled separately from SUMO.**
- `docs/index.html`, `docs/styles.css`, `docs/app.js` — Responsive, phone-friendly static web app with 3-treatment `<canvas>` animation, SVG plots, SUMO benchmark section, and print/PDF report exporter.
- `docs/results.json` — Checked-in verified Eclipse SUMO 1.29.0 output snapshot (10 seeds + 5-seed compliance sensitivity).
- `tests/test_village_lab.py` & `tests/test_sim_engine.js` — Automated unit, physics, determinism, and schema tests for both models.
- `submission/` — Hackathon idea document (`IDEA.md`), 9-slide pitch deck (`PITCH.md`), and 2-minute demo script (`DEMO_SCRIPT.md`).

## Run Locally & Reproduce SUMO

Python 3.10+ (tested on Python 3.12.6) and Node.js (for JS tests) are recommended. On Windows, `requirements.txt` installs `eclipse-sumo==1.29.0`, `traci==1.29.0`, and `sumolib==1.29.0`.

```powershell
# 1. Install Python dependencies (includes SUMO binaries on Windows)
python -m pip install -r requirements.txt

# 2. Reproduce verified Eclipse SUMO results (10 seeds + 0/50/100% compliance sweep)
python village_lab.py --seeds 10 --compliance-sweep 0.0,0.5,1.0 --sweep-seeds 5 --output docs/results.json

# 3. Run automated tests (Python + JavaScript)
python -m pytest -v tests/test_village_lab.py
node tests/test_sim_engine.js
node tests/test_site_data.js

# 4. Serve the interactive site locally
python -m http.server 8000 --directory docs
```

Open [http://localhost:8000](http://localhost:8000). A custom SUMO scenario can be run with CLI flags, e.g.:

```powershell
python village_lab.py --approach-speed-kmh 100 --target-speed-kmh 30 --inner-zone-m 50 --advisory-start-m 220 --motorcycle-share 0.35 --car-share 0.50 --truck-share 0.15 --compliance 0.7 --seeds 10 --output custom_results.json
```

## Deployment (GitHub Pages)

The static app deploys directly from `main` → `/docs` with zero build step.  
Live URL: `https://niswan028.github.io/repo-1850/`

In GitHub repository **Settings → Pages**: Source **Deploy from a branch**, Branch **`main`**, Folder **`/docs`**.

## Honest Assumptions, Limitations & Failure Modes

- **Two distinct models:** Interactive sliders in the browser run a fast deterministic JavaScript model (**browser exploratory model**). Only `docs/results.json` comes from Eclipse SUMO. Never present browser calculations as SUMO output.
- **Synthetic scenario, not field data:** Road geometry, speeds, vehicle mix (`42% / 45% / 13%`), and arrival rate are assumptions — not measured data from any specific village.
- **No crash or injury prediction:** The prototype reports simulation proxies (speed near crossing, p85, abrupt deceleration `< −3.0 m/s²`, TTC `< 2 s`, headway `< 2 s`). It does **not** claim measured crash reduction, lives saved, pedestrian injury prediction, or real-world effectiveness.
- **Where the model may fail:**
  - *Low driver compliance* — passive signage alone may leave p85 speeds near highway speed.
  - *Night, glare, fog, dust, or vegetation* — reduced visibility delays perception and braking onset.
  - *Rain or loose/rutted pavement* — dry-road braking limits (`3.5–4.5 m/s²`) overestimate grip, especially for two-wheelers.
  - *Road geometry & grade* — straight, flat, single-lane two-way road assumed; curves, downhill grades, culverts, and sightline crests are unmodelled.
  - *Uncalibrated mixed traffic & behavior* — no buses, three-wheelers, tractors, overtaking, wrong-way riding, livestock, or pedestrian crossing interactions.
- **Next step before any real deployment:** Instrument one real village crossing (geometry, classified counts, day/night speed distributions by class, baseline braking/compliance), recalibrate the model, and review with a road authority engineer under applicable IRC standards.

## Credits & License

Original application code built on [Eclipse SUMO](https://sumo.dlr.de/) (EPL-2.0), [TraCI](https://sumo.dlr.de/docs/TraCI.html), and [sumolib](https://sumo.dlr.de/docs/Tools/Sumolib.html). The browser exploratory model adapts longitudinal car-following concepts from the Intelligent Driver Model (Treiber, Hennecke, & Helbing, 2000). National context figures (70.8% rural road deaths in 2024; ~70% crashes linked to overspeeding) come from the supplied Road Safety Innovation Challenge 2027 brief. No external traffic dataset is included.
