/* Compare a held-out real urban baseline with the browser's no-treatment model only. */
const fs = require('fs');
const path = require('path');
const sim = require('../docs/sim-engine.js');

const file = path.join(__dirname, '..', 'docs', 'chennai-observed.json');
const observed = JSON.parse(fs.readFileSync(file, 'utf8'));
const motorcycleShare = observed.train.classCounts.motorcycle / observed.train.n;
const assumedTrafficVolumeVph = 1000; // UI default; not measured from this trajectory export.
let best = null;
for (let approachSpeedKmh = 40; approachSpeedKmh <= 120; approachSpeedKmh++) {
  const result = sim.runExperiment({ approachSpeedKmh, motorcycleShare,
    trafficVolumeVph: assumedTrafficVolumeVph, complianceRate: 0, seeds: 10 });
  const model = result.summary.baseline;
  const trainingError = Math.abs(model.upstream_speed_mean_kmh - observed.train.upstream.meanKmh);
  if (!best || trainingError < best.trainingError) best = { approachSpeedKmh, trainingError, result };
}

const model = best.result.summary.baseline;
const holdout = observed.holdout;
const comparison = {
  benchmark: 'Chennai urban arterial, untreated traffic; external baseline stress test',
  observed,
  model: {
    engine: best.result.engine,
    treatment: 'baseline',
    seeds: 10,
    fittedApproachSpeedKmh: best.approachSpeedKmh,
    assumedTrafficVolumeVph,
    assumedTwoWaySingleLane: true,
    motorcycleShareFromTraining: Number(motorcycleShare.toFixed(4)),
    carShareAssumed: Number(best.result.params.carShare.toFixed(4)),
    truckShareAssumed: Number(best.result.params.truckShare.toFixed(4)),
    upstreamMeanKmh: model.upstream_speed_mean_kmh,
    downstreamMeanKmh: model.crossing_speed_mean_kmh,
    downstreamP85Kmh: model.crossing_speed_p85_kmh,
    speedChangeMeanKmh: Number((model.crossing_speed_mean_kmh - model.upstream_speed_mean_kmh).toFixed(2)),
  },
  errorModelMinusHoldout: {
    upstreamMeanKmh: Number((model.upstream_speed_mean_kmh - holdout.upstream.meanKmh).toFixed(2)),
    downstreamMeanKmh: Number((model.crossing_speed_mean_kmh - holdout.downstream.meanKmh).toFixed(2)),
    downstreamP85Kmh: Number((model.crossing_speed_p85_kmh - holdout.downstream.p85Kmh).toFixed(2)),
    speedChangeMeanKmh: Number((model.crossing_speed_mean_kmh - model.upstream_speed_mean_kmh - holdout.speedChangeMeanKmh).toFixed(2)),
  },
  limitations: [
    'Observed data are from a six-lane urban arterial, not a rural crossing.',
    'The model is a two-way single-lane corridor; its 1,000 veh/h volume is assumed, not matched to this site.',
    'Only motorcycle share and upstream mean speed were fitted; car/truck mix and behavior remain model assumptions.',
    'Observed reference points are 95 m apart; model upstream and crossing-zone samples are also 95 m apart, but at different geometry.',
    'This checks untreated baseline speeds only. It does not validate advisory placement, braking response, crashes or injury reduction.',
  ],
};
const output = path.join(__dirname, '..', 'docs', 'chennai-comparison.json');
fs.writeFileSync(output, JSON.stringify(comparison, null, 2) + '\n');
console.log(`Wrote ${output}: holdout downstream mean error ${comparison.errorModelMinusHoldout.downstreamMeanKmh} km/h, p85 error ${comparison.errorModelMinusHoldout.downstreamP85Kmh} km/h`);
