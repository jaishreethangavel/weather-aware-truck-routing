import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFitBounds = vi.fn();
const mockAddLayer = vi.fn();
const mockRemoveLayer = vi.fn();
const mockMap = {
  fitBounds: mockFitBounds,
  addLayer: mockAddLayer,
  removeLayer: mockRemoveLayer,
  getPane: () => ({ appendChild: vi.fn() }),
  on: vi.fn(),
  off: vi.fn(),
  getSize: () => ({ x: 800, y: 500 }),
  containerPointToLayerPoint: () => ({ x: 0, y: 0 }),
  getZoom: () => 6,
  latLngToContainerPoint: () => ({ x: 100, y: 100 }),
};

vi.mock('react-leaflet', () => {
  const Polyline = React.forwardRef(({ children, eventHandlers }, ref) => {
    React.useImperativeHandle(ref, () => ({
      bringToFront: vi.fn(),
    }));
    return (
      <div
        data-testid="route-polyline"
        onClick={() => eventHandlers?.click?.()}
      >
        {children}
      </div>
    );
  });

  return {
    MapContainer: ({ children }) => <div data-testid="map-container">{children}</div>,
    TileLayer: () => null,
    Polyline,
    CircleMarker: ({ children }) => <div data-testid="checkpoint-marker">{children}</div>,
    Marker: ({ children }) => <div>{children}</div>,
    Popup: ({ children }) => <div data-testid="leaflet-popup">{children}</div>,
    Tooltip: ({ children }) => <div data-testid="leaflet-tooltip">{children}</div>,
    useMap: () => mockMap,
  };
});

import RouteMap from '../components/RouteMap';
import { recalculateForForecastOffset } from '../utils/risk';

function makePayload() {
  const dep = '2026-12-18T12:00:00.000Z';
  const hour12 = '2026-12-18T13:00:00Z';
  const hour24 = '2026-12-19T12:00:00Z';
  return {
    origin: { name: 'Chicago, IL', lat: 41.88, lon: -87.63 },
    destination: { name: 'Des Moines, IA', lat: 41.59, lon: -93.62 },
    departure_time: dep,
    truck_load_lb: 35000,
    forecast_series_by_coord: {
      '41.75,-90.50': [
        { time_iso: hour12, wind_speed_mph: 20, rainfall_in_hr: 0, snowfall_in_hr: 0, temperature_f: 40, weather_condition: 'Clear' },
        { time_iso: hour24, wind_speed_mph: 48, rainfall_in_hr: 0, snowfall_in_hr: 0, temperature_f: 35, weather_condition: 'Windy' },
      ],
    },
    routes: [
      {
        route_id: 'route-1',
        route_name: 'Route 1 (I-80 W)',
        total_distance_miles: 332.4,
        duration_seconds: 18000,
        average_risk_score: 2.35,
        severe_risk_miles: 25.0,
        high_risk_miles: 40.5,
        no_travel_risk_miles: 0.0,
        no_travel_checkpoint_count: 0,
        overall_route_risk: 'Moderate',
        has_no_travel: false,
        is_recommended: true,
        geometry: [
          [41.88, -87.63],
          [41.75, -90.5],
          [41.59, -93.62],
        ],
        checkpoints: [
          {
            checkpoint_number: 1,
            lat: 41.75,
            lon: -90.5,
            coord_key: '41.75,-90.50',
            distance_miles: 160,
            segment_miles: 332.4,
            eta_iso: dep,
            overall_risk: 'Low',
            risk_score: 1,
            wind_speed_mph: 15,
            rainfall_in_hr: 0,
            snowfall_in_hr: 0,
            weather_condition: 'Clear',
          },
        ],
      },
      {
        route_id: 'route-2',
        route_name: 'Route 2 (Northern)',
        total_distance_miles: 355.0,
        duration_seconds: 19800,
        average_risk_score: 1.5,
        severe_risk_miles: 0.0,
        high_risk_miles: 10.0,
        no_travel_risk_miles: 15.0,
        no_travel_checkpoint_count: 1,
        overall_route_risk: 'No Travel',
        has_no_travel: true,
        is_recommended: false,
        geometry: [
          [41.88, -87.63],
          [42.2, -90.5],
          [41.59, -93.62],
        ],
        checkpoints: [],
      },
    ],
  };
}

describe('RouteMap zoom preservation & route summaries', () => {
  beforeEach(() => {
    mockFitBounds.mockClear();
  });

  it('calls fitBounds on initial generation but preserves zoom/pan across forecast slider changes', () => {
    const base = makePayload();
    const at0 = recalculateForForecastOffset(base, 0);
    const onSelectRoute = vi.fn();

    const { rerender } = render(
      <RouteMap
        origin={at0.origin}
        destination={at0.destination}
        routes={at0.routes}
        selectedRoute={at0.routes[0]}
        onSelectRoute={onSelectRoute}
        forecastOffsetHours={0}
      />
    );

    expect(mockFitBounds).toHaveBeenCalledTimes(1);

    // Moving forecast slider creates new routes array references, but geometry is unchanged
    const at24 = recalculateForForecastOffset(base, 24);
    rerender(
      <RouteMap
        origin={at24.origin}
        destination={at24.destination}
        routes={at24.routes}
        selectedRoute={at24.routes[0]}
        onSelectRoute={onSelectRoute}
        forecastOffsetHours={24}
      />
    );

    expect(mockFitBounds).toHaveBeenCalledTimes(1);

    // Changing destination/geometry triggers fitBounds again for the new search
    rerender(
      <RouteMap
        origin={at24.origin}
        destination={{ name: 'Omaha, NE', lat: 41.25, lon: -95.93 }}
        routes={at24.routes}
        selectedRoute={at24.routes[0]}
        onSelectRoute={onSelectRoute}
        forecastOffsetHours={24}
      />
    );

    expect(mockFitBounds).toHaveBeenCalledTimes(2);
  });

  it('renders route summary popups/tooltips on polylines and keeps route click selection working', () => {
    const base = makePayload();
    const onSelectRoute = vi.fn();

    render(
      <RouteMap
        origin={base.origin}
        destination={base.destination}
        routes={base.routes}
        selectedRoute={base.routes[0]}
        onSelectRoute={onSelectRoute}
        forecastOffsetHours={0}
      />
    );

    // Check route summary details inside polyline popups/tooltips
    expect(screen.getAllByText(/Route 1 \(I-80 W\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/332\.4 mi/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5h 0m/).length).toBeGreaterThan(0);
    expect(screen.getByText('2.35 / 5.0')).toBeInTheDocument();
    expect(screen.getByText('25.0 mi')).toBeInTheDocument();
    expect(screen.getByText('40.5 mi')).toBeInTheDocument();
    expect(screen.getByText('15.0 mi (1 cp)')).toBeInTheDocument();

    // Clicking the non-selected polyline selects route-2 (index 0 = selected casing, index 1 = route-1, index 2 = route-2)
    const polylines = screen.getAllByTestId('route-polyline');
    fireEvent.click(polylines[polylines.length - 1]);
    expect(onSelectRoute).toHaveBeenCalledWith('route-2');
  });
});
