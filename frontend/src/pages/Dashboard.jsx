import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  ShieldCheck,
  CloudLightning,
  Truck,
} from 'lucide-react';
import Header from '../components/Header';
import RouteInputForm from '../components/RouteInputForm';
import RecommendationBanner from '../components/RecommendationBanner';
import RouteComparisonCards from '../components/RouteComparisonCards';
import RouteMap from '../components/RouteMap';
import WeatherAnalytics from '../components/WeatherAnalytics';
import CheckpointTable from '../components/CheckpointTable';
import RouteHistoryDrawer from '../components/RouteHistoryDrawer';
import ScoringMethodologyModal from '../components/ScoringMethodologyModal';
import { useRoutePlanner } from '../hooks/useRoutePlanner';

export default function Dashboard() {
  const {
    evaluatedResult,
    selectedRoute,
    selectedRouteId,
    setSelectedRouteId,
    forecastOffsetHours,
    setForecastOffsetHours,
    loading,
    error,
    setError,
    successMessage,
    history,
    historyLoading,
    runRouteSearch,
    loadHistory,
  } = useRoutePlanner();

  const [historyOpen, setHistoryOpen] = useState(false);
  const [scoringOpen, setScoringOpen] = useState(false);

  const handleOpenHistory = () => {
    setHistoryOpen(true);
    loadHistory();
  };

  const handleReplaySearch = (histItem) => {
    runRouteSearch({
      origin: {
        name: histItem.origin_name,
        lat: histItem.origin_lat,
        lon: histItem.origin_lon,
      },
      destination: {
        name: histItem.destination_name,
        lat: histItem.destination_lat,
        lon: histItem.destination_lon,
      },
      departure_time: new Date().toISOString(),
      truck_load_lb: histItem.truck_load_lb,
      checkpoint_interval_miles: histItem.checkpoint_interval_miles,
      demo_mode: histItem.data_source?.includes('demo'),
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Header
        isMockData={Boolean(evaluatedResult?.is_mock_data)}
        hasResult={Boolean(evaluatedResult)}
        onOpenHistory={handleOpenHistory}
        onOpenScoringModal={() => setScoringOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <RouteInputForm onSubmit={runRouteSearch} loading={loading} />

        {/* Error Feedback */}
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Route Evaluation Failed</p>
                <p className="text-xs sm:text-sm text-red-800 mt-0.5">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold text-red-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Success Feedback */}
        {successMessage && !error && evaluatedResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <span className="text-[11px] text-emerald-700 font-semibold">
              Routing: {evaluatedResult.routing_source} · Weather: {evaluatedResult.weather_source}
            </span>
          </div>
        )}

        {/* Empty State */}
        {!evaluatedResult && !loading && (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-12 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-navy-900 text-teal-400 flex items-center justify-center shadow-sm mb-4">
              <Compass className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-navy-900">
              Ready to Evaluate Safe Freight Corridors
            </h3>
            <p className="text-sm text-slate-500 max-w-xl mx-auto mt-1.5">
              Enter your origin, destination, departure time, and truck load above—or select a
              quick corridor preset—to generate 3 alternative routes scored against arrival-time
              weather forecasts.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto mt-7 text-left">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
                <ShieldCheck className="w-5 h-5 text-teal-600 mb-2" />
                <div className="text-xs font-bold text-navy-900">Safety-First Ranking</div>
                <p className="text-xs text-slate-500 mt-1">
                  Lexicographical scoring prioritizes Severe and High-risk avoidance over raw travel time.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
                <Truck className="w-5 h-5 text-sky-600 mb-2" />
                <div className="text-xs font-bold text-navy-900">Load-Specific Rules</div>
                <p className="text-xs text-slate-500 mt-1">
                  Automatically enforces crosswind escalations for loads exceeding 30,000 lb and 40,000 lb.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
                <CloudLightning className="w-5 h-5 text-orange-500 mb-2" />
                <div className="text-xs font-bold text-navy-900">48h Forecast Heatmap</div>
                <p className="text-xs text-slate-500 mt-1">
                  Interactive Leaflet corridor heatmap synchronized with a 0–48 hour departure slider.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-4 animate-pulse">
            <div className="h-28 rounded-2xl bg-navy-900/10" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-48 rounded-2xl bg-slate-200" />
              <div className="h-48 rounded-2xl bg-slate-200" />
              <div className="h-48 rounded-2xl bg-slate-200" />
            </div>
            <div className="h-[420px] rounded-2xl bg-slate-200" />
          </div>
        )}

        {/* Main Results Dashboard */}
        {evaluatedResult && !loading && (
          <>
            <RecommendationBanner
              recommendation={evaluatedResult.recommendation}
              weatherStatus={evaluatedResult.weather_status}
              weatherError={evaluatedResult.weather_error}
              onSelectRoute={setSelectedRouteId}
            />

            <RouteComparisonCards
              routes={evaluatedResult.routes}
              selectedRouteId={selectedRoute?.route_id}
              onSelectRoute={setSelectedRouteId}
            />

            <RouteMap
              origin={evaluatedResult.origin}
              destination={evaluatedResult.destination}
              routes={evaluatedResult.routes}
              selectedRoute={selectedRoute}
              onSelectRoute={setSelectedRouteId}
              forecastOffsetHours={forecastOffsetHours}
            />

            <WeatherAnalytics
              routes={evaluatedResult.routes}
              selectedRoute={selectedRoute}
              departureTimeIso={evaluatedResult.departure_time}
              forecastOffsetHours={forecastOffsetHours}
              onChangeForecastOffset={setForecastOffsetHours}
              onOpenScoringModal={() => setScoringOpen(true)}
            />

            <CheckpointTable selectedRoute={selectedRoute} />
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500">
        Spotter Weather-Aware Truck Routing &middot; Powered by Open-Meteo Forecast &amp; OSRM / OpenRouteService
      </footer>

      <RouteHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={history}
        loading={historyLoading}
        onReplaySearch={handleReplaySearch}
      />

      <ScoringMethodologyModal
        open={scoringOpen}
        onClose={() => setScoringOpen(false)}
      />
    </div>
  );
}
