# Village Speed Lab

**Theme:** Safer Speeds on Rural Roads and Highways · Road Safety Innovation Challenge 2027

**One-line idea:** Test how far before a village crossing drivers should start slowing, using a transparent simulation of mixed rural traffic and an engineer-readable safety comparison.

## Why this matters

The challenge brief says 70.8% of Indian road deaths in 2024 were in rural areas and overspeeding was linked to about 70% of crashes. A village crossing on a fast road creates a sharp speed transition. A low-cost sign or painted advisory is only useful if its placement gives drivers enough distance to slow smoothly.

This project turns that placement question into a repeatable experiment. It compares:

1. **No treatment:** 80 km/h road.
2. **Late slowdown:** 30 km/h control only in the final 45 metres.
3. **Early advisory:** 30 km/h crossing target with a calculated advisory beginning upstream.

The initial demonstration uses an assumed mix of 42% motorcycles, 45% cars and 13% trucks, and repeats the same generated demand under all three treatments. It measures speed near the crossing, abrupt braking and short following gaps. These are **simulation proxies**, not estimated deaths prevented.

With ten seeded runs, the late treatment reaches 30.17 km/h mean speed near the crossing but averages 56 vehicles with abrupt braking per run. The early advisory reaches 30.86 km/h and averages 2.2 such vehicles per run under the model's full-compliance assumption. The baseline is 80.59 km/h. The full results, including per-seed runs, are in `docs/results.json`.

## Run it

Python 3.10+ is recommended. SUMO binaries must be installed and on PATH. On Windows, installing the Python package below also supplies the binaries in the user Python Scripts directory, which the script checks.

```powershell
python -m pip install -r requirements.txt
python village_lab.py --seeds 10
python -m http.server 8000 --directory docs
```

Open [http://localhost:8000](http://localhost:8000). The script generates `docs/results.json` from the actual simulation. It uses a temporary directory for generated SUMO networks and routes.

The static dashboard is deployable on GitHub Pages from the `docs` directory on `main`. In repository Settings → Pages, choose **Deploy from a branch**, then **main** and **/docs**. The simulation runs locally; GitHub Pages serves the checked-in result snapshot. The hosted page does not claim to run SUMO in the browser.

## What the prototype does and does not prove

The early advisory is a controlled **100% driver-compliance scenario** implemented with TraCI speed commands. The simulator road geometry is simplified, traffic is generated rather than observed, and there is no calibrated pedestrian behavior, weather, night visibility or measured crash outcome. Model results show the consequence of these assumptions. They are not evidence that a particular sign layout will reduce real crashes.

The next validation step is a pilot at one real village crossing: measure geometry and speed distributions by class, record whether drivers obey a staged advisory, calibrate the scenario and review the proposed speed profile with a road engineer. The deployer would be a road authority or highway concessionaire; the eventual intervention could be low-cost reflective signage and road markings after that review.

## Repository

- `village_lab.py`: generates networks and routes, runs Eclipse SUMO through TraCI, writes summary and per-seed results.
- `docs/index.html`: responsive judge-facing treatment comparison.
- `docs/results.json`: checked-in result snapshot for hosting.
- `submission/`: idea, short pitch and demo outline.
- `ANTIGRAVITY_PROMPT.md`: detailed continuation prompt.

## Credit and license

This prototype is original application code built on [Eclipse SUMO](https://sumo.dlr.de/), [TraCI](https://sumo.dlr.de/docs/TraCI.html) and [sumolib](https://sumo.dlr.de/docs/Tools/Sumolib.html). SUMO has its own EPL-2.0 license. No real traffic dataset is included. The challenge statistics above are from the supplied hackathon brief.
