const assert = require('assert');
const decision = require('../docs/decision.js');

const params = {
  targetSpeedKmh: 30,
  trafficVolumeVph: 1000,
  approachSpeedKmh: 75,
  speedVariationFactor: 1.5,
  motorcycleShare: 0.4,
};
const rows = [
  { advisoryStartM: 160, requiredDecelMps2: 1.5, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 41 },
  { advisoryStartM: 260, requiredDecelMps2: 0.9, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 36 },
  { advisoryStartM: 320, requiredDecelMps2: 0.7, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 34 },
];

// No site survey -> screening_only
const noSite = decision.assess(params, rows, null);
assert.strictEqual(noSite.status, 'screening_only');
assert.strictEqual(noSite.candidate.advisoryStartM, 320);
assert.match(noSite.reasons.join(' '), /No local measured site survey/);

// Full passing site -> engineer_review (still never auto-approved)
const site = {
  siteName: 'Test crossing',
  surveyDate: '2026-12-26',
  method: 'Radar gun',
  checkedTrafficVolumeVph: 1000,
  geometryMeasured: true,
  pedestrianCountMeasured: true,
  complianceMeasured: true,
  validation: {
    trainCount: 120,
    observed: { approach: { n: 30 }, crossing: { n: 120 } },
    fittedApproachKmh: 75,
    fittedSpeedVariation: 1.5,
    motorcycleShare: 0.4,
    error: { approachMean: 2, approachP85: 1, crossingMean: 3, crossingP85: -4 },
    outOfRange: false,
    spreadAtBoundary: false,
  },
};
assert.strictEqual(decision.assess(params, rows, site).status, 'engineer_review');
assert.strictEqual(decision.assess(params, rows, site).reasons.length, 0);

// Individual abstention gates
assert.strictEqual(decision.assess({ ...params, speedVariationFactor: 1 }, rows, site).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, checkedTrafficVolumeVph: 1200 }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, siteName: '' }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, validation: { ...site.validation, spreadAtBoundary: true } }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, validation: { ...site.validation, outOfRange: true } }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, validation: { ...site.validation, observed: { approach: { n: 10 }, crossing: { n: 120 } } } }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, validation: { ...site.validation, error: { approachMean: 6, approachP85: 1, crossingMean: 1, crossingP85: 1 } } }).status, 'screening_only');

// No candidate passing thresholds -> withheld
assert.strictEqual(decision.assess(params, rows.slice(0, 2), site).status, 'withheld');
assert.strictEqual(decision.assess(params, [], site).status, 'withheld');
const exposureRows = [{ ...rows[2], pedestrian_conflict_pairs: 4,
  high_speed_pedestrian_pairs: 2, sign_visible: true, scenario_cost_inr: 8500 }];
const baseline = { pedestrian_conflict_pairs: 5, high_speed_pedestrian_pairs: 3 };
assert.strictEqual(decision.assess(params, exposureRows, site, baseline).status, 'engineer_review');
assert.strictEqual(decision.assess(params, [{ ...exposureRows[0], sign_visible: false }], site, baseline).status, 'withheld');
assert.strictEqual(decision.assess(params, [{ ...exposureRows[0], pedestrian_conflict_pairs: 6 }], site, baseline).status, 'withheld');

console.log('Decision screening gates passed.');
