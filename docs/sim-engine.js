/**
 * Village Speed Lab — Browser Exploratory Micro-Simulation Engine
 *
 * Pure, deterministic JavaScript longitudinal traffic model for interactive
 * exploration in the browser. Inspired by the Intelligent Driver Model (IDM,
 * Treiber et al. 2000) with explicit mixed-traffic classes (motorcycle, car,
 * truck) and per-vehicle compliance assignments.
 *
 * IMPORTANT: This is a fast browser exploratory model, NOT Eclipse SUMO.
 * Verified SUMO outputs are stored separately in docs/results.json.
 * Outputs are synthetic simulation proxies, not real-world crash predictions.
 *
 * Units & thresholds:
 *   - Speeds: km/h in inputs/outputs, m/s internally (km/h / 3.6).
 *   - Distances: metres (m) upstream of crossing centre (0 m).
 *   - Time step: DT_SEC = 0.2 s; departure window = 180 s (default).
 *   - Abrupt braking proxy: acceleration < -3.0 m/s^2 on [0, approachLengthM - 10].
 *   - Proximity proxies: TTC < 2.0 s (`gap / closing`) and time headway < 2.0 s (`gap / speed`).
 *   - PRNG: Mulberry32 seeded deterministically per seed (`seed * 7919 + 104729`).
 *   - Exported metrics per seed: upstream_speed_mean_kmh, upstream_speed_p85_kmh,
 *     crossing_speed_mean_kmh, crossing_speed_p85_kmh, vehicles_measured,
 *     hard_braking_vehicles, hard_braking_motorcycles, hard_braking_pct,
 *     ttc_under_2s_vehicles, short_headway_under_2s_vehicles.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VillageSimEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HARD_BRAKE_THRESHOLD_MPS2 = -3.0;
  const DT_SEC = 0.2;
  const CROSSING_MEASURE_DIST_M = 20;
  const UPSTREAM_MEASURE_DIST_M = 115;
  const BIN_SIZE_M = 20;
  const MIN_DIST_M = -40; // past crossing
  const DEFAULT_APPROACH_LEN_M = 400;
  const DEPARTURE_WINDOW_S = 180;
  const MAX_SIM_TIME_S = 260;

  const VEHICLE_SPECS = {
    motorcycle: {
      length: 2.1,
      width: 0.85,
      maxAccel: 2.6,
      comfDecel: 2.4,
      maxDecel: 4.5,
      minGap: 1.4,
      headwayT: 1.15,
      speedMean: 1.05,
      speedSd: 0.06,
      speedMin: 0.88,
      speedMax: 1.20,
    },
    car: {
      length: 4.5,
      width: 1.8,
      maxAccel: 2.3,
      comfDecel: 2.2,
      maxDecel: 4.5,
      minGap: 2.0,
      headwayT: 1.25,
      speedMean: 1.02,
      speedSd: 0.05,
      speedMin: 0.88,
      speedMax: 1.16,
    },
    truck: {
      length: 9.0,
      width: 2.4,
      maxAccel: 1.2,
      comfDecel: 1.8,
      maxDecel: 3.5,
      minGap: 2.8,
      headwayT: 1.5,
      speedMean: 0.92,
      speedSd: 0.04,
      speedMin: 0.80,
      speedMax: 1.04,
    },
  };

  const DEFAULT_PARAMS = {
    approachSpeedKmh: 80,
    targetSpeedKmh: 30,
    innerZoneM: 45,
    advisoryStartM: 160,
    approachLengthM: DEFAULT_APPROACH_LEN_M,
    trafficVolumeVph: 1000, // total two-way flow (vehicles/hour)
    motorcycleShare: 0.42,  // fraction [0..0.9]
    speedVariationFactor: 1, // scales class-specific free-flow speed spread
    complianceRate: 0.80,   // fraction [0..1]
    pedestrianVolumePph: 120, // synthetic crossing attempts per hour
    crossingWidthM: 7.5,     // total carriageway width, two equal lanes
    sightDistanceM: 160,     // visible approach; screening only
    signCostInr: 5000,       // editable scenario allowance, not a supplier quote
    surveyCostPer100MInr: 1000,
    seeds: 10,
    departureWindowS: DEPARTURE_WINDOW_S,
  };

  /**
   * Seeded PRNG (Mulberry32). Returns uniform [0, 1).
   */
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function normalSample(rng, meanVal, sdVal) {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return meanVal + sdVal * z;
  }

  function mean(values) {
    if (!values.length) return null;
    let sum = 0;
    for (let i = 0; i < values.length; i++) sum += values[i];
    return sum / values.length;
  }

  function stdDev(values) {
    if (values.length < 2) return 0;
    const m = mean(values);
    let sq = 0;
    for (let i = 0; i < values.length; i++) {
      const d = values[i] - m;
      sq += d * d;
    }
    return Math.sqrt(sq / (values.length - 1));
  }

  /**
   * Linear-interpolation percentile (R type 7 / NumPy default).
   */
  function percentile(values, p) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    if (sorted.length === 1) return sorted[0];
    const idx = (clamp(p, 0, 100) / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    const frac = idx - lo;
    return sorted[lo] * (1 - frac) + sorted[hi] * frac;
  }

  function round(val, digits) {
    if (val === null || val === undefined || !Number.isFinite(val)) return null;
    const f = Math.pow(10, digits === undefined ? 2 : digits);
    return Math.round(val * f) / f;
  }

  function finiteOr(val, fallback) {
    if (val === null || val === undefined || valueIsBlank(val)) return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function valueIsBlank(val) {
    return typeof val === 'string' && val.trim() === '';
  }

  function normalizeParams(raw) {
    const p = Object.assign({}, DEFAULT_PARAMS, raw || {});
    p.approachLengthM = clamp(Math.round(finiteOr(p.approachLengthM, DEFAULT_APPROACH_LEN_M)), 260, 500);
    p.approachSpeedKmh = clamp(finiteOr(p.approachSpeedKmh, 80), 40, 120);
    p.targetSpeedKmh = clamp(finiteOr(p.targetSpeedKmh, 30), 15, Math.min(70, p.approachSpeedKmh - 5));
    p.innerZoneM = clamp(finiteOr(p.innerZoneM, 45), 20, 120);
    p.advisoryStartM = clamp(
      finiteOr(p.advisoryStartM, 160),
      p.innerZoneM + 15,
      p.approachLengthM - 40
    );
    p.trafficVolumeVph = clamp(finiteOr(p.trafficVolumeVph, 1000), 200, 2600);
    p.motorcycleShare = clamp(finiteOr(p.motorcycleShare, 0.42), 0, 0.9);
    p.speedVariationFactor = clamp(finiteOr(p.speedVariationFactor, 1), 0.5, 3);
    p.complianceRate = clamp(finiteOr(p.complianceRate, 0.80), 0, 1);
    p.pedestrianVolumePph = clamp(finiteOr(p.pedestrianVolumePph, 120), 0, 600);
    p.crossingWidthM = clamp(finiteOr(p.crossingWidthM, 7.5), 4, 24);
    p.sightDistanceM = clamp(finiteOr(p.sightDistanceM, 160), 20, 500);
    p.signCostInr = clamp(finiteOr(p.signCostInr, 5000), 0, 100000);
    p.surveyCostPer100MInr = clamp(finiteOr(p.surveyCostPer100MInr, 1000), 0, 100000);
    p.seeds = clamp(Math.round(finiteOr(p.seeds, 10)), 1, 30);
    p.departureWindowS = clamp(finiteOr(p.departureWindowS, DEPARTURE_WINDOW_S), 60, 300);

    const remaining = 1 - p.motorcycleShare;
    p.carShare = remaining * (0.45 / 0.58);
    p.truckShare = remaining * (0.13 / 0.58);
    return p;
  }

  /**
   * Generate identical vehicle demand schedule for a given seed and parameters.
   * All three treatments receive the exact same returned list of arrivals.
   */
  function generateDemand(seed, rawParams) {
    const p = normalizeParams(rawParams);
    const rng = createRng(seed * 7919 + 104729);
    const ratePerSec = p.trafficVolumeVph / 3600;
    const arrivals = [];
    let t = 0;
    let id = 0;
    while (t < p.departureWindowS) {
      const u = Math.max(1e-7, rng());
      t += -Math.log(u) / ratePerSec;
      if (t >= p.departureWindowS) break;
      const classRoll = rng();
      let kind = 'truck';
      if (classRoll < p.motorcycleShare) kind = 'motorcycle';
      else if (classRoll < p.motorcycleShare + p.carShare) kind = 'car';

      const spec = VEHICLE_SPECS[kind];
      const speedFactor = clamp(
        normalSample(rng, spec.speedMean, spec.speedSd * p.speedVariationFactor),
        Math.max(0.5, spec.speedMean + (spec.speedMin - spec.speedMean) * p.speedVariationFactor),
        Math.min(1.6, spec.speedMean + (spec.speedMax - spec.speedMean) * p.speedVariationFactor)
      );
      const direction = rng() < 0.5 ? 'east' : 'west';
      const complyRoll = rng();
      const reactionOffsetM = (rng() - 0.5) * 6; // ±3 m perception jitter
      arrivals.push({
        id: 'v' + id,
        index: id,
        kind,
        direction,
        departTime: t,
        speedFactor,
        complyRoll,
        reactionOffsetM,
      });
      id++;
    }
    return arrivals;
  }

  // Crossing attempts are held fixed across treatments and placement options.
  // Pedestrians walk without gap selection or vehicle yielding; conflict output
  // is therefore an exposure proxy, never a predicted collision count.
  function generatePedestrians(seed, rawParams) {
    const p = normalizeParams(rawParams);
    const rng = createRng(seed * 104729 + 170141);
    const people = [];
    if (p.pedestrianVolumePph === 0) return people;
    let t = 0;
    while (t < p.departureWindowS) {
      t += -Math.log(Math.max(1e-7, rng())) / (p.pedestrianVolumePph / 3600);
      if (t >= p.departureWindowS) break;
      people.push({ id: 'p' + people.length, startTime: t,
        walkSpeedMps: clamp(normalSample(rng, 1.2, 0.15), 0.8, 1.7),
        startsEastLane: rng() < 0.5 });
    }
    return people;
  }

  function pedestrianExposure(passages, people, crossingWidthM) {
    let conflictPairs = 0;
    let highSpeedPairs = 0;
    const peopleExposed = new Set();
    for (const ped of people) {
      const laneSeconds = crossingWidthM / (2 * ped.walkSpeedMps);
      for (const vehicle of passages) {
        const firstLane = vehicle.direction === 'east' ? ped.startsEastLane : !ped.startsEastLane;
        const laneStart = ped.startTime + (firstLane ? 0 : laneSeconds);
        const laneEnd = laneStart + laneSeconds;
        // A 1.5 s buffer on either side represents a short temporal clearance.
        if (vehicle.time >= laneStart - 1.5 && vehicle.time <= laneEnd + 1.5) {
          conflictPairs++;
          peopleExposed.add(ped.id);
          if (vehicle.speedKmh > 30) highSpeedPairs++;
        }
      }
    }
    return { pedestrian_conflict_pairs: conflictPairs,
      pedestrians_exposed: peopleExposed.size,
      high_speed_pedestrian_pairs: highSpeedPairs };
  }

  /**
   * Desired free-flow speed (m/s) at distance `dToCross` (meters before crossing)
   * for a given vehicle under a treatment.
   */
  function desiredSpeedMps(treatment, dToCross, veh, params) {
    const vApproach = (params.approachSpeedKmh / 3.6) * veh.speedFactor;
    const vTarget = (params.targetSpeedKmh / 3.6) * veh.speedFactor;
    const complies = veh.complyRoll < params.complianceRate;

    if (treatment === 'baseline' || !complies) {
      return vApproach;
    }

    // late_slowdown: driver only reacts very close to the late 30 km/h zone
    // (short 25 m preview before the sign), producing abrupt braking just before the crossing.
    if (treatment === 'late_slowdown') {
      const zoneStart = params.innerZoneM + veh.reactionOffsetM;
      const lateSightM = 25;
      if (dToCross <= zoneStart && dToCross >= -18) {
        return vTarget;
      }
      if (dToCross > zoneStart && dToCross <= zoneStart + lateSightM) {
        const frac = clamp((dToCross - zoneStart) / lateSightM, 0, 1);
        return Math.sqrt(vTarget * vTarget + (vApproach * vApproach - vTarget * vTarget) * frac);
      }
      return vApproach;
    }

    // early_advisory: constant-deceleration staged advisory from advisoryStartM -> crossing
    const advStart = params.advisoryStartM + veh.reactionOffsetM;
    const holdDist = Math.max(10, Math.min(20, params.innerZoneM * 0.45));
    if (dToCross > advStart) {
      return vApproach;
    }
    if (dToCross <= holdDist && dToCross >= -18) {
      return vTarget;
    }
    if (dToCross < -18) {
      return vApproach;
    }
    const span = Math.max(1, advStart - holdDist);
    const frac = clamp((dToCross - holdDist) / span, 0, 1);
    // Constant deceleration speed profile: v^2 = vTarget^2 + (vApproach^2 - vTarget^2) * frac
    return Math.sqrt(vTarget * vTarget + (vApproach * vApproach - vTarget * vTarget) * frac);
  }

  /**
   * Longitudinal acceleration combining IDM car-following with realistic
   * speed-control braking when desired speed drops below current speed.
   */
  function computeAcceleration(v, vDes, gap, leadV, spec, isControlZone) {
    const safeVDes = Math.max(1.5, vDes);
    const freeTerm = 1 - Math.pow(v / safeVDes, 4);

    let interactTerm = 0;
    if (gap !== null && leadV !== null) {
      const dv = v - leadV;
      const effGap = Math.max(0.25, gap);
      const sStar =
        spec.minGap +
        Math.max(0, v * spec.headwayT + (v * dv) / (2 * Math.sqrt(spec.maxAccel * spec.comfDecel)));
      interactTerm = Math.pow(sStar / effGap, 2);
    }

    let accel = spec.maxAccel * (freeTerm - interactTerm);

    // When a posted speed drop asks a driver to slow sharply, apply realistic
    // braking proportional to excess speed (capped by maxDecel).
    if (isControlZone && v > safeVDes + 0.15) {
      const excess = v - safeVDes;
      const brakeCmd = -Math.min(spec.maxDecel, Math.max(0.85, excess * 1.1));
      if (brakeCmd < accel) accel = brakeCmd;
    }

    return clamp(accel, -spec.maxDecel, spec.maxAccel);
  }

  function buildBinEdges(approachLengthM) {
    const edges = [];
    for (let d = approachLengthM; d >= MIN_DIST_M; d -= BIN_SIZE_M) {
      edges.push(d);
    }
    return edges;
  }

  /**
   * Run a single treatment for a single seed.
   * When `recordFrames` is true, records lightweight positions every DT_SEC
   * (or every 2nd step = 0.4s) for smooth browser canvas animation.
   */
  function runOne(treatment, seed, rawParams, arrivals, options) {
    const p = normalizeParams(rawParams);
    const opts = options || {};
    const recordFrames = Boolean(opts.recordFrames);
    const frameEvery = opts.frameEvery || 2;
    const endPos = p.approachLengthM + 85;
    const binEdges = buildBinEdges(p.approachLengthM);
    const binSums = new Float64Array(binEdges.length);
    const binCounts = new Uint32Array(binEdges.length);

    const demand = arrivals || generateDemand(seed, p);
    const pendingEast = [];
    const pendingWest = [];
    for (let i = 0; i < demand.length; i++) {
      if (demand[i].direction === 'east') pendingEast.push(demand[i]);
      else pendingWest.push(demand[i]);
    }

    const active = { east: [], west: [] };
    let nextIdxEast = 0;
    let nextIdxWest = 0;

    const crossingSpeeds = [];
    const upstreamSpeeds = [];
    const hardBrakeIds = new Set();
    const hardBrakeMotoIds = new Set();
    const hardBrakeDistances = [];
    const ttcIds = new Set();
    const shortHeadwayIds = new Set();
    const crossingPassages = [];

    const frames = recordFrames ? [] : null;

    const maxSteps = Math.ceil(MAX_SIM_TIME_S / DT_SEC);
    for (let step = 0; step < maxSteps; step++) {
      const t = step * DT_SEC;

      // Spawn vehicles whose departTime has arrived, respecting entry safety gap
      const dirEntries = [
        ['east', pendingEast, nextIdxEast],
        ['west', pendingWest, nextIdxWest],
      ];
      for (let d = 0; d < dirEntries.length; d++) {
        const dir = dirEntries[d][0];
        const pending = dirEntries[d][1];
        let idx = dirEntries[d][2];
        const lane = active[dir];
        while (idx < pending.length && pending[idx].departTime <= t) {
          const item = pending[idx];
          const spec = VEHICLE_SPECS[item.kind];
          const last = lane.length ? lane[lane.length - 1] : null;
          const v0 = (p.approachSpeedKmh / 3.6) * item.speedFactor;
          const minSpawnGap = spec.minGap + Math.max(10, v0 * (spec.headwayT + 0.35));
          if (!last || last.pos - VEHICLE_SPECS[last.kind].length > minSpawnGap) {
            const safeV = last ? Math.min(v0, last.v) : v0;
            const veh = {
              id: item.id,
              index: item.index,
              kind: item.kind,
              direction: dir,
              pos: 0,
              v: safeV,
              a: 0,
              speedFactor: item.speedFactor,
              complyRoll: item.complyRoll,
              complies: item.complyRoll < p.complianceRate,
              reactionOffsetM: item.reactionOffsetM,
              measuredUpstream: false,
              measuredCrossing: false,
              passedCrossing: false,
              hardBraked: false,
            };
            lane.push(veh);
            idx++;
          } else {
            break; // wait briefly until entry clears
          }
        }
        if (dir === 'east') nextIdxEast = idx;
        else nextIdxWest = idx;
      }

      // Compute accelerations and advance each lane independently
      const lanes = ['east', 'west'];
      for (let l = 0; l < lanes.length; l++) {
        const lane = active[lanes[l]];
        const accels = new Array(lane.length);

        for (let i = 0; i < lane.length; i++) {
          const veh = lane[i];
          const spec = VEHICLE_SPECS[veh.kind];
          const dToCross = p.approachLengthM - veh.pos;
          const vDes = desiredSpeedMps(treatment, dToCross, veh, p);
          const isControl = treatment !== 'baseline' && veh.complies && dToCross >= -18;

          let gap = null;
          let leadV = null;
          if (i > 0) {
            const lead = lane[i - 1];
            const leadSpec = VEHICLE_SPECS[lead.kind];
            gap = Math.max(0.05, lead.pos - leadSpec.length - veh.pos);
            leadV = lead.v;

            // Safety proximity proxies on the approach (0 <= dToCross <= approachLengthM)
            if (dToCross >= 0 && dToCross <= p.approachLengthM) {
              const closing = veh.v - lead.v;
              if (closing > 0.1 && gap / closing < 2.0) {
                ttcIds.add(veh.id);
              }
              if (veh.v > 1.0 && gap / veh.v < 2.0) {
                shortHeadwayIds.add(veh.id);
              }
            }
          }

          accels[i] = computeAcceleration(veh.v, vDes, gap, leadV, spec, isControl);
        }

        // Semi-implicit Euler update
        for (let i = 0; i < lane.length; i++) {
          const veh = lane[i];
          const a = accels[i];
          const prevPos = veh.pos;
          const nextV = Math.max(0.2, veh.v + a * DT_SEC);
          let nextPos = prevPos + 0.5 * (veh.v + nextV) * DT_SEC;

          // Prevent overlap in extreme sudden-braking edge cases
          if (i > 0) {
            const lead = lane[i - 1];
            const minAllowedLeadGap = 0.4;
            const maxPos = lead.pos - VEHICLE_SPECS[lead.kind].length - minAllowedLeadGap;
            if (nextPos > maxPos) {
              nextPos = maxPos;
            }
          }

          veh.a = a;
          veh.v = nextV;
          veh.pos = nextPos;

          const dToCross = p.approachLengthM - veh.pos;

          // Binned speed profile along the approach
          if (dToCross <= p.approachLengthM && dToCross >= MIN_DIST_M) {
            const binIdx = Math.floor((p.approachLengthM - dToCross) / BIN_SIZE_M);
            if (binIdx >= 0 && binIdx < binEdges.length) {
              binSums[binIdx] += veh.v * 3.6;
              binCounts[binIdx] += 1;
            }
          }

          // Upstream measurement (~115m before crossing)
          if (!veh.measuredUpstream && dToCross <= UPSTREAM_MEASURE_DIST_M && dToCross >= -10) {
            upstreamSpeeds.push(veh.v * 3.6);
            veh.measuredUpstream = true;
          }

          // Crossing-zone measurement (~20m before crossing)
          if (!veh.measuredCrossing && dToCross <= CROSSING_MEASURE_DIST_M && dToCross >= -10) {
            crossingSpeeds.push(veh.v * 3.6);
            veh.measuredCrossing = true;
          }
          if (!veh.passedCrossing && dToCross <= 0) {
            const fraction = clamp((p.approachLengthM - prevPos) / Math.max(0.001, nextPos - prevPos), 0, 1);
            crossingPassages.push({ direction: veh.direction, time: t + fraction * DT_SEC,
              speedKmh: veh.v * 3.6 });
            veh.passedCrossing = true;
          }

          // Abrupt braking event across the approach (excluding initial 10 m entry artifact)
          if (dToCross >= 0 && dToCross <= p.approachLengthM - 10 && a < HARD_BRAKE_THRESHOLD_MPS2) {
            veh.hardBraked = true;
            if (!hardBrakeIds.has(veh.id)) {
              hardBrakeIds.add(veh.id);
              if (veh.kind === 'motorcycle') hardBrakeMotoIds.add(veh.id);
              hardBrakeDistances.push(round(dToCross, 1));
            }
          }
        }

        // Remove vehicles that exited the road segment
        while (lane.length && lane[0].pos > endPos) {
          lane.shift();
        }
      }

      if (recordFrames && step % frameEvery === 0) {
        const snapshot = [];
        for (let l = 0; l < lanes.length; l++) {
          const lane = active[lanes[l]];
          for (let i = 0; i < lane.length; i++) {
            const v = lane[i];
            snapshot.push([
              v.direction === 'east' ? 0 : 1,
              v.kind === 'motorcycle' ? 0 : v.kind === 'car' ? 1 : 2,
              round(v.pos, 1),
              round(v.v * 3.6, 1),
              round(v.a, 2),
              v.complies ? 1 : 0,
            ]);
          }
        }
        frames.push({ t: round(t, 2), v: snapshot });
      }

      // Early exit when all vehicles departed and cleared
      if (
        nextIdxEast >= pendingEast.length &&
        nextIdxWest >= pendingWest.length &&
        active.east.length === 0 &&
        active.west.length === 0
      ) {
        break;
      }
    }

    const profile = binEdges.map((d, idx) => ({
      distanceToCrossingM: d,
      meanSpeedKmh: binCounts[idx] > 0 ? round(binSums[idx] / binCounts[idx], 2) : null,
      samples: binCounts[idx],
    }));

    const exposure = pedestrianExposure(crossingPassages, opts.pedestrians || generatePedestrians(seed, p), p.crossingWidthM);
    return {
      seed,
      upstream_speed_mean_kmh: round(mean(upstreamSpeeds), 2),
      upstream_speed_p85_kmh: round(percentile(upstreamSpeeds, 85), 2),
      crossing_speed_mean_kmh: round(mean(crossingSpeeds), 2),
      crossing_speed_p85_kmh: round(percentile(crossingSpeeds, 85), 2),
      vehicles_measured: crossingSpeeds.length,
      total_vehicles: demand.length,
      hard_braking_vehicles: hardBrakeIds.size,
      hard_braking_motorcycles: hardBrakeMotoIds.size,
      hard_braking_pct: crossingSpeeds.length
        ? round((hardBrakeIds.size / crossingSpeeds.length) * 100, 1)
        : 0,
      ttc_under_2s_vehicles: ttcIds.size,
      short_headway_under_2s_vehicles: shortHeadwayIds.size,
      pedestrian_conflict_pairs: exposure.pedestrian_conflict_pairs,
      pedestrians_exposed: exposure.pedestrians_exposed,
      high_speed_pedestrian_pairs: exposure.high_speed_pedestrian_pairs,
      pedestrians_generated: (opts.pedestrians || generatePedestrians(seed, p)).length,
      hard_brake_distances_m: hardBrakeDistances,
      profile,
      frames,
    };
  }

  function summarizeRuns(rows, approachLengthM) {
    const keys = [
      'upstream_speed_mean_kmh',
      'upstream_speed_p85_kmh',
      'crossing_speed_mean_kmh',
      'crossing_speed_p85_kmh',
      'vehicles_measured',
      'hard_braking_vehicles',
      'hard_braking_motorcycles',
      'hard_braking_pct',
      'ttc_under_2s_vehicles',
      'short_headway_under_2s_vehicles',
      'pedestrian_conflict_pairs',
      'pedestrians_exposed',
      'high_speed_pedestrian_pairs',
      'pedestrians_generated',
    ];
    const summary = {};
    const stats = {};
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      const vals = rows.map((r) => r[key]).filter((v) => v !== null && Number.isFinite(v));
      summary[key] = round(mean(vals), 2);
      stats[key] = {
        mean: round(mean(vals), 2),
        sd: round(stdDev(vals), 2),
        min: vals.length ? round(Math.min.apply(null, vals), 2) : null,
        max: vals.length ? round(Math.max.apply(null, vals), 2) : null,
      };
    }

    // Aggregate speed-vs-distance profile across seeds (mean, min, max)
    const binEdges = buildBinEdges(approachLengthM);
    const profile = binEdges.map((d, idx) => {
      const vals = [];
      for (let r = 0; r < rows.length; r++) {
        const pt = rows[r].profile && rows[r].profile[idx];
        if (pt && pt.meanSpeedKmh !== null) vals.push(pt.meanSpeedKmh);
      }
      return {
        distanceToCrossingM: d,
        meanSpeedKmh: round(mean(vals), 2),
        minSpeedKmh: vals.length ? round(Math.min.apply(null, vals), 2) : null,
        maxSpeedKmh: vals.length ? round(Math.max.apply(null, vals), 2) : null,
      };
    });

    // Hard-brake histogram binned every 20 m
    const brakeBins = new Uint32Array(binEdges.length);
    for (let r = 0; r < rows.length; r++) {
      const dists = rows[r].hard_brake_distances_m || [];
      for (let j = 0; j < dists.length; j++) {
        const d = dists[j];
        const idx = Math.floor((approachLengthM - d) / BIN_SIZE_M);
        if (idx >= 0 && idx < brakeBins.length) brakeBins[idx]++;
      }
    }
    const brakeProfile = binEdges.map((d, idx) => ({
      distanceToCrossingM: d,
      countPerSeed: round(brakeBins[idx] / Math.max(1, rows.length), 2),
    }));

    return { summary, stats, profile, brakeProfile };
  }

  /**
   * Run all three treatments across `params.seeds` seeds using identical
   * traffic demand per seed.
   */
  function runExperiment(rawParams, options) {
    const p = normalizeParams(rawParams);
    const opts = options || {};
    const recordFramesForSeed = opts.recordFramesForSeed || 1;
    const treatments = ['baseline', 'late_slowdown', 'gradual_slowdown'];
    const runs = { baseline: [], late_slowdown: [], gradual_slowdown: [] };
    const animationFrames = {};

    for (let seed = 1; seed <= p.seeds; seed++) {
      const demand = generateDemand(seed, p);
      const pedestrians = generatePedestrians(seed, p);
      for (let t = 0; t < treatments.length; t++) {
        const name = treatments[t];
        const res = runOne(name, seed, p, demand, {
          recordFrames: seed === recordFramesForSeed,
          frameEvery: 2,
          pedestrians,
        });
        if (seed === recordFramesForSeed && res.frames) {
          animationFrames[name] = res.frames;
        }
        delete res.frames;
        runs[name].push(res);
      }
    }

    const summary = {};
    const stats = {};
    const profiles = {};
    const brakeProfiles = {};
    for (let t = 0; t < treatments.length; t++) {
      const name = treatments[t];
      const agg = summarizeRuns(runs[name], p.approachLengthM);
      summary[name] = agg.summary;
      stats[name] = agg.stats;
      profiles[name] = agg.profile;
      brakeProfiles[name] = agg.brakeProfile;
    }

    // Physics reference: required constant deceleration for current advisory placement
    const vA = p.approachSpeedKmh / 3.6;
    const vT = p.targetSpeedKmh / 3.6;
    const holdDist = Math.max(10, Math.min(20, p.innerZoneM * 0.45));
    const effectiveRampM = Math.max(1, p.advisoryStartM - holdDist);
    const requiredDecelMps2 = round((vA * vA - vT * vT) / (2 * effectiveRampM), 2);
    const lateEffectiveM = Math.max(1, p.innerZoneM);
    const lateRequiredDecelMps2 = round((vA * vA - vT * vT) / (2 * lateEffectiveM), 2);

    return {
      engine: 'browser_exploratory_js_v1',
      label: 'Browser Exploratory Model (IDM-like JS; NOT Eclipse SUMO output)',
      params: p,
      seeds: p.seeds,
      kinematics: {
        effectiveRampM: round(effectiveRampM, 1),
        requiredDecelMps2,
        lateRequiredDecelMps2,
        hardBrakeThresholdMps2: HARD_BRAKE_THRESHOLD_MPS2,
      },
      summary,
      stats,
      profiles,
      brakeProfiles,
      runs,
      animationFrames,
    };
  }

  /**
   * Sweep candidate advisory start distances under identical seeded demand.
   */
  function sweepCandidateDistances(rawParams, candidateDistances, sweepSeeds) {
    const base = normalizeParams(rawParams);
    const nSeeds = clamp(Math.round(sweepSeeds || Math.min(base.seeds, 6)), 1, 20);
    const rawList =
      candidateDistances && candidateDistances.length
        ? candidateDistances
        : [base.innerZoneM + 15, 90, 140, 180, 220, 280, 340];

    const seen = new Set();
    const candidates = rawList
      .map((d) => clamp(Math.round(Number(d)), base.innerZoneM + 15, base.approachLengthM - 40))
      .filter((d) => {
        if (seen.has(d)) return false;
        seen.add(d);
        return true;
      })
      .sort((a, b) => a - b);

    const demands = [];
    const pedestrianDemands = [];
    for (let s = 1; s <= nSeeds; s++) {
      demands.push(generateDemand(s, base));
      pedestrianDemands.push(generatePedestrians(s, base));
    }

    const vA = base.approachSpeedKmh / 3.6;
    const vT = base.targetSpeedKmh / 3.6;
    const holdDist = Math.max(10, Math.min(20, base.innerZoneM * 0.45));

    return candidates.map((distM) => {
      const p = normalizeParams(Object.assign({}, base, { advisoryStartM: distM, seeds: nSeeds }));
      const rows = [];
      for (let s = 1; s <= nSeeds; s++) {
        rows.push(runOne('gradual_slowdown', s, p, demands[s - 1], { recordFrames: false, pedestrians: pedestrianDemands[s - 1] }));
      }
      const agg = summarizeRuns(rows, p.approachLengthM);
      const rampM = Math.max(1, distM - holdDist);
      const reqDecel = round((vA * vA - vT * vT) / (2 * rampM), 2);
      return {
        advisoryStartM: distM,
        effectiveRampM: round(rampM, 1),
        requiredDecelMps2: reqDecel,
        seeds: nSeeds,
        crossing_speed_mean_kmh: agg.summary.crossing_speed_mean_kmh,
        crossing_speed_p85_kmh: agg.summary.crossing_speed_p85_kmh,
        hard_braking_vehicles: agg.summary.hard_braking_vehicles,
        hard_braking_sd: agg.stats.hard_braking_vehicles.sd,
        hard_braking_motorcycles: agg.summary.hard_braking_motorcycles,
        hard_braking_pct: agg.summary.hard_braking_pct,
        ttc_under_2s_vehicles: agg.summary.ttc_under_2s_vehicles,
        short_headway_under_2s_vehicles: agg.summary.short_headway_under_2s_vehicles,
        pedestrian_conflict_pairs: agg.summary.pedestrian_conflict_pairs,
        pedestrian_conflict_min: agg.stats.pedestrian_conflict_pairs.min,
        pedestrian_conflict_max: agg.stats.pedestrian_conflict_pairs.max,
        high_speed_pedestrian_pairs: agg.summary.high_speed_pedestrian_pairs,
        // Screening assumption: sign must be visible for 2 s perception plus
        // a 2 m/s² deceleration from approach speed to target speed.
        sight_required_m: round(vA * 2 + (vA * vA - vT * vT) / 4, 1),
        sign_visible: p.sightDistanceM >= vA * 2 + (vA * vA - vT * vT) / 4,
        scenario_cost_inr: round(p.signCostInr + p.surveyCostPer100MInr * distM / 100, 0),
      };
    });
  }

  return {
    DEFAULT_PARAMS,
    VEHICLE_SPECS,
    HARD_BRAKE_THRESHOLD_MPS2,
    createRng,
    percentile,
    mean,
    stdDev,
    normalizeParams,
    generateDemand,
    generatePedestrians,
    pedestrianExposure,
    runOne,
    runExperiment,
    sweepCandidateDistances,
  };
});
