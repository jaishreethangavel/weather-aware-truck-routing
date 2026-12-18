import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import CheckpointTable from '../components/CheckpointTable';

const ROUTE_1 = {
  route_id: 'route-1',
  route_name: 'Route 1 (Direct)',
  checkpoints: [
    {
      checkpoint_number: 1,
      distance_miles: 0,
      eta_iso: '2026-12-18T12:00:00Z',
      wind_speed_mph: 15,
      rainfall_in_hr: 0,
      snowfall_in_hr: 0,
      weather_condition: 'Clear',
      temperature_f: 45,
      overall_risk: 'Low',
      load_restrictions: [],
    },
    {
      checkpoint_number: 2,
      distance_miles: 50,
      eta_iso: '2026-12-18T13:00:00Z',
      wind_speed_mph: 48,
      rainfall_in_hr: 0,
      snowfall_in_hr: 0,
      weather_condition: 'High wind',
      temperature_f: 40,
      overall_risk: 'Severe',
      load_restrictions: [],
    },
  ],
};

const ROUTE_2 = {
  route_id: 'route-2',
  route_name: 'Route 2 (Northern)',
  checkpoints: [
    {
      checkpoint_number: 1,
      distance_miles: 0,
      eta_iso: '2026-12-18T12:00:00Z',
      wind_speed_mph: 10,
      rainfall_in_hr: 0,
      snowfall_in_hr: 0,
      weather_condition: 'Clear',
      temperature_f: 46,
      overall_risk: 'Low',
      load_restrictions: [],
    },
  ],
};

describe('CheckpointTable filter reset & empty-state behavior', () => {
  it('filters normally and resets riskFilter to ALL when selectedRoute.route_id changes', () => {
    const { rerender } = render(<CheckpointTable selectedRoute={ROUTE_1} />);

    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('#2')).toBeInTheDocument();

    // Filter to Severe on Route 1
    fireEvent.click(screen.getByRole('button', { name: /Severe \(1\)/i }));
    expect(screen.queryByText('#1')).not.toBeInTheDocument();
    expect(screen.getByText('#2')).toBeInTheDocument();

    // Switch to Route 2 (which has 0 Severe checkpoints) -> filter resets to ALL
    rerender(<CheckpointTable selectedRoute={ROUTE_2} />);
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.queryByText(/No checkpoints match/i)).not.toBeInTheDocument();
  });

  it('shows helpful empty-state and keeps active filter pill visible if checkpoints change on same route', () => {
    const { rerender } = render(<CheckpointTable selectedRoute={ROUTE_1} />);

    fireEvent.click(screen.getByRole('button', { name: /Severe \(1\)/i }));
    expect(screen.getByText('#2')).toBeInTheDocument();

    // Forecast slider updates Route 1 checkpoints so Severe count drops to 0 on the same route_id
    const route1Updated = {
      ...ROUTE_1,
      checkpoints: [{ ...ROUTE_1.checkpoints[0] }],
    };
    rerender(<CheckpointTable selectedRoute={route1Updated} />);

    expect(screen.getByRole('button', { name: /Severe \(0\)/i })).toBeInTheDocument();
    expect(screen.getByText(/No checkpoints match the/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show All Checkpoints/i }));
    expect(screen.getByText('#1')).toBeInTheDocument();
  });
});
