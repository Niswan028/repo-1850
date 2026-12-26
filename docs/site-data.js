/* Local field-survey parsing and baseline-only validation. No file is uploaded. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VillageSiteData = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function csvRows(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    const input = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === '"') {
        if (quoted && input[i + 1] === '"') { field += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === ',' && !quoted) { row.push(field.trim()); field = ''; }
      else if ((ch === '\n' || ch === '\r') && !quoted) {
        if (ch === '\r' && input[i + 1] === '\n') i++;
        row.push(field.trim()); field = '';
        if (row.some(x => x !== '')) rows.push(row);
        row = [];
      } else field += ch;
    }
    if (quoted) throw Error('CSV has an unclosed quotation mark.');
    row.push(field.trim());
    if (row.some(x => x !== '')) rows.push(row);
    return rows;
  }

  function parseSurvey(text) {
    const rows = csvRows(text);
    if (rows.length < 2) throw Error('CSV needs a header and vehicle speed rows.');
    if (rows.length > 5001) throw Error('CSV limit is 5,000 observations.');
    const headers = rows.shift().map(x => x.toLowerCase().replace(/\s+/g, '_'));
    const indexes = ['location', 'vehicle_class', 'speed_kmh'].map(k => headers.indexOf(k));
    if (indexes.some(i => i < 0)) throw Error('Required columns: location,vehicle_class,speed_kmh');
    const parsed = rows.map((r, index) => {
      if (r.length !== headers.length) throw Error(`CSV row ${index + 2} has ${r.length} fields; expected ${headers.length}.`);
      const rawLocation = r[indexes[0]].toLowerCase();
      const location = ['approach', 'upstream'].includes(rawLocation) ? 'approach' : rawLocation === 'crossing' ? 'crossing' : null;
      const rawClass = r[indexes[1]].toLowerCase().replace(/[\s_-]/g, '');
      const vehicleClass = ['motorcycle', 'motorbike', 'twowheeler', '2w'].includes(rawClass) ? 'motorcycle'
        : ['car', 'fourwheeler', '4w'].includes(rawClass) ? 'car'
        : ['truck', 'hcv'].includes(rawClass) ? 'truck' : null;
      const speed = Number(r[indexes[2]]);
      if (!location) throw Error(`CSV row ${index + 2}: location must be approach or crossing.`);
      if (!vehicleClass) throw Error(`CSV row ${index + 2}: vehicle_class must be motorcycle, car or truck.`);
      if (!Number.isFinite(speed) || speed < 5 || speed > 160 || r[indexes[2]] === '') throw Error(`CSV row ${index + 2}: speed_kmh must be 5–160.`);
      return { location, vehicleClass, speedKmh: speed };
    });
    const a = parsed.filter(x => x.location === 'approach').length;
    const c = parsed.length - a;
    if (a < 30 || c < 30) throw Error(`Need at least 30 approach and 30 crossing observations; found ${a} and ${c}.`);
    return parsed;
  }

  function mean(values) { return values.reduce((s, x) => s + x, 0) / values.length; }
  function percentile(values, p) {
    const a = values.slice().sort((x, y) => x - y);
    const pos = (a.length - 1) * p / 100, i = Math.floor(pos);
    return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (pos - i);
  }
  function metrics(rows) { const v = rows.map(x => x.speedKmh); return { n: v.length, mean: mean(v), p85: percentile(v, 85) }; }

  function splitSurvey(rows) {
    let seed = 0x31415926;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const train = [], holdout = [];
    const group = rows.filter(x => x.location === 'approach').slice();
    for (let i = group.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [group[i], group[j]] = [group[j], group[i]]; }
    const nHoldout = Math.max(6, Math.floor(group.length * 0.2));
    holdout.push(...group.slice(0, nHoldout));
    train.push(...group.slice(nHoldout));
    // Crossing observations are never used to fit the model, so all remain independent validation data.
    holdout.push(...rows.filter(x => x.location === 'crossing'));
    return { train, holdout };
  }

  function calibrateBaseline(target, motoShare, baseParams, sim, seedCount) {
    const seeds = seedCount || 3;
    const cache = new Map();
    function predict(speed, spread) {
      const key = `${speed}/${spread}`;
      if (cache.has(key)) return cache.get(key);
      const params = Object.assign({}, baseParams, { approachSpeedKmh: speed,
        speedVariationFactor: spread, motorcycleShare: Math.min(.85, motoShare), complianceRate: 0 });
      const runs = [];
      for (let seed = 1; seed <= seeds; seed++) {
        runs.push(sim.runOne('baseline', seed, params, null, { recordFrames: false }));
      }
      const result = {
        mean: mean(runs.map(r => r.upstream_speed_mean_kmh)),
        p85: mean(runs.map(r => r.upstream_speed_p85_kmh)),
      };
      cache.set(key, result);
      return result;
    }
    let anchor = null;
    for (let speed = 40; speed <= 120; speed += 5) {
      const predicted = predict(speed, 1);
      const error = Math.abs(predicted.mean - target.mean);
      if (!anchor || error < anchor.error) anchor = { speed, error };
    }
    const fitSpread = target.n >= 100;
    let best = null;
    for (let speed = Math.max(40, anchor.speed - 8); speed <= Math.min(120, anchor.speed + 8); speed++) {
      for (let i = 0; i <= (fitSpread ? 10 : 0); i++) {
        const spread = fitSpread ? 0.5 + i * 0.25 : 1;
        const predicted = predict(speed, spread);
        const meanError = predicted.mean - target.mean;
        const p85Error = predicted.p85 - target.p85;
        const score = meanError * meanError + (fitSpread ? p85Error * p85Error : 0);
        if (!best || score < best.score) best = { speed, spread, meanError, p85Error, score };
      }
    }
    return { speed: best.speed, spread: best.spread, trainingMeanErrorKmh: best.meanError,
      trainingP85ErrorKmh: best.p85Error, spreadFitted: fitSpread,
      spreadAtBoundary: fitSpread && (best.spread === 0.5 || best.spread === 3) };
  }

  function validateBaseline(rows, baseParams, sim) {
    const { train, holdout } = splitSurvey(rows);
    const trainApproach = train.filter(x => x.location === 'approach');
    const motoShare = trainApproach.filter(x => x.vehicleClass === 'motorcycle').length / trainApproach.length;
    const observedTrain = metrics(trainApproach);
    const observed = {
      approach: metrics(holdout.filter(x => x.location === 'approach')),
      crossing: metrics(holdout.filter(x => x.location === 'crossing')),
    };
    const fit = calibrateBaseline(observedTrain, motoShare, baseParams, sim, 3);
    const params = Object.assign({}, baseParams, { approachSpeedKmh: fit.speed,
      speedVariationFactor: fit.spread, motorcycleShare: Math.min(.85, motoShare), complianceRate: 0, seeds: 10 });
    const result = sim.runExperiment(params).summary.baseline;
    const predicted = {
      approach: { mean: result.upstream_speed_mean_kmh, p85: result.upstream_speed_p85_kmh },
      crossing: { mean: result.crossing_speed_mean_kmh, p85: result.crossing_speed_p85_kmh },
    };
    return { trainCount: train.length, holdoutCount: holdout.length, motorcycleShare: motoShare,
      fittedApproachKmh: fit.speed, fittedSpeedVariation: fit.spread,
      spreadFitted: fit.spreadFitted, spreadAtBoundary: fit.spreadAtBoundary,
      trainingErrorKmh: fit.trainingMeanErrorKmh, trainingP85ErrorKmh: fit.trainingP85ErrorKmh,
      observed, predicted,
      error: { approachMean: predicted.approach.mean - observed.approach.mean,
        approachP85: predicted.approach.p85 - observed.approach.p85,
        crossingMean: predicted.crossing.mean - observed.crossing.mean,
        crossingP85: predicted.crossing.p85 - observed.crossing.p85 },
      outOfRange: observedTrain.mean < 38 || observedTrain.mean > 125,
    };
  }

  return { csvRows, parseSurvey, metrics, splitSurvey, calibrateBaseline, validateBaseline };
});
