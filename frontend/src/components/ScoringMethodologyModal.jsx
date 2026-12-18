import React from 'react';
import { X, ShieldCheck } from 'lucide-react';

export default function ScoringMethodologyModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/65 backdrop-blur-sm">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-center justify-between sticky top-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-400" />
            <h2 className="text-base font-bold">
              Weather Risk Scoring &amp; Recommendation Methodology
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-navy-800 text-slate-300 hover:text-white"
            aria-label="Close methodology modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs sm:text-sm text-slate-700">
          <div>
            <h3 className="font-bold text-navy-900 mb-2">
              1. Exact Weather Thresholds
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">Risk (Score)</th>
                    <th className="px-3 py-2 text-left">Wind (mph)</th>
                    <th className="px-3 py-2 text-left">Rainfall (in/hr)</th>
                    <th className="px-3 py-2 text-left">Snowfall (in/hr)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-3 py-2 font-bold text-emerald-700">Low (1)</td>
                    <td className="px-3 py-2">&lt; 25</td>
                    <td className="px-3 py-2">&lt; 0.10</td>
                    <td className="px-3 py-2">&lt; 0.5</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-bold text-yellow-700">Moderate (2)</td>
                    <td className="px-3 py-2">25 – 34</td>
                    <td className="px-3 py-2">0.10 – 0.24</td>
                    <td className="px-3 py-2">0.5 – 0.9</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-bold text-orange-700">High (3)</td>
                    <td className="px-3 py-2">35 – 44</td>
                    <td className="px-3 py-2">0.25 – 0.49</td>
                    <td className="px-3 py-2">1.0 – 1.9</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-bold text-red-700">Severe (4)</td>
                    <td className="px-3 py-2">45 – 54</td>
                    <td className="px-3 py-2">0.50 – 1.00</td>
                    <td className="px-3 py-2">2.0 – 3.0</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-bold text-red-900">No Travel (5)</td>
                    <td className="px-3 py-2">&ge; 55</td>
                    <td className="px-3 py-2">&gt; 1.00</td>
                    <td className="px-3 py-2">&gt; 3.0</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-navy-900 mb-1.5">
              2. Truck Load Escalation Rules
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Wind &ge; 55 mph:</strong> No Travel for any load weight.
              </li>
              <li>
                <strong>Wind 45–54 mph + Load &gt; 30,000 lb:</strong> Escalated to{' '}
                <span className="font-semibold text-red-900">No Travel</span>.
              </li>
              <li>
                <strong>Wind 35–44 mph + Load &gt; 40,000 lb:</strong> Escalated to{' '}
                <span className="font-semibold text-red-600">Severe</span>.
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-bold text-navy-900 mb-1.5">
              3. Distance-Weighted Route Score
            </h3>
            <p className="leading-relaxed">
              Each checkpoint covers a corridor segment extending halfway to the adjacent
              checkpoints so all segments sum to total route distance. The overall checkpoint
              risk is the highest classification across load-adjusted wind, rainfall, and snowfall.
              Route average risk score is computed as{' '}
              <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs">
                sum(checkpoint_score &times; segment_miles) / evaluated_miles
              </code>{' '}
              on the 1.00–5.00 scale.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-navy-900 mb-1.5">
              4. Lexicographical Recommendation Priority
            </h3>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Exclude any route with <strong>No Travel</strong> exposure when a safe corridor exists.</li>
              <li>Fewest <strong>Severe-risk miles</strong>.</li>
              <li>Fewest <strong>High-risk miles</strong>.</li>
              <li>Lowest <strong>distance-weighted average risk score</strong>.</li>
              <li>Shortest <strong>estimated travel duration</strong>.</li>
            </ol>
            <p className="mt-2 text-xs text-slate-500">
              If all three routes contain No Travel checkpoints, the engine refuses to recommend any
              route and issues a dispatch hold warning.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
