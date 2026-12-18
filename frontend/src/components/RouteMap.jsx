import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Marker,
  Popup,
  Tooltip as LeafletTooltip,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import { Flame, Layers, AlertTriangle } from 'lucide-react';
import CorridorHeatmapLayer from './CorridorHeatmapLayer';
import { formatDateTime, formatDuration, formatMiles } from '../utils/formatters';
import { getRiskStyle, ROUTE_POLYLINE_COLORS } from '../utils/risk';

function createPinIcon(label, bgHex) {
  return L.divIcon({
    className: 'spotter-pin-icon',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${bgHex};color:#ffffff;font-weight:800;font-size:12px;border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(0,0,0,0.35);">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function buildGeometrySignature(origin, destination, routes) {
  const oKey = origin?.lat != null && origin?.lon != null ? `${origin.lat},${origin.lon}` : '';
  const dKey =
    destination?.lat != null && destination?.lon != null
      ? `${destination.lat},${destination.lon}`
      : '';
  const rKey = (routes || [])
    .map((r) => {
      const g = r.geometry || [];
      const first = g[0] ? `${g[0][0]},${g[0][1]}` : '';
      const midPt = g[Math.floor(g.length / 2)];
      const mid = midPt ? `${midPt[0]},${midPt[1]}` : '';
      const lastPt = g[g.length - 1];
      const last = lastPt ? `${lastPt[0]},${lastPt[1]}` : '';
      return `${r.route_id}:${g.length}:${first}:${mid}:${last}`;
    })
    .join('|');
  return `${oKey}|${dKey}|${rKey}`;
}

export function FitBoundsHelper({ routes, origin, destination }) {
  const map = useMap();
  const boundsKey = useMemo(
    () => buildGeometrySignature(origin, destination, routes),
    [origin, destination, routes]
  );
  const latestDataRef = useRef({ routes, origin, destination });
  latestDataRef.current = { routes, origin, destination };

  useEffect(() => {
    const { routes: currRoutes, origin: currOrigin, destination: currDest } =
      latestDataRef.current;
    const coords = [];
    if (currOrigin?.lat != null && currOrigin?.lon != null) {
      coords.push([currOrigin.lat, currOrigin.lon]);
    }
    if (currDest?.lat != null && currDest?.lon != null) {
      coords.push([currDest.lat, currDest.lon]);
    }
    for (const r of currRoutes || []) {
      for (const pt of r.geometry || []) {
        coords.push(pt);
      }
    }
    if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36] });
    }
  }, [map, boundsKey]);

  return null;
}

