/**
 * Village Speed Lab — Interactive UI, Canvas Animation, SVG Charts,
 * Verified SUMO Benchmark Loader, and Printable Engineer Report Export.
 */
(function () {
  'use strict';

  const sim = window.VillageSimEngine;

  const PRESETS = {
    sample: {
      label: 'Sample Village',
      approachSpeedKmh: 80,
      targetSpeedKmh: 30,
      innerZoneM: 45,
      advisoryStartM: 160,
      trafficVolumeVph: 1000,
      motorcycleShare: 0.42,
      complianceRate: 0.80,
      seeds: 10,
    },
    sumo_parity: {
      label: 'SUMO Parity (100%)',
      approachSpeedKmh: 80,
      targetSpeedKmh: 30,
      innerZoneM: 45,
      advisoryStartM: 160,
      trafficVolumeVph: 1000,
      motorcycleShare: 0.42,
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
      complianceRate: 0.60,
      seeds: 10,
    },
  };

  const TREATMENTS = [
    { key: 'baseline', label: 'No treatment', short: 'Baseline', color: '#6b7f78', cls: 'baseline', tag: 'Uncontrolled' },
    { key: 'late_slowdown', label: 'Late slowdown', short: 'Late zone', color: '#c96a1c', cls: 'late', tag: 'Final zone only' },
    { key: 'gradual_slowdown', label: 'Early staged advisory', short: 'Early advisory', color: '#0f7a53', cls: 'early', tag: 'Upstream ramp' },
  ];

  const state = {
    currentResult: null,
    sweepResults: [],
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

  function fmt(v, d) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    return Number(v).toFixed(d === undefined ? 1 : d);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readParamsFromUI() {
    const approachSpeedKmh = Number(el('approachSpeed').value);
    const targetSpeedKmh = Math.min(Number(el('targetSpeed').value), approachSpeedKmh - 5);
    const innerZoneM = Number(el('innerZone').value);
    const advisoryStartM = Math.max(innerZoneM + 15, Number(el('advisoryStart').value));
    const trafficVolumeVph = Number(el('trafficVolume').value);
    const motorcycleShare = Number(el('motoShare').value) / 100;
    const speedVariationFactor = Number(el('speedVariation').value);
    const complianceRate = Number(el('complianceRate').value) / 100;
    const seeds = Number(el('seedCount').value);
    return sim.normalizeParams({
      approachSpeedKmh,
      targetSpeedKmh,
      innerZoneM,
      advisoryStartM,
      trafficVolumeVph,
      motorcycleShare,
      speedVariationFactor,
      complianceRate,
      seeds,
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
    el('seedCountVal').textContent = `${p.seeds} seed${p.seeds === 1 ? '' : 's'}`;

    // Required constant deceleration preview
    const vA = p.approachSpeedKmh / 3.6;
    const vT = p.targetSpeedKmh / 3.6;
    const holdDist = Math.max(10, Math.min(20, p.innerZoneM * 0.45));
    const rampM = Math.max(1, p.advisoryStartM - holdDist);
    const decel = (vA * vA - vT * vT) / (2 * rampM);
    const badge = el('decelBadge');
    badge.textContent = `${decel.toFixed(2)} m/s²`;
    badge.className = 'decel-badge ' + (decel > 3.0 ? 'danger' : decel > 1.8 ? 'warn' : 'ok');

    // Immediately redraw canvas geometry/markers so dragging slider feels alive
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

    const frames = result.animationFrames.baseline || [];
    state.maxAnimTime = frames.length ? frames[frames.length - 1].t : 180;
    if (resetAnim) {
      state.animTime = Math.min(18, state.maxAnimTime * 0.12); // start with vehicles already on screen!
    } else if (state.animTime > state.maxAnimTime) {
      state.animTime = 0;
    }
    el('timeScrubber').max = String(Math.round(state.maxAnimTime * 10));
    el('maxTimeReadout').textContent = `${Math.round(state.maxAnimTime)} s`;
    el('runTiming').textContent = `Computed ${params.seeds}×3 runs in ${elapsedMs} ms`;
    el('kpiSeeds').textContent = String(params.seeds);
    el('animNote').textContent = `Seed #1 · ${params.approachSpeedKmh}→${params.targetSpeedKmh} km/h · ${Math.round(params.complianceRate * 100)}% compliance`;

    renderTreatmentCards(result);
    renderSpeedProfileChart(result);
    renderBrakeLocationChart(result);
    renderSeedSpreadChart(result);
    renderPerSeedTable(result);
    drawRoadCanvas(state.animTime, result.params);

    runCandidateSweep();
  }

  function renderTreatmentCards(res) {
    const p = res.params;
    const container = el('treatmentCards');
    const html = TREATMENTS.map((t) => {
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
            <span class="t-name">${t.label}</span>
            <span class="t-tag">${t.tag}</span>
          </div>
          <div class="t-hero">
            <strong>${fmt(s.crossing_speed_mean_kmh, 1)}</strong>
            <span>km/h crossing</span>
          </div>
          <div class="t-sub">${subText} · SD ±${fmt(st.crossing_speed_mean_kmh.sd, 1)} km/h</div>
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
          </div>
        </div>
      `;
    }).join('');
    container.innerHTML = html;

    // Honest dynamic engineering takeaway (never claims crash reduction!)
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

  function getInterpolatedFrame(frames, t) {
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
    const minWorld = -40; // slightly before 0 -> 400 -> 460
    const worldStart = 420; // m upstream of crossing (left)
    const worldEnd = -70;   // m past crossing (right)
    const padL = cssW < 520 ? 12 : 112;
    const padR = 16;
    const plotW = Math.max(180, cssW - padL - padR);
    const toX = (dToCross) => padL + ((worldStart - dToCross) / (worldStart - worldEnd)) * plotW;

    // Background
    ctx.fillStyle = '#15241f';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle distance grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    const ticks = [400, 350, 300, 250, 200, 150, 100, 50, 0, -50];
    ticks.forEach((d) => {
      if (d <= worldStart && d >= worldEnd) {
        const x = toX(d);
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, cssH - 28);
        ctx.stroke();
      }
    });

    // Vertical row layout for 3 treatments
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

      // Label at left (desktop) or cleanly above marker zone (mobile)
      ctx.textBaseline = 'middle';
      if (!isNarrow) {
        ctx.fillStyle = tr.key === 'gradual_slowdown' ? '#7ef0be' : tr.key === 'late_slowdown' ? '#fdba74' : '#cbd5d1';
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tr.short, 12, roadY + roadH * 0.36);
        ctx.fillStyle = '#92aaa0';
        ctx.font = '500 10px ui-monospace, monospace';
        const s = state.currentResult.summary[tr.key];
        ctx.fillText(`${fmt(s.crossing_speed_mean_kmh, 0)} km/h | ${fmt(s.hard_braking_vehicles, 1)} brk`, 12, roadY + roadH * 0.72);
      } else {
        ctx.fillStyle = tr.key === 'gradual_slowdown' ? '#7ef0be' : tr.key === 'late_slowdown' ? '#fdba74' : '#cbd5d1';
        ctx.font = '700 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        const s = state.currentResult.summary[tr.key];
        ctx.fillText(`${tr.short} · ${fmt(s.crossing_speed_mean_kmh, 0)} km/h · ${fmt(s.hard_braking_vehicles, 1)} brk`, padL, y0 + 6);
      }

      // Road asphalt
      ctx.fillStyle = '#2c3b36';
      ctx.fillRect(padL, roadY, plotW, roadH);
      // Shoulders
      ctx.fillStyle = '#3f5249';
      ctx.fillRect(padL, roadY, plotW, 2);
      ctx.fillRect(padL, roadY + roadH - 2, plotW, 2);

      // Colored zone overlays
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

      // Center dashed line
      ctx.save();
      ctx.strokeStyle = 'rgba(235, 214, 148, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(padL, roadY + roadH / 2);
      ctx.lineTo(padL + plotW, roadY + roadH / 2);
      ctx.stroke();
      ctx.restore();

      // Zebra crossing at d=0
      const zw = 14;
      ctx.fillStyle = 'rgba(241, 245, 232, 0.85)';
      for (let sy = roadY + 3; sy < roadY + roadH - 5; sy += 8) {
        ctx.fillRect(xCross - zw / 2, sy, zw, 4);
      }

      // Village marker line
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xCross, roadY - 6);
      ctx.lineTo(xCross, roadY + roadH + 4);
      ctx.stroke();

      // Signpost marker for Late Zone & Early Advisory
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

      // Draw vehicles from seed 1 frame (eastbound lane = bottom, westbound lane = top approaching from right)
      const frames = state.currentResult.animationFrames[tr.key] || [];
      const snap = getInterpolatedFrame(frames, t);
      for (let i = 0; i < snap.length; i++) {
        const rec = snap[i]; // [dir, kind, pos, speedKmh, accel, complies]
        const dir = rec[0];
        const kind = rec[1];
        const pos = rec[2];
        const accel = rec[4];
        const complies = rec[5];

        const dToCross = p.approachLengthM - pos;
        if (dToCross > worldStart + 10 || dToCross < worldEnd - 10) continue;

        // Visual convention: both approaching streams mapped left->right approaching crossing OR mirrored
        // Using top half = westbound mirrored? Better: eastbound approaches from left, westbound visually mirrors right->left on top?
        // Actually mapping dToCross identically left->right for BOTH lanes shows braking zone alignment cleanly!
        const x = toX(dToCross);
        const y = dir === 0 ? roadY + roadH * 0.72 : roadY + roadH * 0.28;
        const w = kind === 0 ? 7 : kind === 1 ? 12 : 21;
        const h = kind === 0 ? 4.5 : kind === 1 ? 6.5 : 8.5;

        const isHardBrake = accel < -3.0;
        const isMildBrake = accel < -1.0 && !isHardBrake;

        // Glowing brake halo for abrupt braking
        if (isHardBrake) {
          ctx.fillStyle = 'rgba(255, 75, 59, 0.36)';
          ctx.beginPath();
          ctx.arc(x - w * 0.35, y, 10, 0, Math.PI * 2);
          ctx.fill();
        }

        // Vehicle body
        ctx.fillStyle = kind === 0 ? '#56c4e8' : kind === 1 ? '#f1f5f3' : '#e6a947';
        ctx.fillRect(x - w / 2, y - h / 2, w, h);

        // Non-compliant indicator
        if (!complies && tr.key !== 'baseline') {
          ctx.strokeStyle = '#ffdf7e';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.strokeRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
          ctx.setLineDash([]);
        }

        // Rear brake lights
        if (isHardBrake || isMildBrake) {
          ctx.fillStyle = isHardBrake ? '#ff2d20' : '#ff9f43';
          ctx.fillRect(x - w / 2 - 2, y - h / 2, 2.5, h);
        }
      }

      void minWorld;
    });

    // Crossing label
    ctx.fillStyle = '#e5efe9';
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CROSSING', xCross, cssH - 12);

    // Distance ruler labels
    ctx.fillStyle = '#97b0a5';
    ctx.font = '600 10px ui-monospace, monospace';
    const rulerTicks = cssW < 520 ? [400, 300, 200, 100] : [400, 300, 200, 100, -50];
    rulerTicks.forEach((d) => {
      if (d <= worldStart && d >= worldEnd) {
        const lbl = d < 0 ? `+${Math.abs(d)}m` : `${d}m`;
        ctx.fillText(lbl, toX(d), cssH - 12);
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
        state.animTime += dt * 4.0 * state.speedMult; // 4× real-time feels crisp for rural approaches
        if (state.animTime > state.maxAnimTime) state.animTime = 0;
        drawRoadCanvas(state.animTime);
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  /* ================= SVG CHARTS ================= */

  function buildSpeedProfileSvg(res, width, height) {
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

    let parts = [];
    parts.push(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Speed versus distance to crossing">`);

    // Grid lines
    for (let v = 0; v <= vMax; v += 20) {
      const y = yOf(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(`<text x="${pad.l - 7}" y="${y + 4}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`);
    }
    for (let d = 0; d <= dMax; d += 100) {
      const x = xOf(d);
      parts.push(`<line x1="${x}" y1="${pad.t}" x2="${x}" y2="${H - pad.b}" stroke="#e8efeb" stroke-width="1"/>`);
      parts.push(`<text x="${x}" y="${H - pad.b + 15}" text-anchor="middle" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${d}m</text>`);
    }
    parts.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Distance upstream of village crossing (m)</text>`);
    parts.push(`<text x="12" y="${pad.t + ph / 2}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600" transform="rotate(-90 12 ${pad.t + ph / 2})">Speed (km/h)</text>`);

    // Inner zone shading
    parts.push(`<rect x="${xOf(p.innerZoneM)}" y="${pad.t}" width="${xOf(0) - xOf(p.innerZoneM)}" height="${ph}" fill="#f59e0b" fill-opacity="0.11"/>`);
    // Target speed dashed line
    parts.push(`<line x1="${pad.l}" y1="${yOf(p.targetSpeedKmh)}" x2="${W - pad.r}" y2="${yOf(p.targetSpeedKmh)}" stroke="#8ea39b" stroke-dasharray="4 4" stroke-width="1"/>`);
    parts.push(`<text x="${pad.l + 6}" y="${yOf(p.targetSpeedKmh) - 5}" text-anchor="start" font-size="9" fill="#52685f" font-weight="600">Target ${p.targetSpeedKmh} km/h</text>`);

    // Markers for advisory start, late zone, crossing
    const xAdv = xOf(p.advisoryStartM);
    parts.push(`<line x1="${xAdv}" y1="${pad.t}" x2="${xAdv}" y2="${H - pad.b}" stroke="#0f7a53" stroke-dasharray="5 3" stroke-width="1.6"/>`);
    parts.push(`<text x="${xAdv + 4}" y="${pad.t + 11}" font-size="9" fill="#0f7a53" font-weight="700">Advisory ${p.advisoryStartM}m</text>`);
    const xLate = xOf(p.innerZoneM);
    parts.push(`<line x1="${xLate}" y1="${pad.t}" x2="${xLate}" y2="${H - pad.b}" stroke="#c96a1c" stroke-dasharray="3 3" stroke-width="1.4"/>`);
    parts.push(`<text x="${xLate - 3}" y="${pad.t + 22}" text-anchor="end" font-size="9" fill="#c96a1c" font-weight="700">Late ${p.innerZoneM}m</text>`);
    parts.push(`<line x1="${xOf(0)}" y1="${pad.t}" x2="${xOf(0)}" y2="${H - pad.b}" stroke="#12261f" stroke-width="1.5"/>`);
    parts.push(`<text x="${xOf(0)}" y="${pad.t - 5}" text-anchor="middle" font-size="9" fill="#12261f" font-weight="700">Crossing</text>`);

    // Min–max ribbons + mean curves
    TREATMENTS.forEach((tr) => {
      const pts = (res.profiles[tr.key] || []).filter((q) => q.meanSpeedKmh !== null);
      if (!pts.length) return;
      const upper = pts.map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.maxSpeedKmh).toFixed(1)}`).join(' ');
      const lower = pts.slice().reverse().map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.minSpeedKmh).toFixed(1)}`).join(' ');
      parts.push(`<polygon points="${upper} ${lower}" fill="${tr.color}" fill-opacity="0.14"/>`);
      const line = pts.map((q) => `${xOf(q.distanceToCrossingM).toFixed(1)},${yOf(q.meanSpeedKmh).toFixed(1)}`).join(' ');
      parts.push(`<polyline fill="none" stroke="${tr.color}" stroke-width="2.5" stroke-linejoin="round" points="${line}"/>`);
    });

    // Legend
    let lx = pad.l + 8;
    const ly = H - pad.b - 10;
    TREATMENTS.forEach((tr) => {
      parts.push(`<rect x="${lx}" y="${ly - 7}" width="12" height="3.5" rx="1" fill="${tr.color}"/>`);
      parts.push(`<text x="${lx + 16}" y="${ly - 2}" font-size="9.5" fill="#12261f" font-weight="600">${tr.short}</text>`);
      lx += tr.short.length * 6.2 + 30;
    });

    parts.push('</svg>');
    return parts.join('');
  }

  function renderSpeedProfileChart(res) {
    el('speedProfileChart').innerHTML = buildSpeedProfileSvg(res, 640, 260);
  }

  function renderBrakeLocationChart(res) {
    const W = 480;
    const H = 260;
    const pad = { l: 42, r: 14, t: 18, b: 36 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;
    const lateBins = (res.brakeProfiles.late_slowdown || []).filter((b) => b.distanceToCrossingM >= 0);
    const earlyBins = (res.brakeProfiles.gradual_slowdown || []).filter((b) => b.distanceToCrossingM >= 0);
    const maxVal = Math.max(
      4,
      ...lateBins.map((b) => b.countPerSeed),
      ...earlyBins.map((b) => b.countPerSeed)
    );
    const yMax = Math.ceil(maxVal / 2) * 2;
    const binCount = Math.max(1, lateBins.length);
    const bw = pw / binCount;
    const yOf = (v) => pad.t + (1 - v / yMax) * ph;

    let parts = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Abrupt braking location histogram">`];
    for (let v = 0; v <= yMax; v += Math.max(1, Math.round(yMax / 4))) {
      const y = yOf(v);
      parts.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      parts.push(`<text x="${pad.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`);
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
        parts.push(`<text x="${x + bw / 2}" y="${H - pad.b + 15}" text-anchor="middle" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${lateBins[i].distanceToCrossingM}m</text>`);
      }
    }
    parts.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Distance upstream of crossing (m)</text>`);
    parts.push(`<text x="12" y="${pad.t + ph / 2}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600" transform="rotate(-90 12 ${pad.t + ph / 2})">Vehicles / seed</text>`);

    // Legend
    parts.push(`<rect x="${pad.l + 8}" y="${pad.t + 4}" width="10" height="8" fill="#c96a1c" rx="1"/>`);
    parts.push(`<text x="${pad.l + 22}" y="${pad.t + 12}" font-size="9.5" fill="#12261f" font-weight="600">Late zone</text>`);
    parts.push(`<rect x="${pad.l + 82}" y="${pad.t + 4}" width="10" height="8" fill="#0f7a53" rx="1"/>`);
    parts.push(`<text x="${pad.l + 96}" y="${pad.t + 12}" font-size="9.5" fill="#12261f" font-weight="600">Early advisory</text>`);
    parts.push('</svg>');
    el('brakeLocationChart').innerHTML = parts.join('');
  }

  function renderSeedSpreadChart(res) {
    const panels = [
      { key: 'crossing_speed_mean_kmh', title: 'Mean Crossing Speed (km/h)' },
      { key: 'crossing_speed_p85_kmh', title: 'p85 Crossing Speed (km/h)' },
      { key: 'hard_braking_vehicles', title: 'Abrupt-Braking Vehicles / Run' },
    ];
    const W = 320;
    const H = 195;

    const cards = panels.map((panel) => {
      const pad = { l: 38, r: W - 14, t: 30, b: H - 30 };
      const allVals = [];
      TREATMENTS.forEach((tr) => {
        res.runs[tr.key].forEach((r) => allVals.push(r[panel.key]));
      });
      const vMin = panel.key === 'hard_braking_vehicles' ? 0 : Math.max(0, Math.floor((Math.min(...allVals) - 5) / 10) * 10);
      const vMax = Math.max(vMin + 10, Math.ceil((Math.max(...allVals) + 5) / 10) * 10);
      const yOf = (v) => pad.t + (1 - (v - vMin) / (vMax - vMin)) * (pad.b - pad.t);

      const parts = [`<div class="svg-holder"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${panel.title}">`];
      parts.push(`<text x="${(pad.l + pad.r) / 2}" y="16" text-anchor="middle" font-size="11.5" font-weight="700" fill="#12261f">${panel.title}</text>`);
      for (let i = 0; i <= 4; i++) {
        const val = vMin + ((vMax - vMin) * i) / 4;
        const y = yOf(val);
        parts.push(`<line x1="${pad.l}" y1="${y}" x2="${pad.r}" y2="${y}" stroke="#e4ece7" stroke-width="1"/>`);
        parts.push(`<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${Math.round(val)}</text>`);
      }

      TREATMENTS.forEach((tr, ti) => {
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
        parts.push(`<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">${tr.short}</text>`);
      });

      parts.push('</svg></div>');
      return parts.join('');
    });

    el('seedSpreadChart').innerHTML = cards.join('');
  }

  function renderPerSeedTable(res) {
    const rows = [];
    for (let i = 0; i < res.seeds; i++) {
      TREATMENTS.forEach((tr) => {
        const r = res.runs[tr.key][i];
        rows.push(`<tr>
          <td>#${r.seed}</td>
          <td>${tr.label}</td>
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

  /* ================= CANDIDATE DISTANCE SWEEP ================= */

  function parseCandidates() {
    const raw = el('candidateInput').value;
    const nums = raw
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    return nums.length ? nums : [60, 100, 140, 160, 200, 260, 320];
  }

  function runCandidateSweep() {
    const p = readParamsFromUI();
    const candidates = parseCandidates();
    if (!candidates.includes(p.advisoryStartM)) {
      candidates.push(p.advisoryStartM);
    }
    const rows = sim.sweepCandidateDistances(p, candidates, Math.min(p.seeds, 8));
    state.sweepResults = rows;
    renderSweepCharts(rows, p);
    renderSweepTable(rows, p);
    renderDecision();
  }

  function renderDecision() {
    if (!state.currentResult) return;
    const p = state.currentResult.params;
    const d = window.VillageDecision.assess(p, state.sweepResults, window.VillageSiteDecisionContext);
    const box = el('decisionPanel');
    const candidate = d.candidate;
    const label = d.status === 'engineer_review' ? 'Candidate for engineer review'
      : d.status === 'screening_only' ? 'Site recommendation withheld' : 'No candidate passes screening';
    const reasons = d.reasons.map(x => `<li>${escapeHtml(x)}</li>`).join('');
    box.className = `decision-panel ${d.status}`;
    box.innerHTML = `<div class="decision-top"><div><span class="decision-eyebrow">Decision support · browser model</span><h3>${label}</h3></div><span class="decision-status">${d.status === 'engineer_review' ? 'Review required' : 'Not site approved'}</span></div>
      ${candidate ? `<div class="decision-main"><strong>${candidate.advisoryStartM} m</strong><div><b>Shortest tested distance meeting the prototype screening rule</b><p>p85 ${fmt(candidate.crossing_speed_p85_kmh, 1)} km/h · abrupt braking ${fmt(candidate.hard_braking_vehicles, 1)} vehicles/run · required decel ${fmt(candidate.requiredDecelMps2, 2)} m/s²</p></div><button type="button" class="btn btn-sm" id="useDecisionCandidate">Use in lab</button></div>` : '<p>No tested candidate satisfies the screening rule under these inputs.</p>'}
      <p class="decision-rules">Rule: p85 ≤ target + ${d.rules.maxP85AboveTargetKmh} km/h · abrupt braking ≤ ${d.rules.maxAbruptBrakeVehiclesPerRun} vehicles/run · required decel ≤ ${d.rules.maxRequiredDecelMps2} m/s². These are prototype screening thresholds, not a road standard.</p>
      ${reasons ? `<ul class="decision-reasons">${reasons}</ul>` : '<p class="decision-reasons">Measured baseline gate passed. An engineer must still review geometry, visibility, counts and pedestrian movements.</p>'}
      <p class="tiny-note">${escapeHtml(d.caveat)}</p>`;
    const use = el('useDecisionCandidate');
    if (use) use.addEventListener('click', () => {
      el('advisoryStart').value = String(candidate.advisoryStartM);
      syncControlLabels(); runAll(false);
      el('workbench').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    window.VillageDecisionReportHtml = `<h2>Prototype Candidate Screening (Not Design Approval)</h2>
      <p>${escapeHtml(label)}. ${candidate ? `Shortest passing tested distance: ${candidate.advisoryStartM} m; p85 ${fmt(candidate.crossing_speed_p85_kmh, 1)} km/h; abrupt braking ${fmt(candidate.hard_braking_vehicles, 1)} vehicles/run; required decel ${fmt(candidate.requiredDecelMps2, 2)} m/s².` : 'No tested candidate passes.'}</p>
      <p class="note">Rule: p85 ≤ target + ${d.rules.maxP85AboveTargetKmh} km/h, abrupt braking ≤ ${d.rules.maxAbruptBrakeVehiclesPerRun} vehicles/run, required decel ≤ ${d.rules.maxRequiredDecelMps2} m/s². ${d.reasons.join(' ')} ${escapeHtml(d.caveat)}</p>`;
  }

  function renderSweepCharts(rows, p) {
    if (!rows.length) return;
    const W = 520;
    const H = 225;
    const pad = { l: 44, r: 18, t: 20, b: 36 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;
    const xMin = Math.min(...rows.map((r) => r.advisoryStartM)) - 10;
    const xMax = Math.max(...rows.map((r) => r.advisoryStartM)) + 10;
    const xOf = (d) => pad.l + ((d - xMin) / Math.max(1, xMax - xMin)) * pw;

    // 1. Abrupt braking chart
    const bMax = Math.max(10, Math.ceil((Math.max(...rows.map((r) => r.hard_braking_vehicles + r.hard_braking_sd)) + 2) / 5) * 5);
    const yB = (v) => pad.t + (1 - v / bMax) * ph;
    let s1 = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Abrupt braking versus candidate advisory distance">`];
    for (let v = 0; v <= bMax; v += Math.max(5, Math.round(bMax / 4))) {
      const y = yB(v);
      s1.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      s1.push(`<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`);
    }
    const lineB = rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yB(r.hard_braking_vehicles).toFixed(1)}`).join(' ');
    s1.push(`<polyline fill="none" stroke="#c2362a" stroke-width="2.5" points="${lineB}"/>`);
    const lineM = rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yB(r.hard_braking_motorcycles).toFixed(1)}`).join(' ');
    s1.push(`<polyline fill="none" stroke="#c96a1c" stroke-width="2" stroke-dasharray="5 3" points="${lineM}"/>`);
    rows.forEach((r) => {
      const x = xOf(r.advisoryStartM);
      const isCur = r.advisoryStartM === p.advisoryStartM;
      s1.push(`<circle cx="${x}" cy="${yB(r.hard_braking_vehicles)}" r="${isCur ? 6 : 4}" fill="${isCur ? '#0f7a53' : '#c2362a'}" stroke="#fff" stroke-width="1.5"/>`);
      s1.push(`<text x="${x}" y="${H - pad.b + 14}" text-anchor="middle" font-size="9.5" fill="${isCur ? '#0f7a53' : '#52685f'}" font-weight="${isCur ? '800' : '500'}" font-family="ui-monospace,monospace">${r.advisoryStartM}m</text>`);
    });
    s1.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Advisory start distance upstream of crossing (m)</text>`);
    s1.push(`<rect x="${W - 180}" y="${pad.t + 2}" width="10" height="3" fill="#c2362a"/><text x="${W - 166}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">All vehicles</text>`);
    s1.push(`<rect x="${W - 102}" y="${pad.t + 2}" width="10" height="3" fill="#c96a1c"/><text x="${W - 88}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">Motorcycles</text>`);
    s1.push('</svg>');
    el('sweepChart').innerHTML = s1.join('');

    // 2. Speed vs start distance chart
    const spMax = Math.max(60, Math.ceil((Math.max(...rows.map((r) => r.crossing_speed_p85_kmh)) + 10) / 10) * 10);
    const yS = (v) => pad.t + (1 - v / spMax) * ph;
    let s2 = [`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Crossing speed versus candidate advisory distance">`];
    for (let v = 0; v <= spMax; v += 20) {
      const y = yS(v);
      s2.push(`<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e0e8e3" stroke-width="1"/>`);
      s2.push(`<text x="${pad.l - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#52685f" font-family="ui-monospace,monospace">${v}</text>`);
    }
    s2.push(`<line x1="${pad.l}" y1="${yS(p.targetSpeedKmh)}" x2="${W - pad.r}" y2="${yS(p.targetSpeedKmh)}" stroke="#8ea39b" stroke-dasharray="4 4"/>`);
    const lineMean = rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yS(r.crossing_speed_mean_kmh).toFixed(1)}`).join(' ');
    const lineP85 = rows.map((r) => `${xOf(r.advisoryStartM).toFixed(1)},${yS(r.crossing_speed_p85_kmh).toFixed(1)}`).join(' ');
    s2.push(`<polyline fill="none" stroke="#274060" stroke-width="2" stroke-dasharray="5 3" points="${lineP85}"/>`);
    s2.push(`<polyline fill="none" stroke="#0f7a53" stroke-width="2.5" points="${lineMean}"/>`);
    rows.forEach((r) => {
      const x = xOf(r.advisoryStartM);
      const isCur = r.advisoryStartM === p.advisoryStartM;
      s2.push(`<circle cx="${x}" cy="${yS(r.crossing_speed_mean_kmh)}" r="${isCur ? 6 : 3.8}" fill="#0f7a53" stroke="#fff" stroke-width="1.2"/>`);
      s2.push(`<circle cx="${x}" cy="${yS(r.crossing_speed_p85_kmh)}" r="3.4" fill="#274060"/>`);
      s2.push(`<text x="${x}" y="${H - pad.b + 14}" text-anchor="middle" font-size="9.5" fill="${isCur ? '#0f7a53' : '#52685f'}" font-weight="${isCur ? '800' : '500'}" font-family="ui-monospace,monospace">${r.advisoryStartM}m</text>`);
    });
    s2.push(`<text x="${pad.l + pw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#52685f" font-weight="600">Advisory start distance upstream of crossing (m)</text>`);
    s2.push(`<rect x="${W - 180}" y="${pad.t + 2}" width="10" height="3" fill="#0f7a53"/><text x="${W - 166}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">Mean km/h</text>`);
    s2.push(`<rect x="${W - 96}" y="${pad.t + 2}" width="10" height="3" fill="#274060"/><text x="${W - 82}" y="${pad.t + 7}" font-size="9.5" fill="#12261f">p85 km/h</text>`);
    s2.push('</svg>');
    el('sweepSpeedChart').innerHTML = s2.join('');
  }

  function renderSweepTable(rows, p) {
    const body = rows
      .map((r) => {
        const isCur = r.advisoryStartM === p.advisoryStartM;
        const badgeCls = r.requiredDecelMps2 > 3.0 ? 'danger' : r.requiredDecelMps2 > 1.8 ? 'warn' : 'ok';
        return `<tr class="${isCur ? 'active-row' : ''}">
          <td><strong>${r.advisoryStartM} m</strong>${isCur ? ' <span class="engine-pill browser" style="padding:1px 6px;font-size:9px">Current</span>' : ''}</td>
          <td class="num-col">${r.effectiveRampM} m</td>
          <td class="num-col"><span class="decel-badge ${badgeCls}">${fmt(r.requiredDecelMps2, 2)} m/s²</span></td>
          <td class="num-col">${fmt(r.crossing_speed_mean_kmh, 1)} km/h</td>
          <td class="num-col">${fmt(r.crossing_speed_p85_kmh, 1)} km/h</td>
          <td class="num-col">${fmt(r.hard_braking_vehicles, 1)} ±${fmt(r.hard_braking_sd, 1)}</td>
          <td class="num-col">${fmt(r.hard_braking_motorcycles, 1)}</td>
          <td><button type="button" class="btn btn-sm use-cand-btn" data-dist="${r.advisoryStartM}">Use ${r.advisoryStartM} m</button></td>
        </tr>`;
      })
      .join('');
    el('sweepTableWrap').innerHTML = `<table>
      <thead><tr>
        <th>Start Distance</th><th class="num-col">Ramp</th><th class="num-col">Req. Decel</th>
        <th class="num-col">Mean Speed</th><th class="num-col">p85 Speed</th>
        <th class="num-col">Abrupt Braking</th><th class="num-col">Moto Braking</th><th>Apply</th>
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
    fetch('results.json')
      .then((r) => {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' loading results.json');
        return r.json();
      })
      .then((data) => {
        state.sumoData = data;
        const hasSweep = data.compliance_sensitivity && Object.keys(data.compliance_sensitivity).length > 0;
        if (hasSweep) {
          state.sumoCompKey = data.compliance_sensitivity['1.0'] ? '1.0' : Object.keys(data.compliance_sensitivity)[0];
        }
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
    let activeLabel = `${data.seeds} seeded runs · 100% advisory compliance`;

    if (sweep && sweep[state.sumoCompKey]) {
      const isMainFullCompliance =
        state.sumoCompKey === '1.0' && data.runs && data.runs.baseline && data.runs.baseline.length > (sweep[state.sumoCompKey].seeds || 0);
      if (isMainFullCompliance) {
        activeSummary = data.summary;
        activeRuns = data.runs;
        activeLabel = `${data.seeds} seeded runs · 100% advisory compliance`;
      } else {
        activeSummary = sweep[state.sumoCompKey].summary;
        activeRuns = sweep[state.sumoCompKey].runs;
        activeLabel = `${sweep[state.sumoCompKey].seeds || data.seeds} seeded runs · ${Math.round(Number(state.sumoCompKey) * 100)}% compliance`;
      }
      const tabsHtml = Object.keys(sweep)
        .sort((a, b) => Number(a) - Number(b))
        .map(
          (k) => `<button type="button" class="comp-tab ${k === state.sumoCompKey ? 'active' : ''}" data-comp="${k}">${Math.round(Number(k) * 100)}% compliance</button>`
        )
        .join('');
      el('sumoCompTabs').innerHTML = tabsHtml;
      el('sumoCompTabs').querySelectorAll('.comp-tab').forEach((b) => {
        b.addEventListener('click', () => {
          state.sumoCompKey = b.dataset.comp;
          renderSumoSection();
        });
      });
    } else {
      el('sumoCompTabs').innerHTML = `<span class="comp-tab active">100% compliance</span>`;
    }

    el('sumoMetaTitle').textContent = `Eclipse SUMO ${meta.sumo_version || '1.29.0'} · ${activeLabel}`;
    el('sumoMetaSub').textContent = meta.parameters
      ? `Approach ${meta.parameters.approach_speed_kmh} km/h → Target ${meta.parameters.target_speed_kmh} km/h · Late ${meta.parameters.inner_zone_m} m · Advisory ${meta.parameters.advisory_start_m} m · Mix ${Math.round(meta.parameters.motorcycle_share * 100)}% 2W / ${Math.round(meta.parameters.car_share * 100)}% car / ${Math.round(meta.parameters.truck_share * 100)}% truck`
      : '80 km/h → 30 km/h · Late 45 m · Upstream advisory · 42% motorcycles / 45% cars / 13% trucks';

    const cardsHtml = TREATMENTS.map((tr) => {
      const s = activeSummary[tr.key];
      const rows = activeRuns[tr.key] || [];
      const crossVals = rows.map((r) => r.crossing_speed_mean_kmh).filter(Number.isFinite);
      const brakeVals = rows.map((r) => r.hard_braking_vehicles).filter(Number.isFinite);
      const crossSd = sim.stdDev(crossVals);
      const brakeSd = sim.stdDev(brakeVals);
      const ttcVal = s.ttc_under_2s_vehicles !== undefined ? s.ttc_under_2s_vehicles : s.short_headway_vehicles;
      const hwVal = s.short_headway_under_2s_vehicles;
      return `
        <div class="t-card ${tr.cls}">
          <div class="t-card-head">
            <span class="t-name">${tr.label}</span>
            <span class="t-tag" style="color:var(--sumo)">SUMO</span>
          </div>
          <div class="t-hero">
            <strong>${fmt(s.crossing_speed_mean_kmh, 2)}</strong>
            <span>km/h crossing</span>
          </div>
          <div class="t-sub">Mean ±${fmt(crossSd, 2)} km/h · ${rows.length} seeds</div>
          <div class="t-grid">
            <div class="t-stat">
              <label>p85 Crossing</label>
              <b>${fmt(s.crossing_speed_p85_kmh, 2)} <small>km/h</small></b>
            </div>
            <div class="t-stat">
              <label>Abrupt Braking</label>
              <b class="${s.hard_braking_vehicles >= 15 ? 'bad' : s.hard_braking_vehicles <= 3 ? 'good' : ''}">${fmt(s.hard_braking_vehicles, 1)} <small>±${fmt(brakeSd, 1)}</small></b>
            </div>
            <div class="t-stat">
              <label>Moto Braking</label>
              <b>${fmt(s.hard_braking_motorcycles, 1)} <small>veh/run</small></b>
            </div>
            <div class="t-stat">
              <label>${hwVal !== undefined ? 'TTC<2s / HW<2s' : 'TTC < 2 s'}</label>
              <b>${fmt(ttcVal, 1)}${hwVal !== undefined ? ` <small>/ ${fmt(hwVal, 1)}</small>` : ''}</b>
            </div>
          </div>
        </div>
      `;
    }).join('');
    el('sumoCards').innerHTML = cardsHtml;

    const pRows = [];
    const maxLen = activeRuns.baseline ? activeRuns.baseline.length : 0;
    for (let i = 0; i < maxLen; i++) {
      TREATMENTS.forEach((tr) => {
        const r = activeRuns[tr.key][i];
        if (!r) return;
        const ttcVal = r.ttc_under_2s_vehicles !== undefined ? r.ttc_under_2s_vehicles : r.short_headway_vehicles;
        const hwVal = r.short_headway_under_2s_vehicles !== undefined ? ` / ${r.short_headway_under_2s_vehicles}` : '';
        pRows.push(`<tr>
          <td>#${r.seed}</td>
          <td>${tr.label}</td>
          <td class="num-col">${r.vehicles_measured}</td>
          <td class="num-col">${fmt(r.upstream_speed_mean_kmh, 2)}</td>
          <td class="num-col">${fmt(r.crossing_speed_mean_kmh, 2)}</td>
          <td class="num-col">${fmt(r.crossing_speed_p85_kmh, 2)}</td>
          <td class="num-col">${r.hard_braking_vehicles}</td>
          <td class="num-col">${r.hard_braking_motorcycles}</td>
          <td class="num-col">${ttcVal}${hwVal}</td>
        </tr>`);
      });
    }
    el('sumoPerSeedWrap').innerHTML = `<table>
      <thead><tr>
        <th>Seed</th><th>Treatment</th><th class="num-col">Measured</th>
        <th class="num-col">Upstream (km/h)</th><th class="num-col">Crossing (km/h)</th>
        <th class="num-col">p85 (km/h)</th><th class="num-col">Abrupt Brake</th>
        <th class="num-col">Moto Brake</th><th class="num-col">TTC&lt;2s / HW&lt;2s</th>
      </tr></thead><tbody>${pRows.join('')}</tbody></table>`;
  }

  /* ================= EXPORTS (PRINTABLE REPORT / CSV / JSON) ================= */

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson() {
    if (!state.currentResult) return;
    const payload = {
      exported_at: new Date().toISOString(),
      model_warning: 'Browser Exploratory Model (IDM-like JS). NOT Eclipse SUMO output.',
      params: state.currentResult.params,
      kinematics: state.currentResult.kinematics,
      summary: state.currentResult.summary,
      stats: state.currentResult.stats,
      candidate_sweep: state.sweepResults,
      runs: state.currentResult.runs,
      verified_sumo_benchmark_ref: state.sumoData ? state.sumoData.summary : null,
    };
    downloadFile('village-speed-lab-report.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportCsv() {
    if (!state.currentResult) return;
    const res = state.currentResult;
    const header = [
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
    ];
    const lines = [header.join(',')];
    TREATMENTS.forEach((tr) => {
      res.runs[tr.key].forEach((r) => {
        lines.push([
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
        ].join(','));
      });
    });
    downloadFile('village-speed-lab-runs.csv', lines.join('\n'), 'text/csv;charset=utf-8');
  }

  function exportPrintableReport() {
    if (!state.currentResult) return;
    const res = state.currentResult;
    const p = res.params;
    const speedSvg = buildSpeedProfileSvg(res, 680, 235);
    const sumo = state.sumoData;

    const checkedIds = Array.from(document.querySelectorAll('#fieldChecklist input[type="checkbox"]')).map((cb) => ({
      checked: cb.checked,
      text: cb.nextElementSibling ? cb.nextElementSibling.textContent : '',
    }));

    const trRows = TREATMENTS.map((tr) => {
      const s = res.summary[tr.key];
      const st = res.stats[tr.key];
      return `<tr>
        <td><strong>${escapeHtml(tr.label)}</strong></td>
        <td class="num">${fmt(s.upstream_speed_mean_kmh, 1)}</td>
        <td class="num">${fmt(s.crossing_speed_mean_kmh, 1)} ±${fmt(st.crossing_speed_mean_kmh.sd, 1)}</td>
        <td class="num">${fmt(s.crossing_speed_p85_kmh, 1)}</td>
        <td class="num">${fmt(s.hard_braking_vehicles, 1)} ±${fmt(st.hard_braking_vehicles.sd, 1)} (${fmt(s.hard_braking_pct, 0)}%)</td>
        <td class="num">${fmt(s.hard_braking_motorcycles, 1)}</td>
        <td class="num">${fmt(s.ttc_under_2s_vehicles, 1)} / ${fmt(s.short_headway_under_2s_vehicles, 1)}</td>
      </tr>`;
    }).join('');

    const sweepRows = state.sweepResults
      .map(
        (r) => `<tr${r.advisoryStartM === p.advisoryStartM ? ' class="hi"' : ''}>
          <td>${r.advisoryStartM} m</td>
          <td class="num">${r.effectiveRampM} m</td>
          <td class="num">${fmt(r.requiredDecelMps2, 2)} m/s²</td>
          <td class="num">${fmt(r.crossing_speed_mean_kmh, 1)} km/h</td>
          <td class="num">${fmt(r.crossing_speed_p85_kmh, 1)} km/h</td>
          <td class="num">${fmt(r.hard_braking_vehicles, 1)} ±${fmt(r.hard_braking_sd, 1)}</td>
          <td class="num">${fmt(r.hard_braking_motorcycles, 1)}</td>
        </tr>`
      )
      .join('');

    const sumoBlock = sumo
      ? `<h2>4. Separate Reference: Verified Eclipse SUMO Benchmark</h2>
         <p class="note">Source: checked-in <code>docs/results.json</code> from <code>village_lab.py</code> (Eclipse SUMO ${(sumo.metadata && sumo.metadata.sumo_version) || '1.29.0'}, ${sumo.seeds} seeds, 100% advisory compliance). Do not mix with browser model outputs above.</p>
         <table><thead><tr><th>Treatment</th><th class="num">Crossing Mean</th><th class="num">p85</th><th class="num">Abrupt Braking</th><th class="num">Moto Braking</th></tr></thead><tbody>
         ${TREATMENTS.map((tr) => {
           const s = sumo.summary[tr.key];
           return `<tr><td>${tr.label}</td><td class="num">${fmt(s.crossing_speed_mean_kmh, 2)} km/h</td><td class="num">${fmt(s.crossing_speed_p85_kmh, 2)} km/h</td><td class="num">${fmt(s.hard_braking_vehicles, 1)}</td><td class="num">${fmt(s.hard_braking_motorcycles, 1)}</td></tr>`;
         }).join('')}
         </tbody></table>`
      : '';

    const docHtml = `<!doctype html>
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
<div class="note">Generated: ${escapeHtml(new Date().toLocaleString())} · Road Safety Innovation Challenge 2027 · Theme 1: Safer Speeds on Rural Roads &amp; Highways</div>
<div class="banner"><strong>MODEL LABEL: Browser Exploratory Model (IDM-like JavaScript)</strong> — This report evaluates a synthetic two-way rural corridor for screening purposes. It is <strong>NOT</strong> Eclipse SUMO output, <strong>NOT</strong> a crash-reduction estimate, and <strong>NOT</strong> an automatic "safe to deploy" verdict.</div>

<h2>1. Scenario Inputs &amp; Kinematics</h2>
<div class="kv">
  <div><label>Approach speed</label><b>${p.approachSpeedKmh} km/h</b></div>
  <div><label>Target crossing</label><b>${p.targetSpeedKmh} km/h</b></div>
  <div><label>Late / inner zone</label><b>${p.innerZoneM} m</b></div>
  <div><label>Advisory start</label><b>${p.advisoryStartM} m</b></div>
  <div><label>Traffic volume</label><b>${p.trafficVolumeVph} veh/h</b></div>
  <div><label>Mix (2W / car / trk)</label><b>${Math.round(p.motorcycleShare * 100)}/${Math.round(p.carShare * 100)}/${Math.round(p.truckShare * 100)}%</b></div>
  <div><label>Driver speed spread</label><b>${p.speedVariationFactor.toFixed(2)}×</b></div>
  <div><label>Compliance rate</label><b>${Math.round(p.complianceRate * 100)}%</b></div>
  <div><label>Req. uniform decel</label><b>${fmt(res.kinematics.requiredDecelMps2, 2)} m/s²</b></div>
</div>
<p class="note">Seeds evaluated: ${res.seeds} independent arrival schedules (identical vehicle demand fed to all 3 treatments per seed). Abrupt-braking proxy threshold: deceleration &lt; −3.0 m/s². Effective ramp length to holding zone: ${res.kinematics.effectiveRampM} m (late zone uniform decel: ${res.kinematics.lateRequiredDecelMps2} m/s²).</p>

<h2>2. Three-Treatment Comparison (Browser Exploratory Model)</h2>
<table><thead><tr><th>Treatment</th><th class="num">Upstream</th><th class="num">Crossing Mean ± SD</th><th class="num">p85</th><th class="num">Abrupt Brake (&lt;−3 m/s²)</th><th class="num">Moto Brake</th><th class="num">TTC&lt;2s / HW&lt;2s</th></tr></thead><tbody>${trRows}</tbody></table>
<div style="margin:10px 0">${speedSvg}</div>

<h2>3. Candidate Advisory Start Distance Trade-Offs</h2>
<table><thead><tr><th>Start Distance</th><th class="num">Ramp</th><th class="num">Req. Decel</th><th class="num">Mean Speed</th><th class="num">p85 Speed</th><th class="num">Abrupt Brake</th><th class="num">Moto Brake</th></tr></thead><tbody>${sweepRows}</tbody></table>

${sumoBlock}
${window.VillageSiteDataReportHtml || ''}
${window.VillageChennaiReportHtml || ''}
${window.VillageDecisionReportHtml || ''}

<h2>5. Published Indian Field Context (Not Model Validation)</h2>
<p class="note">A PMGSY-hosted rural-road study reports before-and-after spot speeds at seven named Gujarat sites after signage and road-furniture improvements. Mean speeds fell at six sites, but Palsana Baleshwar rose from 24.2 to 30.8 km/h (p85: 30.6 to 36.8 km/h). Source: https://www.pmgsy.nic.in/sites/default/files/GJJEffectivenessRoadSigns_Marking2605.pdf#page=27 . These are different roads and treatments; the aggregate table does not provide the vehicle-level or placement data required to calibrate this model.</p>

<h2>6. Key Trade-Offs, Assumptions &amp; Model Failure Modes</h2>
<div class="warn"><strong>Do not claim lives saved, injury reduction, or real-world effectiveness.</strong> Proxies reflect synthetic dry-road assumptions only.</div>
<ul>
  <li><strong>Low compliance:</strong> Non-compliant fast vehicles keep p85 crossing speeds elevated even with long upstream advisories.</li>
  <li><strong>Night, rain &amp; visibility:</strong> Dry-road friction (3.5–4.5 m/s² max decel) and clear daytime visibility are assumed.</li>
  <li><strong>Geometry &amp; roadside friction:</strong> Straight, flat, two-way single-lane road; no grades, curves, crests, sightline obstructions, overtaking, or wrong-way riding.</li>
  <li><strong>Uncalibrated demand:</strong> Assumed vehicle mix and arrival rate; no buses, 3-wheelers, tractors, livestock, or pedestrian crossing demand.</li>
</ul>

<h2>7. Field-Validation Checklist (Required Before Any Site Trial)</h2>
<ul class="chk">${checkedIds.map((c) => `<li>${c.checked ? '☑' : '☐'} ${escapeHtml(c.text)}</li>`).join('')}</ul>
<p class="note" style="margin-top:16px">Credits: Village Speed Lab original application code; Eclipse SUMO (EPL-2.0), TraCI, sumolib; IDM car-following concept (Treiber et al., 2000). Source: https://github.com/Niswan028/repo-1850</p>
</body></html>`;

    const win = window.open('', '_blank', 'width=940,height=780');
    if (win) {
      win.document.open();
      win.document.write(docHtml);
      win.document.close();
    } else {
      // Fallback if pop-ups are blocked: download standalone printable HTML
      downloadFile('village-speed-lab-report.html', docHtml, 'text/html;charset=utf-8');
    }
  }

  /* ================= INIT & EVENTS ================= */

  function bindEvents() {
    window.addEventListener('village-site-check-updated', renderDecision);
    const sliderIds = [
      'approachSpeed',
      'targetSpeed',
      'innerZone',
      'advisoryStart',
      'trafficVolume',
      'motoShare',
      'speedVariation',
      'complianceRate',
      'seedCount',
    ];
    sliderIds.forEach((id) => {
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
