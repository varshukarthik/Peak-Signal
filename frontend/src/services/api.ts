import axios from 'axios';
import type {
  DemandPredictionInput,
  DemandPredictionResponse,
  ExplorerResponse,
  HealthResponse,
  ModelInfoResponse,
  ModelInsightsResponse,
  OverviewResponse,
  PeakLoadResponse,
  PredictionHistoryResponse,
  SamplePreset,
} from '../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (err.code === 'ECONNABORTED') {
      return 'Request timed out while waiting for the PeakSignal FastAPI server.';
    }
    if (!err.response) {
      return `Unable to reach PeakSignal API at ${API_BASE_URL}. Ensure the FastAPI server is running (uvicorn main:app --port 8000).`;
    }
    const detail = err.response.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map((d) => `${d.loc?.join('.')}: ${d.msg}`).join('; ');
    }
    return `API error (${err.response.status}): ${err.response.statusText}`;
  }
  return err instanceof Error ? err.message : 'An unexpected error occurred.';
}

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/api/status');
  return data;
}

export async function getModelInfo(): Promise<ModelInfoResponse> {
  const { data } = await apiClient.get<ModelInfoResponse>('/model-info');
  return data;
}

export async function predictDemand(
  payload: DemandPredictionInput,
  options: { saveHistory?: boolean; source?: string } = {}
): Promise<DemandPredictionResponse> {
  const { saveHistory = true, source = 'live_forecast' } = options;
  const { data } = await apiClient.post<DemandPredictionResponse>(
    '/predict',
    payload,
    {
      params: { save_history: saveHistory, source },
    }
  );
  return data;
}

export async function getOverviewAnalytics(): Promise<OverviewResponse> {
  const { data } = await apiClient.get<OverviewResponse>('/analytics/overview');
  return data;
}

export async function getExplorerAnalytics(params: {
  start_date?: string;
  end_date?: string;
  tariff?: string;
  acorn?: string;
}): Promise<ExplorerResponse> {
  const { data } = await apiClient.get<ExplorerResponse>('/analytics/explorer', {
    params,
  });
  return data;
}

export async function getPeakLoadAnalytics(params: {
  elevated_threshold: number;
  critical_threshold: number;
}): Promise<PeakLoadResponse> {
  const { data } = await apiClient.get<PeakLoadResponse>('/analytics/peak-load', {
    params,
  });
  return data;
}

export async function getModelInsights(): Promise<ModelInsightsResponse> {
  const { data } = await apiClient.get<ModelInsightsResponse>('/analytics/model-insights');
  return data;
}

export async function getSamplePresets(): Promise<SamplePreset[]> {
  const { data } = await apiClient.get<{ presets: SamplePreset[] }>('/analytics/presets');
  return data.presets;
}

export async function getPredictionHistory(params: {
  limit?: number;
  offset?: number;
  search?: string;
  peak_only?: boolean;
}): Promise<PredictionHistoryResponse> {
  const { data } = await apiClient.get<PredictionHistoryResponse>('/predictions/history', {
    params,
  });
  return data;
}

export async function updatePredictionActual(id: number, actual_kwh: number): Promise<void> {
  await apiClient.patch(`/predictions/history/${id}/actual`, { actual_kwh });
}

export async function deletePredictionRecord(id: number): Promise<void> {
  await apiClient.delete(`/predictions/history/${id}`);
}

export async function clearPredictionHistory(): Promise<void> {
  await apiClient.delete('/predictions/history');
}
