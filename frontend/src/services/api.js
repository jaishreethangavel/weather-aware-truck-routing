import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function searchLocations(query, demoMode = false) {
  const { data } = await apiClient.get('/locations/search/', {
    params: { q: query, demo_mode: demoMode },
  });
  return data;
}

export async function generateRoutes(payload) {
  const { data } = await apiClient.post('/routes/generate/', payload);
  return data;
}

export async function recommendRoutes(routes) {
  const { data } = await apiClient.post('/routes/recommend/', { routes });
  return data;
}

export async function fetchRouteHistory() {
  const { data } = await apiClient.get('/routes/history/');
  return data.history || [];
}

export async function fetchHealth() {
  const { data } = await apiClient.get('/health/');
  return data;
}

export default apiClient;
