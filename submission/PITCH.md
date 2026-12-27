# Village Speed Lab — Nine-Slide Judge Pitch

**Road Safety Innovation Challenge 2027 · Safer Speeds on Rural Roads and Highways**
**Live prototype:** https://niswan028.github.io/repo-1850/
**Evidence:** [SUMO runs](../docs/results.json) · [simulation code](../village_lab.py) · [idea abstract](IDEA.md) · [public field evidence](FIELD_EVIDENCE.md) · [field survey plan](FIELD_SURVEY.md)

## 1 — The hook: our sign failed its own test

“We tested four upstream placements at 50% driver compliance. **None passed.** Our product tells the engineer that before anyone installs a sign and assumes the crossing is safe.”

Show the live **SUMO placement comparison** with the four failed rows and their reasons. The output is an engineering screen, not a road approval.

## 2 — The decision at a village crossing

An 80 km/h rural approach can reach a pedestrian crossing before drivers have slowed smoothly. A late sign can trigger abrupt braking; an early sign may still leave a fast non-compliant tail. A placement must be judged against **crossing p85, braking, pedestrian encounters, visibility, and cost** together.

## 3 — What works in the prototype

Change speed, traffic mix, pedestrian flow, road width, sight distance, compliance, and advisory distance in the [live lab](https://niswan028.github.io/repo-1850/#workbench). Watch matched vehicle and pedestrian arrivals across three treatments. Inspect seed ranges, the 25/50/75% compliance sweep, candidate-distance table, decision gate, and downloadable report. No account or installation is needed.

**User:** a road authority, concessionaire, or safety-audit engineer screening a crossing before committing to a treatment. **Novelty:** the tool can reject sign-only placement and show each failed gate, including pedestrian exposure. The safety pathway is a lower fast-speed tail without a new braking or pedestrian conflict burden; it has not been measured in the field.

## 4 — Two models, clearly separated

The browser runs a fast **exploratory** traffic model with independent pedestrian crossing attempts. A separate [Eclipse SUMO 1.29.0 experiment](../village_lab.py) runs actual pedestrian trips on explicit crossing edges and lets pedestrians wait for gaps. Both use synthetic demand. The app labels the engines separately; browser numbers are not presented as verified SUMO outputs.

## 5 — The 10-seed SUMO result at 50% compliance

Synthetic scenario: 80 → 30 km/h, 120 pedestrian departures/hour, 42% motorcycles, 45% cars, 13% trucks.

| Treatment | Crossing p85 | Abrupt brakes/run | Pedestrian near-encounters/run | Mean pedestrian wait |
| --- | ---: | ---: | ---: | ---: |
| No treatment | 88.25 km/h | 0.5 | 1.1 | 11.75 s |
| Late 45 m zone | 78.91 km/h | 35.7 | 1.8 | 17.95 s |
| Early 160 m advisory | 75.96 km/h | 2.8 | 1.9 | 24.86 s |

**Say aloud:** “The early advisory improves speed and braking compared with a late slowdown. It does not improve modeled pedestrian exposure or waiting against the untreated baseline.” Near-encounters are not collisions.

## 6 — Four placements; no passing answer

The **ten-seed** SUMO placement sweep at 50% compliance tests 100, 160, 260, and 320 m. The baseline in those same seeds has **1.1 pedestrian near-encounters/run**.

| Start | Crossing p85 | Abrupt brakes/run | Pedestrian encounters/run | Screen |
| --- | ---: | ---: | ---: | --- |
| 100 m | 77.70 km/h | 16.50 | 2.40 | Fail: speed, braking, deceleration, encounters |
| 160 m | 75.96 km/h | 2.80 | 1.90 | Fail: speed, braking, encounters |
| 260 m | 74.54 km/h | 1.50 | 0.80 | Fail: speed |
| 320 m | 71.86 km/h | 1.10 | 1.20 | Fail: speed, encounters |

The prototype withholds a sign-placement recommendation. Encounter ranges and all ten per-seed runs are visible in the app; these are still not precise risk estimates. Costs are editable allowances, not quotations.

## 7 — What the data does and does not verify

A [CRRI study](https://onlinepubs.trb.org/onlinepubs/conferences/2011/RSS/3/Advani%2CM.pdf#page=8) measured **radar vehicle-class mean speeds and pedestrian counts at the same village highway crossings**: Vav recorded 760 daily crossings with car/jeep/van mean speeds of 81.5–84 km/h across four points; Pipodara recorded 769 with corresponding means of 78.2–82 km/h. This is a published problem anchor, not intervention validation: the sites are four-/six-lane NH-8, and raw speeds, sign compliance and full geometry are unavailable. A separate [MoRTH DPR](https://ofbcipher.s3.amazonaws.com/tendersDataFiles/eprocure.gov.in/2018_IHQ_329793_1/DPRMainReportpartI.pdf#page=87) counted **51 crossings from 16:00–17:00** at NH-234 km 31/0; the app can load only that demand value. The [Chennai trajectory comparison](../docs/chennai-comparison.json) checks an untreated speed baseline on a different urban road. See the [field evidence register](FIELD_EVIDENCE.md).

## 8 — The next engineering decision

When a sign fails the screen, do not just move it farther upstream. Collect real crossing measurements and ask the road authority to assess physical speed-control and pedestrian treatments. Recalibrate the untreated model, test a stronger design, and compare before/after observations. Do not claim lives saved or crash reduction from these simulations.

## 9 — The ask

“Give us **one instrumented village crossing** and an engineer partner.” We need vehicle spot speeds at approach and crossing, classified counts, observed compliance, pedestrian movements and waiting, road width, sight distance, and day/night conditions. That field dataset is the missing step between this strong screening prototype and a defensible site-specific recommendation.

**Close with:** “The achievement is a tool that can reject a weak safety idea and show the evidence needed for a better one.”
