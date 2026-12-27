(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const { fmt, signed, escapeHtml: esc, downloadBlob } = window.VillageUtils;
  const labInputIds = ['approachSpeed', 'targetSpeed', 'innerZone', 'advisoryStart', 'trafficVolume', 'motoShare', 'speedVariation', 'complianceRate', 'pedestrianVolume', 'crossingWidth', 'sightDistance', 'signCost', 'surveyCost', 'seedCount'];
  let currentRows = null, currentFileName = '', currentValidation = null, currentVolume = null, currentAssumptions = null;

  function captureLabInputs() {
    return Object.fromEntries(labInputIds.map(id => [id, Number(byId(id).value)]));
  }
  function restoreLabInputs(values) {
    if (!values || typeof values !== 'object') return;
    for (const id of labInputIds) {
      const element = byId(id), value = Number(values[id]);
      if (!Number.isFinite(value) || value < Number(element.min) || value > Number(element.max)) continue;
      element.value = String(value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function metadata() {
    return { siteName: byId('siteName').value.trim(), road: byId('siteRoad').value.trim(),
      surveyDate: byId('siteDate').value, method: byId('siteMethod').value,
      crossingWidthM: byId('siteWidth').value, sightDistanceM: byId('siteSight').value,
      pedestrianVolumePph: byId('sitePedestrians').value, compliancePct: byId('siteCompliance').value };
  }
  function download(name, data) {
    downloadBlob(name, JSON.stringify(data, null, 2), 'application/json');
  }
  function currentParams() {
    return window.VillageSimEngine.normalizeParams({
      approachSpeedKmh: Number(byId('approachSpeed').value),
      targetSpeedKmh: Number(byId('targetSpeed').value),
      innerZoneM: Number(byId('innerZone').value),
      advisoryStartM: Number(byId('advisoryStart').value),
      trafficVolumeVph: Number(byId('trafficVolume').value),
      motorcycleShare: Number(byId('motoShare').value) / 100,
      speedVariationFactor: Number(byId('speedVariation').value),
      complianceRate: 0, seeds: 10,
    });
  }
  function reportHtml() {
    if (!currentValidation) return '';
    const v = currentValidation, m = metadata();
    return `<h2>Site survey baseline check (independent observations)</h2>
      <p>Site: ${esc(m.siteName || 'Unnamed site')} · Road/district: ${esc(m.road || 'Not recorded')} · Survey date: ${esc(m.surveyDate || 'Not recorded')} · Method: ${esc(m.method || 'Not recorded')} · Local source: ${esc(currentFileName)}.</p>
      <p>Training approach observations: ${v.trainCount}; held-out approach: ${v.observed.approach.n}; untouched crossing: ${v.observed.crossing.n}. Fitted approach setting: ${v.fittedApproachKmh} km/h; speed spread: ${v.fittedSpeedVariation.toFixed(2)}× (${v.spreadFitted ? 'fitted' : 'default; too few training observations'}). Assumed traffic volume: ${currentVolume} veh/h. No advisory treatment response was measured or validated.</p>
      <p>Entered site measurements: width ${esc(m.crossingWidthM === '' ? 'missing' : m.crossingWidthM)} m; sign sight distance ${esc(m.sightDistanceM === '' ? 'missing' : m.sightDistanceM)} m; pedestrian crossings ${esc(m.pedestrianVolumePph === '' ? 'missing' : m.pedestrianVolumePph)}/h; compliance ${esc(m.compliancePct === '' ? 'missing' : m.compliancePct)}%. These require independent field records; entering them does not validate the treatment.</p>
      <table><thead><tr><th>Measure</th><th>Observed</th><th>Baseline model</th><th>Model minus observed</th></tr></thead><tbody>
      <tr><td>Approach mean</td><td>${fmt(v.observed.approach.mean)}</td><td>${fmt(v.predicted.approach.mean)}</td><td>${signed(v.error.approachMean)}</td></tr>
      <tr><td>Approach p85</td><td>${fmt(v.observed.approach.p85)}</td><td>${fmt(v.predicted.approach.p85)}</td><td>${signed(v.error.approachP85)}</td></tr>
      <tr><td>Crossing mean</td><td>${fmt(v.observed.crossing.mean)}</td><td>${fmt(v.predicted.crossing.mean)}</td><td>${signed(v.error.crossingMean)}</td></tr>
      <tr><td>Crossing p85</td><td>${fmt(v.observed.crossing.p85)}</td><td>${fmt(v.predicted.crossing.p85)}</td><td>${signed(v.error.crossingP85)}</td></tr></tbody></table>
      <p>This is a baseline-only aggregate check. Geometry, vehicle behavior, traffic volume and compliance need independent site measurements. Crossing p85 from fewer than 100 observations is especially uncertain. Fitted-range warning: ${v.outOfRange ? 'yes' : 'no'}.</p>`;
  }
  function refreshReport() { window.VillageSiteDataReportHtml = reportHtml(); }
  function publishDecisionContext() {
    const m = metadata();
    const width = Number(m.crossingWidthM), sight = Number(m.sightDistanceM);
    const peds = Number(m.pedestrianVolumePph), compliance = Number(m.compliancePct);
    window.VillageSiteDecisionContext = currentValidation ? {
      siteName: m.siteName, surveyDate: m.surveyDate, method: m.method,
      checkedTrafficVolumeVph: currentVolume, validation: currentValidation,
      geometryMeasured: m.crossingWidthM !== '' && m.sightDistanceM !== '' && width >= 4 && width <= 24 && sight >= 20 && sight <= 500,
      pedestrianCountMeasured: m.pedestrianVolumePph !== '' && peds >= 0 && peds <= 600,
      complianceMeasured: m.compliancePct !== '' && compliance >= 0 && compliance <= 100,
      crossingWidthM: width, sightDistanceM: sight, pedestrianVolumePph: peds, complianceRate: compliance / 100,
    } : null;
    window.dispatchEvent(new Event('village-site-check-updated'));
  }
  function renderValidation(v) {
    const lowN = v.observed.crossing.n < 100;
    const warnings = [
      v.outOfRange ? 'The observed approach mean is outside this model’s fitted range. Do not apply the fitted setting.' : '',
      lowN ? `The crossing p85 uses only ${v.observed.crossing.n} observations. Collect more before relying on this tail-speed estimate.` : '',
      !v.spreadFitted ? 'Fewer than 100 training approach speeds: driver speed spread remains at the default 1×.' : '',
      v.spreadAtBoundary ? 'The fitted speed spread reached the model limit. Treat high-speed-tail predictions cautiously.' : '',
      !metadata().siteName || !metadata().surveyDate || !metadata().method ? 'Add a site name, survey date and measurement method for an auditable report.' : '',
    ].filter(Boolean);
    const output = byId('siteDataResults');
    output.innerHTML = `
      <div class="site-result-head"><div><strong>Baseline fit and independent check</strong><p class="tiny-note">Training approach: ${v.trainCount} · Held-out approach: ${v.observed.approach.n} · Untouched crossing: ${v.observed.crossing.n} · Fitted approach: ${v.fittedApproachKmh} km/h · Speed spread: ${v.fittedSpeedVariation.toFixed(2)}× · Motorcycle share: ${fmt(v.motorcycleShare * 100)}%.</p></div><span class="engine-pill">Not treatment validation</span></div>
      ${warnings.map(x => '<p class="site-warning">' + esc(x) + '</p>').join('')}
      <div class="table-wrap"><table class="field-table"><thead><tr><th>Independent measure</th><th>Observed</th><th>Baseline model</th><th>Model − observed</th></tr></thead><tbody>
      <tr><th>Approach mean speed</th><td>${fmt(v.observed.approach.mean)} km/h</td><td>${fmt(v.predicted.approach.mean)} km/h</td><td>${signed(v.error.approachMean)} km/h</td></tr>
      <tr><th>Approach p85 speed</th><td>${fmt(v.observed.approach.p85)} km/h</td><td>${fmt(v.predicted.approach.p85)} km/h</td><td>${signed(v.error.approachP85)} km/h</td></tr>
      <tr><th>Crossing mean speed</th><td>${fmt(v.observed.crossing.mean)} km/h</td><td>${fmt(v.predicted.crossing.mean)} km/h</td><td>${signed(v.error.crossingMean)} km/h</td></tr>
      <tr><th>Crossing p85 speed</th><td>${fmt(v.observed.crossing.p85)} km/h</td><td>${fmt(v.predicted.crossing.p85)} km/h</td><td>${signed(v.error.crossingP85)} km/h</td></tr>
      </tbody></table></div>
      <p class="tiny-note">Only training approach measurements select speed, speed spread (if enough observations), and motorcycle share. The simulator still generates traffic; it does not replay your vehicles. Traffic volume (${currentVolume} veh/h), geometry, driver behavior and sign compliance remain assumptions. A small baseline error does not verify the advisory treatment.</p>
      <div class="site-upload-row">
        <button type="button" class="btn btn-primary btn-sm" id="applySiteFit" ${v.outOfRange ? 'disabled' : ''}>Apply fitted baseline inputs to lab</button>
        <button type="button" class="btn btn-sm" id="applySiteMeasurements">Apply measured crossing inputs</button>
        <button type="button" class="btn btn-sm" id="recheckSite">Recheck with current lab assumptions</button>
        <button type="button" class="btn btn-sm" id="saveSiteProject">Save site project</button>
        <button type="button" class="btn btn-sm" id="downloadSiteCheck">Download baseline check</button>
      </div>`;
    output.hidden = false;
    byId('applySiteFit').addEventListener('click', () => {
      byId('approachSpeed').value = String(v.fittedApproachKmh);
      byId('motoShare').value = String(Math.round(Math.min(.85, v.motorcycleShare) * 100));
      byId('speedVariation').value = String(v.fittedSpeedVariation);
      byId('approachSpeed').dispatchEvent(new Event('input', { bubbles: true }));
      byId('motoShare').dispatchEvent(new Event('input', { bubbles: true }));
      byId('speedVariation').dispatchEvent(new Event('input', { bubbles: true }));
      byId('runBtn').click();
      byId('workbench').scrollIntoView({ behavior: 'smooth' });
    });
    byId('applySiteMeasurements').addEventListener('click', () => {
      const pairs = [['siteWidth', 'crossingWidth'], ['siteSight', 'sightDistance'],
        ['sitePedestrians', 'pedestrianVolume'], ['siteCompliance', 'complianceRate']];
      for (const [source, target] of pairs) {
        const raw = byId(source).value, value = Number(raw), input = byId(target);
        if (raw !== '' && Number.isFinite(value) && value >= Number(input.min) && value <= Number(input.max)) {
          input.value = String(value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      byId('runBtn').click();
    });
    byId('recheckSite').addEventListener('click', () => evaluate(currentRows, currentFileName));
    byId('saveSiteProject').addEventListener('click', () => download('village-site-project.json', {
      schema: 'village-speed-lab/site-project/v1', metadata: metadata(), sourceName: currentFileName,
      labInputs: currentAssumptions,
      observations: currentRows, savedAt: new Date().toISOString(),
      note: 'Locally saved measurements; model and treatment results must be rerun on reopening.',
    }));
    byId('downloadSiteCheck').addEventListener('click', () => download('village-site-baseline-check.json', {
      metadata: metadata(), sourceName: currentFileName, assumedTrafficVolumeVph: currentVolume,
      validation: v, caveat: 'Independent aggregate baseline check; not advisory-treatment or crash validation.',
    }));
    refreshReport();
    publishDecisionContext();
  }
  function evaluate(rows, name) {
    const status = byId('siteDataStatus');
    status.textContent = 'Checking baseline against local measurements…';
    currentRows = rows; currentFileName = name;
    currentAssumptions = captureLabInputs();
    const params = currentParams(); currentVolume = params.trafficVolumeVph;
    currentValidation = window.VillageSiteData.validateBaseline(rows, params, window.VillageSimEngine);
    renderValidation(currentValidation);
    status.textContent = `Loaded ${rows.length} measured speed observations from ${name}. Processed locally; no upload.`;
  }
  async function loadCsv() {
    const file = byId('siteCsv').files[0]; if (!file) return;
    try {
      if (file.size > 500000) throw Error('File limit is 500 KB.');
      const rows = window.VillageSiteData.parseSurvey(await file.text());
      evaluate(rows, file.name);
    } catch (error) {
      byId('siteDataStatus').textContent = `Cannot use this survey: ${error.message}`;
      byId('siteDataResults').hidden = true; currentValidation = null; refreshReport();
      publishDecisionContext();
    }
  }
  async function loadProject() {
    const file = byId('siteProjectFile').files[0]; if (!file) return;
    try {
      if (file.size > 500000) throw Error('Project file limit is 500 KB.');
      const raw = JSON.parse(await file.text());
      const project = window.VillageSiteData.validateProject(raw);
      byId('siteName').value = project.metadata.siteName;
      byId('siteRoad').value = project.metadata.road;
      byId('siteDate').value = project.metadata.surveyDate;
      byId('siteMethod').value = project.metadata.method;
      byId('siteWidth').value = project.metadata.crossingWidthM || '';
      byId('siteSight').value = project.metadata.sightDistanceM || '';
      byId('sitePedestrians').value = project.metadata.pedestrianVolumePph || '';
      byId('siteCompliance').value = project.metadata.compliancePct || '';
      restoreLabInputs(project.labInputs);
      evaluate(project.observations, project.sourceName || String(file.name).slice(0, 120));
      if (project.warnings.length) {
        byId('siteDataStatus').textContent += ` Note: ${project.warnings.join(' ')}`;
      }
      byId('runBtn').click();
      byId('siteProjectFile').value = '';
    } catch (error) {
      byId('siteDataStatus').textContent = `Cannot open project: ${error.message}`;
      byId('siteProjectFile').value = '';
    }
  }
  function init() {
    byId('siteCsv').addEventListener('change', loadCsv);
    byId('openSiteProjectBtn').addEventListener('click', () => byId('siteProjectFile').click());
    byId('siteProjectFile').addEventListener('change', loadProject);
    for (const id of ['siteName', 'siteRoad', 'siteDate', 'siteMethod', 'siteWidth', 'siteSight', 'sitePedestrians', 'siteCompliance']) {
      byId(id).addEventListener('input', () => { if (currentValidation) { renderValidation(currentValidation); refreshReport(); } });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
