import React, { useState, useMemo, useEffect } from 'react';
import { AlertTriangle, Filter } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';
import { getRiskStyle, RISK_LEVELS } from '../utils/risk';

export default function CheckpointTable({ selectedRoute }) {
  const [riskFilter, setRiskFilter] = useState('ALL');

  useEffect(() => {
    setRiskFilter('ALL');
  }, [selectedRoute?.route_id]);

  const checkpoints = selectedRoute?.checkpoints || [];
  const filtered = useMemo(() => {
    if (riskFilter === 'ALL') return checkpoints;
    return checkpoints.filter((cp) => cp.overall_risk === riskFilter);
  }, [checkpoints, riskFilter]);

  if (!selectedRoute) return null;

  return (
    <section
      id="checkpoint-table"
      className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-navy-900">
            Detailed Checkpoint Forecast Log — {selectedRoute.route_name}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {checkpoints.length} checkpoints evaluated at arrival-time forecast
          </p>
        </div>

        {/* Risk Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
          <button
            type="button"
            onClick={() => setRiskFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
              riskFilter === 'ALL'
                ? 'bg-navy-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({checkpoints.length})
          </button>
          {RISK_LEVELS.map((lvl) => {
            const count = checkpoints.filter((c) => c.overall_risk === lvl).length;
            if (count === 0 && riskFilter !== lvl) return null;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setRiskFilter(lvl)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  riskFilter === lvl
                    ? 'bg-navy-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {lvl} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
            <tr>
              <th className="px-4 py-3 text-left">CP #</th>
              <th className="px-4 py-3 text-left">Distance</th>
              <th className="px-4 py-3 text-left">Est. Arrival</th>
              <th className="px-4 py-3 text-right">Wind</th>
              <th className="px-4 py-3 text-right">Rain</th>
              <th className="px-4 py-3 text-right">Snow</th>
              <th className="px-4 py-3 text-left">Conditions</th>
              <th className="px-4 py-3 text-left">Risk Level</th>
              <th className="px-4 py-3 text-left">Load Rules</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                  <p className="font-medium text-slate-700">
                    No checkpoints match the <span className="font-bold">{riskFilter}</span> risk
                    filter on this route.
                  </p>
                  {riskFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setRiskFilter('ALL')}
                      className="mt-2 inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-navy-900 text-white hover:bg-navy-800 transition-colors"
                    >
                      Show All Checkpoints
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              filtered.map((cp) => {
                const style = getRiskStyle(cp.overall_risk);
                return (
                  <tr
                    key={cp.checkpoint_number}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-4 py-3 font-bold text-navy-900 whitespace-nowrap">
                      #{cp.checkpoint_number}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap font-medium">
                      {cp.distance_miles.toFixed(1)} mi
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatDateTime(cp.eta_iso)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                      {cp.wind_speed_mph != null ? `${cp.wind_speed_mph} mph` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                      {cp.rainfall_in_hr != null ? `${cp.rainfall_in_hr} in/hr` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                      {cp.snowfall_in_hr != null ? `${cp.snowfall_in_hr} in/hr` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {cp.weather_condition}
                      {cp.temperature_f != null ? ` · ${cp.temperature_f}°F` : ''}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style.badgeBg} ${style.badgeText} ${style.badgeBorder}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                        {cp.overall_risk}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 min-w-[190px]">
                      {cp.load_restrictions?.length > 0 ? (
                        <div className="inline-flex items-start gap-1 text-red-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{cp.load_restrictions[0]}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
