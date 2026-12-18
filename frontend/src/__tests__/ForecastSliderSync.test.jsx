import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { recalculateForForecastOffset } from '../utils/risk';
import RecommendationBanner from '../components/RecommendationBanner';

function makeObs(timeIso, wind, rain = 0, snow = 0) {
  return {
    time_iso: timeIso,
    wind_speed_mph: wind,
    rainfall_in_hr: rain,
    snowfall_in_hr: snow,
    temperature_f: 38,
    weather_condition: 'Test weather',
  };
}

function buildScenarioPayload() {
  const dep = '2026-12-18T12:00:00.000Z';
  const makeHour = (offsetHours) =>
    new Date(new Date(dep).getTime() + offsetHours * 3600 * 1000)
      .toISOString()
      .slice(0, 13) + ':00Z';

  // Route 1: coord 41.00,-90.00
  // Route 2: coord 42.00,-90.00
  // Route 3: coord 43.00,-90.00
  const forecastSeries = {
    '41.00,-90.00': [
      makeObs(makeHour(0), 50, 0, 0),    // +0h: Severe (load 25k)
      makeObs(makeHour(12), 10, 0, 0),   // +12h: Low (becomes safest)
      makeObs(makeHour(24), 56, 0, 0),   // +24h: No Travel (wind >= 55)
      makeObs(makeHour(48), 58, 0, 0),   // +48h: No Travel
    ],
    '42.00,-90.00': [
      makeObs(makeHour(0), 12, 0, 0),    // +0h: Low (safest at +0h)
      makeObs(makeHour(12), 48, 0, 0),   // +12h: Severe
      makeObs(makeHour(24), 10, 1.15, 0),// +24h: No Travel (rain > 1.00)
      makeObs(makeHour(48), 10, 1.2, 0), // +48h: No Travel
    ],
    '43.00,-90.00': [
      makeObs(makeHour(0), 38, 0, 0),    // +0h: High
      makeObs(makeHour(12), 38, 0, 0),   // +12h: High
      makeObs(makeHour(24), 10, 0, 3.2), // +24h: No Travel (snow > 3.0)
      makeObs(makeHour(48), 14, 0, 0),   // +48h: Low (recovers at +48h)
    ],
  };

  return {
    departure_time: dep,
    truck_load_lb: 25000,
    weather_status: 'ok',
    weather_error: null,
    forecast_series_by_coord: forecastSeries,
    routes: [
      {
        route_id: 'route-1',
        route_name: 'Route 1 (Direct)',
        total_distance_miles: 100,
        duration_seconds: 7200,
        severe_risk_miles: 100,
        high_risk_miles: 0,
        no_travel_risk_miles: 0,
        average_risk_score: 4.0,
        overall_route_risk: 'Severe',
        has_no_travel: false,
        no_travel_checkpoint_count: 0,
        is_recommended: false,
        checkpoints: [
          {
            checkpoint_number: 1,
            coord_key: '41.00,-90.00',
            distance_miles: 50,
            segment_miles: 100,
            eta_iso: dep,
            overall_risk: 'Severe',
            risk_score: 4,
          },
        ],
      },
      {
        route_id: 'route-2',
        route_name: 'Route 2 (Northern)',
        total_distance_miles: 110,
        duration_seconds: 8100,
        severe_risk_miles: 0,
        high_risk_miles: 0,
        no_travel_risk_miles: 0,
        average_risk_score: 1.0,
        overall_route_risk: 'Low',
        has_no_travel: false,
        no_travel_checkpoint_count: 0,
        is_recommended: true,
        checkpoints: [
          {
            checkpoint_number: 1,
            coord_key: '42.00,-90.00',
            distance_miles: 55,
            segment_miles: 110,
            eta_iso: dep,
            overall_risk: 'Low',
            risk_score: 1,
          },
        ],
      },
      {
        route_id: 'route-3',
        route_name: 'Route 3 (Southern)',
        total_distance_miles: 120,
        duration_seconds: 9000,
        severe_risk_miles: 0,
        high_risk_miles: 120,
        no_travel_risk_miles: 0,
        average_risk_score: 3.0,
        overall_route_risk: 'High',
        has_no_travel: false,
        no_travel_checkpoint_count: 0,
        is_recommended: false,
        checkpoints: [
          {
            checkpoint_number: 1,
            coord_key: '43.00,-90.00',
            distance_miles: 60,
            segment_miles: 120,
            eta_iso: dep,
            overall_risk: 'High',
            risk_score: 3,
          },
        ],
      },
    ],
    recommendation: {
      recommended_route_id: 'route-2',
      recommended_route_name: 'Route 2 (Northern)',
      all_routes_unsafe: false,
      status: 'recommended',
      reason: 'Route 2 (Northern) is safest at +0h.',
      safety_advantages: [
        'vs Route 3 (Southern): Saves 120.0 High-risk miles.',
        'vs Route 1 (Direct): Saves 100.0 Severe-risk miles.',
      ],
      estimated_time_difference: '+15m slower than fastest alternative',
      comparisons: [
        { route_id: 'route-3', route_name: 'Route 3 (Southern)', deciding_factor: 'Saves 120.0 High-risk miles' },
        { route_id: 'route-1', route_name: 'Route 1 (Direct)', deciding_factor: 'Saves 100.0 Severe-risk miles' },
      ],
      ranked_route_ids: ['route-2', 'route-3', 'route-1'],
    },
  };
}

