const assert = require('assert');
const field = require('../docs/site-data.js');
const sim = require('../docs/sim-engine.js');

const header = 'location,vehicle_class,speed_kmh\n';
const rows = [];
for (let i = 0; i < 50; i++) {
  rows.push(`approach,${i % 3 === 0 ? 'motorcycle' : 'car'},${72 + i % 9}`);
  rows.push(`crossing,${i % 3 === 0 ? 'motorcycle' : 'car'},${68 + i % 10}`);
}
const data = field.parseSurvey(header + rows.join('\n'));
assert.strictEqual(data.length, 100);
assert.deepStrictEqual(field.parseSurvey('\uFEFF' + header + rows.join('\n')), data);
assert.throws(() => field.parseSurvey(header + 'approach,car,81\n'), /at least 30/);
assert.throws(() => field.parseSurvey(header + rows.join('\n') + '\ncrossing,car,900'), /speed_kmh/);
assert.throws(() => field.parseSurvey(header + rows.join('\n') + '\ncrossing,bus,40'), /vehicle_class/);
const split1 = field.splitSurvey(data), split2 = field.splitSurvey(data);
assert.deepStrictEqual(split1, split2, 'Train/holdout split must be reproducible');
assert.strictEqual(split1.train.length + split1.holdout.length, data.length);
assert.strictEqual(split1.holdout.filter(x => x.location === 'approach').length, 10);
assert.strictEqual(split1.holdout.filter(x => x.location === 'crossing').length, 50);
const report = field.validateBaseline(data, sim.DEFAULT_PARAMS, sim);
assert.ok(report.fittedApproachKmh >= 40 && report.fittedApproachKmh <= 120);
assert.ok(Number.isFinite(report.error.crossingMean));
assert.ok(Number.isFinite(report.error.crossingP85));
assert.ok(Number.isFinite(report.error.approachP85));
assert.strictEqual(report.spreadFitted, false);
assert.strictEqual(report.fittedSpeedVariation, 1);
assert.strictEqual(report.holdoutCount, 60);
console.log('Site-data import and held-out baseline tests passed.');
