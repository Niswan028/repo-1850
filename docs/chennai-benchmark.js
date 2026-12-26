(function () {
  'use strict';
  const target = document.getElementById('chennaiBenchmark');
  const fmt = n => (Math.abs(Number(n)) < 0.05 ? 0 : Number(n)).toFixed(1);
  const signed = n => (n > 0 ? '+' : '') + fmt(n);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  fetch('chennai-comparison.json')
    .then(response => { if (!response.ok) throw Error('HTTP ' + response.status); return response.json(); })
    .then(data => {
      const obs = data.observed, held = obs.holdout, model = data.model, error = data.errorModelMinusHoldout;
      const rows = [
        ['Upstream mean', held.upstream.meanKmh, model.upstreamMeanKmh, error.upstreamMeanKmh],
        ['Downstream mean', held.downstream.meanKmh, model.downstreamMeanKmh, error.downstreamMeanKmh],
        ['Downstream p85', held.downstream.p85Kmh, model.downstreamP85Kmh, error.downstreamP85Kmh],
        ['Mean speed change over 95 m', held.speedChangeMeanKmh, model.speedChangeMeanKmh, error.speedChangeMeanKmh],
      ];
      target.innerHTML = `
        <div class="benchmark-stats">
          <div><span>Measured pairs</span><strong>${obs.pairedVehicles.toLocaleString()}</strong><small>from ${obs.sourceVehicles.toLocaleString()} source vehicles</small></div>
          <div><span>Held-out vehicles</span><strong>${held.n}</strong><small>never used for fitting</small></div>
          <div class="benchmark-gap"><span>p85 model error</span><strong>${signed(error.downstreamP85Kmh)} km/h</strong><small>model minus measured</small></div>
        </div>
        <div class="benchmark-plot" aria-label="Held-out downstream 85th-percentile speed comparison">
          <div><span>Measured p85</span><div class="benchmark-track"><i class="measured" style="width:${Math.min(100, held.downstream.p85Kmh / 70 * 100)}%"></i></div><b>${fmt(held.downstream.p85Kmh)} km/h</b></div>
          <div><span>Model p85</span><div class="benchmark-track"><i class="model" style="width:${Math.min(100, model.downstreamP85Kmh / 70 * 100)}%"></i></div><b>${fmt(model.downstreamP85Kmh)} km/h</b></div>
        </div>
        <div class="table-wrap"><table class="field-table benchmark-table"><thead><tr><th>Holdout measure</th><th>Measured</th><th>No-treatment model</th><th>Model − measured</th></tr></thead><tbody>
          ${rows.map(([label, measured, predicted, difference]) => `<tr><th>${label}</th><td>${fmt(measured)} km/h</td><td>${fmt(predicted)} km/h</td><td>${signed(difference)} km/h</td></tr>`).join('')}
        </tbody></table></div>
        <p class="benchmark-verdict"><strong>What failed the check:</strong> the model underestimates the upper tail of measured downstream speeds by ${fmt(Math.abs(error.downstreamP85Kmh))} km/h. A close mean alone would hide this gap. We keep this result visible rather than presenting the model as validated.</p>
        <details class="benchmark-details"><summary>How this independent check was made</summary>
          <p>${esc(obs.method)}</p>
          <p>Training: ${obs.train.n} vehicles; held out: ${held.n}. The training upstream mean selected a ${model.fittedApproachSpeedKmh} km/h model setting; the training vehicle mix set motorcycle share. The model ran ${model.seeds} seeds at 0% advisory compliance and an <strong>assumed</strong> ${model.assumedTrafficVolumeVph.toLocaleString()} veh/h.</p>
          <p><strong>Domain mismatch:</strong> ${esc(obs.road)}. Its car/truck mix, lane count, volume and road geometry were not replicated. Buses, auto-rickshaws and light commercial vehicles are outside the three-class model. This does not validate the advisory treatment or predict crashes.</p>
        </details>`;
      window.VillageChennaiReportHtml = `<h2>Independent Indian Traffic Baseline Check (Not Advisory Validation)</h2>
        <p>Source: ${esc(obs.credit)} (${esc(obs.period)}). ${esc(obs.road)}. ${obs.train.n} training vehicles, ${held.n} untouched holdout vehicles. Model approach setting ${model.fittedApproachSpeedKmh} km/h, assumed volume ${model.assumedTrafficVolumeVph} veh/h, 0% advisory compliance.</p>
        <table><thead><tr><th>Holdout measure</th><th>Measured</th><th>Model</th><th>Model minus measured</th></tr></thead><tbody>
        ${rows.map(([label, measured, predicted, difference]) => `<tr><td>${label}</td><td>${fmt(measured)} km/h</td><td>${fmt(predicted)} km/h</td><td>${signed(difference)} km/h</td></tr>`).join('')}</tbody></table>
        <p class="note">The model underestimates downstream p85 by ${fmt(Math.abs(error.downstreamP85Kmh))} km/h. Urban arterial geometry and class mix do not match the synthetic village corridor. No advisory response was observed or validated. Data: ${esc(obs.source)}; method: ${esc(obs.method)}</p>`;
    })
    .catch(error => { target.textContent = `Measured benchmark unavailable: ${error.message}`; });
})();
