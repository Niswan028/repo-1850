const assert = require('assert');
const sim = require('../docs/sim-engine.js');

console.log('Running sim-engine.js tests...');

// 1. Seeded PRNG reproducibility
const rng1 = sim.createRng(42);
const rng2 = sim.createRng(42);
const rng3 = sim.createRng(43);
assert.strictEqual(rng1(), rng2(), 'Same seed must produce identical first draw');
assert.strictEqual(rng1(), rng2(), 'Same seed must produce identical second draw');
assert.notStrictEqual(rng1(), rng3(), 'Different seeds must diverge');

// 2. Percentile calculation (linear interpolation R type 7)
assert.strictEqual(sim.percentile([], 85), null);
assert.strictEqual(sim.percentile([42], 85), 42);
assert.strictEqual(sim.percentile([10, 20, 30, 40, 50], 50), 30);
assert.strictEqual(sim.percentile([10, 20, 30, 40, 50], 85), 44);
assert.strictEqual(sim.percentile([50, 10, 40, 20, 30], 0), 10);
assert.strictEqual(sim.percentile([50, 10, 40, 20, 30], 100), 50);

// 3. Mean / SD
assert.strictEqual(sim.mean([2, 4, 6]), 4);
assert.ok(Math.abs(sim.stdDev([2, 4, 4, 4, 5, 5, 7, 9]) - 2.13809) < 0.001);

// 4. Identical demand across treatments
const d1 = sim.generateDemand(7, sim.DEFAULT_PARAMS);
const d2 = sim.generateDemand(7, sim.DEFAULT_PARAMS);
assert.deepStrictEqual(d1, d2, 'Demand schedule must be deterministic per seed');
assert.ok(d1.length > 20, 'Should generate realistic vehicle count');
const ped1 = sim.generatePedestrians(7, sim.DEFAULT_PARAMS);
assert.deepStrictEqual(ped1, sim.generatePedestrians(7, sim.DEFAULT_PARAMS), 'Pedestrian demand must be reproducible');
assert.ok(ped1.length > 0, 'Default scenario must include pedestrians');
assert.deepStrictEqual(sim.generatePedestrians(7, { pedestrianVolumePph: 0 }), [], 'Zero demand gives no pedestrians');
assert.deepStrictEqual(sim.pedestrianExposure([{ direction: 'east', time: 2, speedKmh: 40 }],
  [{ id: 'p1', startTime: 0, walkSpeedMps: 1, startsEastLane: true }], 4),
{ pedestrian_conflict_pairs: 1, pedestrians_exposed: 1, high_speed_pedestrian_pairs: 1 });

// 5. Full experiment at 100% compliance (SUMO parity parameters)
const parity = sim.runExperiment({
  approachSpeedKmh: 80,
  targetSpeedKmh: 30,
  innerZoneM: 45,
  advisoryStartM: 160,
  trafficVolumeVph: 1000,
  motorcycleShare: 0.42,
  complianceRate: 1.0,
  seeds: 10,
});
console.log('100% Compliance Summary:', JSON.stringify(parity.summary, null, 2));
console.log('100% Compliance SD:', JSON.stringify({
  baseline_cross_sd: parity.stats.baseline.crossing_speed_mean_kmh.sd,
  late_brake_sd: parity.stats.late_slowdown.hard_braking_vehicles.sd,
  early_brake_sd: parity.stats.gradual_slowdown.hard_braking_vehicles.sd,
}));

assert.ok(parity.summary.baseline.crossing_speed_mean_kmh > 75, 'Baseline stays near 80 km/h');
assert.strictEqual(parity.summary.baseline.hard_braking_vehicles, 0, 'Baseline has zero hard braking');
assert.ok(parity.summary.late_slowdown.crossing_speed_mean_kmh < 42, 'Late slowdown lowers crossing speed');
assert.ok(parity.summary.late_slowdown.hard_braking_vehicles > 20, 'Late slowdown causes abrupt braking');
assert.ok(
  parity.summary.gradual_slowdown.hard_braking_vehicles < parity.summary.late_slowdown.hard_braking_vehicles,
  'Early advisory reduces abrupt braking vs late slowdown'
);
assert.ok(
  parity.summary.gradual_slowdown.crossing_speed_mean_kmh < 40,
  'Early advisory reaches target crossing speed range'
);
assert.ok(parity.animationFrames.baseline.length > 50, 'Animation frames recorded');
assert.ok(parity.animationFrames.late_slowdown.length > 50, 'Late animation frames recorded');
assert.ok(parity.animationFrames.gradual_slowdown.length > 50, 'Early animation frames recorded');

// 6. Zero compliance yields baseline equivalence
const zeroComp = sim.runExperiment({
  approachSpeedKmh: 80,
  targetSpeedKmh: 30,
  innerZoneM: 45,
  advisoryStartM: 160,
  trafficVolumeVph: 1000,
  motorcycleShare: 0.42,
  complianceRate: 0.0,
  seeds: 3,
});
assert.strictEqual(
  zeroComp.summary.late_slowdown.crossing_speed_mean_kmh,
  zeroComp.summary.baseline.crossing_speed_mean_kmh,
  '0% compliance late slowdown must equal baseline'
);
assert.strictEqual(
  zeroComp.summary.gradual_slowdown.crossing_speed_mean_kmh,
  zeroComp.summary.baseline.crossing_speed_mean_kmh,
  '0% compliance early advisory must equal baseline'
);
assert.strictEqual(zeroComp.summary.gradual_slowdown.pedestrian_conflict_pairs,
  zeroComp.summary.baseline.pedestrian_conflict_pairs, 'No compliance gives baseline pedestrian exposure');

