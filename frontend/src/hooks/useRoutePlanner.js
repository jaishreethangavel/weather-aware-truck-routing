import { useState, useMemo, useCallback } from 'react';
import { generateRoutes, fetchRouteHistory } from '../services/api';
import { recalculateForForecastOffset } from '../utils/risk';

export function useRoutePlanner() {
  const [baseResult, setBaseResult] = useState(null);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [forecastOffsetHours, setForecastOffsetHours] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Recalculate active state whenever the 0-48h forecast slider moves
  const evaluatedResult = useMemo(() => {
    if (!baseResult) return null;
    return recalculateForForecastOffset(baseResult, forecastOffsetHours);
  }, [baseResult, forecastOffsetHours]);

  const selectedRoute = useMemo(() => {
    if (!evaluatedResult?.routes?.length) return null;
    return (
      evaluatedResult.routes.find((r) => r.route_id === selectedRouteId) ||
      evaluatedResult.routes.find((r) => r.is_recommended) ||
      evaluatedResult.routes[0]
    );
  }, [evaluatedResult, selectedRouteId]);

  const runRouteSearch = useCallback(async (formPayload) => {
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    setForecastOffsetHours(0);

    try {
      const data = await generateRoutes(formPayload);
      setBaseResult(data);
      const defaultId =
        data.recommendation?.recommended_route_id ||
        data.routes?.[0]?.route_id ||
        null;
      setSelectedRouteId(defaultId);
      setSuccessMessage(
        data.is_mock_data
          ? 'Routes evaluated using Simulated Demo Data.'
          : '3 alternative routes evaluated with live weather forecasts.'
      );
      return data;
    } catch (err) {
      const apiMsg =
        err.response?.data?.error ||
        err.response?.data?.details?.non_field_errors?.[0] ||
        err.message ||
        'Failed to generate and evaluate routes.';
      setError(apiMsg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const items = await fetchRouteHistory();
      setHistory(items);
    } catch {
      // Silently keep previous history on transient fetch issues
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  return {
    baseResult,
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
  };
}
