# One-Crossing Measurement Plan

**Purpose:** Turn Village Speed Lab's synthetic screen into a reviewable site assessment. This is a collection plan, not a claim that measurements already exist or that the model is validated.

## 1. Fix the site and geometry

Record road name, kilometre marker or coordinates, survey date, crossing centre, carriageway and shoulder widths, approach grade/curve, and the **available sight distance at each candidate sign location**. Photograph each view in both directions without identifiable faces or registration plates. Record how each distance was measured.

## 2. Measure movement on the same day

- Count vehicles by class and direction over the proposed peak period; record motorcycles, cars, trucks, buses, three-wheelers, farm/slow vehicles, and any wrong-way movement separately. The current model supports only motorcycle, car, and truck classes; report excluded traffic explicitly.
- Record pedestrian crossings by direction and hour, waiting time before entry, and whether people cross away from the marked point. Do not collect names or images of faces.
- Measure free-flow **approach speeds near 115 m** and **crossing speeds near 20 m** before the centre using radar or calibrated video timing. Export `location,vehicle_class,speed_kmh` rows for the app. Collect at least **125 approach and 100 crossing observations** to reach the prototype's held-out speed-check gate; more are needed for precise tails and class-specific estimates.
- Observe sign compliance separately if a sign is already present: define a compliant vehicle as one below the posted target at the crossing point, record the denominator and observed proportion by vehicle class and time period. For a proposed sign with no field installation, compliance remains an assumption; test multiple rates.

## 3. Run and review

Import the speed CSV, fill the site's width, sight distance, pedestrian count and observed compliance fields, and report all values with date and method. Fit only the untreated baseline on training approach observations; inspect held-out approach and crossing errors. Rerun the compliance and placement sweeps under the measured inputs. Export the engineer report with all failed gates and per-seed ranges. If no candidate passes, **withhold a sign placement** and request an engineer's assessment of physical speed-control and pedestrian options.

## 4. Validate any approved pilot

If the road authority approves a treatment, record installation details and repeat the same vehicle and pedestrian measures before and after at comparable times and conditions. Report non-compliance, braking, pedestrian waiting and near-conflicts, plus any adverse change. A before/after observation without a comparable control does not establish crash reduction or causal safety effectiveness.

**Current evidence gap:** The published NH-234 college crossing record supplies a peak pedestrian count only. A [CRRI NH-8 village study](FIELD_EVIDENCE.md) supplies vehicle-class mean spot speeds and crossing counts at Vav and Pipodara, but no raw speeds or measured sign compliance for this model. Neither source is a complete, recent survey of the prototype's single-lane crossing. The Chennai trajectory data are an untreated urban baseline check and must not be inserted as the village site's measurements.
