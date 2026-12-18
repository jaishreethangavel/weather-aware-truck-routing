import React from 'react';
import { X, History, Loader2, ShieldAlert, Award } from 'lucide-react';
import { formatDateTime, formatDuration, formatLoad, formatMiles } from '../utils/formatters';

export default function RouteHistoryDrawer({
  open,
  onClose,
  history,
  loading,
  onReplaySearch,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy-950/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-teal-400" />
            <h2 className="text-base font-bold">Saved Route Searches</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-navy-800 text-slate-300 hover:text-white"
            aria-label="Close history drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              Loading search history...
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-500">
              No saved route evaluations yet. Run a search to persist results in SQLite.
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-bold text-navy-900">
                    {item.origin_name} → {item.destination_name}
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold shrink-0">
                    {item.checkpoint_interval_miles} mi
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                  <span>Dep: {formatDateTime(item.departure_time)}</span>
                  <span>Load: {formatLoad(item.truck_load_lb)}</span>
                </div>

                {item.all_routes_unsafe ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    All routes flagged No Travel
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5">
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    {item.recommended_route_name}
                  </div>
                )}

                <div className="space-y-1 pt-1">
                  {item.routes_summary?.map((r) => (
                    <div
                      key={r.route_id}
                      className="flex items-center justify-between text-[11px] text-slate-600"
                    >
                      <span className="truncate max-w-[190px]">{r.route_name}</span>
                      <span>
                        {formatMiles(r.total_distance_miles)} · {formatDuration(r.duration_seconds)} ·{' '}
                        <strong>{r.overall_route_risk}</strong>
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onReplaySearch(item);
                    onClose();
                  }}
                  className="w-full mt-2 py-1.5 rounded-lg text-xs font-semibold bg-navy-900 hover:bg-navy-800 text-white transition-colors"
                >
                  Re-Evaluate This Corridor
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
