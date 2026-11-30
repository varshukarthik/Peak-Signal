// Portfolio & Scenario types for PeakSignal Residential Manager features

export interface AvailableHousehold {
  household_id: string;
  acorn_group: string;
  is_tou: number;
}

export interface PortfolioSummary {
  id: number;
  portfolio_name: string;
  household_count: number;
  allocated_capacity_kw: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PortfolioConfig {
  configured: boolean;
  id?: number;
  portfolio_name: string;
  household_count: number;
  allocated_capacity_kw?: number;
  is_active?: boolean;
  total_available: number;
  household_ids?: string[];
  created_at?: string;
  updated_at?: string;
  message?: string;
}

export interface CapacityAlert {
  severity: 'Critical' | 'Warning' | 'Info';
  type: string;
  message: string;
  remedy?: string;
}

export interface CapacityAdequacyResponse {
  portfolio_id: number | null;
  portfolio_name: string;
  monitored_households: number;
  total_available: number;
  coverage_pct: number;
  allocated_capacity_kw: number;
  coincident_peak_kw: number;
  per_hh_peak_avg_kw: number;
  headroom_kw: number;
  utilization_pct: number;
  status: 'Sufficient' | 'Limited Headroom' | 'Exceeded';
  status_description: string;
  alerts: CapacityAlert[];
  measurement_note: string;
}

export interface PeakContributor {
  rank: number;
  household_id: string;
  acorn_group: string | null;
  tariff: string | null;
  peak_draw_kw: number;
  overall_mean_kw: number;
  max_observed_kw: number;
  peak_to_average_ratio: number;
  portfolio_peak_share_pct: number;
}

export interface PeakContributorsResponse {
  portfolio_household_count: number;
  portfolio_coincident_peak_kw: number;
  portfolio_name: string;
  total_households: number;
  portfolio_peak_kw: number;
  top_contributors: PeakContributor[];
  contributors: PeakContributor[];
  insights: string[];
}

export interface HouseholdHourlyPoint {
  hour: number;
  label: string;
  household_kwh: number;
  portfolio_avg_kwh: number;
  is_peak: boolean;
}

export interface HouseholdDemandProfile {
  found: boolean;
  household_id: string;
  acorn_group: string;
  tariff: string;
  stats: {
    daily_mean_kwh: number;
    peak_hour: number;
    peak_kwh: number;
    peak_to_mean_ratio: number;
  };
  classification: {
    vs_portfolio: 'Higher' | 'Lower' | 'Similar';
    is_peak_contributor: boolean;
    demand_pattern: 'Variable' | 'Consistent';
  };
  hourly_profile: HouseholdHourlyPoint[];
  error?: string;
}

export interface PortfolioInsights {
  monitored_households: number;
  total_available: number;
  coverage_pct: number;
  per_hh_peak_avg_kwh: number;
  est_aggregate_peak_kwh: number;
  per_hh_daily_avg_kwh: number;
  insights: string[];
  portfolio_name: string;
}

export type ScenarioType =
  | 'normal'
  | 'rainy'
  | 'hot'
  | 'cold'
  | 'festival'
  | 'weekend'
  | 'custom'
  | 'capacity'
  | 'reduction'
  | 'scaling';

export interface ScenarioRunRequest {
  scenario_name: string;
  scenario_type: ScenarioType;
  // Base features
  lag_24?: number;
  lag_48?: number;
  lag_168?: number;
  rolling_mean_24?: number;
  is_weekend?: number;
  holiday?: number;
  temp?: number;
  apparent_temp?: number;
  humidity?: number;
  is_tou?: number;
  hour?: number;
  dayofweek?: number;
  price_band?: string;
  acorn_group?: string;
  // Scenario overrides
  scenario_temp?: number;
  scenario_apparent_temp?: number;
  scenario_humidity?: number;
  scenario_is_weekend?: number;
  scenario_holiday?: number;
  // Festival
  festival_name?: string;
  festival_adjustment_pct?: number;
  // Phase 2 Capacity & Sizing Scenarios
  scenario_capacity_kw?: number;
  demand_reduction_pct?: number;
  additional_household_count?: number;
  // Options
  save_to_history?: boolean;
  portfolio_id?: number;
}

export interface ScenarioRunResult {
  run_id: number | null;
  scenario_name: string;
  scenario_type: ScenarioType;
  baseline_prediction_kwh: number;
  scenario_prediction_kwh: number;
  absolute_difference_kwh: number;
  percentage_difference: number;
  is_peak_period: boolean;
  is_festival_adjustment: boolean;
  festival_note: string | null;
  effective_capacity_kw?: number;
  scenario_utilization_pct?: number;
  scenario_headroom_kw?: number;
  capacity_analysis?: {
    effective_capacity_kw: number;
    scenario_peak_kw: number;
    scenario_headroom_kw: number;
    scenario_utilization_pct: number;
    capacity_status: 'Sufficient' | 'Limited Headroom' | 'Exceeded';
  };
  scenario_parameters: Record<string, unknown>;
  hour: number;
  saved_to_history: boolean;
}

export interface ScenarioRun {
  id: number;
  portfolio_id: number | null;
  scenario_name: string;
  scenario_type: ScenarioType;
  baseline_prediction: number;
  scenario_prediction: number;
  absolute_difference: number;
  percentage_difference: number;
  is_peak_period: boolean;
  is_festival_adjustment: boolean;
  festival_note: string | null;
  scenario_parameters: Record<string, unknown>;
  result_metadata: Record<string, unknown>;
  created_at: string;
}

export interface ScenarioHistoryResponse {
  total: number;
  records: ScenarioRun[];
}

export interface CapacityPlanReport {
  generated_at: string;
  portfolio: CapacityAdequacyResponse;
  peak_analysis: PeakContributorsResponse;
  recent_scenarios: Array<{
    name: string;
    type: string;
    baseline_kwh: number;
    scenario_kwh: number;
    delta_pct: number;
    is_illustrative: boolean;
  }>;
  methodology: {
    dataset: string;
    interval: string;
    peak_definition: string;
    coincident_aggregation: string;
  };
}
