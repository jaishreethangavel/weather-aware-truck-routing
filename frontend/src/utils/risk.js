// Exact risk color palette & client-side 48-hour forecast recalculation

export const RISK_LEVELS = ['Low', 'Moderate', 'High', 'Severe', 'No Travel'];

export const RISK_SCORES = {
  Low: 1,
  Moderate: 2,
  High: 3,
  Severe: 4,
  'No Travel': 5,
};

export const RISK_CONFIG = {
  Low: {
    color: '#16A34A',
    fill: '#22C55E',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-800',
    badgeBorder: 'border-emerald-200',
    dot: 'bg-emerald-600',
    heatWeight: 0.2,
  },
  Moderate: {
    color: '#CA8A04',
    fill: '#FACC15',
    badgeBg: 'bg-yellow-50',
    badgeText: 'text-yellow-800',
    badgeBorder: 'border-yellow-300',
    dot: 'bg-yellow-500',
    heatWeight: 0.45,
  },
  High: {
    color: '#EA580C',
    fill: '#F97316',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-800',
    badgeBorder: 'border-orange-200',
    dot: 'bg-orange-500',
    heatWeight: 0.7,
  },
  Severe: {
    color: '#DC2626',
    fill: '#EF4444',
    badgeBg: 'bg-red-50',
    badgeText: 'text-red-800',
    badgeBorder: 'border-red-200',
    dot: 'bg-red-600',
    heatWeight: 0.88,
  },
  'No Travel': {
    color: '#7F1D1D',
    fill: '#991B1B',
    badgeBg: 'bg-red-950',
    badgeText: 'text-red-100',
    badgeBorder: 'border-red-900',
    dot: 'bg-red-900',
    heatWeight: 1.0,
  },
  Unknown: {
    color: '#64748B',
    fill: '#94A3B8',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-700',
    badgeBorder: 'border-slate-300',
    dot: 'bg-slate-400',
    heatWeight: 0.1,
  },
};

export const ROUTE_POLYLINE_COLORS = ['#0EA5E9', '#14B8A6', '#8B5CF6'];

export function getRiskStyle(level) {
  return RISK_CONFIG[level] || RISK_CONFIG.Unknown;
}

export function classifyWind(windMph) {
  const w = Math.max(0, Number(windMph));
  if (w < 25) return 'Low';
  if (w < 35) return 'Moderate';
  if (w < 45) return 'High';
  if (w < 55) return 'Severe';
  return 'No Travel';
}

export function classifyRain(rainInHr) {
  const r = Math.max(0, Number(rainInHr));
  if (r < 0.1) return 'Low';
  if (r < 0.25) return 'Moderate';
  if (r < 0.5) return 'High';
  if (r <= 1.0) return 'Severe';
  return 'No Travel';
}

export function classifySnow(snowInHr) {
  const s = Math.max(0, Number(snowInHr));
  if (s < 0.5) return 'Low';
  if (s < 1.0) return 'Moderate';
  if (s < 2.0) return 'High';
  if (s <= 3.0) return 'Severe';
  return 'No Travel';
}

export function maxRisk(...levels) {
  let best = 'Unknown';
  let bestScore = 0;
  for (const lvl of levels) {
    const score = RISK_SCORES[lvl] || 0;
    if (score > bestScore) {
      bestScore = score;
      best = lvl;
    }
  }
  return best;
}

export function evaluateCheckpointRiskClient(windMph, rainInHr, snowInHr, truckLoadLb) {
  if (windMph == null || rainInHr == null || snowInHr == null) {
    return {
      weather_available: false,
      wind_risk: 'Unknown',
      rain_risk: 'Unknown',
      snow_risk: 'Unknown',
      load_adjusted_wind_risk: 'Unknown',
      overall_risk: 'Unknown',
      risk_score: null,
      load_restrictions: [],
    };
  }

  const windRisk = classifyWind(windMph);
  const rainRisk = classifyRain(rainInHr);
  const snowRisk = classifySnow(snowInHr);

  let adjWind = windRisk;
  const loadRestrictions = [];

  if (windMph >= 55) {
    adjWind = 'No Travel';
    loadRestrictions.push('Wind 55 mph or above: No Travel permitted for any truck load.');
  } else if (windMph >= 45 && windMph < 55 && truckLoadLb > 30000) {
    adjWind = maxRisk(adjWind, 'No Travel');
    loadRestrictions.push('Wind 45–54 mph with truck load above 30,000 lb: Escalated to No Travel.');
  } else if (windMph >= 35 && windMph < 45 && truckLoadLb > 40000) {
    adjWind = maxRisk(adjWind, 'Severe');
    loadRestrictions.push('Wind 35–44 mph with truck load above 40,000 lb: Escalated to Severe risk.');
  }

  const overall = maxRisk(adjWind, rainRisk, snowRisk);
  return {
    weather_available: true,
    wind_risk: windRisk,
    rain_risk: rainRisk,
    snow_risk: snowRisk,
    load_adjusted_wind_risk: adjWind,
    overall_risk: overall,
    risk_score: RISK_SCORES[overall],
    load_restrictions: loadRestrictions,
  };
}

