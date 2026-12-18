import React from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

export default function RecommendationBanner({
  recommendation,
  weatherStatus,
  weatherError,
  onSelectRoute,
}) {
  if (!recommendation) return null;

  const isAllUnsafe = recommendation.all_routes_unsafe;

  return (
    <div className="space-y-3">
      {/* Weather API limitation / unavailable notice */}
      {(weatherStatus === 'unavailable' || weatherStatus === 'partial') && weatherError && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Weather Forecast Notice ({weatherStatus})</p>
            <p className="text-amber-800 mt-0.5">{weatherError}</p>
          </div>
        </div>
      )}

      {isAllUnsafe ? (
        <div className="rounded-2xl border-2 border-red-800 bg-gradient-to-r from-red-950 via-red-900 to-navy-900 text-white p-5 shadow-lg">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-red-800/80 border border-red-500/40 shrink-0">
              <ShieldAlert className="w-6 h-6 text-red-200" />
            </div>
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-600 text-white">
                  Dispatch Hold — Unsafe
                </span>
                <h3 className="text-base sm:text-lg font-bold">
                  No Safe Route Currently Available
                </h3>
              </div>
              <p className="text-sm text-red-100 leading-relaxed">
                {recommendation.reason}
              </p>
              {recommendation.comparisons?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2">
                  {recommendation.comparisons.map((c) => (
                    <button
                      key={c.route_id}
                      type="button"
                      onClick={() => onSelectRoute?.(c.route_id)}
                      className="text-left rounded-xl bg-red-950/60 hover:bg-red-950/90 border border-red-700/60 px-3 py-2 text-xs transition-colors"
                    >
                      <div className="font-semibold text-white truncate">{c.route_name}</div>
                      <div className="text-red-200 mt-0.5">{c.summary}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-navy-900 via-navy-800 to-teal-950 text-white p-5 shadow-md">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-teal-500/20 border border-teal-400/40 shrink-0">
                <ShieldCheck className="w-6 h-6 text-teal-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-teal-500 text-navy-950">
                    Safest Recommended Route
                  </span>
                  {recommendation.estimated_time_difference && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-sky-200">
                      <Clock className="w-3 h-3" />
                      {recommendation.estimated_time_difference}
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-white mt-1.5">
                  {recommendation.recommended_route_name}
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
                  {recommendation.reason}
                </p>
              </div>
            </div>

            {recommendation.safety_advantages?.length > 0 && (
              <div className="lg:max-w-md bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 shrink-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                  Comparison Against Alternatives
                </p>
                {recommendation.safety_advantages.map((adv, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-1.5 text-xs text-slate-200"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                    <span>{adv}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
