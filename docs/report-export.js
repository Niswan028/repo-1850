/**
 * Village Speed Lab — Pure Export Builders (JSON, CSV, Printable HTML Report).
 *
 * Every user-supplied or externally loaded string is HTML-escaped inside the
 * printable report. Browser exploratory outputs are kept visibly distinct from
 * the offline Eclipse SUMO benchmark and from any real-world claims.
 */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./utils.js') : root.VillageUtils
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VillageReportExport = api;
})(typeof self !== 'undefined' ? self : this, function (utils) {
  'use strict';

  const esc = utils.escapeHtml;
  const fmt = utils.fmt;

  const CSV_HEADER = [
    'engine',
    'seed',
    'treatment',
    'approach_speed_kmh',
    'speed_variation_factor',
    'target_speed_kmh',
    'inner_zone_m',
    'advisory_start_m',
    'compliance_rate',
    'traffic_volume_veh_per_hour',
    'motorcycle_share',
    'vehicles_measured',
    'upstream_speed_mean_kmh',
    'upstream_speed_p85_kmh',
    'crossing_speed_mean_kmh',
    'crossing_speed_p85_kmh',
    'hard_braking_vehicles',
    'hard_braking_motorcycles',
    'ttc_under_2s_vehicles',
    'short_headway_under_2s_vehicles',
    'pedestrians_generated',
    'pedestrian_conflict_pairs',
    'high_speed_pedestrian_pairs',
  ];

  function buildReportJsonPayload(res, sweepResults, sumoData, exportedAtIso) {
    return {
      schema: 'village-speed-lab/export/v1',
      exported_at: exportedAtIso || new Date().toISOString(),
      model_warning: 'Browser Exploratory Model (IDM-like JS). NOT Eclipse SUMO output and NOT crash prediction.',
      params: res.params,
      kinematics: res.kinematics,
      summary: res.summary,
      stats: res.stats,
      candidate_sweep: sweepResults || [],
      runs: res.runs,
      verified_sumo_benchmark_ref: sumoData ? sumoData.summary : null,
    };
  }

  function buildRunsCsv(res, treatments) {
    const lines = [CSV_HEADER.join(',')];
    treatments.forEach((tr) => {
      (res.runs[tr.key] || []).forEach((r) => {
        lines.push(
          [
            'browser_exploratory_js',
            r.seed,
            tr.key,
            res.params.approachSpeedKmh,
            res.params.speedVariationFactor,
            res.params.targetSpeedKmh,
            res.params.innerZoneM,
            res.params.advisoryStartM,
            res.params.complianceRate,
            res.params.trafficVolumeVph,
            res.params.motorcycleShare,
            r.vehicles_measured,
            r.upstream_speed_mean_kmh,
            r.upstream_speed_p85_kmh,
            r.crossing_speed_mean_kmh,
            r.crossing_speed_p85_kmh,
            r.hard_braking_vehicles,
            r.hard_braking_motorcycles,
            r.ttc_under_2s_vehicles,
            r.short_headway_under_2s_vehicles,
            r.pedestrians_generated,
            r.pedestrian_conflict_pairs,
            r.high_speed_pedestrian_pairs,
          ].join(',')
        );
      });
    });
    return lines.join('\n') + '\n';
  }

  function buildPrintableReportHtml(options) {
    const res = options.res;
    const p = res.params;
    const treatments = options.treatments;
    const sweepResults = options.sweepResults || [];
    const sumo = options.sumoData || null;
    const checklistItems = options.checklistItems || [];
    const generatedAt = options.generatedAt || new Date().toLocaleString();
    const speedSvg = options.speedSvg || '';
    const siteReportHtml = options.siteReportHtml || '';
    const chennaiReportHtml = options.chennaiReportHtml || '';
    const decisionReportHtml = options.decisionReportHtml || '';

    const trRows = treatments
      .map((tr) => {
        const s = res.summary[tr.key];
        const st = res.stats[tr.key];
        return `<tr>
        <td><strong>${esc(tr.label)}</strong></td>
        <td class="num">${fmt(s.upstream_speed_mean_kmh, 1)}</td>
        <td class="num">${fmt(s.crossing_speed_mean_kmh, 1)} ±${fmt(st.crossing_speed_mean_kmh.sd, 1)}</td>
        <td class="num">${fmt(s.crossing_speed_p85_kmh, 1)}</td>
        <td class="num">${fmt(s.hard_braking_vehicles, 1)} ±${fmt(st.hard_braking_vehicles.sd, 1)} (${fmt(s.hard_braking_pct, 0)}%)</td>
        <td class="num">${fmt(s.hard_braking_motorcycles, 1)}</td>
        <td class="num">${fmt(s.ttc_under_2s_vehicles, 1)} / ${fmt(s.short_headway_under_2s_vehicles, 1)}</td>
        <td class="num">${fmt(s.pedestrian_conflict_pairs, 1)} (${fmt(st.pedestrian_conflict_pairs.min, 0)}–${fmt(st.pedestrian_conflict_pairs.max, 0)})</td>
        <td class="num">${fmt(s.high_speed_pedestrian_pairs, 1)}</td>
      </tr>`;
      })
      .join('');

    const sweepRows = sweepResults
      .map(
        (r) => `<tr${r.advisoryStartM === p.advisoryStartM ? ' class="hi"' : ''}>
          <td>${esc(r.advisoryStartM)} m</td>
          <td class="num">${esc(r.effectiveRampM)} m</td>
          <td class="num">${fmt(r.requiredDecelMps2, 2)} m/s²</td>
          <td class="num">${fmt(r.crossing_speed_mean_kmh, 1)} km/h</td>
          <td class="num">${fmt(r.crossing_speed_p85_kmh, 1)} km/h</td>
          <td class="num">${fmt(r.hard_braking_vehicles, 1)} ±${fmt(r.hard_braking_sd, 1)}</td>
          <td class="num">${fmt(r.hard_braking_motorcycles, 1)}</td>
          <td class="num">${fmt(r.pedestrian_conflict_pairs, 1)} (${fmt(r.pedestrian_conflict_min, 0)}–${fmt(r.pedestrian_conflict_max, 0)})</td>
          <td class="num">${fmt(r.high_speed_pedestrian_pairs, 1)}</td>
          <td class="num">${r.sign_visible ? 'Pass' : 'Fail'}</td>
          <td class="num">₹${fmt(r.scenario_cost_inr, 0)}</td>
        </tr>`
      )
      .join('');

    const sumoVersion = esc((sumo && sumo.metadata && sumo.metadata.sumo_version) || '1.29.0');
    const sumoParams = (sumo && sumo.metadata && sumo.metadata.parameters) || {};
    const sumoPlacement = sumo && sumo.placement_sweep;
    const sumoPlacementRows = sumoPlacement && sumoPlacement.candidates
      ? sumoPlacement.candidates.map((row) => `<tr><td>${fmt(row.advisory_start_m, 0)} m</td>
          <td class="num">${fmt(row.summary.crossing_speed_p85_kmh, 1)} km/h</td>
          <td class="num">${fmt(row.summary.hard_braking_vehicles, 1)}</td>
          <td class="num">${fmt(row.summary.pedestrian_encounter_pairs, 1)}</td>
          <td>${esc((row.failure_reasons || []).join('; ') || 'None')}</td></tr>`).join('')
      : '';
    const sumoBlock = sumo
      ? `<h2>4. Separate Reference: Verified Eclipse SUMO Benchmark</h2>
         <p class="note">Source: checked-in <code>docs/results.json</code> from <code>village_lab.py</code> (Eclipse SUMO ${sumoVersion}, ${esc(sumo.seeds)} seeds, ${sumoParams.compliance === undefined ? 'unspecified' : `${Math.round(Number(sumoParams.compliance) * 100)}%`} advisory compliance, ${esc(sumoParams.pedestrians_per_hour ?? 'unspecified')} pedestrians/h). SUMO includes crossing trips and gap waiting. Do not mix with browser model outputs above.</p>
         <table><thead><tr><th>Treatment</th><th class="num">Crossing Mean</th><th class="num">p85</th><th class="num">Abrupt Braking</th><th class="num">Ped encounters</th><th class="num">Ped wait</th></tr></thead><tbody>
         ${treatments
           .map((tr) => {
             const s = sumo.summary[tr.key];
             return `<tr><td>${esc(tr.label)}</td><td class="num">${fmt(s.crossing_speed_mean_kmh, 2)} km/h</td><td class="num">${fmt(s.crossing_speed_p85_kmh, 2)} km/h</td><td class="num">${fmt(s.hard_braking_vehicles, 1)}</td><td class="num">${fmt(s.pedestrian_encounter_pairs, 1)}</td><td class="num">${fmt(s.pedestrian_wait_mean_s, 1)} s</td></tr>`;
           })
           .join('')}
         </tbody></table>${sumoPlacement ? `<p class="note">SUMO placement screening: ${sumoPlacement.screening_candidate_m === null ? 'no tested distance passes' : `${esc(sumoPlacement.screening_candidate_m)} m passes`}. Pedestrian encounters are near-time proxies, not collisions. Placement results use ${esc(sumoPlacement.candidates[0]?.seeds || 0)} matched seeds per distance.</p><table><thead><tr><th>Start</th><th class="num">p85</th><th class="num">Abrupt brakes/run</th><th class="num">Ped encounters/run</th><th>Failed gates</th></tr></thead><tbody>${sumoPlacementRows}</tbody></table>` : ''}`
      : '';

    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Village Speed Lab — Engineer Report</title>
<style>
  body{font-family:Inter,system-ui,sans-serif;color:#142820;max-width:860px;margin:24px auto;padding:0 20px;line-height:1.45;font-size:12.5px}
  h1{margin:0 0 4px;font-size:22px}h2{margin:18px 0 6px;font-size:14px;border-bottom:1.5px solid #0f7a53;padding-bottom:3px;color:#0f7a53}
  .banner{background:#eef7f3;border:1px solid #8ccdb1;padding:10px 12px;border-radius:8px;margin:10px 0 14px;font-size:11.5px}
  .warn{background:#fdf0e1;border-left:4px solid #c96a1c;padding:9px 12px;margin:12px 0;font-size:11.5px}
  .kv{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:8px 0}
  .kv div{border:1px solid #d4e0d8;border-radius:6px;padding:7px 9px;background:#f9fbf9}
  .kv label{display:block;font-size:10px;text-transform:uppercase;color:#52685f;font-weight:700}
  .kv b{font-size:13px;font-family:ui-monospace,monospace}
  table{width:100%;border-collapse:collapse;margin:8px 0;font-size:11.5px}
  th,td{border:1px solid #d4e0d8;padding:6px 8px;text-align:left}th{background:#edf3ef;font-size:10.5px;text-transform:uppercase}
  .num{text-align:right;font-family:ui-monospace,monospace}.hi{background:#e3f4ec;font-weight:700}
  .note{font-size:11px;color:#52685f}.chk{list-style:none;padding:0}.chk li{margin:4px 0}
  .toolbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #ddd}
  button{background:#0e241d;color:#fff;border:none;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}
  @media print{.toolbar{display:none}body{margin:0;max-width:none}}
</style></head><body>
<div class="toolbar">
  <span><strong>Print / Save as PDF</strong> using your browser dialog</span>
  <button onclick="window.print()">Print / Save PDF</button>
</div>
<h1>Village Speed Lab — Speed Advisory Engineering Screening Report</h1>
<div class="note">Generated: ${esc(generatedAt)} · Road Safety Innovation Challenge 2027 · Theme 1: Safer Speeds on Rural Roads &amp; Highways</div>
<div class="banner"><strong>MODEL LABEL: Browser Exploratory Model (IDM-like JavaScript)</strong> — This report evaluates a synthetic two-way rural corridor for screening purposes. It is <strong>NOT</strong> Eclipse SUMO output, <strong>NOT</strong> a crash-reduction estimate, and <strong>NOT</strong> an automatic "safe to deploy" verdict.</div>

<h2>1. Scenario Inputs &amp; Kinematics</h2>
<div class="kv">
  <div><label>Approach speed</label><b>${esc(p.approachSpeedKmh)} km/h</b></div>
  <div><label>Target crossing</label><b>${esc(p.targetSpeedKmh)} km/h</b></div>
  <div><label>Late / inner zone</label><b>${esc(p.innerZoneM)} m</b></div>
  <div><label>Advisory start</label><b>${esc(p.advisoryStartM)} m</b></div>
  <div><label>Traffic volume</label><b>${esc(p.trafficVolumeVph)} veh/h</b></div>
  <div><label>Mix (2W / car / trk)</label><b>${Math.round(p.motorcycleShare * 100)}/${Math.round(p.carShare * 100)}/${Math.round(p.truckShare * 100)}%</b></div>
  <div><label>Driver speed spread</label><b>${p.speedVariationFactor.toFixed(2)}×</b></div>
  <div><label>Compliance rate</label><b>${Math.round(p.complianceRate * 100)}%</b></div>
  <div><label>Pedestrians</label><b>${esc(p.pedestrianVolumePph)} / h</b></div>
  <div><label>Carriageway width</label><b>${esc(p.crossingWidthM)} m</b></div>
  <div><label>Available sight distance</label><b>${esc(p.sightDistanceM)} m</b></div>
  <div><label>Req. uniform decel</label><b>${fmt(res.kinematics.requiredDecelMps2, 2)} m/s²</b></div>
</div>
<p class="note">Seeds evaluated: ${esc(res.seeds)} independent arrival schedules (identical vehicle demand fed to all 3 treatments per seed). Abrupt-braking proxy threshold: deceleration &lt; −3.0 m/s². Effective ramp length to holding zone: ${esc(res.kinematics.effectiveRampM)} m (late zone uniform decel: ${esc(res.kinematics.lateRequiredDecelMps2)} m/s²).</p>

<h2>2. Three-Treatment Comparison (Browser Exploratory Model)</h2>
<table><thead><tr><th>Treatment</th><th class="num">Upstream</th><th class="num">Crossing Mean ± SD</th><th class="num">p85</th><th class="num">Abrupt Brake (&lt;−3 m/s²)</th><th class="num">Moto Brake</th><th class="num">TTC&lt;2s / HW&lt;2s</th><th class="num">Ped encounters (range)</th><th class="num">High-speed ped encounters</th></tr></thead><tbody>${trRows}</tbody></table>
<p class="note">Pedestrians cross at a synthetic walking speed without gap selection or vehicle yielding. An encounter is vehicle passage through the same lane during pedestrian occupancy, with a 1.5 s temporal buffer. This is exposure only, not a collision or injury prediction.</p>
<div style="margin:10px 0">${speedSvg}</div>

<h2>3. Candidate Advisory Start Distance Trade-Offs</h2>
<table><thead><tr><th>Start Distance</th><th class="num">Ramp</th><th class="num">Req. Decel</th><th class="num">Mean Speed</th><th class="num">p85 Speed</th><th class="num">Abrupt Brake</th><th class="num">Moto Brake</th><th class="num">Ped encounters</th><th class="num">High-speed ped encounters</th><th>Sight check</th><th>Scenario cost</th></tr></thead><tbody>${sweepRows}</tbody></table>
<p class="note">Scenario cost = editable installed-sign allowance (₹${esc(p.signCostInr)}) + survey allowance (₹${esc(p.surveyCostPer100MInr)} per 100 m). It is not a contractor quote. Sight check assumes the entered visibility applies at each candidate sign location and requires 2 s perception plus 2 m/s² deceleration to target speed.</p>

${sumoBlock}
${siteReportHtml}
${chennaiReportHtml}
${decisionReportHtml}

<h2>5. Published Indian Field Context (Not Model Validation)</h2>
<p class="note">A PMGSY-hosted rural-road study reports before-and-after spot speeds at seven named Gujarat sites after signage and road-furniture improvements. Mean speeds fell at six sites, but Palsana Baleshwar rose from 24.2 to 30.8 km/h (p85: 30.6 to 36.8 km/h). Source: https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27 . These are different roads and treatments; the aggregate table does not provide the vehicle-level or placement data required to calibrate this model.</p>

<h2>6. Key Trade-Offs, Assumptions &amp; Model Failure Modes</h2>
<div class="warn"><strong>Do not claim lives saved, injury reduction, or real-world effectiveness.</strong> Proxies reflect synthetic dry-road assumptions only.</div>
<ul>
  <li><strong>Low compliance:</strong> Non-compliant fast vehicles keep p85 crossing speeds elevated even with long upstream advisories.</li>
  <li><strong>Night, rain &amp; visibility:</strong> Dry-road friction (3.5–4.5 m/s² max decel) and clear daytime visibility are assumed.</li>
  <li><strong>Geometry &amp; roadside friction:</strong> Straight, flat, two-way single-lane road; no grades, curves, crests, sightline obstructions, overtaking, or wrong-way riding.</li>
  <li><strong>Uncalibrated demand:</strong> Vehicle mix, arrivals and pedestrian crossing attempts are assumed unless measured at the site; no buses, 3-wheelers, tractors or livestock.</li>
</ul>

<h2>7. Field-Validation Checklist (Required Before Any Site Trial)</h2>
<ul class="chk">${checklistItems.map((c) => `<li>${c.checked ? '☑' : '☐'} ${esc(c.text)}</li>`).join('')}</ul>
<p class="note" style="margin-top:16px">Credits: Village Speed Lab original application code; Eclipse SUMO (EPL-2.0), TraCI, sumolib; IDM car-following concept (Treiber et al., 2000). Source: https://github.com/Niswan028/repo-1850</p>
</body></html>`;
  }

  return {
    CSV_HEADER,
    buildReportJsonPayload,
    buildRunsCsv,
    buildPrintableReportHtml,
  };
});
