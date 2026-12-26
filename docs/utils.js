/**
 * Village Speed Lab — Shared Formatting, Escaping, Validation & Download Helpers.
 *
 * Pure utility functions shared by the browser UI modules and Node.js tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VillageUtils = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * Escape untrusted text before inserting into HTML or SVG strings.
   */
  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Format a finite number with fixed decimals, or an em-dash if missing/NaN.
   */
  function fmt(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    return Number(value).toFixed(digits === undefined ? 1 : digits);
  }

  /**
   * Format a signed delta with explicit '+' for non-negative values.
   */
  function signed(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    const d = digits === undefined ? 1 : digits;
    const n = Math.abs(Number(value)) < Math.pow(10, -(d + 1)) * 5 ? 0 : Number(value);
    return (n >= 0 ? '+' : '') + n.toFixed(d);
  }

  /**
   * Return a finite numeric conversion or fallback (guards against NaN slipping past ??).
   */
  function finiteOr(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  /**
   * Parse and validate a comma/whitespace-separated list of candidate advisory
   * start distances (meters upstream of crossing).
   *
   * Returns `{ distances, invalidTokens, clampedCount, warnings, error }`.
   */
  function parseCandidateDistances(raw, params) {
    const p = params || {};
    const innerZoneM = finiteOr(p.innerZoneM, 45);
    const approachLenM = finiteOr(p.approachLengthM, 400);
    const minDist = innerZoneM + 15;
    const maxDist = approachLenM - 40;
    const text = String(raw === null || raw === undefined ? '' : raw).trim();

    if (!text) {
      return {
        distances: [],
        invalidTokens: [],
        clampedCount: 0,
        warnings: [],
        error: 'Enter at least one candidate distance in metres (e.g. 60, 100, 160, 200, 260, 320).',
      };
    }

    const tokens = text.split(/[,\s]+/).filter(Boolean);
    const invalidTokens = [];
    const valid = [];
    let clampedCount = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const num = Number(tok);
      if (!Number.isFinite(num) || num <= 0) {
        invalidTokens.push(tok);
        continue;
      }
      const rounded = Math.round(num);
      const clamped = Math.max(minDist, Math.min(maxDist, rounded));
      if (clamped !== rounded) clampedCount++;
      valid.push(clamped);
    }

    const unique = Array.from(new Set(valid)).sort((a, b) => a - b);
    const warnings = [];
    if (invalidTokens.length) {
      warnings.push(`Ignored invalid value${invalidTokens.length > 1 ? 's' : ''}: ${invalidTokens.join(', ')}.`);
    }
    if (clampedCount > 0) {
      warnings.push(
        `${clampedCount} value${clampedCount > 1 ? 's were' : ' was'} clamped to ${minDist}–${maxDist} m.`
      );
    }
    if (!unique.length) {
      return {
        distances: [],
        invalidTokens,
        clampedCount,
        warnings,
        error: `No valid numeric distances found. Use positive numbers between ${minDist} and ${maxDist} m.`,
      };
    }
    if (unique.length > 12) {
      warnings.push('Limited to the first 12 distinct distances to keep browser runs fast.');
      return {
        distances: unique.slice(0, 12),
        invalidTokens,
        clampedCount,
        warnings,
        error: null,
      };
    }
    return { distances: unique, invalidTokens, clampedCount, warnings, error: null };
  }

  /**
   * Trigger a client-side file download with zero server upload.
   */
  function downloadBlob(filename, content, mime) {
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

  return {
    escapeHtml,
    fmt,
    signed,
    finiteOr,
    parseCandidateDistances,
    downloadBlob,
  };
});
