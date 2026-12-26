/**
 * Village Speed Lab — Pure SVG Chart Builders.
 *
 * All functions return self-contained SVG markup strings with no DOM mutation.
 * Data values represent simulation proxies (km/h, vehicles/run, metres) and are
 * never presented as field crash predictions.
 */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./utils.js') : root.VillageUtils
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VillageCharts = api;
})(typeof self !== 'undefined' ? self : this, function (utils) {
  'use strict';

  const esc = utils.escapeHtml;

  /**
   * Build SVG showing mean speed vs. distance to crossing with min-max seed ribbons.
   */
  function buildSpeedProfileSvg(res, treatments, width, height) {
    const W = width || 640;
    const H = height || 260;
    const pad = { l: 46, r: 18, t: 18, b: 36 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;
    const p = res.params;
    const dMax = p.approachLengthM;
    const dMin = -40;
    const vMax = Math.max(100, Math.ceil((p.approachSpeedKmh + 15) / 10) * 10);
    const vMin = 0;

    const xOf = (d) => pad.l + ((dMax - d) / (dMax - dMin)) * pw;
    const yOf = (v) => pad.t + (1 - (v - vMin) / (vMax - vMin)) * ph;

    const parts = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Speed versus distance to crossing">`];

    for (let v = 0; v <= vMax; v += 20) {
      const y = yOf(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(
        `<text x="${pad.l - 7}" y="${y + 4}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`
      );
    }
    for (let d = 0; d <= dMax; d += 100) {
      const x = xOf(d);
      parts.push(`<line x1="${x}" y1="${pad.t}" x2="${x}" y2="${H - pad.b}" stroke="#e8efeb" stroke-width="1"/>`);
      parts.push(
        `<text x="${x}" y="${H - pad.b + 15}" text-anchor="middle" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${d}m</text>`
      );
    }

    parts.push(
      `<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Distance upstream of village crossing (m)</text>`
    );
    parts.push(
      `<text x="12" y="${pad.t + ph / 2}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600" transform="rotate(-90 12 ${pad.t + ph / 2})">Speed (km/h)</text>`
    );

    // Late inner zone shading & target line
    parts.push(
      `<rect x="${xOf(p.innerZoneM)}" y="${pad.t}" width="${xOf(0) - xOf(p.innerZoneM)}" height="${ph}" fill="#f59e0b" fill-opacity="0.11"/>`
    );
    parts.push(
      `<line x1="${pad.l}" y1="${yOf(p.targetSpeedKmh)}" x2="${W - pad.r}" y2="${yOf(p.targetSpeedKmh)}" stroke="#8ea39b" stroke-dasharray="4 4" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${pad.l + 6}" y="${yOf(p.targetSpeedKmh) - 5}" text-anchor="start" font-size="9" fill="#52685f" font-weight="600">Target ${p.targetSpeedKmh} km/h</text>`
    );

    // Advisory, late-zone, and crossing reference lines
    const xAdv = xOf(p.advisoryStartM);
    parts.push(`<line x1="${xAdv}" y1="${pad.t}" x2="${xAdv}" y2="${H - pad.b}" stroke="#0f7a53" stroke-dasharray="5 3" stroke-width="1.6"/>`);
    parts.push(`<text x="${xAdv + 4}" y="${pad.t + 11}" font-size="9" fill="#0f7a53" font-weight="700">Advisory ${p.advisoryStartM}m</text>`);
    const xLate = xOf(p.innerZoneM);
    parts.push(`<line x1="${xLate}" y1="${pad.t}" x2="${xLate}" y2="${H - pad.b}" stroke="#c96a1c" stroke-dasharray="3 3" stroke-width="1.4"/>`);
    parts.push(`<text x="${xLate - 3}" y="${pad.t + 22}" text-anchor="end" font-size="9" fill="#c96a1c" font-weight="700">Late ${p.innerZoneM}m</text>`);
    parts.push(`<line x1="${xOf(0)}" y1="${pad.t}" x2="${xOf(0)}" y2="${H - pad.b}" stroke="#12261f" stroke-width="1.5"/>`);
    parts.push(`<text x="${xOf(0)}" y="${pad.t - 5}" text-anchor="middle" font-size="9" fill="#12261f" font-weight="700">Crossing</text>`);

    treatments.forEach((tr) => {
      const pts = (res.profiles[tr.key] || []).filter((q) => q.meanSpeedKmh !== null);
      if (!pts.length) return;
      const upper = pts.map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.maxSpeedKmh).toFixed(1)}`).join(' ');
      const lower = pts
        .slice()
        .reverse()
        .map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.minSpeedKmh).toFixed(1)}`)
        .join(' ');
      parts.push(`<polygon points="${upper} ${lower}" fill="${tr.color}" fill-opacity="0.14"/>`);
      const line = pts.map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.meanSpeedKmh).toFixed(1)}`).join(' ');
      parts.push(`<polyline fill="none" stroke="${tr.color}" stroke-width="2.5" stroke-linejoin="round" points="${line}"/>`);
    });

    let lx = pad.l + 8;
    const ly = H - pad.b - 10;
    treatments.forEach((tr) => {
      parts.push(`<rect x="${lx}" y="${ly - 7}" width="12" height="3.5" rx="1" fill="${tr.color}"/>`);
      parts.push(`<text x="${lx + 16}" y="${ly - 2}" font-size="9.5" fill="#12261f" font-weight="600">${esc(tr.short)}</text>`);
      lx += tr.short.length * 6.2 + 30;
    });

    parts.push('</svg>');
    return parts.join('');
  }

  /**
   * Build histogram SVG of abrupt-braking events (< -3.0 m/s^2) per 20 m bin.
   */
  function buildBrakeLocationSvg(res) {
    const W = 480;
    const H = 260;
    const pad = { l: 42, r: 14, t: 18, b: 36 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;
    const lateBins = (res.brakeProfiles.late_slowdown || []).filter((b) => b.distanceToCrossingM >= 0);
    const earlyBins = (res.brakeProfiles.gradual_slowdown || []).filter((b) => b.distanceToCrossingM >= 0);
    const maxVal = Math.max(4, ...lateBins.map((b) => b.countPerSeed), ...earlyBins.map((b) => b.countPerSeed));
    const yMax = Math.ceil(maxVal / 2) * 2;
    const binCount = Math.max(1, lateBins.length);
    const bw = pw / binCount;
    const yOf = (v) => pad.t + (1 - v / yMax) * ph;

    const parts = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Abrupt braking location histogram">`];
    for (let v = 0; v <= yMax; v += Math.max(1, Math.round(yMax / 4))) {
      const y = yOf(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(
        `<text x="${pad.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`
      );
    }

    for (let i = 0; i < lateBins.length; i++) {
      const x = pad.l + i * bw;
      const lv = lateBins[i].countPerSeed;
      const ev = earlyBins[i] ? earlyBins[i].countPerSeed : 0;
      if (lv > 0) {
        parts.push(`<rect x="${x + 1}" y="${yOf(lv)}" width="${Math.max(2, bw * 0.45)}" height="${H - pad.b - yOf(lv)}" fill="#c96a1c" rx="1"/>`);
      }
      if (ev > 0) {
        parts.push(`<rect x="${x + bw * 0.48}" y="${yOf(ev)}" width="${Math.max(2, bw * 0.45)}" height="${H - pad.b - yOf(ev)}" fill="#0f7a53" rx="1"/>`);
      }
      if (lateBins[i].distanceToCrossingM % 100 === 0) {
        parts.push(
          `<text x="${x + bw / 2}" y="${H - pad.b + 15}" text-anchor="middle" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${lateBins[i].distanceToCrossingM}m</text>`
        );
      }
    }

    parts.push(
      `<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Distance upstream of crossing (m)</text>`
    );
    parts.push(
      `<text x="12" y="${pad.t + ph / 2}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600" transform="rotate(-90 12 ${pad.t + ph / 2})">Vehicles / seed</text>`
    );
    parts.push(`<rect x="${pad.l + 8}" y="${pad.t + 4}" width="10" height="8" fill="#c96a1c" rx="1"/>`);
    parts.push(`<text x="${pad.l + 22}" y="${pad.t + 12}" font-size="9.5" fill="#12261f" font-weight="600">Late zone</text>`);
    parts.push(`<rect x="${pad.l + 82}" y="${pad.t + 4}" width="10" height="8" fill="#0f7a53" rx="1"/>`);
    parts.push(`<text x="${pad.l + 96}" y="${pad.t + 12}" font-size="9.5" fill="#12261f" font-weight="600">Early advisory</text>`);
    parts.push('</svg>');
    return parts.join('');
  }

  /**
   * Build three responsive strip-plot SVGs showing variation across random seeds.
   */
  function buildSeedSpreadSvgs(res, treatments) {
    const panels = [
      { key: 'crossing_speed_mean_kmh', title: 'Mean Crossing Speed (km/h)' },
      { key: 'crossing_speed_p85_kmh', title: 'p85 Crossing Speed (km/h)' },
      { key: 'hard_braking_vehicles', title: 'Abrupt-Braking Vehicles / Run' },
    ];
    const W = 320;
    const H = 195;

    return panels
      .map((panel) => {
        const pad = { l: 38, r: W - 14, t: 30, b: H - 30 };
        const allVals = [];
        treatments.forEach((tr) => {
          res.runs[tr.key].forEach((r) => allVals.push(r[panel.key]));
        });
        const vMin =
          panel.key === 'hard_braking_vehicles'
            ? 0
            : Math.max(0, Math.floor((Math.min(...allVals) - 5) / 10) * 10);
        const vMax = Math.max(vMin + 10, Math.ceil((Math.max(...allVals) + 5) / 10) * 10);
        const yOf = (v) => pad.t + (1 - (v - vMin) / (vMax - vMin)) * (pad.b - pad.t);

        const parts = [`<div class="svg-holder"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(panel.title)}">`];
        parts.push(`<text x="${(pad.l + pad.r) / 2}" y="16" text-anchor="middle" font-size="11.5" font-weight="700" fill="#12261f">${esc(panel.title)}</text>`);
        for (let i = 0; i <= 4; i++) {
          const val = vMin + ((vMax - vMin) * i) / 4;
          const y = yOf(val);
          parts.push(`<line x1="${pad.l}" y1="${y}" x2="${pad.r}" y2="${y}" stroke="#e4ece7" stroke-width="1"/>`);
          parts.push(
            `<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${Math.round(val)}</text>`
          );
        }

        treatments.forEach((tr, ti) => {
          const cx = pad.l + ((ti + 0.5) / 3) * (pad.r - pad.l);
          const rows = res.runs[tr.key];
          rows.forEach((r, ri) => {
            const jitter = ((ri % 5) - 2) * 5.2;
            const y = yOf(r[panel.key]);
            parts.push(`<circle cx="${cx + jitter}" cy="${y}" r="3.8" fill="${tr.color}" fill-opacity="0.7"/>`);
          });
          const m = res.summary[tr.key][panel.key];
          const ym = yOf(m);
          parts.push(`<line x1="${cx - 18}" y1="${ym}" x2="${cx + 18}" y2="${ym}" stroke="#12261f" stroke-width="2.2"/>`);
          parts.push(`<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">${esc(tr.short)}</text>`);
        });

        parts.push('</svg></div>');
        return parts.join('');
      })
      .join('');
  }

  function sweepXAxis(rows) {
    const W = 520;
    const H = 225;
    const pad = { l: 44, r: 18, t: 20, b: 36 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;
    const xMin = Math.min(...rows.map((r) => r.advisoryStartM)) - 10;
    const xMax = Math.max(...rows.map((r) => r.advisoryStartM)) + 10;
    const xOf = (d) => pad.l + ((d - xMin) / Math.max(1, xMax - xMin)) * pw;
    return { W, H, pad, pw, ph, xOf };
  }

  function buildSweepBrakingSvg(rows, params) {
    if (!rows.length) return '';
    const { W, H, pad, pw, ph, xOf } = sweepXAxis(rows);
    const bMax = Math.max(
      10,
      Math.ceil((Math.max(...rows.map((r) => r.hard_braking_vehicles + r.hard_braking_sd)) + 2) / 5) * 5
    );
    const yB = (v) => pad.t + (1 - v / bMax) * ph;
    const parts = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Abrupt braking versus candidate advisory distance">`];
    for (let v = 0; v <= bMax; v += Math.max(5, Math.round(bMax / 4))) {
      const y = yB(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(
        `<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`
      );
    }
    parts.push(`<polyline fill="none" stroke="#c2362a" stroke-width="2.5" points="${rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yB(r.hard_braking_vehicles).toFixed(1)}`).join(' ')}"/>`);
    parts.push(`<polyline fill="none" stroke="#c96a1c" stroke-width="2" stroke-dasharray="5 3" points="${rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yB(r.hard_braking_motorcycles).toFixed(1)}`).join(' ')}"/>`);
    rows.forEach((r) => {
      const x = xOf(r.advisoryStartM);
      const isCur = r.advisoryStartM === params.advisoryStartM;
      parts.push(`<circle cx="${x}" cy="${yB(r.hard_braking_vehicles)}" r="${isCur ? 6 : 4}" fill="${isCur ? '#0f7a53' : '#c2362a'}" stroke="#fff" stroke-width="1.5"/>`);
      parts.push(`<text x="${x}" y="${H - pad.b + 14}" text-anchor="middle" font-size="9.5" fill="${isCur ? '#0f7a53' : '#52685f'}" font-weight="${isCur ? '800' : '500'}" font-family="ui-monospace,monospace">${r.advisoryStartM}m</text>`);
    });
    parts.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Advisory start distance upstream of crossing (m)</text>`);
    parts.push(`<rect x="${W - 180}" y="${pad.t + 2}" width="10" height="3" fill="#c2362a"/><text x="${W - 166}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">All vehicles</text>`);
    parts.push(`<rect x="${W - 102}" y="${pad.t + 2}" width="10" height="3" fill="#c96a1c"/><text x="${W - 88}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">Motorcycles</text>`);
    parts.push('</svg>');
    return parts.join('');
  }

  function buildSweepSpeedSvg(rows, params) {
    if (!rows.length) return '';
    const { W, H, pad, pw, ph, xOf } = sweepXAxis(rows);
    const spMax = Math.max(60, Math.ceil((Math.max(...rows.map((r) => r.crossing_speed_p85_kmh)) + 10) / 10) * 10);
    const yS = (v) => pad.t + (1 - v / spMax) * ph;
    const parts = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Crossing speed versus candidate advisory distance">`];
    for (let v = 0; v <= spMax; v += 20) {
      const y = yS(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(
        `<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`
      );
    }
    parts.push(`<line x1="${pad.l}" y1="${yS(params.targetSpeedKmh)}" x2="${W - pad.r}" y2="${yS(params.targetSpeedKmh)}" stroke="#8ea39b" stroke-dasharray="4 4"/>`);
    parts.push(`<polyline fill="none" stroke="#274060" stroke-width="2" stroke-dasharray="5 3" points="${rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yS(r.crossing_speed_p85_kmh).toFixed(1)}`).join(' ')}"/>`);
    parts.push(`<polyline fill="none" stroke="#0f7a53" stroke-width="2.5" points="${rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yS(r.crossing_speed_mean_kmh).toFixed(1)}`).join(' ')}"/>`);
    rows.forEach((r) => {
      const x = xOf(r.advisoryStartM);
      const isCur = r.advisoryStartM === params.advisoryStartM;
      parts.push(`<circle cx="${x}" cy="${yS(r.crossing_speed_mean_kmh)}" r="${isCur ? 6 : 3.8}" fill="#0f7a53" stroke="#fff" stroke-width="1.2"/>`);
      parts.push(`<circle cx="${x}" cy="${yS(r.crossing_speed_p85_kmh)}" r="3.4" fill="#274060"/>`);
      parts.push(`<text x="${x}" y="${H - pad.b + 14}" text-anchor="middle" font-size="9.5" fill="${isCur ? '#0f7a53' : '#52685f'}" font-weight="${isCur ? '800' : '500'}" font-family="ui-monospace,monospace">${r.advisoryStartM}m</text>`);
    });
    parts.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Advisory start distance upstream of crossing (m)</text>`);
    parts.push(`<rect x="${W - 180}" y="${pad.t + 2}" width="10" height="3" fill="#0f7a53"/><text x="${W - 166}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">Mean km/h</text>`);
    parts.push(`<rect x="${W - 96}" y="${pad.t + 2}" width="10" height="3" fill="#274060"/><text x="${W - 82}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">p85 km/h</text>`);
    parts.push('</svg>');
    return parts.join('');
  }

  return {
    buildSpeedProfileSvg,
    buildBrakeLocationSvg,
    buildSeedSpreadSvgs,
    buildSweepBrakingSvg,
    buildSweepSpeedSvg,
  };
});
