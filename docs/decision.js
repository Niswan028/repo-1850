/* Explicit prototype screening rule; never a road-authority design approval. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VillageDecision = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RULES = { maxRequiredDecelMps2: 2, maxAbruptBrakeVehiclesPerRun: 2,
    maxP85AboveTargetKmh: 5, maxBaselineErrorKmh: 5,
    minTrainingApproach: 100, minHeldApproach: 20, minCrossing: 100 };

  function assess(params, rows, site, baseline) {
    const viable = rows.filter(r => Number.isFinite(r.requiredDecelMps2)
      && r.requiredDecelMps2 <= RULES.maxRequiredDecelMps2
      && r.hard_braking_vehicles <= RULES.maxAbruptBrakeVehiclesPerRun
      && r.crossing_speed_p85_kmh <= params.targetSpeedKmh + RULES.maxP85AboveTargetKmh
      && r.sign_visible !== false
      && (!baseline || (r.pedestrian_conflict_pairs <= baseline.pedestrian_conflict_pairs
        && r.high_speed_pedestrian_pairs <= baseline.high_speed_pedestrian_pairs)))
      .sort((a, b) => (a.scenario_cost_inr ?? a.advisoryStartM) - (b.scenario_cost_inr ?? b.advisoryStartM));
    const candidate = viable[0] || null;
    const reasons = [];
    if (!candidate) reasons.push('No tested distance meets speed, braking, visibility and pedestrian-exposure screening thresholds.');
    if (!site || !site.validation) reasons.push('No local measured site survey has been checked.');
    else {
      const v = site.validation;
      if (!site.siteName || !site.surveyDate || !site.method) reasons.push('Site name, survey date or measurement method is incomplete.');
      if (!site.geometryMeasured || !site.pedestrianCountMeasured || !site.complianceMeasured)
        reasons.push('Measured crossing geometry, pedestrian count and driver compliance are needed for site-specific review.');
      if (site.geometryMeasured && (Math.abs(params.crossingWidthM - site.crossingWidthM) > 0.01
          || Math.abs(params.sightDistanceM - site.sightDistanceM) > 0.01))
        reasons.push('Apply the measured width and sight distance to the lab.');
      if (site.pedestrianCountMeasured && params.pedestrianVolumePph !== site.pedestrianVolumePph)
        reasons.push('Apply the observed pedestrian count to the lab.');
      if (site.complianceMeasured && Math.abs(params.complianceRate - site.complianceRate) > 0.001)
        reasons.push('Apply the observed driver compliance to the lab.');
      if (site.checkedTrafficVolumeVph !== params.trafficVolumeVph) reasons.push('The lab traffic-volume assumption changed after the baseline check. Recheck the site.');
      if (params.approachSpeedKmh !== v.fittedApproachKmh
          || Math.abs(params.speedVariationFactor - v.fittedSpeedVariation) > 0.01
          || Math.abs(params.motorcycleShare - Math.min(0.85, v.motorcycleShare)) > 0.01)
        reasons.push('Apply the fitted approach speed, speed spread and motorcycle share to the lab.');
      if (v.trainCount < RULES.minTrainingApproach || v.observed.approach.n < RULES.minHeldApproach || v.observed.crossing.n < RULES.minCrossing)
        reasons.push('Measured speed sample is too small for this screening gate.');
      if (v.outOfRange || v.spreadAtBoundary) reasons.push('The fitted baseline reached a model boundary.');
      if (Math.abs(v.error.approachMean) > RULES.maxBaselineErrorKmh
          || Math.abs(v.error.approachP85) > RULES.maxBaselineErrorKmh
          || Math.abs(v.error.crossingMean) > RULES.maxBaselineErrorKmh
          || Math.abs(v.error.crossingP85) > RULES.maxBaselineErrorKmh)
        reasons.push('The independent baseline error exceeds 5 km/h.');
    }
    return {
      status: !candidate ? 'withheld' : reasons.length ? 'screening_only' : 'engineer_review',
      candidate,
      reasons,
      rules: RULES,
      caveat: 'Prototype screening thresholds, not IRC approval criteria. Pedestrian encounters are synthetic temporal overlap proxies, not observed conflicts or collision predictions. Cost is an editable scenario allowance, not a quotation.',
    };
  }
  return { RULES, assess };
});
