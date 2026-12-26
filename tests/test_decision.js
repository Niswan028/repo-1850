const assert = require('assert');
const decision = require('../docs/decision.js');

const params = { targetSpeedKmh: 30, trafficVolumeVph: 1000, approachSpeedKmh: 75,
  speedVariationFactor: 1.5, motorcycleShare: 0.4 };
const rows = [
  { advisoryStartM: 160, requiredDecelMps2: 1.5, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 41 },
  { advisoryStartM: 260, requiredDecelMps2: 0.9, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 36 },
  { advisoryStartM: 320, requiredDecelMps2: 0.7, hard_braking_vehicles: 0, crossing_speed_p85_kmh: 34 },
];
const noSite = decision.assess(params, rows, null);
assert.strictEqual(noSite.status, 'screening_only');
assert.strictEqual(noSite.candidate.advisoryStartM, 320);
assert.match(noSite.reasons.join(' '), /No local measured site survey/);

const site = { siteName: 'Test crossing', surveyDate: '2026-12-26', method: 'Radar gun', checkedTrafficVolumeVph: 1000,
  validation: { trainCount: 120, observed: { approach: { n: 30 }, crossing: { n: 120 } },
    fittedApproachKmh: 75, fittedSpeedVariation: 1.5, motorcycleShare: 0.4,
    error: { approachMean: 2, approachP85: 1, crossingMean: 3, crossingP85: -4 },
    outOfRange: false, spreadAtBoundary: false } };
assert.strictEqual(decision.assess(params, rows, site).status, 'engineer_review');
assert.strictEqual(decision.assess({ ...params, speedVariationFactor: 1 }, rows, site).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, checkedTrafficVolumeVph: 1200 }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows, { ...site, validation: { ...site.validation, spreadAtBoundary: true } }).status, 'screening_only');
assert.strictEqual(decision.assess(params, rows.slice(0, 2), site).status, 'withheld');
console.log('Decision screening gates passed.');
