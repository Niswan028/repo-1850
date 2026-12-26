(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const fmt = x => Number(x).toFixed(1);
  const signed = x => (x >= 0 ? '+' : '') + fmt(x);
  function esc(text) { return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function download(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function currentParams() {
    return window.VillageSimEngine.normalizeParams({
      approachSpeedKmh: Number(byId('approachSpeed').value),
      targetSpeedKmh: Number(byId('targetSpeed').value),
      innerZoneM: Number(byId('innerZone').value),
      advisoryStartM: Number(byId('advisoryStart').value),
      trafficVolumeVph: Number(byId('trafficVolume').value),
      motorcycleShare: Number(byId('motoShare').value) / 100,
      complianceRate: 0,
      seeds: 10,
    });
  }
  async function loadFile() {
    const file = byId('siteCsv').files[0];
    if (!file) return;
    const status = byId('siteDataStatus'), output = byId('siteDataResults');
    output.hidden = true; status.textContent = 'Reading and checking local survey…';
    window.VillageSiteDataReportHtml = '';
    try {
      if (file.size > 500000) throw Error('File limit is 500 KB.');
      const rows = window.VillageSiteData.parseSurvey(await file.text());
      const validation = window.VillageSiteData.validateBaseline(rows, currentParams(), window.VillageSimEngine);
      const rangeNote = validation.outOfRange
        ? '<p class="site-warning">Measured approach speeds are outside this model’s fitted range. Do not use the fitted slider value as a calibration.</p>'
        : '';
      status.textContent = `Loaded ${rows.length} measured speed observations from ${file.name}. Processed locally; no upload.`;
      output.innerHTML = `
        <div class="site-result-head"><div><strong>Baseline fit and held-out check</strong><p class="tiny-note">Training: ${validation.trainCount} observations. Held out: ${validation.holdoutCount}. Fitted approach setting: ${validation.fittedApproachKmh} km/h. Observed motorcycle share: ${fmt(validation.motorcycleShare * 100)}%.</p></div><span class="engine-pill">Not treatment validation</span></div>
        ${rangeNote}
        <div class="table-wrap"><table class="field-table"><thead><tr><th>Held-out measure</th><th>Observed</th><th>Baseline model</th><th>Model − observed</th></tr></thead><tbody>
          <tr><th>Approach mean speed</th><td>${fmt(validation.observed.approach.mean)} km/h</td><td>${fmt(validation.predicted.approach.mean)} km/h</td><td>${signed(validation.error.approachMean)} km/h</td></tr>
          <tr><th>Crossing mean speed</th><td>${fmt(validation.observed.crossing.mean)} km/h</td><td>${fmt(validation.predicted.crossing.mean)} km/h</td><td>${signed(validation.error.crossingMean)} km/h</td></tr>
          <tr><th>Crossing p85 speed</th><td>${fmt(validation.observed.crossing.p85)} km/h</td><td>${fmt(validation.predicted.crossing.p85)} km/h</td><td>${signed(validation.error.crossingP85)} km/h</td></tr>
        </tbody></table></div>
        <p class="tiny-note">Only the upstream training mean selects the model approach setting. All comparison values above use observations held out from that fit. Traffic volume, geometry, vehicle behavior and sign compliance remain assumptions. A small error here does not verify the advisory treatment.</p>
        <div class="site-upload-row"><button type="button" class="btn btn-primary btn-sm" id="applySiteFit" ${validation.outOfRange ? 'disabled' : ''}>Apply fitted baseline inputs to lab</button><button type="button" class="btn btn-sm" id="downloadSiteCheck">Download validation JSON</button></div>`;
      output.hidden = false;
      const fieldReport = `<h2>Site survey baseline check (held-out observations)</h2><p>Local file: ${esc(file.name)}. Training observations: ${validation.trainCount}; holdout: ${validation.holdoutCount}. Fitted approach setting: ${validation.fittedApproachKmh} km/h. No advisory treatment response was measured or validated.</p><table><thead><tr><th>Measure</th><th>Observed</th><th>Baseline model</th><th>Model minus observed</th></tr></thead><tbody><tr><td>Approach mean</td><td>${fmt(validation.observed.approach.mean)}</td><td>${fmt(validation.predicted.approach.mean)}</td><td>${signed(validation.error.approachMean)}</td></tr><tr><td>Crossing mean</td><td>${fmt(validation.observed.crossing.mean)}</td><td>${fmt(validation.predicted.crossing.mean)}</td><td>${signed(validation.error.crossingMean)}</td></tr><tr><td>Crossing p85</td><td>${fmt(validation.observed.crossing.p85)}</td><td>${fmt(validation.predicted.crossing.p85)}</td><td>${signed(validation.error.crossingP85)}</td></tr></tbody></table><p>Vehicle mix, traffic volume, geometry and compliance need independent site checks. Fitted-range warning: ${validation.outOfRange ? 'yes' : 'no'}.</p>`;
      window.VillageSiteDataReportHtml = fieldReport;
      byId('applySiteFit').addEventListener('click', () => {
        byId('approachSpeed').value = String(validation.fittedApproachKmh);
        byId('motoShare').value = String(Math.round(Math.min(.85, validation.motorcycleShare) * 100));
        byId('approachSpeed').dispatchEvent(new Event('input', { bubbles: true }));
        byId('motoShare').dispatchEvent(new Event('input', { bubbles: true }));
        byId('runBtn').click();
        byId('workbench').scrollIntoView({ behavior: 'smooth' });
      });
      byId('downloadSiteCheck').addEventListener('click', () => download('village-site-baseline-check.json', {
        file: file.name, model: 'Browser exploratory model; baseline only', validation,
        caveat: 'Held-out baseline aggregate check, not advisory-treatment or crash validation.',
      }));
    } catch (error) {
      status.textContent = `Cannot use this survey: ${error.message}`;
      output.hidden = true;
    }
  }
  function init() { byId('siteCsv').addEventListener('change', loadFile); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