function RoutePolylineWithSummary({ route, color, isSelected, onSelectRoute }) {
  const polylineRef = useRef(null);
  const style = getRiskStyle(route.overall_route_risk);

  useEffect(() => {
    if (isSelected && polylineRef.current?.bringToFront) {
      polylineRef.current.bringToFront();
    }
  }, [isSelected]);

  return (
    <>
      {isSelected && (
        <Polyline
          positions={route.geometry}
          interactive={false}
          pathOptions={{ color: '#0B1528', weight: 9, opacity: 0.75 }}
        />
      )}
      <Polyline
        ref={polylineRef}
        positions={route.geometry}
        pathOptions={
          isSelected
            ? { color, weight: 5, opacity: 1 }
            : { color, weight: 4, opacity: 0.5, dashArray: '8 6' }
        }
        eventHandlers={{
          click: () => onSelectRoute(route.route_id),
        }}
      >
        <LeafletTooltip sticky>
          <div className="text-xs font-semibold text-navy-900">
            {route.route_name} · {formatMiles(route.total_distance_miles)} ·{' '}
            {formatDuration(route.duration_seconds)} · {route.overall_route_risk} Risk
          </div>
        </LeafletTooltip>
        <Popup maxWidth={290}>
          <div className="text-xs space-y-2 min-w-[230px]">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-1.5">
              <div className="font-bold text-navy-900 leading-snug">{route.route_name}</div>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0"
                style={{ backgroundColor: style.color }}
              >
                {route.is_recommended
                  ? 'Recommended'
                  : route.has_no_travel
                  ? 'No Travel'
                  : route.overall_route_risk}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <div className="text-slate-500">Distance:</div>
              <div className="font-semibold text-slate-800 text-right">
                {formatMiles(route.total_distance_miles)}
              </div>

              <div className="text-slate-500">Est. Duration:</div>
              <div className="font-semibold text-slate-800 text-right">
                {formatDuration(route.duration_seconds)}
              </div>

              <div className="text-slate-500">Avg Risk Score:</div>
              <div className="font-semibold text-slate-800 text-right">
                {route.average_risk_score != null
                  ? `${Number(route.average_risk_score).toFixed(2)} / 5.0`
                  : 'N/A'}
              </div>

              <div className="text-slate-500">Severe-Risk Miles:</div>
              <div className="font-semibold text-red-700 text-right">
                {Number(route.severe_risk_miles || 0).toFixed(1)} mi
              </div>

              <div className="text-slate-500">High-Risk Miles:</div>
              <div className="font-semibold text-orange-700 text-right">
                {Number(route.high_risk_miles || 0).toFixed(1)} mi
              </div>

              <div className="text-slate-500">No Travel Exposure:</div>
              <div className="font-semibold text-red-900 text-right">
                {Number(route.no_travel_risk_miles || 0).toFixed(1)} mi (
                {route.no_travel_checkpoint_count || 0} cp)
              </div>
            </div>
          </div>
        </Popup>
      </Polyline>
    </>
  );
}

