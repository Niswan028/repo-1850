/**
 * Village Speed Lab — Interactive UI Controller & Road Canvas Animator.
 *
 * Delegates pure computations to:
 *   - VillageSimEngine    (docs/sim-engine.js)
 *   - VillageDecision     (docs/decision.js)
 *   - VillageUtils        (docs/utils.js)
 *   - VillageCharts       (docs/charts.js)
 *   - VillageReportExport (docs/report-export.js)
 *
 * Verified offline Eclipse SUMO outputs (docs/results.json) are always rendered
 * in their own separate section and never mixed with browser exploratory runs.
 */
(function () {
  'use strict';

  const sim = window.VillageSimEngine;
  const utils = window.VillageUtils;
  const charts = window.VillageCharts;
  const exporter = window.VillageReportExport;
  const { escapeHtml, fmt, downloadBlob } = utils;

  const PRESETS = {
    sample: {
      label: 'Sample Village',
      approachSpeedKmh: 80,
      targetSpeedKmh: 30,
      innerZoneM: 45,
      advisoryStartM: 160,
      trafficVolumeVph: 1000,
      motorcycleShare: 0.42,
      speedVariationFactor: 1,
      complianceRate: 0.80,
      seeds: 10,
    },
    sumo_parity: {
      label: 'Full Compliance (100%)',
      approachSpeedKmh: 80,
      targetSpeedKmh: 30,
      innerZoneM: 45,
      advisoryStartM: 160,
      trafficVolumeVph: 1000,
      motorcycleShare: 0.42,
      speedVariationFactor: 1,
      complianceRate: 1.00,
      seeds: 10,
    },
    nh_fast: {
      label: 'NH High-Speed',
      approachSpeedKmh: 100,
      targetSpeedKmh: 30,
      innerZoneM: 50,
      advisoryStartM: 220,
      trafficVolumeVph: 1400,
      motorcycleShare: 0.35,
      speedVariationFactor: 1,
      complianceRate: 0.70,
      seeds: 10,
    },
    market: {
      label: 'Market Crossing',
      approachSpeedKmh: 60,
      targetSpeedKmh: 25,
      innerZoneM: 35,
      advisoryStartM: 110,
      trafficVolumeVph: 1600,
      motorcycleShare: 0.55,
      speedVariationFactor: 1,
      complianceRate: 0.60,
      seeds: 10,
    },
  };

  const TREATMENTS = [
    { key: 'baseline', label: 'No treatment', short: 'Baseline', color: '#6b7f78', cls: 'baseline', tag: 'Uncontrolled' },
    { key: 'late_slowdown', label: 'Late slowdown', short: 'Late zone', color: '#c96a1c', cls: 'late', tag: 'Final zone only' },
    { key: 'gradual_slowdown', label: 'Early staged advisory', short: 'Early advisory', color: '#0f7a53', cls: 'early', tag: 'Upstream ramp' },
  ];

  const DEFAULT_CANDIDATES = [60, 100, 140, 160, 200, 260, 320];

  const state = {
    currentResult: null,
    sweepResults: [],
    sweepBaseline: null,
    walkers: [],
    sumoData: null,
    sumoCompKey: '1.0',
    playing: true,
    speedMult: 1,
    animTime: 0,
    maxAnimTime: 180,
    lastRafTs: null,
    rafId: null,
    activePreset: 'sample',
  };

  const el = (id) => document.getElementById(id);

  function readParamsFromUI() {
    const approachSpeedKmh = Number(el('approachSpeed').value);
    const targetSpeedKmh = Math.min(Number(el('targetSpeed').value), approachSpeedKmh - 5);
    const innerZoneM = Number(el('innerZone').value);
    const advisoryStartM = Math.max(innerZoneM + 15, Number(el('advisoryStart').value));
    return sim.normalizeParams({
      approachSpeedKmh,
      targetSpeedKmh,
      innerZoneM,
      advisoryStartM,
      trafficVolumeVph: Number(el('trafficVolume').value),
      motorcycleShare: Number(el('motoShare').value) / 100,
      speedVariationFactor: Number(el('speedVariation').value),
      complianceRate: Number(el('complianceRate').value) / 100,
      pedestrianVolumePph: Number(el('pedestrianVolume').value),
      crossingWidthM: Number(el('crossingWidth').value),
      sightDistanceM: Number(el('sightDistance').value),
      signCostInr: Number(el('signCost').value),
      surveyCostPer100MInr: Number(el('surveyCost').value),
      seeds: Number(el('seedCount').value),
    });
  }

  function syncControlLabels() {
    const approachSpeed = Number(el('approachSpeed').value);
    const targetSlider = el('targetSpeed');
    targetSlider.max = String(Math.min(70, approachSpeed - 5));
    if (Number(targetSlider.value) > approachSpeed - 5) {
      targetSlider.value = String(approachSpeed - 5);
    }
    const innerZone = Number(el('innerZone').value);
    const advSlider = el('advisoryStart');
    const minAdv = innerZone + 15;
    advSlider.min = String(minAdv);
    if (Number(advSlider.value) < minAdv) advSlider.value = String(minAdv);

    const p = readParamsFromUI();
    el('approachSpeedVal').textContent = `${p.approachSpeedKmh} km/h`;
    el('targetSpeedVal').textContent = `${p.targetSpeedKmh} km/h`;
    el('innerZoneVal').textContent = `${p.innerZoneM} m`;
    el('advisoryStartVal').textContent = `${p.advisoryStartM} m`;
    el('trafficVolumeVal').textContent = `${p.trafficVolumeVph.toLocaleString()} veh/h`;
    el('motoShareVal').textContent = `${Math.round(p.motorcycleShare * 100)}%`;
    el('speedVariationVal').textContent = `${p.speedVariationFactor.toFixed(2)}×`;
    el('mixBreakdown').textContent = `Cars ${Math.round(p.carShare * 100)}% · Trucks ${Math.round(p.truckShare * 100)}%`;
    el('complianceRateVal').textContent = `${Math.round(p.complianceRate * 100)}%`;
    el('pedestrianVolumeVal').textContent = `${p.pedestrianVolumePph} ped/h`;
    el('crossingWidthVal').textContent = `${p.crossingWidthM} m`;
    el('sightDistanceVal').textContent = `${p.sightDistanceM} m`;
    el('signCostVal').textContent = `₹${p.signCostInr.toLocaleString()}`;
    el('surveyCostVal').textContent = `₹${p.surveyCostPer100MInr.toLocaleString()}`;
    el('seedCountVal').textContent = `${p.seeds} seed${p.seeds === 1 ? '' : 's'}`;

    const vA = p.approachSpeedKmh / 3.6;
    const vT = p.targetSpeedKmh / 3.6;
    const holdDist = Math.max(10, Math.min(20, p.innerZoneM * 0.45));
    const rampM = Math.max(1, p.advisoryStartM - holdDist);
    const decel = (vA * vA - vT * vT) / (2 * rampM);
    const badge = el('decelBadge');
    badge.textContent = `${decel.toFixed(2)} m/s²`;
    badge.className = 'decel-badge ' + (decel > 3.0 ? 'danger' : decel > 1.8 ? 'warn' : 'ok');

    if (state.currentResult) {
      drawRoadCanvas(state.animTime, p);
    }
  }

  function applyPreset(presetKey) {
    const preset = PRESETS[presetKey];
    if (!preset) return;
    state.activePreset = presetKey;
    el('approachSpeed').value = String(preset.approachSpeedKmh);
    el('targetSpeed').value = String(preset.targetSpeedKmh);
    el('innerZone').value = String(preset.innerZoneM);
    el('advisoryStart').value = String(preset.advisoryStartM);
    el('trafficVolume').value = String(preset.trafficVolumeVph);
    el('motoShare').value = String(Math.round(preset.motorcycleShare * 100));
    el('speedVariation').value = String(preset.speedVariationFactor || 1);
    el('complianceRate').value = String(Math.round(preset.complianceRate * 100));
    el('seedCount').value = String(preset.seeds);
    el('pedestrianVolume').value = String(preset.pedestrianVolumePph ?? 120);
    el('crossingWidth').value = '7.5';
    el('sightDistance').value = '160';
    el('signCost').value = '5000';
    el('surveyCost').value = '1000';
    document.querySelectorAll('.preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === presetKey);
    });
    syncControlLabels();
    runAll(true);
  }

  function runAll(resetAnim) {
    const t0 = performance.now();
    const params = readParamsFromUI();
    const result = sim.runExperiment(params, { recordFramesForSeed: 1 });
    const elapsedMs = Math.round(performance.now() - t0);
    state.currentResult = result;
    state.walkers = sim.generatePedestrians(1, params);

    const frames = result.animationFrames.baseline || [];
    state.maxAnimTime = frames.length ? frames[frames.length - 1].t : 180;
    if (resetAnim) {
      state.animTime = Math.min(18, state.maxAnimTime * 0.12);
    } else if (state.animTime > state.maxAnimTime) {
      state.animTime = 0;
    }
    el('timeScrubber').max = String(Math.round(state.maxAnimTime * 10));
    el('maxTimeReadout').textContent = `${Math.round(state.maxAnimTime)} s`;
    el('runTiming').textContent = `Computed ${params.seeds}×3 runs in ${elapsedMs} ms`;
    el('kpiSeeds').textContent = String(params.seeds);
    el('animNote').textContent = `Seed #1 · ${params.approachSpeedKmh}→${params.targetSpeedKmh} km/h · ${Math.round(params.complianceRate * 100)}% compliance`;

    renderTreatmentCards(result);
    el('speedProfileChart').innerHTML = charts.buildSpeedProfileSvg(result, TREATMENTS, 640, 260);
    el('brakeLocationChart').innerHTML = charts.buildBrakeLocationSvg(result);
    el('seedSpreadChart').innerHTML = charts.buildSeedSpreadSvgs(result, TREATMENTS);
    renderPerSeedTable(result);
    renderPedestrianResults(result);
    renderComplianceResults(params);
    drawRoadCanvas(state.animTime, result.params);

    runCandidateSweep();
  }

  function renderTreatmentCards(res) {
    const p = res.params;
    el('treatmentCards').innerHTML = TREATMENTS.map((t) => {
      const s = res.summary[t.key];
      const st = res.stats[t.key];
      const brakeCls = s.hard_braking_vehicles >= 15 ? 'bad' : s.hard_braking_vehicles <= 2 ? 'good' : '';
      const subText =
        t.key === 'baseline'
          ? `${p.approachSpeedKmh} km/h straight approach`
          : t.key === 'late_slowdown'
            ? `${p.targetSpeedKmh} km/h only at ${p.innerZoneM} m`
            : `Staged from ${p.advisoryStartM} m (${res.kinematics.requiredDecelMps2} m/s²)`;
      return `
        <div class="t-card ${t.cls}">
          <div class="t-card-head">
            <span class="t-name">${escapeHtml(t.label)}</span>
            <span class="t-tag">${escapeHtml(t.tag)}</span>
          </div>
          <div class="t-hero">
            <strong>${fmt(s.crossing_speed_mean_kmh, 1)}</strong>
            <span>km/h crossing</span>
          </div>
          <div class="t-sub">${escapeHtml(subText)} · SD ±${fmt(st.crossing_speed_mean_kmh.sd, 1)} km/h</div>
          <div class="t-grid">
            <div class="t-stat">
              <label>p85 Crossing</label>
              <b>${fmt(s.crossing_speed_p85_kmh, 1)} <small>km/h</small></b>
            </div>
            <div class="t-stat">
              <label>Abrupt Braking</label>
              <b class="${brakeCls}">${fmt(s.hard_braking_vehicles, 1)} <small>(${fmt(s.hard_braking_pct, 0)}%)</small></b>
            </div>
            <div class="t-stat">
              <label>Moto Braking</label>
              <b class="${s.hard_braking_motorcycles >= 8 ? 'bad' : s.hard_braking_motorcycles <= 1 ? 'good' : ''}">${fmt(s.hard_braking_motorcycles, 1)} <small>±${fmt(st.hard_braking_motorcycles.sd, 1)}</small></b>
            </div>
            <div class="t-stat">
              <label>TTC &lt; 2 s / HW &lt; 2 s</label>
              <b>${fmt(s.ttc_under_2s_vehicles, 1)} <small>/ ${fmt(s.short_headway_under_2s_vehicles, 1)}</small></b>
            </div>
            <div class="t-stat"><label>Pedestrian encounters / high-speed</label><b>${fmt(s.pedestrian_conflict_pairs, 1)} <small>/ ${fmt(s.high_speed_pedestrian_pairs, 1)}</small></b></div>
          </div>
        </div>
      `;
    }).join('');

    const late = res.summary.late_slowdown;
    const early = res.summary.gradual_slowdown;
    const base = res.summary.baseline;
    const brakeDiff = late.hard_braking_vehicles - early.hard_braking_vehicles;
    const reqD = res.kinematics.requiredDecelMps2;
    let msg = `<strong>Model reading (${Math.round(p.complianceRate * 100)}% compliance, synthetic demand):</strong> `;
    if (p.complianceRate === 0) {
      msg += `At 0% driver compliance, neither signage treatment alters speeds relative to the ${fmt(base.crossing_speed_mean_kmh, 1)} km/h baseline — illustrating why passive signage alone cannot be assumed effective.`;
    } else if (reqD > 3.0) {
      msg += `The current advisory start (${p.advisoryStartM} m) still requires ${reqD.toFixed(2)} m/s² uniform deceleration — above the −3.0 m/s² abrupt-braking threshold. Try dragging the advisory start further upstream.`;
    } else if (brakeDiff > 1) {
      msg += `Starting the advisory at ${p.advisoryStartM} m yields ${fmt(early.crossing_speed_mean_kmh, 1)} km/h mean crossing speed (p85: ${fmt(early.crossing_speed_p85_kmh, 1)} km/h) with ${fmt(early.hard_braking_vehicles, 1)} abrupt-braking vehicles vs. ${fmt(late.hard_braking_vehicles, 1)} in the late ${p.innerZoneM} m case (Δ = ${fmt(brakeDiff, 1)} fewer/run under these assumptions).`;
    } else {
      msg += `At ${p.advisoryStartM} m, crossing speed is ${fmt(early.crossing_speed_mean_kmh, 1)} km/h mean (p85: ${fmt(early.crossing_speed_p85_kmh, 1)} km/h) and abrupt braking is ${fmt(early.hard_braking_vehicles, 1)} vehicles/run vs. ${fmt(late.hard_braking_vehicles, 1)} late.`;
    }
    if (p.complianceRate < 0.9 && p.complianceRate > 0) {
      msg += ` Note: non-compliant drivers keep the 85th-percentile crossing speed elevated (${fmt(early.crossing_speed_p85_kmh, 1)} km/h vs. target ${p.targetSpeedKmh} km/h).`;
    }
    el('dynamicInsight').innerHTML = msg;
  }

  /* ================= CANVAS ROAD ANIMATION ================= */

  function getFrameAtTime(frames, t) {
    if (!frames || !frames.length) return [];
    if (t <= frames[0].t) return frames[0].v;
    const last = frames[frames.length - 1];
    if (t >= last.t) return last.v;
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= t) lo = mid;
      else hi = mid;
    }
    return frames[lo].v;
  }

  function drawRoadCanvas(t, liveParams) {
    const canvas = el('roadCanvas');
    if (!canvas || !state.currentResult) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || 900));
    const cssH = Math.max(290, Math.round(rect.height || 332));
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const p = liveParams || state.currentResult.params;
    const worldStart = 420;
    const worldEnd = -70;
    const padL = cssW < 520 ? 12 : 112;
    const padR = 16;
    const plotW = Math.max(180, cssW - padL - padR);
    const toX = (dToCross) => padL + ((worldStart - dToCross) / (worldStart - worldEnd)) * plotW;

    ctx.fillStyle = '#15241f';
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    [400, 350, 300, 250, 200, 150, 100, 50, 0, -50].forEach((d) => {
      if (d <= worldStart && d >= worldEnd) {
        const x = toX(d);
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, cssH - 28);
        ctx.stroke();
      }
    });

    const topPad = 14;
    const botPad = 30;
    const rowGap = 12;
    const rowH = (cssH - topPad - botPad - rowGap * 2) / 3;
    const xCross = toX(0);
    const xInner = toX(p.innerZoneM);
    const xAdv = toX(p.advisoryStartM);

    TREATMENTS.forEach((tr, rowIdx) => {
      const y0 = topPad + rowIdx * (rowH + rowGap);
      const isNarrow = cssW < 520;
      const roadH = isNarrow ? Math.min(46, rowH - 30) : Math.min(54, rowH - 18);
      const roadY = isNarrow ? y0 + 22 : y0 + (rowH - roadH) * 0.5 + 7;
      const s = state.currentResult.summary[tr.key];

      ctx.textBaseline = 'middle';
      ctx.fillStyle = tr.key === 'gradual_slowdown' ? '#7ef0be' : tr.key === 'late_slowdown' ? '#fdba74' : '#cbd5d1';
      ctx.textAlign = 'left';
      if (!isNarrow) {
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        ctx.fillText(tr.short, 12, roadY + roadH * 0.36);
        ctx.fillStyle = '#92aaa0';
        ctx.font = '500 10px ui-monospace, monospace';
        ctx.fillText(`${fmt(s.crossing_speed_mean_kmh, 0)} km/h | ${fmt(s.hard_braking_vehicles, 1)} brk`, 12, roadY + roadH * 0.72);
      } else {
        ctx.font = '700 10px Inter, system-ui, sans-serif';
        ctx.fillText(`${tr.short} · ${fmt(s.crossing_speed_mean_kmh, 0)} km/h · ${fmt(s.hard_braking_vehicles, 1)} brk`, padL, y0 + 6);
      }

      ctx.fillStyle = '#2c3b36';
      ctx.fillRect(padL, roadY, plotW, roadH);
      ctx.fillStyle = '#3f5249';
      ctx.fillRect(padL, roadY, plotW, 2);
      ctx.fillRect(padL, roadY + roadH - 2, plotW, 2);

      if (tr.key === 'late_slowdown') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
        ctx.fillRect(xInner, roadY + 2, xCross - xInner, roadH - 4);
      } else if (tr.key === 'gradual_slowdown') {
        const grad = ctx.createLinearGradient(xAdv, 0, xCross, 0);
        grad.addColorStop(0, 'rgba(38, 196, 133, 0.14)');
        grad.addColorStop(1, 'rgba(38, 196, 133, 0.34)');
        ctx.fillStyle = grad;
        ctx.fillRect(xAdv, roadY + 2, xCross - xAdv, roadH - 4);
      }

      ctx.save();
      ctx.strokeStyle = 'rgba(235, 214, 148, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(padL, roadY + roadH / 2);
      ctx.lineTo(padL + plotW, roadY + roadH / 2);
      ctx.stroke();
      ctx.restore();

      const zw = 14;
      ctx.fillStyle = 'rgba(241, 245, 232, 0.85)';
      for (let sy = roadY + 3; sy < roadY + roadH - 5; sy += 8) {
        ctx.fillRect(xCross - zw / 2, sy, zw, 4);
      }

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xCross, roadY - 6);
      ctx.lineTo(xCross, roadY + roadH + 4);
      ctx.stroke();

      for (const walker of state.walkers) {
        const progress = (t - walker.startTime) * walker.walkSpeedMps / p.crossingWidthM;
        if (progress < 0 || progress > 1) continue;
        const yPed = roadY + (walker.startsEastLane ? progress : 1 - progress) * roadH;
        ctx.fillStyle = '#f7d65e';
        ctx.beginPath();
        ctx.arc(xCross, yPed, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (tr.key === 'late_slowdown') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xInner, roadY - 4);
        ctx.lineTo(xInner, roadY + roadH + 2);
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = isNarrow ? 'right' : 'center';
        ctx.fillText(`${p.innerZoneM}m · ${p.targetSpeedKmh}`, isNarrow ? xInner - 2 : xInner, isNarrow ? roadY + roadH + 10 : roadY - 12);
      }
      if (tr.key === 'gradual_slowdown') {
        ctx.strokeStyle = '#26c485';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(xAdv, roadY - 5);
        ctx.lineTo(xAdv, roadY + roadH + 2);
        ctx.stroke();
        ctx.fillStyle = '#26c485';
        ctx.beginPath();
        ctx.arc(xAdv, roadY - 5, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = xAdv > plotW * 0.72 + padL ? 'right' : 'center';
        ctx.fillText(`Advisory ${p.advisoryStartM}m`, xAdv, isNarrow ? roadY + roadH + 10 : roadY - 14);
      }

      const snap = getFrameAtTime(state.currentResult.animationFrames[tr.key] || [], t);
      for (let i = 0; i < snap.length; i++) {
        const [dir, kind, pos, , accel, complies] = snap[i];
        const dToCross = p.approachLengthM - pos;
        if (dToCross > worldStart + 10 || dToCross < worldEnd - 10) continue;

        const x = toX(dToCross);
        const y = dir === 0 ? roadY + roadH * 0.72 : roadY + roadH * 0.28;
        const w = kind === 0 ? 7 : kind === 1 ? 12 : 21;
        const h = kind === 0 ? 4.5 : kind === 1 ? 6.5 : 8.5;
        const isHardBrake = accel < -3.0;
        const isMildBrake = accel < -1.0 && !isHardBrake;

        if (isHardBrake) {
          ctx.fillStyle = 'rgba(255, 75, 59, 0.36)';
          ctx.beginPath();
          ctx.arc(x - w * 0.35, y, 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = kind === 0 ? '#56c4e8' : kind === 1 ? '#f1f5f3' : '#e6a947';
        ctx.fillRect(x - w / 2, y - h / 2, w, h);

        if (!complies && tr.key !== 'baseline') {
          ctx.strokeStyle = '#ffdf7e';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.strokeRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
          ctx.setLineDash([]);
        }
        if (isHardBrake || isMildBrake) {
          ctx.fillStyle = isHardBrake ? '#ff2d20' : '#ff9f43';
          ctx.fillRect(x - w / 2 - 2, y - h / 2, 2.5, h);
        }
      }
    });

    ctx.fillStyle = '#e5efe9';
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CROSSING', xCross, cssH - 12);

    ctx.fillStyle = '#97b0a5';
    ctx.font = '600 10px ui-monospace, monospace';
    (cssW < 520 ? [400, 300, 200, 100] : [400, 300, 200, 100, -50]).forEach((d) => {
      if (d <= worldStart && d >= worldEnd) {
        ctx.fillText(d < 0 ? `+${Math.abs(d)}m` : `${d}m`, toX(d), cssH - 12);
      }
    });

    el('timeReadout').textContent = `t = ${t.toFixed(1)} s`;
    el('timeScrubber').value = String(Math.round(t * 10));
  }

  function startAnimLoop() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    const tick = (ts) => {
      if (state.lastRafTs === null) state.lastRafTs = ts;
      const dt = Math.min(0.1, (ts - state.lastRafTs) / 1000);
      state.lastRafTs = ts;
      if (state.playing && state.currentResult) {
        state.animTime += dt * 4.0 * state.speedMult;
        if (state.animTime > state.maxAnimTime) state.animTime = 0;
        drawRoadCanvas(state.animTime);
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  /* ================= TABLES, CANDIDATE SWEEP & DECISION GATE ================= */

  function renderPerSeedTable(res) {
    const rows = [];
    for (let i = 0; i < res.seeds; i++) {
      TREATMENTS.forEach((tr) => {
        const r = res.runs[tr.key][i];
        rows.push(`<tr>
          <td>#${r.seed}</td>
          <td>${escapeHtml(tr.label)}</td>
          <td class="num-col">${r.vehicles_measured}</td>
          <td class="num-col">${fmt(r.upstream_speed_mean_kmh, 1)}</td>
          <td class="num-col">${fmt(r.crossing_speed_mean_kmh, 1)}</td>
          <td class="num-col">${fmt(r.crossing_speed_p85_kmh, 1)}</td>
          <td class="num-col">${r.hard_braking_vehicles} (${fmt(r.hard_braking_pct, 0)}%)</td>
          <td class="num-col">${r.hard_braking_motorcycles}</td>
          <td class="num-col">${r.ttc_under_2s_vehicles} / ${r.short_headway_under_2s_vehicles}</td>
        </tr>`);
      });
    }
    el('perSeedTableWrap').innerHTML = `<table>
      <thead><tr>
        <th>Seed</th><th>Treatment</th><th class="num-col">Measured</th>
        <th class="num-col">Upstream (km/h)</th><th class="num-col">Crossing (km/h)</th>
        <th class="num-col">p85 (km/h)</th><th class="num-col">Abrupt Brake</th>
        <th class="num-col">Moto Brake</th><th class="num-col">TTC&lt;2s / HW&lt;2s</th>
      </tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }

  function renderPedestrianResults(res) {
    const rows = TREATMENTS.map(t => {
      const s = res.summary[t.key], st = res.stats[t.key].pedestrian_conflict_pairs;
      return `<tr><th>${escapeHtml(t.label)}</th><td>${fmt(s.pedestrians_generated, 1)}</td><td>${fmt(s.pedestrian_conflict_pairs, 1)} (${fmt(st.min, 0)}–${fmt(st.max, 0)})</td><td>${fmt(s.high_speed_pedestrian_pairs, 1)}</td><td>${fmt(s.crossing_speed_p85_kmh, 1)} km/h</td></tr>`;
    }).join('');
    el('pedestrianResults').innerHTML = `<table><thead><tr><th>Treatment</th><th>Pedestrians/run</th><th>Encounters/run (range)</th><th>Above 30 km/h</th><th>Crossing p85</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function renderComplianceResults(p) {
    const rates = [0.25, 0.5, 0.75];
    const rows = rates.map(rate => {
      const x = sim.runExperiment({ ...p, complianceRate: rate, seeds: Math.min(p.seeds, 8) }, { recordFramesForSeed: -1 });
      const b = x.summary.baseline, e = x.summary.gradual_slowdown;
      const range = x.stats.gradual_slowdown.pedestrian_conflict_pairs;
      const passes = e.crossing_speed_p85_kmh <= p.targetSpeedKmh + 5
        && e.pedestrian_conflict_pairs <= b.pedestrian_conflict_pairs
        && e.high_speed_pedestrian_pairs <= b.high_speed_pedestrian_pairs;
      return `<tr><th>${Math.round(rate * 100)}%</th><td>${fmt(b.crossing_speed_p85_kmh, 1)} → ${fmt(e.crossing_speed_p85_kmh, 1)} km/h</td><td>${fmt(e.hard_braking_vehicles, 1)}</td><td>${fmt(e.pedestrian_conflict_pairs, 1)} (${fmt(range.min, 0)}–${fmt(range.max, 0)})</td><td>${fmt(b.high_speed_pedestrian_pairs, 1)} → ${fmt(e.high_speed_pedestrian_pairs, 1)}</td><td>${passes ? 'Passes exposure/speed screen' : 'Fails exposure/speed screen'}</td></tr>`;
    }).join('');
    el('complianceResults').innerHTML = `<table><thead><tr><th>Compliance</th><th>Baseline → early p85</th><th>Braking/run</th><th>Early encounters/run (range)</th><th>Baseline → early high-speed encounters</th><th>Reading</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function runCandidateSweep() {
    const p = readParamsFromUI();
    const parsed = utils.parseCandidateDistances(el('candidateInput').value, p);
    const feedback = el('candidateFeedback');
    let candidates = parsed.distances;

    if (parsed.error) {
      if (feedback) {
        feedback.textContent = `${parsed.error} Showing default candidates instead.`;
        feedback.className = 'tiny-note candidate-feedback warn';
      }
      candidates = DEFAULT_CANDIDATES.slice();
    } else if (feedback) {
      feedback.textContent = parsed.warnings.join(' ');
      feedback.className = parsed.warnings.length ? 'tiny-note candidate-feedback warn' : 'tiny-note candidate-feedback';
    }

    if (!candidates.includes(p.advisoryStartM)) {
      candidates = candidates.concat([p.advisoryStartM]).sort((a, b) => a - b);
    }

    const rows = sim.sweepCandidateDistances(p, candidates, Math.min(p.seeds, 8));
    state.sweepResults = rows;
    state.sweepBaseline = sim.runExperiment({ ...p, seeds: Math.min(p.seeds, 8) }, { recordFramesForSeed: -1 }).summary.baseline;
    el('sweepChart').innerHTML = charts.buildSweepBrakingSvg(rows, p);
    el('sweepSpeedChart').innerHTML = charts.buildSweepSpeedSvg(rows, p);
    renderSweepTable(rows, p);
    renderDecision();
  }

  function renderDecision() {
    if (!state.currentResult) return;
    const p = state.currentResult.params;
    const d = window.VillageDecision.assess(p, state.sweepResults, window.VillageSiteDecisionContext, state.sweepBaseline);
    const box = el('decisionPanel');
    const candidate = d.candidate;
    const label = d.status === 'engineer_review'
      ? 'Candidate for engineer review'
      : d.status === 'screening_only'
        ? 'Site recommendation withheld'
        : 'No candidate passes screening';
    const reasonsHtml = d.reasons.map((x) => `<li>${escapeHtml(x)}</li>`).join('');

    box.className = `decision-panel ${d.status}`;
    box.innerHTML = `<div class="decision-top"><div><span class="decision-eyebrow">Decision support · browser model</span><h3>${escapeHtml(label)}</h3></div><span class="decision-status">${d.status === 'engineer_review' ? 'Review required' : 'Not site approved'}</span></div>
      ${candidate ? `<div class="decision-main"><strong>${escapeHtml(candidate.advisoryStartM)} m</strong><div><b>Lowest scenario-cost tested distance meeting the screening rule</b><p>p85 ${fmt(candidate.crossing_speed_p85_kmh, 1)} km/h · abrupt braking ${fmt(candidate.hard_braking_vehicles, 1)}/run · pedestrian encounters ${fmt(candidate.pedestrian_conflict_pairs, 1)}/run · scenario cost ₹${fmt(candidate.scenario_cost_inr, 0)}</p></div><button type="button" class="btn btn-sm" id="useDecisionCandidate">Use in lab</button></div>` : '<p>No tested candidate satisfies the screening rule under these inputs.</p>'}
      <p class="decision-rules">Rule: p85 ≤ target + ${d.rules.maxP85AboveTargetKmh} km/h · abrupt braking ≤ ${d.rules.maxAbruptBrakeVehiclesPerRun}/run · required decel ≤ ${d.rules.maxRequiredDecelMps2} m/s² · adequate sign sight distance · pedestrian encounters and high-speed encounters ≤ matched baseline. Prototype thresholds, not IRC standards.</p>
      ${reasonsHtml ? `<ul class="decision-reasons">${reasonsHtml}</ul>` : '<p class="decision-reasons">Measured baseline gate passed. An engineer must still review geometry, visibility, counts and pedestrian movements.</p>'}
      <p class="tiny-note">${escapeHtml(d.caveat)}</p>`;

    const useBtn = el('useDecisionCandidate');
    if (useBtn) {
      useBtn.addEventListener('click', () => {
        el('advisoryStart').value = String(candidate.advisoryStartM);
        syncControlLabels();
        runAll(false);
        el('workbench').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const escapedReasons = d.reasons.map(escapeHtml).join(' ');
    window.VillageDecisionReportHtml = `<h2>Prototype Candidate Screening (Not Design Approval)</h2>
      <p>${escapeHtml(label)}. ${candidate ? `Lowest scenario-cost passing distance: ${escapeHtml(candidate.advisoryStartM)} m; p85 ${fmt(candidate.crossing_speed_p85_kmh, 1)} km/h; abrupt braking ${fmt(candidate.hard_braking_vehicles, 1)} vehicles/run; pedestrian encounters ${fmt(candidate.pedestrian_conflict_pairs, 1)} /run; scenario cost ₹${fmt(candidate.scenario_cost_inr, 0)}.` : 'No tested candidate passes.'}</p>
      <p class="note">Rule: p85 ≤ target + ${d.rules.maxP85AboveTargetKmh} km/h, abrupt braking ≤ ${d.rules.maxAbruptBrakeVehiclesPerRun} vehicles/run, required decel ≤ ${d.rules.maxRequiredDecelMps2} m/s². ${escapedReasons} ${escapeHtml(d.caveat)}</p>`;
  }

  function renderSweepTable(rows, p) {
    const body = rows
      .map((r) => {
        const isCur = r.advisoryStartM === p.advisoryStartM;
        const badgeCls = r.requiredDecelMps2 > 3.0 ? 'danger' : r.requiredDecelMps2 > 1.8 ? 'warn' : 'ok';
        return `<tr class="${isCur ? 'active-row' : ''}">
          <td><strong>${escapeHtml(r.advisoryStartM)} m</strong>${isCur ? ' <span class="engine-pill browser" style="padding:1px 6px;font-size:9px">Current</span>' : ''}</td>
          <td class="num-col">${escapeHtml(r.effectiveRampM)} m</td>
          <td class="num-col"><span class="decel-badge ${badgeCls}">${fmt(r.requiredDecelMps2, 2)} m/s²</span></td>
          <td class="num-col">${fmt(r.crossing_speed_mean_kmh, 1)} km/h</td>
          <td class="num-col">${fmt(r.crossing_speed_p85_kmh, 1)} km/h</td>
          <td class="num-col">${fmt(r.hard_braking_vehicles, 1)} ±${fmt(r.hard_braking_sd, 1)}</td>
          <td class="num-col">${fmt(r.hard_braking_motorcycles, 1)}</td>
          <td class="num-col">${fmt(r.pedestrian_conflict_pairs, 1)} (${fmt(r.pedestrian_conflict_min, 0)}–${fmt(r.pedestrian_conflict_max, 0)})</td>
          <td class="num-col">${fmt(r.high_speed_pedestrian_pairs, 1)}</td>
          <td class="num-col">${r.sign_visible ? 'Yes' : 'No'}</td>
          <td class="num-col">₹${fmt(r.scenario_cost_inr, 0)}</td>
          <td><button type="button" class="btn btn-sm use-cand-btn" data-dist="${escapeHtml(r.advisoryStartM)}">Use ${escapeHtml(r.advisoryStartM)} m</button></td>
        </tr>`;
      })
      .join('');
    el('sweepTableWrap').innerHTML = `<table>
      <thead><tr>
        <th>Start Distance</th><th class="num-col">Ramp</th><th class="num-col">Req. Decel</th>
        <th class="num-col">Mean Speed</th><th class="num-col">p85 Speed</th>
        <th class="num-col">Abrupt Braking</th><th class="num-col">Moto Braking</th><th class="num-col">Ped encounters (range)</th><th class="num-col">High-speed encounters</th><th>Sign visible</th><th>Scenario cost</th><th>Apply</th>
      </tr></thead><tbody>${body}</tbody></table>`;

    el('sweepTableWrap').querySelectorAll('.use-cand-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        el('advisoryStart').value = btn.dataset.dist;
        syncControlLabels();
        runAll(false);
        el('workbench').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ================= VERIFIED SUMO BENCHMARK ================= */

  function loadSumoBenchmark() {
    fetch('results.json?v=sumo-ped-2')
      .then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' loading results.json');
        return r.json();
      })
      .then((data) => {
        state.sumoData = data;
        const hasSweep = data.compliance_sensitivity && Object.keys(data.compliance_sensitivity).length > 0;
        if (hasSweep) state.sumoCompKey = String(data.metadata?.parameters?.compliance ?? Object.keys(data.compliance_sensitivity)[0]);
        renderSumoSection();
      })
      .catch((err) => {
        el('sumoMetaTitle').textContent = 'Could not load docs/results.json';
        el('sumoMetaSub').textContent = err.message;
      });
  }

  function renderSumoSection() {
    const data = state.sumoData;
    if (!data) return;

    const meta = data.metadata || {};
    const sweep = data.compliance_sensitivity || null;
    let activeSummary = data.summary;
    let activeRuns = data.runs;
    let activeLabel = `${data.seeds} seeded runs · ${Math.round(Number(meta.parameters?.compliance ?? 1) * 100)}% advisory compliance`;

    if (sweep && sweep[state.sumoCompKey]) {
      const isMainRun = state.sumoCompKey === String(meta.parameters?.compliance)
        && data.runs && data.runs.baseline && data.runs.baseline.length > (sweep[state.sumoCompKey].seeds || 0);
      if (isMainRun) {
        activeSummary = data.summary;
        activeRuns = data.runs;
        activeLabel = `${data.seeds} seeded runs · ${Math.round(Number(state.sumoCompKey) * 100)}% advisory compliance`;
      } else {
        activeSummary = sweep[state.sumoCompKey].summary;
        activeRuns = sweep[state.sumoCompKey].runs;
        activeLabel = `${sweep[state.sumoCompKey].seeds || data.seeds} seeded runs · ${Math.round(Number(state.sumoCompKey) * 100)}% compliance`;
      }
      el('sumoCompTabs').innerHTML = Object.keys(sweep)
        .sort((a, b) => Number(a) - Number(b))
        .map(
          (k) => `<button type="button" class="comp-tab ${k === state.sumoCompKey ? 'active' : ''}" data-comp="${escapeHtml(k)}">${Math.round(Number(k) * 100)}% compliance</button>`
        )
        .join('');
      el('sumoCompTabs').querySelectorAll('.comp-tab').forEach((b) => {
        b.addEventListener('click', () => {
          state.sumoCompKey = b.dataset.comp;
          renderSumoSection();
        });
      });
    } else {
      el('sumoCompTabs').innerHTML = `<span class="comp-tab active">${Math.round(Number(meta.parameters?.compliance ?? 1) * 100)}% compliance</span>`;
    }

    el('sumoMetaTitle').textContent = `Eclipse SUMO ${meta.sumo_version || '1.29.0'} · ${activeLabel}`;
    el('sumoMetaSub').textContent = meta.parameters
      ? `Approach ${meta.parameters.approach_speed_kmh} km/h → Target ${meta.parameters.target_speed_kmh} km/h · Advisory ${meta.parameters.advisory_start_m} m · ${meta.parameters.pedestrians_per_hour ?? 0} pedestrians/h · Mix ${Math.round(meta.parameters.motorcycle_share * 100)}% 2W / ${Math.round(meta.parameters.car_share * 100)}% car / ${Math.round(meta.parameters.truck_share * 100)}% truck`
      : '80 km/h → 30 km/h · Late 45 m · Upstream advisory · 42% motorcycles / 45% cars / 13% trucks';

    el('sumoCards').innerHTML = TREATMENTS.map((tr) => {
      const s = activeSummary[tr.key];
      const rows = activeRuns[tr.key] || [];
      const crossSd = sim.stdDev(rows.map((r) => r.crossing_speed_mean_kmh).filter(Number.isFinite));
      const brakeSd = sim.stdDev(rows.map((r) => r.hard_braking_vehicles).filter(Number.isFinite));
      const ttcVal = s.ttc_under_2s_vehicles !== undefined ? s.ttc_under_2s_vehicles : s.short_headway_vehicles;
      const hwVal = s.short_headway_under_2s_vehicles;
      return `
        <div class="t-card ${tr.cls}">
          <div class="t-card-head">
            <span class="t-name">${escapeHtml(tr.label)}</span>
            <span class="t-tag" style="color:var(--sumo)">SUMO</span>
          </div>
          <div class="t-hero">
            <strong>${fmt(s.crossing_speed_mean_kmh, 2)}</strong>
            <span>km/h crossing</span>
          </div>
          <div class="t-sub">Mean ±${fmt(crossSd, 2)} km/h · ${rows.length} seeds</div>
          <div class="t-grid">
            <div class="t-stat"><label>p85 Crossing</label><b>${fmt(s.crossing_speed_p85_kmh, 2)} <small>km/h</small></b></div>
            <div class="t-stat"><label>Abrupt Braking</label><b class="${s.hard_braking_vehicles >= 15 ? 'bad' : s.hard_braking_vehicles <= 3 ? 'good' : ''}">${fmt(s.hard_braking_vehicles, 1)} <small>±${fmt(brakeSd, 1)}</small></b></div>
            <div class="t-stat"><label>Moto Braking</label><b>${fmt(s.hard_braking_motorcycles, 1)} <small>veh/run</small></b></div>
            <div class="t-stat"><label>${hwVal !== undefined ? 'TTC<2s / HW<2s' : 'TTC < 2 s'}</label><b>${fmt(ttcVal, 1)}${hwVal !== undefined ? ` <small>/ ${fmt(hwVal, 1)}</small>` : ''}</b></div>
            <div class="t-stat"><label>Ped crossings / encounters</label><b>${fmt(s.pedestrians_observed_crossing, 1)} <small>/ ${fmt(s.pedestrian_encounter_pairs, 1)}</small></b></div>
            <div class="t-stat"><label>Pedestrian wait</label><b>${fmt(s.pedestrian_wait_mean_s, 1)} <small>s mean</small></b></div>
            <div class="t-stat"><label>Fast pedestrian encounters</label><b>${fmt(s.high_speed_pedestrian_pairs, 1)} <small>pairs/run</small></b></div>
          </div>
        </div>
      `;
    }).join('');

    const pRows = [];
    const maxLen = activeRuns.baseline ? activeRuns.baseline.length : 0;
    for (let i = 0; i < maxLen; i++) {
      TREATMENTS.forEach((tr) => {
        const r = activeRuns[tr.key][i];
        if (!r) return;
        const ttcVal = r.ttc_under_2s_vehicles !== undefined ? r.ttc_under_2s_vehicles : r.short_headway_vehicles;
        const hwVal = r.short_headway_under_2s_vehicles !== undefined ? ` / ${escapeHtml(r.short_headway_under_2s_vehicles)}` : '';
        pRows.push(`<tr>
          <td>#${escapeHtml(r.seed)}</td>
          <td>${escapeHtml(tr.label)}</td>
          <td class="num-col">${escapeHtml(r.vehicles_measured)}</td>
          <td class="num-col">${fmt(r.upstream_speed_mean_kmh, 2)}</td>
          <td class="num-col">${fmt(r.crossing_speed_mean_kmh, 2)}</td>
          <td class="num-col">${fmt(r.crossing_speed_p85_kmh, 2)}</td>
          <td class="num-col">${escapeHtml(r.hard_braking_vehicles)}</td>
          <td class="num-col">${escapeHtml(r.hard_braking_motorcycles)}</td>
          <td class="num-col">${escapeHtml(ttcVal)}${hwVal}</td>
          <td class="num-col">${fmt(r.pedestrians_observed_crossing, 0)} / ${fmt(r.pedestrian_encounter_pairs, 0)}</td>
          <td class="num-col">${fmt(r.pedestrian_wait_mean_s, 1)} s</td>
        </tr>`);
      });
    }
    el('sumoPerSeedWrap').innerHTML = `<table>
      <thead><tr>
        <th>Seed</th><th>Treatment</th><th class="num-col">Measured</th>
        <th class="num-col">Upstream (km/h)</th><th class="num-col">Crossing (km/h)</th>
        <th class="num-col">p85 (km/h)</th><th class="num-col">Abrupt Brake</th>
        <th class="num-col">Moto Brake</th><th class="num-col">TTC&lt;2s / HW&lt;2s</th><th class="num-col">Ped crossings / encounters</th><th class="num-col">Ped wait</th>
      </tr></thead><tbody>${pRows.join('')}</tbody></table>`;

    const placement = data.placement_sweep;
    if (placement && placement.candidates) {
      const rows = placement.candidates.map((r) => `<tr>
        <th>${fmt(r.advisory_start_m, 0)} m</th>
        <td>${fmt(r.summary.crossing_speed_p85_kmh, 1)} km/h</td>
        <td>${fmt(r.summary.hard_braking_vehicles, 1)}</td>
        <td>${fmt(r.summary.pedestrian_encounter_pairs, 1)} (${fmt(r.stats.pedestrian_encounter_pairs.min, 0)}–${fmt(r.stats.pedestrian_encounter_pairs.max, 0)})</td>
        <td>${fmt(r.summary.pedestrian_wait_mean_s, 1)} s</td>
        <td>₹${fmt(r.scenario_cost_inr, 0)}</td>
        <td>${r.passes_prototype_screen ? 'Pass' : 'Fail'}</td>
        <td>${escapeHtml((r.failure_reasons || []).join('; ') || 'None')}</td></tr>`).join('');
      el('sumoPlacement').innerHTML = `<h3>SUMO placement comparison · ${Math.round(Number(placement.compliance) * 100)}% compliance</h3>
        <p class="tiny-note">${placement.candidates[0]?.seeds || 0} matched seeds per distance. Baseline near-encounters: ${fmt(placement.baseline_summary.pedestrian_encounter_pairs, 1)}/run. ${placement.screening_candidate_m === null ? 'No tested distance passes. Withhold a sign-placement recommendation; measure the actual crossing and ask the road engineer to evaluate stronger speed-control and pedestrian treatments.' : `Lowest cost passing distance: ${fmt(placement.screening_candidate_m, 0)} m.`} Costs are scenario allowances, not quotations.</p>
        <table><thead><tr><th>Start</th><th>p85</th><th>Braking/run</th><th>Ped encounters (range)</th><th>Ped wait</th><th>Cost</th><th>Screen</th><th>Why it fails</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
  }

  /* ================= EXPORTS ================= */

  function exportJson() {
    if (!state.currentResult) return;
    const payload = exporter.buildReportJsonPayload(state.currentResult, state.sweepResults, state.sumoData);
    downloadBlob('village-speed-lab-report.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportCsv() {
    if (!state.currentResult) return;
    downloadBlob('village-speed-lab-runs.csv', exporter.buildRunsCsv(state.currentResult, TREATMENTS), 'text/csv;charset=utf-8');
  }

  function exportPrintableReport() {
    if (!state.currentResult) return;
    const checklistItems = Array.from(document.querySelectorAll('#fieldChecklist input[type="checkbox"]')).map((cb) => ({
      checked: cb.checked,
      text: cb.nextElementSibling ? cb.nextElementSibling.textContent : '',
    }));
    const docHtml = exporter.buildPrintableReportHtml({
      res: state.currentResult,
      sweepResults: state.sweepResults,
      sumoData: state.sumoData,
      checklistItems,
      treatments: TREATMENTS,
      speedSvg: charts.buildSpeedProfileSvg(state.currentResult, TREATMENTS, 680, 235),
      siteReportHtml: window.VillageSiteDataReportHtml || '',
      chennaiReportHtml: window.VillageChennaiReportHtml || '',
      decisionReportHtml: window.VillageDecisionReportHtml || '',
    });
    const win = window.open('', '_blank', 'width=940,height=780');
    if (win) {
      win.document.open();
      win.document.write(docHtml);
      win.document.close();
    } else {
      downloadBlob('village-speed-lab-report.html', docHtml, 'text/html;charset=utf-8');
    }
  }

  /* ================= INIT & EVENTS ================= */

  function bindEvents() {
    window.addEventListener('village-site-check-updated', renderDecision);
    [
      'approachSpeed',
      'targetSpeed',
      'innerZone',
      'advisoryStart',
      'trafficVolume',
      'motoShare',
      'speedVariation',
      'complianceRate',
      'pedestrianVolume',
      'crossingWidth',
      'sightDistance',
      'signCost',
      'surveyCost',
      'seedCount',
    ].forEach((id) => {
      el(id).addEventListener('input', () => {
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        syncControlLabels();
      });
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    el('runBtn').addEventListener('click', () => runAll(true));
    el('resetBtn').addEventListener('click', () => applyPreset('sample'));
    el('sweepBtn').addEventListener('click', runCandidateSweep);
    el('loadPublishedCase').addEventListener('click', () => {
      el('pedestrianVolume').value = '51';
      el('pedestrianVolume').dispatchEvent(new Event('input', { bubbles: true }));
      runAll(true);
      el('pedestrians').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    el('playPauseBtn').addEventListener('click', () => {
      state.playing = !state.playing;
      el('playPauseBtn').textContent = state.playing ? 'Pause' : 'Play';
      el('playPauseBtn').classList.toggle('active', state.playing);
      if (state.playing) state.lastRafTs = null;
    });

    el('replayBtn').addEventListener('click', () => {
      state.animTime = 0;
      state.playing = true;
      el('playPauseBtn').textContent = 'Pause';
      el('playPauseBtn').classList.add('active');
      state.lastRafTs = null;
      drawRoadCanvas(0);
    });

    document.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.speedMult = Number(btn.dataset.speed);
        document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    el('timeScrubber').addEventListener('input', (e) => {
      state.animTime = Number(e.target.value) / 10;
      drawRoadCanvas(state.animTime);
    });

    el('exportReportBtn').addEventListener('click', exportPrintableReport);
    el('exportReportBtn2').addEventListener('click', exportPrintableReport);
    el('exportCsvBtn').addEventListener('click', exportCsv);
    el('exportJsonBtn').addEventListener('click', exportJson);

    window.addEventListener('resize', () => drawRoadCanvas(state.animTime));
  }

  function init() {
    bindEvents();
    syncControlLabels();
    runAll(true);
    startAnimLoop();
    loadSumoBenchmark();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
