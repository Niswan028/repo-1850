# Village Speed Lab — A Speed-Sign Decision That Can Say “No”

**Theme:** Safer Speeds on Rural Roads and Highways · Road Safety Innovation Challenge 2027
**Working prototype:** https://niswan028.github.io/repo-1850/
**Reproducible code and results:** https://github.com/Niswan028/repo-1850

## The problem

A village crossing on a fast rural road needs more than a sign that looks correctly placed. Some drivers ignore signs; others brake sharply; pedestrians may wait for gaps or face approaching vehicles. Installing a staged advisory without checking these trade-offs can create a false sense of safety. The decision for a road engineer is: **which upstream placement, if any, merits field review?**

The [NHAI Road Safety Audit Manual](https://nhai.gov.in/nhai/sites/default/files/2019-02/Road_Safety_Audit_Manual.pdf#page=66) cautions that crossings on high-speed roads need adequate advance warning and that low driver compliance can undermine priority-based pedestrian crossings.

## What we built

Village Speed Lab is a working, mobile-friendly screening tool with two visibly separate models:

- The **browser exploratory model** lets an engineer change approach and target speeds, mixed-traffic volume, pedestrian demand, crossing width, sight distance, compliance, sign distance, and cost assumptions. It animates matched vehicle and pedestrian arrivals, compares three treatments, runs a 25/50/75% compliance check, shows per-seed ranges, and exports a screening report.
- The **Eclipse SUMO 1.29.0 experiment** runs actual pedestrian trips through explicit crossing edges. Its vehicles and pedestrians are seeded identically across treatments. It records speed, abrupt braking, pedestrian near-encounters, pedestrian waiting, a compliance sensitivity analysis, and four sign placements. Its checked-in output is separate from browser calculations.
- The **decision gate** can withhold placement. A failing screen names the failed speed, braking, deceleration, or pedestrian-exposure conditions; it does not turn a simulated result into a road-authority approval.

**Novelty and safety pathway:** This is a placement decision that can reject a sign-only intervention when partial compliance or pedestrian exposure makes it weak. It checks the fast-speed tail and braking alongside pedestrian movement, then shows the engineer exactly which condition failed. The intended road-safety outcome is fewer high-speed approaches to pedestrian crossings without inducing severe braking; no crash or injury reduction has been measured.

**User and feasibility:** A road authority, concessionaire, or safety-audit engineer can run the hosted static app on a phone or laptop with no account or device installation. SUMO results can be reproduced from the repository. A site-specific recommendation still needs a field survey and professional review; the product does not control traffic signals or install signs automatically.

## The result judges should examine

The primary SUMO scenario is **synthetic**: 80 km/h approach, 30 km/h target, 120 pedestrian departures/hour, 42% motorcycles, 45% cars, 13% trucks, and **50% driver compliance**. Ten matched seeds give:

| Treatment | Crossing p85 | Abrupt-braking vehicles/run | Pedestrian near-encounters/run | Mean pedestrian wait |
| --- | ---: | ---: | ---: | ---: |
| No treatment | 88.25 km/h | 0.5 | 1.1 | 11.75 s |
| Late 45 m slowdown | 78.91 km/h | 35.7 | 1.8 | 17.95 s |
| Early 160 m advisory | 75.96 km/h | 2.8 | 1.9 | 24.86 s |

The early advisory reduces the speed tail and harsh braking relative to the late zone, **but it increases modeled pedestrian encounters and waiting relative to no treatment**. In the separate **ten-seed** SUMO placement sweep at 50% compliance, **none of 100, 160, 260, or 320 m passes** the prototype screen. At 260 m, near-encounters fall to 0.8/run against a matched baseline of 1.1, yet p85 remains 74.54 km/h against the 35 km/h screen. The output therefore withholds a sign-placement recommendation and directs the engineer to measure the real crossing and assess stronger speed-control or pedestrian treatments. Ten seeds still give limited precision for rare encounters; the tool shows ranges and per-seed rows instead of claiming certainty.

These encounter counts are a **near-time proxy**: a vehicle is within two seconds of the crossing while a pedestrian occupies a SUMO crossing edge. They are not crashes or predicted injuries. The installed-sign and survey costs are editable scenario allowances, not contractor quotes. See the [raw runs and placement failure reasons](../docs/results.json) and [SUMO implementation](../village_lab.py).

## Evidence boundary and real crossing

A [MoRTH corridor DPR](https://ofbcipher.s3.amazonaws.com/tendersDataFiles/eprocure.gov.in/2018_IHQ_329793_1/DPRMainReportpartI.pdf#page=87) reports **51 pedestrians crossing in the 16:00–17:00 hour** at NH-234 km 31/0 near Abirami College on 21 December 2016. The prototype can load that observed count. The same record does **not** provide exact-crossing approach speeds, vehicle mix, width, sight distance, or driver compliance. We have **not** invented those values or issued a site-specific placement for that crossing.

A separate [Central Road Research Institute study of NH-8 at Vav and Pipodara, Gujarat](https://onlinepubs.trb.org/onlinepubs/conferences/2011/RSS/3/Advani%2CM.pdf#page=8) reports **same-location radar spot-speed summaries and pedestrian crossing counts**. At Vav, the authors report 760 crossings over the surveyed day and mean car/jeep/van speeds of 81.5–84 km/h across four observation points; at Pipodara, they report 769 crossings and corresponding vehicle-class means of 78.2–82 km/h. This is stronger real-world evidence that fast traffic and village crossing demand coexist at the *same* sites. It is an older, four-/six-lane highway study, not a survey of this prototype's single-lane scenario; the paper does not supply raw vehicle speeds, measured sign compliance, or the site inputs needed to calibrate and validate our intervention. We therefore use it as a **published problem anchor**, not a passing placement result. See the [field evidence register](FIELD_EVIDENCE.md).

The [Chennai trajectory check](../docs/chennai-comparison.json) tests only the **untreated speed baseline** on an urban arterial. It does not validate a village intervention or pedestrian outcomes. The [Gujarat before/after study](https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27) is external context from different roads and treatments, not validation of this design.

## What is needed for deployment

At one actual village crossing, obtain raw approach and crossing spot speeds, classified vehicle flow, pedestrian crossings and gap waiting, observed driver compliance, road width, and sign sight distance. Calibrate the untreated baseline on training observations, check it on untouched observations, rerun compliance and placement scenarios, and have a road-safety engineer review any physical measure and a before/after pilot. **Published vehicle-class mean speeds exist for Vav and Pipodara; raw site speeds and measured sign compliance needed for this model are not available in this submission.**

The [one-crossing measurement plan](FIELD_SURVEY.md) specifies the data fields, minimum prototype sample gate, and review sequence.