export default function RouteMap({
  origin,
  destination,
  routes,
  selectedRoute,
  onSelectRoute,
  forecastOffsetHours,
}) {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showAllCheckpoints, setShowAllCheckpoints] = useState(false);

  const originIcon = useMemo(() => createPinIcon('A', '#0D9488'), []);
  const destIcon = useMemo(() => createPinIcon('B', '#0B1528'), []);

  const checkpointsToRender = useMemo(() => {
    if (!routes?.length) return [];
    if (showAllCheckpoints) {
      return routes.flatMap((r) =>
        (r.checkpoints || []).map((cp) => ({
          ...cp,
          _routeId: r.route_id,
          _routeName: r.route_name,
        }))
      );
    }
    return (selectedRoute?.checkpoints || []).map((cp) => ({
      ...cp,
      _routeId: selectedRoute.route_id,
      _routeName: selectedRoute.route_name,
    }));
  }, [routes, selectedRoute, showAllCheckpoints]);

  const center =
    origin?.lat != null
      ? [origin.lat, origin.lon]
      : [39.8283, -98.5795];

  return (
    <section
      id="corridor-map"
      className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden"
    >
      {/* Map Header Controls */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h2 className="text-base font-bold text-navy-900">
            Interactive Corridor &amp; Weather Risk Map
          </h2>
          <p className="text-xs text-slate-500">
            Showing{' '}
            <span className="font-semibold text-navy-900">
              {selectedRoute?.route_name || 'corridor'}
            </span>{' '}
            at{' '}
            <span className="font-semibold text-teal-700">
              +{forecastOffsetHours}h forecast offset
            </span>
            . Click any checkpoint marker for weather &amp; load rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              showHeatmap
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            {showHeatmap ? 'Heatmap: On' : 'Heatmap: Off'}
          </button>

          <button
            type="button"
            onClick={() => setShowAllCheckpoints((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              showAllCheckpoints
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {showAllCheckpoints ? 'All Route Markers' : 'Selected Route Markers'}
          </button>
        </div>
      </div>

      {/* Map Canvas */}
      <div className="relative h-[430px] sm:h-[500px] w-full">
        <MapContainer
          center={center}
          zoom={5}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <FitBoundsHelper
            routes={routes}
            origin={origin}
            destination={destination}
          />

          {/* Weather Heatmap along selected route */}
          <CorridorHeatmapLayer
            checkpoints={selectedRoute?.checkpoints || []}
            visible={showHeatmap}
          />

          {/* Draw all routes with summary tooltips/popups; selected route stays highlighted on top */}
          {(routes || []).map((route, idx) => {
            const isSelected = route.route_id === selectedRoute?.route_id;
            const color = ROUTE_POLYLINE_COLORS[idx % ROUTE_POLYLINE_COLORS.length];
            return (
              <RoutePolylineWithSummary
                key={route.route_id}
                route={route}
                color={color}
                isSelected={isSelected}
                onSelectRoute={onSelectRoute}
              />
            );
          })}

          {/* Origin & Destination Pins */}
          {origin?.lat != null && (
            <Marker position={[origin.lat, origin.lon]} icon={originIcon}>
              <Popup>
                <div className="text-xs">
                  <div className="font-bold text-teal-700">ORIGIN</div>
                  <div className="font-semibold text-slate-900">{origin.name}</div>
                </div>
              </Popup>
            </Marker>
          )}
          {destination?.lat != null && (
            <Marker position={[destination.lat, destination.lon]} icon={destIcon}>
              <Popup>
                <div className="text-xs">
                  <div className="font-bold text-navy-900">DESTINATION</div>
                  <div className="font-semibold text-slate-900">{destination.name}</div>
                </div>
              </Popup>
            </Marker>
          )}

          {/* Checkpoint Risk Markers (placed in markerPane above polylines) */}
          {checkpointsToRender.map((cp) => {
            const style = getRiskStyle(cp.overall_risk);
            return (
              <CircleMarker
                key={`${cp._routeId}-${cp.checkpoint_number}`}
                pane="markerPane"
                center={[cp.lat, cp.lon]}
                radius={7}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: style.fill,
                  fillOpacity: 0.95,
                }}
              >
                <Popup maxWidth={290}>
                  <div className="text-xs space-y-2 min-w-[230px]">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                      <div>
                        <div className="font-bold text-navy-900">
                          Checkpoint #{cp.checkpoint_number} ({cp.distance_miles.toFixed(1)} mi)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {cp.lat.toFixed(3)}, {cp.lon.toFixed(3)}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: style.color }}
                      >
                        {cp.overall_risk}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                      <div className="text-slate-500">Est. Arrival:</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {formatDateTime(cp.eta_iso)}
                      </div>

                      <div className="text-slate-500">Wind Speed:</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {cp.wind_speed_mph != null ? `${cp.wind_speed_mph} mph` : 'N/A'}
                      </div>

                      <div className="text-slate-500">Rainfall:</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {cp.rainfall_in_hr != null ? `${cp.rainfall_in_hr} in/hr` : 'N/A'}
                      </div>

                      <div className="text-slate-500">Snowfall:</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {cp.snowfall_in_hr != null ? `${cp.snowfall_in_hr} in/hr` : 'N/A'}
                      </div>

                      <div className="text-slate-500">Conditions:</div>
                      <div className="font-semibold text-slate-800 text-right">
                        {cp.weather_condition}
                        {cp.temperature_f != null ? ` (${cp.temperature_f}°F)` : ''}
                      </div>
                    </div>

                    {cp.load_restrictions?.length > 0 && (
                      <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-[11px] text-red-900">
                        <div className="font-bold flex items-center gap-1 text-red-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Truck Load Restriction
                        </div>
                        {cp.load_restrictions.map((msg, i) => (
                          <div key={i} className="mt-0.5">
                            {msg}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>

        {/* Floating Risk & Heatmap Legend */}
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-3 py-2 shadow-md">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Weather Risk &amp; Heatmap Scale
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-700">
            {[
              ['Low', '#22C55E'],
              ['Moderate', '#FACC15'],
              ['High', '#F97316'],
              ['Severe', '#EF4444'],
              ['No Travel', '#7F1D1D'],
            ].map(([label, hex]) => (
              <span key={label} className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/10"
                  style={{ backgroundColor: hex }}
                />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