describe('Forecast Slider Recommendation Synchronization (+0h, +12h, +24h, +48h)', () => {
  it('recalculates safety_advantages, comparisons, ranked_route_ids, and all_unsafe dispatch hold cleanly across offsets', () => {
    const base = buildScenarioPayload();

    // +0h preserves initial recommendation
    const at0 = recalculateForForecastOffset(base, 0);
    expect(at0.recommendation.recommended_route_id).toBe('route-2');
    expect(at0.recommendation.ranked_route_ids).toEqual(['route-2', 'route-3', 'route-1']);

    // +12h: Route 1 becomes safest -> safety_advantages & comparisons must not retain +0h stale text
    const at12 = recalculateForForecastOffset(base, 12);
    expect(at12.recommendation.status).toBe('recommended');
    expect(at12.recommendation.all_routes_unsafe).toBe(false);
    expect(at12.recommendation.recommended_route_id).toBe('route-1');
    expect(at12.recommendation.ranked_route_ids).toEqual(['route-1', 'route-3', 'route-2']);
    expect(at12.recommendation.comparisons).toHaveLength(2);
    expect(at12.recommendation.comparisons.map((c) => c.route_id)).toEqual(['route-3', 'route-2']);
    expect(at12.recommendation.comparisons[0].deciding_factor).toContain('Saves 120.0 High-risk miles');
    expect(at12.recommendation.comparisons[1].deciding_factor).toContain('Saves 110.0 Severe-risk miles');
    expect(at12.recommendation.safety_advantages.join(' ')).not.toContain('vs Route 1 (Direct)');
    expect(at12.recommendation.safety_advantages[0]).toContain('vs Route 3 (Southern)');
    expect(at12.recommendation.safety_advantages[1]).toContain('vs Route 2 (Northern)');

    // +24h: All 3 routes breach No Travel -> Dispatch Hold with fresh 3-route UNSAFE comparisons
    const at24 = recalculateForForecastOffset(base, 24);
    expect(at24.recommendation.all_routes_unsafe).toBe(true);
    expect(at24.recommendation.status).toBe('all_unsafe');
    expect(at24.recommendation.recommended_route_id).toBeNull();
    expect(at24.recommendation.recommended_route_name).toBeNull();
    expect(at24.recommendation.comparisons).toHaveLength(3);
    at24.recommendation.comparisons.forEach((c) => {
      expect(c.has_no_travel).toBe(true);
      expect(c.summary).toContain('UNSAFE:');
    });

    const { rerender } = render(
      <RecommendationBanner recommendation={at24.recommendation} />
    );
    expect(screen.getByText(/Dispatch Hold — Unsafe/i)).toBeInTheDocument();
    expect(screen.getByText(/No Safe Route Currently Available/i)).toBeInTheDocument();
    expect(screen.getAllByText(/UNSAFE: 1 No-Travel checkpoint/i)).toHaveLength(3);

    // +48h: Route 3 recovers -> exits Dispatch Hold and updates advantages against unsafe routes
    const at48 = recalculateForForecastOffset(base, 48);
    expect(at48.recommendation.all_routes_unsafe).toBe(false);
    expect(at48.recommendation.status).toBe('recommended');
    expect(at48.recommendation.recommended_route_id).toBe('route-3');
    expect(at48.recommendation.ranked_route_ids).toEqual(['route-3', 'route-1', 'route-2']);
    expect(at48.recommendation.comparisons).toHaveLength(2);
    expect(at48.recommendation.comparisons[0].deciding_factor).toContain('Avoids No Travel exposure');

    rerender(<RecommendationBanner recommendation={at48.recommendation} />);
    expect(screen.getByText(/Safest Recommended Route/i)).toBeInTheDocument();
    expect(screen.getByText('Route 3 (Southern)')).toBeInTheDocument();
    expect(screen.getByText(/vs Route 1 \(Direct\): Avoids No Travel exposure/i)).toBeInTheDocument();
  });
});