function toNearestHourKey(isoString) {
  const dt = new Date(isoString);
  if (dt.getUTCMinutes() >= 30) {
    dt.setUTCHours(dt.getUTCHours() + 1);
  }
  dt.setUTCMinutes(0, 0, 0);
  return dt.toISOString().slice(0, 13) + ':00Z';
}

function formatDurationDelta(deltaSeconds) {
  const absMins = Math.round(Math.abs(Number(deltaSeconds || 0)) / 60);
  if (absMins === 0) return 'same travel time';
  const hours = Math.floor(absMins / 60);
  const mins = absMins % 60;
  const label = hours ? `${hours}h ${mins}m` : `${mins}m`;
  return deltaSeconds > 0 ? `+${label} slower` : `${label} faster`;
}

function compareSafeRoutes(a, b) {
  const aSev = Number((a.severe_risk_miles || 0).toFixed(4));
  const bSev = Number((b.severe_risk_miles || 0).toFixed(4));
  if (aSev !== bSev) return aSev - bSev;

  const aHigh = Number((a.high_risk_miles || 0).toFixed(4));
  const bHigh = Number((b.high_risk_miles || 0).toFixed(4));
  if (aHigh !== bHigh) return aHigh - bHigh;

  const aAvg = Number(((a.average_risk_score ?? 999)).toFixed(4));
  const bAvg = Number(((b.average_risk_score ?? 999)).toFixed(4));
  if (aAvg !== bAvg) return aAvg - bAvg;

  return Number(a.duration_seconds || 0) - Number(b.duration_seconds || 0);
}

function compareUnsafeRoutes(a, b) {
  const aNt = Number((a.no_travel_risk_miles || 0).toFixed(4));
  const bNt = Number((b.no_travel_risk_miles || 0).toFixed(4));
  if (aNt !== bNt) return aNt - bNt;
  return compareSafeRoutes(a, b);
}

function getDecidingFactor(best, other) {
  if (other.has_no_travel && !best.has_no_travel) {
    return `Avoids No Travel exposure (${other.no_travel_checkpoint_count || 0} unsafe checkpoint(s), ${(other.no_travel_risk_miles || 0).toFixed(1)} mi)`;
  }
  const sevDiff = Number(other.severe_risk_miles || 0) - Number(best.severe_risk_miles || 0);
  if (Math.abs(sevDiff) > 1e-4) {
    return `Saves ${sevDiff.toFixed(1)} Severe-risk miles`;
  }
  const highDiff = Number(other.high_risk_miles || 0) - Number(best.high_risk_miles || 0);
  if (Math.abs(highDiff) > 1e-4) {
    return `Saves ${highDiff.toFixed(1)} High-risk miles`;
  }
  const bAvg = best.average_risk_score;
  const oAvg = other.average_risk_score;
  if (bAvg != null && oAvg != null && Math.abs(oAvg - bAvg) > 1e-4) {
    return `Lower distance-weighted risk (${bAvg.toFixed(2)} vs ${oAvg.toFixed(2)})`;
  }
  const durDiff = Number(other.duration_seconds || 0) - Number(best.duration_seconds || 0);
  if (durDiff > 0) {
    return `Shortest travel time (${formatDurationDelta(-durDiff)})`;
  }
  return 'Equal safety and travel profile';
}

