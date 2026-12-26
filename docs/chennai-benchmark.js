(function () {
  'use strict';
  const target = document.getElementById('chennaiBenchmark');
  const fmt = n => (Math.abs(Number(n)) < 0.05 ? 0 : Number(n)).toFixed(1);
  const signed = n => (n > 0 ? '+' : '') + fmt(n);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  fetch('chennai-comparison.json')
    .then(response => { if (!response.ok) throw Error('HTTP ' + response.status); return response.json(); })
    .then(data => {
      const obs = data.observed, held = obs.holdout, model = data.model,
        before = data.meanOnlyModel, error = data.errorModelMinusHoldout;
      const rows = [
        ['Upstream mean', held.upstream.meanKmh, before.upstreamMeanKmh, model.upstreamMeanKmh, error.upstreamMeanKmh],
        ['Downstream mean', held.downstream.meanKmh, before.downstreamMeanKmh, model.downstreamMeanKmh, error.downstreamMeanKmh],
        ['Downstream p85', held.downstream.p85Kmh, before.downstreamP85Kmh, model.downstreamP85Kmh, error.downstreamP85Kmh],
      ];
      target.innerHTML = `
        <div class="benchmark-stats">
          <div><span>Measured pairs</span><strong>${obs.pairedVehicles.toLocaleString()}</strong><small>from ${obs.sourceVehicles.toLocaleString()} source vehicles</small></div>
          <div><span>Held-out vehicles</span><strong>${held.n}</strong><small>never used for fitting</small></div>
          <div class="benchmark-gap"><span>Held-out p85 error</span><strong>${signed(before.downstreamP85ErrorKmh)} → ${signed(error.downstreamP85Kmh)}</strong><small>km/h · mean-only → speed-spread fit</small></div>
        </div>
        <div class="benchmark-plot" aria-label="Held-out downstream 85th-percentile speed comparison">
          <div><span>Measured p85</span><div class="benchmark-track"><i class="measured" style="width:${Math.min(100, held.downstream.p85Kmh / 70 * 100)}%"></i></div><b>${fmt(held.downstream.p85Kmh)} km/h</b></div>
          <div><span>Mean-only fit</span><div class="benchmark-track"><i class="mean-only" style="width:${Math.min(100, before.downstreamP85Kmh / 70 * 100)}%"></i></div><b>${fmt(before.downstreamP85Kmh)} km/h</b></div>
          <div><span>Spread fit</span><div class="benchmark-track"><i class="model" style="width:${Math.min(100, model.downstreamP85Kmh / 70 * 100)}%"></i></div><b>${fmt(model.downstreamP85Kmh)} km/h</b></div>
        </div>
        <div class="table-wrap"><table class="field-table benchmark-table"><thead><tr><th>Holdout measure</th><th>Measured</th><th>Mean-only fit</th><th>Speed-spread fit</th><th>Fitted − measured</th></tr></thead><tbody>
          ${rows.map(([label, measured, meanOnly, predicted, difference]) => `<tr><th>${label}</th><td>${fmt(measured)} km/h</td><td>${fmt(meanOnly)} km/h</td><td>${fmt(predicted)} km/h</td><td>${signed(difference)} km/h</td></tr>`).join('')}
        </tbody></table></div>
        <p class="benchmark-verdict"><strong>What the holdout shows:</strong> fitting speed spread on training vehicles reduced the downstream p85 error from ${signed(before.downstreamP85ErrorKmh)} to ${signed(error.downstreamP85Kmh)} km/h. The fitted spread reached ${model.fittedSpeedVariationFactor.toFixed(2)}×${model.spreadAtBoundary ? ', the model’s upper limit' : ''}; downstream mean still differs by ${signed(error.downstreamMeanKmh)} km/h. This does not validate the advisory.</p>
        <details class="benchmark-details"><summary>How this independent check was made</summary>
          <p>${esc(obs.method)}</p>
          <p>Training: ${obs.train.n} vehicles; held out: ${held.n}. Only training upstream mean, p85 and motorcycle share selected the ${model.fittedApproachSpeedKmh} km/h model setting and ${model.fittedSpeedVariationFactor.toFixed(2)}× speed spread. The model ran ${model.seeds} seeds at 0% advisory compliance and an <strong>assumed</strong> ${model.assumedTrafficVolumeVph.toLocaleString()} veh/h.</p>
          <p><strong>Domain mismatch:</strong> ${esc(obs.road)}. Its car/truck mix, lane count, volume and road geometry were not replicated. Buses, auto-rickshaws and light commercial vehicles are outside the three-class model. This does not validate the advisory treatment or predict crashes.</p>
        </details>`;
      window.VillageChennaiReportHtml = `<h2>Independent Indian Traffic Baseline Check (Not Advisory Validation)</h2>
        <p>Source: ${esc(obs.credit)} (${esc(obs.period)}). ${esc(obs.road)}. ${obs.train.n} training vehicles, ${held.n} untouched holdout vehicles. Model approach setting ${model.fittedApproachSpeedKmh} km/h, fitted speed spread ${model.fittedSpeedVariationFactor.toFixed(2)}×${model.spreadAtBoundary ? ' (upper boundary)' : ''}, assumed volume ${model.assumedTrafficVolumeVph} veh/h, 0% advisory compliance.</p>
        <table><thead><tr><th>Holdout measure</th><th>Measured</th><th>Mean-only fit</th><th>Spread fit</th><th>Fitted minus measured</th></tr></thead><tbody>
        ${rows.map(([label, measured, meanOnly, predicted, difference]) => `<tr><td>${label}</td><td>${fmt(measured)} km/h</td><td>${fmt(meanOnly)} km/h</td><td>${fmt(predicted)} km/h</td><td>${signed(difference)} km/h</td></tr>`).join('')}</tbody></table>
        <p class="note">Downstream p85 error improved from ${signed(before.downstreamP85ErrorKmh)} to ${signed(error.downstreamP85Kmh)} km/h, but downstream mean error is ${signed(error.downstreamMeanKmh)} km/h. Urban arterial geometry and class mix do not match the synthetic village corridor. No advisory response was observed or validated. Data: ${esc(obs.source)}; method: ${esc(obs.method)}</p>`;
    })
    .catch(error => { target.textContent = `Measured benchmark unavailable: ${error.message}`; });
})();
