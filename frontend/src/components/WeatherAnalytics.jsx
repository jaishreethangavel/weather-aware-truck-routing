import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ComposedChart,
  Area,
  Line,
} from 'recharts';
import { AlertOctagon, Flame, Gauge, ShieldAlert, HelpCircle } from 'lucide-react';
import ForecastSlider from './ForecastSlider';
import { getRiskStyle } from '../utils/risk';
import { formatDateTime } from '../utils/formatters';

export default function WeatherAnalytics({
  routes,
  selectedRoute,
  departureTimeIso,
  forecastOffsetHours,
  onChangeForecastOffset,
  onOpenScoringModal,
}) {
  const distributionData = useMemo(
    () =>
      (routes || []).map((r) => ({
        name: r.route_name.split('(')[0].trim(),
        Low: r.low_risk_miles,
        Moderate: r.moderate_risk_miles,
        High: r.high_risk_miles,
        Severe: r.severe_risk_miles,
        'No Travel': r.no_travel_risk_miles,
      })),
    [routes]
  );

  const profileData = useMemo(
    () =>
      (selectedRoute?.checkpoints || []).map((cp) => ({
        mile: `${Math.round(cp.distance_miles)} mi`,
        wind: cp.wind_speed_mph ?? 0,
        rain: cp.rainfall_in_hr ?? 0,
        snow: cp.snowfall_in_hr ?? 0,
        riskScore: cp.risk_score ?? 0,
      })),
    [selectedRoute]
  );

  if (!selectedRoute) return null;

  return (
    <section id="weather-analytics" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-navy-900">
            Weather Risk Analytics &amp; Corridor Forecast
          </h2>
          <p className="text-xs text-slate-500">
            Synchronized with <span className="font-semibold text-navy-900">{selectedRoute.route_name}</span> at +{forecastOffsetHours}h forecast offset
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenScoringModal}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
        >
          <HelpCircle className="w-4 h-4" />
          How is route risk scored?
        </button>
      </div>

      {/* 48-Hour Forecast Slider */}
      <ForecastSlider
        departureTimeIso={departureTimeIso}
        offsetHours={forecastOffsetHours}
        onChangeOffset={onChangeForecastOffset}
      />

      {/* Analytics KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Severe-Risk Miles</span>
            <Flame className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-extrabold text-red-600 mt-1.5">
            {selectedRoute.severe_risk_miles.toFixed(1)}{' '}
            <span className="text-xs font-semibold text-slate-400">mi</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Priority #1 safety metric</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>High-Risk Miles</span>
            <ShieldAlert className="w-4 h-4 text-orange-500" />
          </div>
          <div className="text-2xl font-extrabold text-orange-600 mt-1.5">
            {selectedRoute.high_risk_miles.toFixed(1)}{' '}
            <span className="text-xs font-semibold text-slate-400">mi</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Priority #2 safety metric</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Average Route Risk</span>
            <Gauge className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-extrabold text-navy-900 mt-1.5">
            {selectedRoute.average_risk_score != null
              ? selectedRoute.average_risk_score.toFixed(2)
              : 'N/A'}{' '}
            <span className="text-xs font-semibold text-slate-400">/ 5.0</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Distance-weighted score</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>No-Travel Exposure</span>
            <AlertOctagon className="w-4 h-4 text-red-900" />
          </div>
          <div className="text-2xl font-extrabold text-red-900 mt-1.5">
            {selectedRoute.no_travel_risk_miles.toFixed(1)}{' '}
            <span className="text-xs font-semibold text-slate-400">mi</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {selectedRoute.no_travel_checkpoint_count} unsafe checkpoint(s)
          </p>
        </div>
      </div>

      {/* Linear Corridor Risk Heatmap Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Corridor Weather Heatmap Strip ({selectedRoute.route_name})
            </h3>
            <p className="text-xs text-slate-500">
              Checkpoint-level risk gradient from Origin (0 mi) to Destination ({selectedRoute.total_distance_miles.toFixed(1)} mi).
            </p>
          </div>
          <span className="text-xs font-semibold text-teal-700">
            +{forecastOffsetHours}h forecast window
          </span>
        </div>

        <div className="flex w-full h-9 rounded-xl overflow-hidden border border-slate-200 shadow-inner">
          {selectedRoute.checkpoints.map((cp) => {
            const style = getRiskStyle(cp.overall_risk);
            const widthPct =
              selectedRoute.total_distance_miles > 0
                ? Math.max(2, (cp.segment_miles / selectedRoute.total_distance_miles) * 100)
                : 100 / Math.max(1, selectedRoute.checkpoints.length);
            return (
              <div
                key={cp.checkpoint_number}
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: style.fill,
                }}
                title={`CP #${cp.checkpoint_number} (${cp.distance_miles.toFixed(
                  1
                )} mi) • ${formatDateTime(cp.eta_iso)} • ${cp.overall_risk} • Wind ${
                  cp.wind_speed_mph ?? 'N/A'
                } mph`}
                className="h-full border-r border-white/25 last:border-r-0 transition-colors duration-200 hover:brightness-110"
              />
            );
          })}
        </div>
        <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 font-medium">
          <span>Origin (0 mi)</span>
          <span>Mid-Corridor</span>
          <span>Destination ({selectedRoute.total_distance_miles.toFixed(1)} mi)</span>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Stacked Risk Distribution Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <h3 className="text-sm font-bold text-navy-900 mb-1">
            Risk Exposure Comparison by Route (Miles)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Breakdown of Low, Moderate, High, Severe, and No-Travel miles across all 3 corridors.
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distributionData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit=" mi" />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="Low" stackId="a" fill="#22C55E" />
                <Bar dataKey="Moderate" stackId="a" fill="#FACC15" />
                <Bar dataKey="High" stackId="a" fill="#F97316" />
                <Bar dataKey="Severe" stackId="a" fill="#EF4444" />
                <Bar dataKey="No Travel" stackId="a" fill="#7F1D1D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Corridor Wind & Precipitation Profile */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <h3 className="text-sm font-bold text-navy-900 mb-1">
            Selected Route Wind &amp; Precipitation Profile
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Wind speed (mph) and combined rain/snow intensity along checkpoints.
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={profileData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="mile" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  label={{ value: 'mph', angle: -90, position: 'insideLeft', fontSize: 10 }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 11, fill: '#0EA5E9' }}
                  label={{ value: 'in/hr', angle: 90, position: 'insideRight', fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="wind"
                  name="Wind (mph)"
                  fill="#0EA5E9"
                  fillOpacity={0.18}
                  stroke="#0284C7"
                  strokeWidth={2}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="rain"
                  name="Rain (in/hr)"
                  stroke="#0D9488"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="snow"
                  name="Snow (in/hr)"
                  stroke="#6366F1"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