function buildOffsetRecommendation(updatedRoutes, offsetHours) {
  if (!updatedRoutes.length) {
    return {
      recommended_route_id: null,
      recommended_route_name: null,
      all_routes_unsafe: true,
      status: 'no_routes',
      reason: 'No routes were available to evaluate.',
      safety_advantages: [],
      estimated_time_difference: null,
      comparisons: [],
      ranked_route_ids: [],
    };
  }

  const safe = updatedRoutes.filter((r) => !r.has_no_travel);
  const unsafe = updatedRoutes.filter((r) => r.has_no_travel);

  if (safe.length === 0) {
    const rankedUnsafe = [...unsafe].sort(compareUnsafeRoutes);
    const comparisons = rankedUnsafe.map((r) => ({
      route_id: r.route_id,
      route_name: r.route_name,
      has_no_travel: true,
      no_travel_risk_miles: r.no_travel_risk_miles || 0,
      severe_risk_miles: r.severe_risk_miles || 0,
      high_risk_miles: r.high_risk_miles || 0,
      average_risk_score: r.average_risk_score,
      duration_seconds: r.duration_seconds || 0,
      summary: `UNSAFE: ${r.no_travel_checkpoint_count || 0} No-Travel checkpoint(s) (${(r.no_travel_risk_miles || 0).toFixed(1)} mi), ${(r.severe_risk_miles || 0).toFixed(1)} mi Severe.`,
    }));
    return {
      recommended_route_id: null,
      recommended_route_name: null,
      all_routes_unsafe: true,
      status: 'all_unsafe',
      reason: `At +${offsetHours}h departure offset, no route is currently safe for dispatch. All evaluated routes encounter No Travel weather or load-restriction thresholds. Delay departure or adjust the 48-hour forecast slider to identify a safer departure window.`,
      safety_advantages: [
        `All ${updatedRoutes.length} route options breach No Travel thresholds at +${offsetHours}h offset.`,
      ],
      estimated_time_difference: null,
      comparisons,
      ranked_route_ids: rankedUnsafe.map((r) => r.route_id),
    };
  }

  const rankedSafe = [...safe].sort(compareSafeRoutes);
  const rankedUnsafe = [...unsafe].sort(compareUnsafeRoutes);
  const rankedAll = [...rankedSafe, ...rankedUnsafe];
  const best = rankedSafe[0];

  const fastestDuration = Math.min(...updatedRoutes.map((r) => Number(r.duration_seconds || 0)));
  const timeVsFastest = Number(best.duration_seconds || 0) - fastestDuration;
  const estimatedTimeDifference =
    Math.abs(timeVsFastest) < 60
      ? 'Fastest route overall'
      : `${formatDurationDelta(timeVsFastest)} than fastest alternative`;

  const safetyAdvantages = [];
  const comparisons = [];

  for (const other of rankedAll) {
    if (other.route_id === best.route_id) continue;
    const factor = getDecidingFactor(best, other);
    const durDelta = Number(best.duration_seconds || 0) - Number(other.duration_seconds || 0);
    safetyAdvantages.push(`vs ${other.route_name}: ${factor}.`);
    comparisons.push({
      route_id: other.route_id,
      route_name: other.route_name,
      has_no_travel: Boolean(other.has_no_travel),
      no_travel_risk_miles: other.no_travel_risk_miles || 0,
      severe_risk_miles: other.severe_risk_miles || 0,
      high_risk_miles: other.high_risk_miles || 0,
      average_risk_score: other.average_risk_score,
      duration_seconds: other.duration_seconds || 0,
      time_difference_seconds: Number(durDelta.toFixed(1)),
      time_difference_label: formatDurationDelta(durDelta),
      deciding_factor: factor,
    });
  }

  const avgDisplay =
    best.average_risk_score != null ? best.average_risk_score.toFixed(2) : 'N/A';
  return {
    recommended_route_id: best.route_id,
    recommended_route_name: best.route_name,
    all_routes_unsafe: false,
    status: 'recommended',
    reason: `At +${offsetHours}h offset, ${best.route_name} is recommended by safety priority order (0 No-Travel exposure, ${best.severe_risk_miles.toFixed(
      1
    )} mi Severe, ${best.high_risk_miles.toFixed(1)} mi High, ${avgDisplay} avg risk score).`,
    safety_advantages: safetyAdvantages,
    estimated_time_difference: estimatedTimeDifference,
    comparisons,
    ranked_route_ids: rankedAll.map((r) => r.route_id),
  };
}

/**
 * Recalculates checkpoint weather, route risk scores, and route recommendation
 * for a given forecast slider offset (0..48 hours) using real forecast series.
 */
