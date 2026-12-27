const assert = require('assert');
const field = require('../docs/site-data.js');
const sim = require('../docs/sim-engine.js');

const header = 'location,vehicle_class,speed_kmh\n';
const rows = [];
for (let i = 0; i < 50; i++) {
  rows.push(`approach,${i % 3 === 0 ? 'motorcycle' : 'car'},${72 + (i % 9)}`);
  rows.push(`crossing,${i % 3 === 0 ? 'motorcycle' : 'car'},${68 + (i % 10)}`);
}
const data = field.parseSurvey(header + rows.join('\n'));
assert.strictEqual(data.length, 100);
assert.deepStrictEqual(field.parseSurvey('\uFEFF' + header + rows.join('\n')), data);
assert.throws(() => field.parseSurvey(header + 'approach,car,81\n'), /at least 30/);
assert.throws(() => field.parseSurvey(header + rows.join('\n') + '\ncrossing,car,900'), /speed_kmh/);
assert.throws(() => field.parseSurvey(header + rows.join('\n') + '\ncrossing,bus,40'), /vehicle_class/);
assert.throws(() => field.parseSurvey(header + '"approach,car,70\n'), /unclosed quotation/);

// Zero holdout leakage & deterministic split
const split1 = field.splitSurvey(data);
const split2 = field.splitSurvey(data);
assert.deepStrictEqual(split1, split2, 'Train/holdout split must be reproducible');
assert.strictEqual(split1.train.length + split1.holdout.length, data.length);
assert.strictEqual(split1.holdout.filter((x) => x.location === 'approach').length, 10);
assert.strictEqual(split1.holdout.filter((x) => x.location === 'crossing').length, 50);
const trainSet = new Set(split1.train);
assert.ok(split1.holdout.every((item) => !trainSet.has(item)), 'No record may appear in both train and holdout');
assert.ok(split1.train.every((item) => item.location === 'approach'), 'Crossing records must never enter training');

// Baseline calibration & small-sample spread abstention
const report = field.validateBaseline(data, sim.DEFAULT_PARAMS, sim);
assert.ok(report.fittedApproachKmh >= 40 && report.fittedApproachKmh <= 120);
assert.ok(Number.isFinite(report.error.crossingMean));
assert.ok(Number.isFinite(report.error.crossingP85));
assert.ok(Number.isFinite(report.error.approachP85));
assert.strictEqual(report.spreadFitted, false);
assert.strictEqual(report.fittedSpeedVariation, 1);
assert.strictEqual(report.holdoutCount, 60);

// Large sample (>= 100 training approach obs) enables speed-spread fitting
const largeRows = [];
for (let i = 0; i < 140; i++) {
  largeRows.push(`approach,${i % 2 === 0 ? 'motorcycle' : 'car'},${50 + (i % 25)}`);
  largeRows.push(`crossing,${i % 2 === 0 ? 'motorcycle' : 'car'},${49 + (i % 24)}`);
}
const largeData = field.parseSurvey(header + largeRows.join('\n'));
const largeReport = field.validateBaseline(largeData, sim.DEFAULT_PARAMS, sim);
assert.strictEqual(largeReport.spreadFitted, true);
assert.ok(largeReport.fittedSpeedVariation >= 0.5 && largeReport.fittedSpeedVariation <= 3.0);

// Saved project validation (direct object validation, no CSV string round-trip)
const proj = field.validateProject({
  schema: field.PROJECT_SCHEMA,
  metadata: { siteName: 'Test <Site>', road: 'SH-1', surveyDate: '2026-12-26', method: 'Radar gun',
    crossingWidthM: '7.5', sightDistanceM: '150', pedestrianVolumePph: '0', compliancePct: '0' },
  labInputs: { approachSpeed: 75, complianceRate: 80, pedestrianVolume: 51, crossingWidth: 7.5, seedCount: 999 },
  observations: data,
  sourceName: 'survey.csv',
});
assert.strictEqual(proj.observations.length, 100);
assert.strictEqual(proj.labInputs.approachSpeed, 75);
assert.strictEqual(proj.labInputs.pedestrianVolume, 51);
assert.strictEqual(proj.metadata.pedestrianVolumePph, '0');
assert.strictEqual(proj.metadata.compliancePct, '0');
assert.strictEqual(proj.labInputs.seedCount, undefined, 'Out-of-range labInput must be dropped');
assert.strictEqual(proj.warnings.length, 1);

assert.throws(() => field.validateProject(null), /JSON object/);
assert.throws(() => field.validateProject({ schema: 'wrong/v0', observations: data }), /Unsupported project schema/);
assert.throws(() => field.validateProject({ schema: field.PROJECT_SCHEMA, observations: [null] }), /must be an object/);
assert.throws(
  () => field.validateProject({ schema: field.PROJECT_SCHEMA, observations: [{ location: 'approach', vehicleClass: 'car', speedKmh: 999 }] }),
  /speed_kmh/
);

console.log('Site-data import, holdout split, calibration, and project validation tests passed.');