// 7. Partial compliance sits between 0% and 100%
const partial = sim.runExperiment({
  approachSpeedKmh: 80,
  targetSpeedKmh: 30,
  innerZoneM: 45,
  advisoryStartM: 160,
  trafficVolumeVph: 1000,
  motorcycleShare: 0.42,
  complianceRate: 0.5,
  seeds: 5,
});
console.log('50% Compliance Summary:', JSON.stringify(partial.summary, null, 2));
assert.ok(
  partial.summary.gradual_slowdown.crossing_speed_mean_kmh < zeroComp.summary.gradual_slowdown.crossing_speed_mean_kmh &&
    partial.summary.gradual_slowdown.crossing_speed_mean_kmh > parity.summary.gradual_slowdown.crossing_speed_mean_kmh,
  '50% compliance crossing speed should fall between 0% and 100% compliance'
);

// 8. Candidate distance sweep
const sweep = sim.sweepCandidateDistances(
  {
    approachSpeedKmh: 80,
    targetSpeedKmh: 30,
    innerZoneM: 45,
    complianceRate: 1.0,
    seeds: 5,
  },
  [60, 100, 160, 240, 320],
  5
);
console.log('Sweep:', sweep.map((r) => ({ d: r.advisoryStartM, decel: r.requiredDecelMps2, cross: r.crossing_speed_mean_kmh, brake: r.hard_braking_vehicles, moto: r.hard_braking_motorcycles })));
assert.strictEqual(sweep.length, 5);
assert.ok(sweep.every(row => Number.isFinite(row.pedestrian_conflict_pairs)
  && row.pedestrian_conflict_min <= row.pedestrian_conflict_max && row.scenario_cost_inr >= 0));
assert.ok(
  sweep[0].hard_braking_vehicles >= sweep[sweep.length - 1].hard_braking_vehicles,
  'Longer advisory distance should have <= abrupt braking than very short advisory distance'
);

// 9. No NaN / Infinity in summary
for (const tr of ['baseline', 'late_slowdown', 'gradual_slowdown']) {
  for (const [k, v] of Object.entries(parity.summary[tr])) {
    assert.ok(Number.isFinite(v), `${tr}.${k} must be finite, got ${v}`);
  }
}

// 10. Determinism of entire experiment
const parityRepeat = sim.runExperiment({
  approachSpeedKmh: 80,
  targetSpeedKmh: 30,
  innerZoneM: 45,
  advisoryStartM: 160,
  trafficVolumeVph: 1000,
  motorcycleShare: 0.42,
  complianceRate: 1.0,
  seeds: 10,
});
assert.deepStrictEqual(parity.summary, parityRepeat.summary, 'Experiment must be reproducible');

// 11. Vehicle counts measured match across all 3 treatments per seed
for (let i = 0; i < 10; i++) {
  assert.strictEqual(
    parity.runs.baseline[i].vehicles_measured,
    parity.runs.late_slowdown[i].vehicles_measured,
    'Same vehicle demand measured in baseline and late'
  );
  assert.strictEqual(
    parity.runs.baseline[i].vehicles_measured,
    parity.runs.gradual_slowdown[i].vehicles_measured,
    'Same vehicle demand measured in baseline and early'
  );
}

// 12. Parameter boundaries and NaN/undefined guards
const bad = sim.normalizeParams({
  approachSpeedKmh: 999,
  targetSpeedKmh: 999,
  innerZoneM: 5,
  advisoryStartM: 10,
  trafficVolumeVph: -50,
  motorcycleShare: Number.NaN,
  complianceRate: undefined,
  seeds: 0,
  speedVariationFactor: 'invalid',
});
assert.strictEqual(bad.approachSpeedKmh, 120);
assert.strictEqual(bad.targetSpeedKmh, 70);
assert.strictEqual(bad.innerZoneM, 20);
assert.strictEqual(bad.advisoryStartM, 35);
assert.strictEqual(bad.trafficVolumeVph, 200);
assert.strictEqual(bad.motorcycleShare, 0.42, 'NaN motorcycleShare must fall back to default');
assert.strictEqual(bad.complianceRate, 0.80, 'undefined complianceRate must fall back to default');
assert.strictEqual(bad.seeds, 1, '0 seeds clamps to minimum 1');
assert.strictEqual(sim.normalizeParams({ seeds: Number.NaN }).seeds, 10, 'NaN seeds falls back to default 10');
assert.strictEqual(bad.speedVariationFactor, 1, 'invalid speedVariationFactor must fall back to 1');

// 0% values must be respected (not replaced by defaults)
const zeros = sim.normalizeParams({ motorcycleShare: 0, complianceRate: 0 });
assert.strictEqual(zeros.motorcycleShare, 0);
assert.strictEqual(zeros.complianceRate, 0);

console.log('ALL sim-engine.js TESTS PASSED!');
