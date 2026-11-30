import axios from 'axios';
import { API_BASE_URL } from './api';
import type {
  AvailableHousehold,
  PortfolioConfig,
  PortfolioSummary,
  PortfolioInsights,
  CapacityAdequacyResponse,
  PeakContributorsResponse,
  HouseholdDemandProfile,
  CapacityPlanReport,
  ScenarioRunRequest,
  ScenarioRunResult,
  ScenarioHistoryResponse,
} from '../types/portfolio';

const client = axios.create({ baseURL: API_BASE_URL, timeout: 30000 });

export async function getPortfolio(): Promise<PortfolioConfig> {
  const { data } = await client.get('/api/portfolio');
  return data;
}

export async function getAllPortfolios(): Promise<PortfolioSummary[]> {
  const { data } = await client.get('/api/portfolios');
  return data;
}

export async function activatePortfolio(id: number): Promise<{ status: string; portfolio_id: number }> {
  const { data } = await client.post(`/api/portfolios/${id}/activate`);
  return data;
}

export async function deletePortfolio(id: number): Promise<{ status: string; portfolio_id: number }> {
  const { data } = await client.delete(`/api/portfolios/${id}`);
  return data;
}

export async function getAvailableHouseholds(): Promise<AvailableHousehold[]> {
  const { data } = await client.get('/api/portfolio/available-households');
  return data;
}

export async function savePortfolio(
  portfolio_name: string,
  household_count?: number,
  existing_id?: number,
  household_ids?: string[],
  allocated_capacity_kw?: number,
): Promise<PortfolioConfig> {
  const payload = {
    portfolio_name,
    household_count: household_count ?? (household_ids ? household_ids.length : 180),
    household_ids: household_ids ?? undefined,
    allocated_capacity_kw: allocated_capacity_kw ?? 50.0,
  };
  if (existing_id) {
    const { data } = await client.put(`/api/portfolio/${existing_id}`, payload);
    return data;
  }
  const { data } = await client.post('/api/portfolio', payload);
  return data;
}

export async function getPortfolioInsights(): Promise<PortfolioInsights> {
  const { data } = await client.get('/api/portfolio/insights');
  return data;
}

export async function getCapacityAdequacy(portfolio_id?: number): Promise<CapacityAdequacyResponse> {
  const { data } = await client.get('/api/portfolio/capacity', {
    params: portfolio_id ? { portfolio_id } : undefined,
  });
  return data;
}

export async function getPeakContributors(portfolio_id?: number, limit = 15): Promise<PeakContributorsResponse> {
  const { data } = await client.get('/api/portfolio/peak-contributors', {
    params: {
      ...(portfolio_id ? { portfolio_id } : {}),
      limit,
    },
  });
  return data;
}

export async function getHouseholdDemandProfile(householdId: string, portfolio_id?: number): Promise<HouseholdDemandProfile> {
  const { data } = await client.get(`/api/portfolio/households/${householdId}/profile`, {
    params: portfolio_id ? { portfolio_id } : undefined,
  });
  return data;
}

export async function getCapacityPlanningReport(portfolio_id?: number): Promise<CapacityPlanReport> {
  const { data } = await client.get('/api/reports/capacity-plan', {
    params: portfolio_id ? { portfolio_id } : undefined,
  });
  return data;
}

export async function runScenario(
  req: ScenarioRunRequest,
): Promise<ScenarioRunResult> {
  const { data } = await client.post('/api/scenarios/run', req);
  return data;
}

export async function getScenarioHistory(
  limit = 50,
  offset = 0,
): Promise<ScenarioHistoryResponse> {
  const { data } = await client.get('/api/scenarios/history', {
    params: { limit, offset },
  });
  return data;
}

export async function deleteScenarioRun(id: number): Promise<void> {
  await client.delete(`/api/scenarios/history/${id}`);
}
