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

  const PROJECT_SCHEMA = 'village-speed-lab/site-project/v1';
  const ALLOWED_METHODS = ['Radar gun', 'Video timing', 'Measured distance and stopwatch', 'Other'];
  const MIN_OBS_PER_LOCATION = 30;
  const MAX_OBSERVATIONS = 5000;
  const SPEED_MIN_KMH = 5;
  const SPEED_MAX_KMH = 160;
  const LAB_INPUT_BOUNDS = {
    approachSpeed: [40, 120],
    targetSpeed: [15, 70],
    innerZone: [20, 120],
    advisoryStart: [60, 360],
    trafficVolume: [200, 2400],
    motoShare: [0, 85],
    speedVariation: [0.5, 3],
    complianceRate: [0, 100],
    pedestrianVolume: [0, 600],
    crossingWidth: [4, 24],
    sightDistance: [20, 500],
    signCost: [0, 100000],
    surveyCost: [0, 100000],
    seedCount: [3, 20],
  };

  function normalizeObservation(locationRaw, classRaw, speedRaw, label) {
    const rawLocation = String(locationRaw === null || locationRaw === undefined ? '' : locationRaw).trim().toLowerCase();
    const location = ['approach', 'upstream'].includes(rawLocation)
      ? 'approach'
      : rawLocation === 'crossing'
        ? 'crossing'
        : null;
    const rawClass = String(classRaw === null || classRaw === undefined ? '' : classRaw)
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, '');
    const vehicleClass = ['motorcycle', 'motorbike', 'twowheeler', '2w'].includes(rawClass)
      ? 'motorcycle'
      : ['car', 'fourwheeler', '4w'].includes(rawClass)
        ? 'car'
        : ['truck', 'hcv'].includes(rawClass)
          ? 'truck'
          : null;
    const speedStr = String(speedRaw === null || speedRaw === undefined ? '' : speedRaw).trim();
    const speed = speedStr === '' ? NaN : Number(speedStr);
    if (!location) throw Error(`${label}: location must be approach or crossing.`);
    if (!vehicleClass) throw Error(`${label}: vehicle_class must be motorcycle, car or truck.`);
    if (!Number.isFinite(speed) || speed < SPEED_MIN_KMH || speed > SPEED_MAX_KMH) {
      throw Error(`${label}: speed_kmh must be a number between ${SPEED_MIN_KMH} and ${SPEED_MAX_KMH}.`);
    }
    return { location, vehicleClass, speedKmh: speed };
  }

  function assertMinimumCounts(parsed) {
    const a = parsed.filter(x => x.location === 'approach').length;
    const c = parsed.length - a;
    if (a < MIN_OBS_PER_LOCATION || c < MIN_OBS_PER_LOCATION) {
      throw Error(`Need at least ${MIN_OBS_PER_LOCATION} approach and ${MIN_OBS_PER_LOCATION} crossing observations; found ${a} and ${c}.`);
    }
  }

  /**
   * Parse and validate a local spot-speed survey CSV.
   *
   * Expected header columns: location, vehicle_class, speed_kmh (case-insensitive).
   * Enforces 30-5,000 rows, valid classes/locations, and speeds within 5-160 km/h.
   */
  function parseSurvey(text) {
    const rows = csvRows(text);
    if (rows.length < 2) throw Error('CSV needs a header and vehicle speed rows.');
    if (rows.length > MAX_OBSERVATIONS + 1) throw Error(`CSV limit is ${MAX_OBSERVATIONS.toLocaleString()} observations.`);
    const headers = rows.shift().map(x => x.toLowerCase().replace(/\s+/g, '_'));
    const indexes = ['location', 'vehicle_class', 'speed_kmh'].map(k => headers.indexOf(k));
    if (indexes.some(i => i < 0)) throw Error('Required columns: location,vehicle_class,speed_kmh');
    const parsed = rows.map((r, index) => {
      if (r.length !== headers.length) {
        throw Error(`CSV row ${index + 2} has ${r.length} fields; expected ${headers.length}.`);
      }
      return normalizeObservation(r[indexes[0]], r[indexes[1]], r[indexes[2]], `CSV row ${index + 2}`);
    });
    assertMinimumCounts(parsed);
    return parsed;
  }

  /**
   * Validate a saved Village Speed Lab site-project JSON object directly
   * (without round-tripping through CSV strings).
   */
  function validateProject(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw Error('Project file must contain a JSON object.');
    }
    if (data.schema !== PROJECT_SCHEMA) {
      throw Error(`Unsupported project schema; expected "${PROJECT_SCHEMA}".`);
    }
    if (!Array.isArray(data.observations) || data.observations.length === 0) {
      throw Error('Project file must contain a non-empty observations array.');
    }
    if (data.observations.length > MAX_OBSERVATIONS) {
      throw Error(`Project observation limit is ${MAX_OBSERVATIONS.toLocaleString()}.`);
    }
    const observations = data.observations.map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw Error(`Observation ${idx + 1} must be an object with location, vehicleClass, and speedKmh.`);
      }
      return normalizeObservation(item.location, item.vehicleClass, item.speedKmh, `Observation ${idx + 1}`);
    });
    assertMinimumCounts(observations);

    const rawMeta = data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
      ? data.metadata
      : {};
    const metadata = {
      siteName: String(rawMeta.siteName || '').trim().slice(0, 100),
      road: String(rawMeta.road || '').trim().slice(0, 100),
      surveyDate: /^\d{4}-\d{2}-\d{2}$/.test(String(rawMeta.surveyDate || '')) ? String(rawMeta.surveyDate) : '',
      method: ALLOWED_METHODS.includes(rawMeta.method) ? rawMeta.method : '',
      crossingWidthM: String(rawMeta.crossingWidthM || '').slice(0, 10),
      sightDistanceM: String(rawMeta.sightDistanceM || '').slice(0, 10),
      pedestrianVolumePph: String(rawMeta.pedestrianVolumePph ?? '').slice(0, 10),
      compliancePct: String(rawMeta.compliancePct ?? '').slice(0, 10),
    };

    const warnings = [];
    const labInputs = {};
    if (data.labInputs && typeof data.labInputs === 'object' && !Array.isArray(data.labInputs)) {
      for (const [key, bounds] of Object.entries(LAB_INPUT_BOUNDS)) {
        if (!(key in data.labInputs)) continue;
        const val = Number(data.labInputs[key]);
        if (!Number.isFinite(val) || val < bounds[0] || val > bounds[1]) {
          warnings.push(`Ignored out-of-range saved setting "${key}".`);
        } else {
          labInputs[key] = val;
        }
      }
    }

    return {
      schema: PROJECT_SCHEMA,
      metadata,
      labInputs,
      observations,
      sourceName: String(data.sourceName || '').trim().slice(0, 120),
      warnings,
    };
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

  return {
    PROJECT_SCHEMA,
    ALLOWED_METHODS,
    csvRows,
    parseSurvey,
    validateProject,
    metrics,
    splitSurvey,
    calibrateBaseline,
    validateBaseline,
  };
});