export function recalculateForForecastOffset(routePayload, offsetHours) {
  if (!routePayload) return null;
  if (offsetHours === 0) {
    return routePayload;
  }

  const forecastMap = routePayload.forecast_series_by_coord || {};
  const truckLoadLb = Number(routePayload.truck_load_lb || 0);
  const offsetMs = offsetHours * 3600 * 1000;

  // Build quick lookup index by coord_key -> { time_iso: obs }
  const indexedSeries = {};
  for (const [key, list] of Object.entries(forecastMap)) {
    const byHour = {};
    for (const item of list) {
      byHour[item.time_iso] = item;
    }
    indexedSeries[key] = byHour;
  }

  const updatedRoutes = routePayload.routes.map((route) => {
    const updatedCps = route.checkpoints.map((cp) => {
      const shiftedEta = new Date(new Date(cp.eta_iso).getTime() + offsetMs);
      const shiftedEtaIso = shiftedEta.toISOString();
      const hourKey = toNearestHourKey(shiftedEtaIso);
      const coordSeries = indexedSeries[cp.coord_key] || {};
      const obs = coordSeries[hourKey];

      if (!obs || obs.wind_speed_mph == null) {
        const risk = evaluateCheckpointRiskClient(null, null, null, truckLoadLb);
        return {
          ...cp,
          eta_iso: shiftedEtaIso,
          weather_available: false,
          wind_speed_mph: null,
          rainfall_in_hr: null,
          snowfall_in_hr: null,
          temperature_f: null,
          weather_condition: 'Forecast unavailable for selected hour',
          ...risk,
        };
      }

      const risk = evaluateCheckpointRiskClient(
        obs.wind_speed_mph,
        obs.rainfall_in_hr,
        obs.snowfall_in_hr,
        truckLoadLb
      );
      return {
        ...cp,
        eta_iso: shiftedEtaIso,
        weather_available: true,
        wind_speed_mph: obs.wind_speed_mph,
        rainfall_in_hr: obs.rainfall_in_hr,
        snowfall_in_hr: obs.snowfall_in_hr,
        temperature_f: obs.temperature_f,
        weather_condition: obs.weather_condition,
        ...risk,
      };
    });

    // Recompute distance-weighted metrics
    const miles = { Low: 0, Moderate: 0, High: 0, Severe: 0, 'No Travel': 0, Unknown: 0 };
    let weightedSum = 0;
    let evaluatedMiles = 0;
    let noTravelCount = 0;

    for (const cp of updatedCps) {
      const seg = Number(cp.segment_miles || 0);
      miles[cp.overall_risk] = (miles[cp.overall_risk] || 0) + seg;
      if (cp.overall_risk === 'No Travel') noTravelCount += 1;
      if (cp.risk_score != null) {
        weightedSum += cp.risk_score * seg;
        evaluatedMiles += seg;
      }
    }

    const avgScore = evaluatedMiles > 0 ? Number((weightedSum / evaluatedMiles).toFixed(2)) : null;
    const hasNoTravel = noTravelCount > 0;
    let overallRouteRisk = 'Unknown';
    if (hasNoTravel) overallRouteRisk = 'No Travel';
    else if (avgScore != null) {
      if (avgScore < 1.5) overallRouteRisk = 'Low';
      else if (avgScore < 2.5) overallRouteRisk = 'Moderate';
      else if (avgScore < 3.5) overallRouteRisk = 'High';
      else if (avgScore < 4.5) overallRouteRisk = 'Severe';
      else overallRouteRisk = 'No Travel';
    }

    return {
      ...route,
      checkpoints: updatedCps,
      low_risk_miles: Number(miles.Low.toFixed(2)),
      moderate_risk_miles: Number(miles.Moderate.toFixed(2)),
      high_risk_miles: Number(miles.High.toFixed(2)),
      severe_risk_miles: Number(miles.Severe.toFixed(2)),
      no_travel_risk_miles: Number(miles['No Travel'].toFixed(2)),
      average_risk_score: avgScore,
      overall_route_risk: overallRouteRisk,
      has_no_travel: hasNoTravel,
      no_travel_checkpoint_count: noTravelCount,
    };
  });

  const recommendation = buildOffsetRecommendation(updatedRoutes, offsetHours);

  const finalRoutes = updatedRoutes.map((r) => ({
    ...r,
    is_recommended: r.route_id === recommendation.recommended_route_id,
  }));

  return {
    ...routePayload,
    routes: finalRoutes,
    recommendation,
  };
}
