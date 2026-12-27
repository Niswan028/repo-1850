const assert = require('assert');
const utils = require('../docs/utils.js');
const sim = require('../docs/sim-engine.js');
const charts = require('../docs/charts.js');
const exporter = require('../docs/report-export.js');

const TREATMENTS = [
  { key: 'baseline', label: 'No treatment', short: 'Baseline', color: '#6b7f78' },
  { key: 'late_slowdown', label: 'Late slowdown', short: 'Late zone', color: '#c96a1c' },
  { key: 'gradual_slowdown', label: 'Early staged advisory', short: 'Early advisory', color: '#0f7a53' },
];

// 1. Escaping & formatting helpers
assert.strictEqual(utils.escapeHtml(`<script>"x" & 'y'</script>`), '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
assert.strictEqual(utils.fmt(12.345, 1), '12.3');
assert.strictEqual(utils.fmt(NaN, 1), '—');
assert.strictEqual(utils.signed(-0.02, 1), '+0.0');
assert.strictEqual(utils.signed(-4.6, 1), '-4.6');
assert.strictEqual(utils.finiteOr(NaN, 0.42), 0.42);
assert.strictEqual(utils.finiteOr(0, 0.42), 0);

// 2. Candidate distance parser validation
const valid = utils.parseCandidateDistances('200, 100, 200, 160', { innerZoneM: 45, approachLengthM: 400 });
assert.deepStrictEqual(valid.distances, [100, 160, 200]);
assert.strictEqual(valid.error, null);

const mixed = utils.parseCandidateDistances('abc, -20, 10, 500, 180', { innerZoneM: 45, approachLengthM: 400 });
assert.deepStrictEqual(mixed.distances, [60, 180, 360]);
assert.ok(mixed.invalidTokens.includes('abc'));
assert.ok(mixed.warnings.length >= 2);

const bad = utils.parseCandidateDistances('foo bar', { innerZoneM: 45, approachLengthM: 400 });
assert.ok(bad.error && bad.distances.length === 0);

// 3. SVG charts produce well-formed SVG strings without NaN
const res = sim.runExperiment({ seeds: 3, complianceRate: 0.8 }, { recordFramesForSeed: 1 });
const sweep = sim.sweepCandidateDistances(res.params, [80, 160, 240], 3);
const speedSvg = charts.buildSpeedProfileSvg(res, TREATMENTS, 640, 260);
const brakeSvg = charts.buildBrakeLocationSvg(res);
const seedSvgs = charts.buildSeedSpreadSvgs(res, TREATMENTS);
const swBrakeSvg = charts.buildSweepBrakingSvg(sweep, res.params);
const swSpeedSvg = charts.buildSweepSpeedSvg(sweep, res.params);

for (const [name, svg] of [
  ['speedProfile', speedSvg],
  ['brakeLocation', brakeSvg],
  ['seedSpread', seedSvgs],
  ['sweepBraking', swBrakeSvg],
  ['sweepSpeed', swSpeedSvg],
]) {
  assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${name} must render SVG`);
  assert.ok(!svg.includes('NaN'), `${name} must not contain NaN`);
}

// 4. CSV, JSON, and printable HTML report exports
const csv = exporter.buildRunsCsv(res, TREATMENTS);
const csvLines = csv.trim().split('\n');
assert.strictEqual(csvLines[0].split(',').length, exporter.CSV_HEADER.length);
assert.strictEqual(csvLines.length, 1 + 3 * 3); // header + 3 seeds × 3 treatments

const json = exporter.buildReportJsonPayload(res, sweep, { summary: res.summary }, '2026-12-26T00:00:00Z');
assert.strictEqual(json.schema, 'village-speed-lab/export/v1');
assert.strictEqual(json.candidate_sweep.length, 3);
assert.ok(json.model_warning.includes('NOT Eclipse SUMO'));

const reportHtml = exporter.buildPrintableReportHtml({
  res,
  sweepResults: sweep,
  sumoData: { seeds: 10, metadata: { sumo_version: '<script>evil()</script>' }, summary: res.summary,
    placement_sweep: { screening_candidate_m: null, candidates: [{ advisory_start_m: 160,
      seeds: 10, summary: { crossing_speed_p85_kmh: 75, hard_braking_vehicles: 3, pedestrian_encounter_pairs: 2 },
      failure_reasons: ['<img src=x onerror=alert(1)>'] }] } },
  checklistItems: [{ checked: true, text: '<img src=x onerror=alert(1)>' }],
  treatments: TREATMENTS,
  speedSvg,
  generatedAt: '2026-12-26',
});
assert.ok(!reportHtml.includes('<script>evil()</script>'), 'SUMO version must be escaped');
assert.ok(!reportHtml.includes('<img src=x onerror=alert(1)>'), 'Checklist text must be escaped');
assert.ok(reportHtml.includes('&lt;script&gt;evil()&lt;/script&gt;'));
assert.ok(reportHtml.includes('Browser Exploratory Model'));
assert.ok(reportHtml.includes('no tested distance passes'));
assert.ok(reportHtml.includes('&lt;img src=x onerror=alert(1)&gt;'));

console.log('Utils, SVG charts, and export escaping tests passed.');
