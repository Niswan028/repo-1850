# Village Speed Lab

**Where should a village slowdown begin?** Village Speed Lab lets a road engineer test advisory placement before installing signs: compare crossing speeds, braking, pedestrian encounter exposure, driver compliance, and cost across candidate distances under matched demand.

**Road Safety Innovation Challenge 2027 · Theme: Safer Speeds on Rural Roads and Highways**

[**Open the working prototype**](https://niswan028.github.io/repo-1850/)

![Live Village Speed Lab showing road inputs, the synchronized three-treatment animation, and crossing-speed results](docs/assets/lab-overview.png)

> **Scope:** This is a working **engineering screening prototype**. Its interactive traffic outcomes are simulated. The app does not estimate crashes or approve a road treatment. A field survey and road-authority review are required before a pilot.

## Judge it in two minutes

1. **Open the [lab](https://niswan028.github.io/repo-1850/#workbench).** Three treatments animate side by side on identical seeded vehicle and pedestrian arrivals. Change the advisory distance or compliance, then select **Run Simulation**.
2. **Inspect [pedestrian exposure and the 25/50/75% compliance sweep](https://niswan028.github.io/repo-1850/#pedestrians).** Read the mean and per-seed range, including cases where the advisory fails the screen.
3. **Inspect [Compare Distances](https://niswan028.github.io/repo-1850/#sweep).** The candidate panel compares speed, braking, encounter exposure, visibility and editable scenario cost; it withholds a site recommendation when evidence is missing.
4. **Inspect the [published NH-234 crossing case](https://niswan028.github.io/repo-1850/#public-case).** Its observed pedestrian count is usable, while site speeds, width, sight distance and compliance remain unknown. The [public field evidence register](submission/FIELD_EVIDENCE.md) also documents a Gujarat village-highway study with speed summaries and crossing counts at the same sites. The separate Chennai dataset checks only the untreated baseline.

No account, installation, or API key is needed to use the hosted app.

## The decision this prototype supports

A high-speed rural approach can reach a village crossing before drivers have enough distance to slow smoothly. An advisory that starts close to the crossing may produce a lower crossing speed **and** abrupt braking upstream. That trade-off matters in mixed traffic, especially for motorcycle riders.

Village Speed Lab tests **the start and shape of the slowdown**. It presents three treatments on the same vehicle and pedestrian arrival schedules: **no treatment**, a **late zone**, and an **early staged advisory**. Engineers can sweep candidate start distances and inspect p85 speed, braking and modeled pedestrian encounters. The model does **not** simulate yielding, gap choice, injury or measured crash reduction.

## What is working now

| Capability | What you can inspect or do |
| --- | --- |
| Interactive browser lab | Adjust approach and target speeds, advisory start, vehicle and pedestrian demand, road width, sight distance, compliance, scenario cost, and random seeds. |
| Synchronized road animation | See motorcycles, cars, trucks and pedestrians across three treatments with matched arrivals, braking markers, replay and scrubbing. |
| Engineering comparison | Explore crossing mean and p85, abrupt braking, pedestrian encounter exposure with seed ranges, a 25/50/75% compliance sweep, and candidate placement costs. |
| Your site data | Import a local spot-speed CSV, fit an untreated baseline on training approach observations, and display errors on untouched observations. Save and reopen the site project. The survey stays in the browser. |
| Decision gate | Show the lowest scenario-cost tested distance passing explicit **prototype** thresholds, or explain why a site recommendation is withheld. Passing means **candidate for engineer review**, never permission to install. |
| Evidence and exports | View a separately labeled Eclipse SUMO snapshot, a held-out Chennai baseline check, published rural-road context, a printable engineer report, and CSV/JSON exports. |

![Live candidate-distance comparison showing the explicit decision panel and speed-versus-braking charts](docs/assets/candidate-sweep.png)

## Evidence, with the boundaries visible

### 1. Eclipse SUMO experiment — pedestrians and placement

The checked-in [SUMO 1.29.0 output](docs/results.json) comes from [the Python/TraCI experiment](village_lab.py), separately from the browser slider model. Its reference scenario uses an **80 km/h approach**, **30 km/h target**, **120 synthetic pedestrians per hour**, and **50% driver compliance**. Each seed reuses the same vehicle and pedestrian departures across no treatment, late slowdown, and early advisory. Pedestrians use explicit crossings and may wait for traffic gaps. The output reports crossing speed, braking, pedestrian near-encounters, and pedestrian wait time, plus **25%, 50%, and 75% compliance** sensitivity and a multi-distance placement sweep.

SUMO's pedestrian near-encounter is a **vehicle within two seconds of the crossing while a pedestrian occupies a crossing edge**, counted once per vehicle–pedestrian pair. It is not a collision or injury prediction. The placement screen also compares p85 speed, braking, encounters, and an editable scenario cost. A lower vehicle speed can coincide with worse pedestrian waiting or encounter exposure; the checked-in per-seed runs show that trade-off directly.

| 10-seed SUMO treatment, 50% compliance | Crossing p85 | Abrupt braking/run | Pedestrian near-encounters/run | Mean pedestrian wait |
| --- | ---: | ---: | ---: | ---: |
| No treatment | 88.25 km/h | 0.5 | 1.1 | 11.75 s |
| Late slowdown at 45 m | 78.91 km/h | 35.7 | 1.8 | 17.95 s |
| Early advisory at 160 m | 75.96 km/h | 2.8 | 1.9 | 24.86 s |

**The early advisory fails the pedestrian exposure screen in this run.** All four tested placements (100, 160, 260, 320 m) fail the prototype screen at 50% compliance. The app lists each failed gate by distance and withholds a sign-placement recommendation. In the **10-seed** placement sweep, 260 m lowers near-encounters to 0.8/run (baseline 1.1), yet p85 is still 74.54 km/h against the 35 km/h screen. This is an engineering result, not a claim that signage alone makes the crossing safe. See [all runs and ranges](docs/results.json) and the corrected [submission abstract](submission/IDEA.md) and [judge pitch](submission/PITCH.md).

### 2. Held-out Chennai trajectories — untreated baseline check only

The [reconstructed Chennai trajectory dataset](https://zenodo.org/records/18341896) supplies **1,127 usable paired vehicles** from a **six-lane urban arterial**, with **898 training** and **229 untouched holdout** vehicles. Training vehicles select approach speed, motorcycle share, and speed spread for the **no-treatment browser model**. On the holdout, downstream p85 error changes from **−4.60 km/h** with mean-only fitting to **−0.07 km/h** after fitting speed spread. The downstream mean error remains **+1.16 km/h**, and the fitted spread reaches the model's **3× upper boundary**.

That is evidence about baseline speed behavior under a domain mismatch. **It does not validate the advisory or represent a village-crossing trial.** The [derived comparison and method](docs/chennai-comparison.json) are checked in; the licensed raw workbook remains at its [source](https://zenodo.org/records/18341896).

### 3. Published village-crossing and Gujarat road measurements — external context

A [Central Road Research Institute study of NH-8 village crossings](https://onlinepubs.trb.org/onlinepubs/conferences/2011/RSS/3/Advani%2CM.pdf#page=8) published radar vehicle-class mean speeds and pedestrian counts at the **same** Vav and Pipodara sites. Vav recorded 760 daily crossings with car/jeep/van mean speeds of 81.5–84 km/h across four points; Pipodara recorded 769 and corresponding means of 78.2–82 km/h. These are older four-/six-lane highway sites with no raw speed observations or measured sign compliance. They support the **problem case**, not a single-lane model calibration or treatment validation. See the [source-by-field evidence register](submission/FIELD_EVIDENCE.md).

A [PMGSY-hosted study of rural-road signs and markings](https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27) reports lower mean speed at six of seven listed sites; **Palsana Baleshwar increased from 24.2 to 30.8 km/h**. Those [site summaries](docs/field-evidence.json) concern different roads and interventions. They show why a local after-survey matters; they are **not validation of this prototype's treatment predictions**.

## Use your own crossing measurements

Download the [CSV template](docs/survey-template.csv) and enter **one vehicle per row**:

```csv
location,vehicle_class,speed_kmh
approach,motorcycle,72
crossing,car,64
```

Those two rows illustrate the format only; they are **not field data**. The parser accepts `approach` or `crossing`, and `motorcycle`, `car`, or `truck`. It needs at least **30 observations at each point** to import. Independent spot speeds are fine; the same vehicle need not be observed twice. Do not include names or registration plates.

The app reserves **20% of approach observations** as a deterministic holdout and keeps **all crossing observations** out of fitting. It fits approach speed and motorcycle share from training data; with at least **100 training approach observations**, it also fits speed spread against training p85. The independent check displays approach mean/p85 and crossing mean/p85 errors. Survey import does **not** establish traffic volume, geometry, sign compliance, or treatment response.

The [screening rule](docs/decision.js) tests candidate distances for **p85 ≤ target + 5 km/h**, **at most 2 abrupt-braking vehicles/run**, **required deceleration ≤ 2 m/s²**, adequate assumed sign visibility, and pedestrian encounter counts no higher than the matched baseline. These are **prototype settings, not IRC standards**. Candidates are sorted by editable scenario cost. A site candidate reaches *engineer review* only when site name, date and method are recorded; measured width, sight distance, pedestrian count and compliance are applied; the fitted baseline inputs are applied; traffic volume is checked; the speed sample sizes and held-out errors pass; and no model-boundary warning remains. A passing screen still requires a road-authority engineer's field review.

### Published crossing anchor and its missing inputs

The [MoRTH DPR for NH-234, km 31/0 near Abirami College](https://ofbcipher.s3.amazonaws.com/tendersDataFiles/eprocure.gov.in/2018_IHQ_329793_1/DPRMainReportpartI.pdf#page=87) records an eight-hour pedestrian survey on 21 December 2016. Its busiest listed hour, 16:00–17:00, has **51 crossings**. The app's “Load pedestrian count” button applies 51 ped/h. The DPR does **not** provide exact-crossing spot speeds, vehicle mix, width, sight distance or driver compliance, so every other control remains a scenario assumption. This is a real demand anchor, not a calibrated site or an engineer-approved placement.

The **browser model** samples independent crossing attempts and walking speeds, then counts vehicle passages through the occupied lane within a 1.5-second buffer. It does not model pedestrian gap choice or driver yielding. **SUMO** runs pedestrian trips through explicit crossing edges and models waiting for gaps. Neither encounter definition establishes collision probability. Seed ranges show variability across simulated arrivals, not confidence intervals. The cost formula is an editable installed-sign allowance plus a per-100-m survey allowance, not a market quotation.

## Run and verify locally

The interactive site is static and has no build step:

```powershell
git clone https://github.com/Niswan028/repo-1850.git
cd repo-1850
python -m http.server 8000 --directory docs
```

Open **http://localhost:8000**. The browser model runs without Python packages. For the separate SUMO experiment and automated checks:

```powershell
python -m pip install -r requirements-dev.txt
python village_lab.py --seeds 10 --sweep-seeds 3 --placement-seeds 10 --compliance-sweep 0.25,0.5,0.75,1.0 --candidate-distances 100,160,260,320 --output docs/results.json
python -m pytest -v
ruff check village_lab.py scripts/ tests/
node tests/test_sim_engine.js
node tests/test_site_data.js
node tests/test_decision.js
node tests/test_exports.js
```

On Windows, `requirements.txt` installs Eclipse SUMO 1.29.0 along with TraCI and sumolib; on other systems, install the matching SUMO binary separately. `requirements-dev.txt` adds `pytest`, `ruff`, and `openpyxl` for running checks and extracting the Chennai workbook. Node.js is used for the JavaScript checks and Chennai comparison reproduction, **not** for hosting the app. GitHub Actions runs Python and JavaScript checks automatically on every push and pull request to `main`.

To reproduce the Indian traffic baseline, download **Part 1** of the [Chennai dataset](https://zenodo.org/records/18341896) under its **CC BY 4.0** license and run:

```powershell
python scripts/build_chennai_observed.py path/to/part1.xlsx docs/chennai-observed.json
node scripts/build_chennai_comparison.js
```

The extractor interpolates one speed per vehicle at **60 m and 155 m**, accepts unadjusted `Flag=0` endpoints, and keeps supported motorcycle, car and truck pairs. Vehicle ID modulo 5 defines the holdout before fitting. The comparison uses ten no-treatment browser seeds and an **assumed** 1,000 veh/h; see [the generated JSON](docs/chennai-comparison.json) for provenance and exact errors.

## Repository map

| Path | Purpose |
| --- | --- |
| [`docs/`](docs/) | Static GitHub Pages app (`index.html`, `styles.css`, `app.js`), modular JS engines (`sim-engine.js`, `decision.js`, `site-data.js`, `utils.js`, `charts.js`, `report-export.js`, `site-data-ui.js`, `chennai-benchmark.js`), screenshots (`docs/assets/`), template CSV, and checked-in evidence snapshots. |
| [`village_lab.py`](village_lab.py) | Reproducible Eclipse SUMO/TraCI pedestrian and vehicle experiment, compliance sensitivity, and placement sweep. |
| [`scripts/`](scripts/) | Chennai trajectory extraction (`build_chennai_observed.py`) and held-out baseline comparison (`build_chennai_comparison.js`). |
| [`tests/`](tests/) | Python and JavaScript checks for simulation invariants, parameter bounds, survey splitting, calibration, decision abstention, charts, and safe exports. |
| [`submission/`](submission/) | Reviewer summaries (`IDEA.md`, `PITCH.md`), [public field evidence register](submission/FIELD_EVIDENCE.md), and [one-crossing survey plan](submission/FIELD_SURVEY.md). |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Automated Python, JavaScript, Chennai reproduction, and local-link verification on pushes and pull requests. |
| [`pyproject.toml`](pyproject.toml), [`eslint.config.mjs`](eslint.config.mjs), [`.editorconfig`](.editorconfig) | Consistent Python/JS formatting and lint rules. |

The live site deploys from **`main` → `/docs`** through GitHub Pages. The source and checked-in evidence snapshots are public; local survey CSVs are processed in the browser and are not uploaded by the site.

## Limits and next field step

The browser model assumes a straight, flat two-way single-lane corridor and simplified motorcycles, cars, trucks and independently crossing pedestrians. It omits three-wheelers, buses, tractors, overtaking, wrong-way riding, pedestrian gap selection, yielding, curves, grades, fog and wet or loose-surface grip. SUMO adds modeled pedestrian trips and gap waiting but still uses synthetic demand and simple geometry. Simulated speed, braking and encounter proxies **cannot** be converted into lives saved, crash reduction, or injury estimates.

The next test is **one instrumented village crossing** using the [measurement plan](submission/FIELD_SURVEY.md): survey geometry, sight distance, classified counts, day/night speeds, braking, compliance, and pedestrian movements; calibrate the model; then have a road-authority engineer review the treatment under applicable IRC requirements. If approved, run a documented before/after field pilot. Published crossing speeds and pedestrian counts from Gujarat are useful context, but do not close this site-specific gap.

## Sources and credits

Village Speed Lab's application code is original to this project. The offline benchmark uses [Eclipse SUMO](https://sumo.dlr.de/) (EPL-2.0), [TraCI](https://sumo.dlr.de/docs/TraCI.html), and [sumolib](https://sumo.dlr.de/docs/Tools/Sumolib.html). The browser model is inspired by the [Intelligent Driver Model](https://doi.org/10.1103/PhysRevE.62.1805). External traffic observations are credited to [Md Shafiul Azam's Chennai dataset](https://zenodo.org/records/18341896), the [CRRI NH-8 village-crossing study](https://onlinepubs.trb.org/onlinepubs/conferences/2011/RSS/3/Advani%2CM.pdf), and the [PMGSY-hosted Gujarat study](https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27). No raw external traffic workbook is committed to this repository.
