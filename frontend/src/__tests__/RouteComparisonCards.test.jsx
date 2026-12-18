import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RouteComparisonCards from '../components/RouteComparisonCards';

const MOCK_ROUTES = [
  {
    route_id: 'route-1',
    route_name: 'Route 1 (I-80 W)',
    total_distance_miles: 332.4,
    duration_seconds: 18000,
    overall_route_risk: 'Severe',
    average_risk_score: 2.8,
    low_risk_miles: 180,
    moderate_risk_miles: 60,
    high_risk_miles: 40,
    severe_risk_miles: 52.4,
    no_travel_risk_miles: 0,
    has_no_travel: false,
    is_recommended: false,
    checkpoints: [{ checkpoint_number: 1 }],
  },
  {
    route_id: 'route-2',
    route_name: 'Route 2 (Northern Bypass)',
    total_distance_miles: 358.0,
    duration_seconds: 19800,
    overall_route_risk: 'Low',
    average_risk_score: 1.25,
    low_risk_miles: 310,
    moderate_risk_miles: 48,
    high_risk_miles: 0,
    severe_risk_miles: 0,
    no_travel_risk_miles: 0,
    has_no_travel: false,
    is_recommended: true,
    checkpoints: [{ checkpoint_number: 1 }, { checkpoint_number: 2 }],
  },
  {
    route_id: 'route-3',
    route_name: 'Route 3 (Southern Corridor)',
    total_distance_miles: 345.0,
    duration_seconds: 19200,
    overall_route_risk: 'No Travel',
    average_risk_score: 3.4,
    low_risk_miles: 200,
    moderate_risk_miles: 50,
    high_risk_miles: 45,
    severe_risk_miles: 20,
    no_travel_risk_miles: 30,
    has_no_travel: true,
    is_recommended: false,
    checkpoints: [{ checkpoint_number: 1 }],
  },
];

describe('RouteComparisonCards', () => {
  it('renders 3 route cards with recommended and unsafe badges and handles route selection', () => {
    const onSelectRoute = vi.fn();
    render(
      <RouteComparisonCards
        routes={MOCK_ROUTES}
        selectedRouteId="route-2"
        onSelectRoute={onSelectRoute}
      />
    );

    expect(screen.getByText('Route 1 (I-80 W)')).toBeInTheDocument();
    expect(screen.getByText('Route 2 (Northern Bypass)')).toBeInTheDocument();
    expect(screen.getByText('Route 3 (Southern Corridor)')).toBeInTheDocument();
    expect(screen.getByText('Recommended')).toBeInTheDocument();
    expect(screen.getByText('Unsafe')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Route 1 (I-80 W)'));
    expect(onSelectRoute).toHaveBeenCalledWith('route-1');
  });
});
