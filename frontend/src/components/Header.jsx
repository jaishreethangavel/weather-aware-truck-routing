import React from 'react';
import { Truck, History, Info, MapPin, BarChart3, Table2 } from 'lucide-react';

export default function Header({
  isMockData,
  hasResult,
  onOpenHistory,
  onOpenScoringModal,
}) {
  return (
    <header className="sticky top-0 z-30 bg-navy-900 text-white border-b border-navy-700/80 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Spotter Brand + App Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-sky-500 shadow-inner shrink-0">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-teal-400">
                  Spotter
                </span>
                {hasResult && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                      isMockData
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    }`}
                  >
                    {isMockData ? 'Demo Mode Data' : 'Live Forecast'}
                  </span>
                )}
              </div>
              <h1 className="text-sm sm:text-base font-bold text-white truncate">
                Weather-Aware Truck Routing
              </h1>
            </div>
          </div>

          {/* Navigation Links & Actions */}
          <nav className="flex items-center gap-1 sm:gap-2">
            {hasResult && (
              <div className="hidden md:flex items-center gap-1 mr-2 text-xs font-medium text-slate-300">
                <a
                  href="#route-overview"
                  className="px-2.5 py-1.5 rounded-lg hover:bg-navy-800 hover:text-white transition-colors"
                >
                  Routes
                </a>
                <a
                  href="#corridor-map"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-navy-800 hover:text-white transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-400" />
                  Map
                </a>
                <a
                  href="#weather-analytics"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-navy-800 hover:text-white transition-colors"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-sky-400" />
                  Analytics
                </a>
                <a
                  href="#checkpoint-table"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-navy-800 hover:text-white transition-colors"
                >
                  <Table2 className="w-3.5 h-3.5 text-teal-400" />
                  Checkpoints
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenScoringModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-navy-800 hover:bg-navy-700 text-slate-200 border border-navy-700 transition-colors"
            >
              <Info className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Risk Model</span>
            </button>

            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-navy-800 hover:bg-navy-700 text-slate-200 border border-navy-700 transition-colors"
            >
              <History className="w-3.5 h-3.5 text-teal-400" />
              <span className="hidden sm:inline">History</span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
