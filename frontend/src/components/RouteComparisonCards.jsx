import React from 'react';
import {
  Award,
  Clock,
  Route,
  AlertOctagon,
  Gauge,
  Check,
} from 'lucide-react';
import { formatDuration, formatMiles } from '../utils/formatters';
import { getRiskStyle, ROUTE_POLYLINE_COLORS } from '../utils/risk';

export default function RouteComparisonCards({
  routes,
  selectedRouteId,
  onSelectRoute,
}) {
  if (!routes?.length) return null;

  return (
    <section id="route-overview" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-bold text-navy-900">
          Alternative Corridor Comparison (3 Routes)
        </h2>
        <span className="text-xs text-slate-500">
          Click any route card to highlight its corridor &amp; checkpoints
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {routes.map((route, idx) => {
          const isSelected = route.route_id === selectedRouteId;
          const isRecommended = route.is_recommended;
          const riskStyle = getRiskStyle(route.overall_route_risk);
          const lineColor = ROUTE_POLYLINE_COLORS[idx % ROUTE_POLYLINE_COLORS.length];

          return (
            <button
              key={route.route_id}
              type="button"
              onClick={() => onSelectRoute(route.route_id)}
              aria-pressed={isSelected}
              className={`text-left rounded-2xl p-4 sm:p-5 border transition-all relative flex flex-col justify-between ${
                isSelected
                  ? 'bg-white border-teal-600 ring-2 ring-teal-500/20 shadow-md'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm hover:shadow'
              }`}
            >
              <div>
                {/* Top Header */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow-sm"
                      style={{ backgroundColor: lineColor }}
                      title="Map polyline color"
                    />
                    <h3 className="text-sm font-bold text-navy-900 truncate">
                      {route.route_name}
                    </h3>
                  </div>

                  {isRecommended && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-teal-600 text-white shrink-0">
                      <Award className="w-3 h-3" />
                      Recommended
                    </span>
                  )}
                  {route.has_no_travel && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-red-900 text-red-100 shrink-0">
                      <AlertOctagon className="w-3 h-3" />
                      Unsafe
                    </span>
                  )}
                </div>

                {/* Distance & Duration */}
                <div className="grid grid-cols-2 gap-2.5 mb-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Route className="w-3 h-3 text-slate-400" />
                      Distance
                    </div>
                    <div className="text-sm font-bold text-navy-900 mt-0.5">
                      {formatMiles(route.total_distance_miles)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      Est. Duration
                    </div>
                    <div className="text-sm font-bold text-navy-900 mt-0.5">
                      {formatDuration(route.duration_seconds)}
                    </div>
                  </div>
                </div>

                {/* Risk Score & Overall Status */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${riskStyle.badgeBg} ${riskStyle.badgeText} ${riskStyle.badgeBorder}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${riskStyle.dot}`} />
                    {route.overall_route_risk} Risk
                  </span>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <Gauge className="w-3.5 h-3.5 text-sky-600" />
                    Avg Score:{' '}
                    <span className="text-navy-900 font-bold">
                      {route.average_risk_score != null
                        ? `${route.average_risk_score.toFixed(2)} / 5`
                        : 'N/A'}
                    </span>
                  </span>
                </div>

                {/* Risk Miles Breakdown */}
                <div className="grid grid-cols-5 gap-1 text-center text-[10px] pt-2 border-t border-slate-100">
                  <div className="rounded-lg bg-emerald-50/80 py-1.5 px-1">
                    <div className="font-bold text-emerald-800">
                      {route.low_risk_miles.toFixed(0)}
                    </div>
                    <div className="text-emerald-700">Low</div>
                  </div>
                  <div className="rounded-lg bg-yellow-50/80 py-1.5 px-1">
                    <div className="font-bold text-yellow-800">
                      {route.moderate_risk_miles.toFixed(0)}
                    </div>
                    <div className="text-yellow-700">Mod</div>
                  </div>
                  <div className="rounded-lg bg-orange-50/80 py-1.5 px-1">
                    <div className="font-bold text-orange-800">
                      {route.high_risk_miles.toFixed(0)}
                    </div>
                    <div className="text-orange-700">High</div>
                  </div>
                  <div className="rounded-lg bg-red-50/80 py-1.5 px-1">
                    <div className="font-bold text-red-800">
                      {route.severe_risk_miles.toFixed(0)}
                    </div>
                    <div className="text-red-700">Sev</div>
                  </div>
                  <div className="rounded-lg bg-red-950 py-1.5 px-1">
                    <div className="font-bold text-red-100">
                      {route.no_travel_risk_miles.toFixed(0)}
                    </div>
                    <div className="text-red-200">Stop</div>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {route.checkpoints?.length || 0} checkpoints
                </span>
                <span
                  className={`font-semibold inline-flex items-center gap-1 ${
                    isSelected ? 'text-teal-700' : 'text-slate-400'
                  }`}
                >
                  {isSelected ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Selected on Map
                    </>
                  ) : (
                    'Select Route →'
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
