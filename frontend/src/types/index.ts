export interface DemandPredictionInput {
  lag_24: number;
  lag_48: number;
  lag_168: number;
  rolling_mean_24: number;
  is_weekend: number;
  holiday: number;
  temp: number;
  apparent_temp: number;
  humidity: number;
  is_tou: number;
  hour: number;
  dayofweek: number;
  price_band: 'Normal' | 'Flat' | 'Low' | 'High';
  acorn_group: 'Affluent' | 'Comfortable';
}

export interface DemandPredictionResponse {
  predicted_kwh: number;
  raw_model_prediction: number;
  hour_correction_applied: number;
  is_peak_period: boolean;
  tariff_type: string;
  hour: number;
  price_band: string;
  acorn_group: string;
  model_used: string;
  prediction_id?: number | null;
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  features_count: number;
  hour_corrections_count: number;
}

export interface ModelInfoResponse {
  model_name: string;
  features: string[];
  seasonal_hour_corrections: Record<string, number>;
  peak_hours_uk: number[];
  training_protocol: string;
}

export interface OverviewSeriesPoint {
  timestamp: string;
  label: string;
  actual_kwh: number;
  predicted_kwh: number;
  hour: number;
  temp: number;
  is_peak: boolean;
}

export interface OverviewResponse {
  kpis: {
    latest_actual_kwh: number;
    latest_timestamp: string;
    next_hour_forecast_kwh: number;
    next_hour_timestamp: string;
    demand_change_pct: number;
    sample_household: string;
    dataset_households: number;
    dataset_rows: number;
    dataset_mean_kwh: number;
  };
  actual_vs_predicted: OverviewSeriesPoint[];
  hourly_distribution: {
    hour: number;
    label: string;
    mean_kwh: number;
    median_kwh: number;
    max_kwh: number;
    is_peak: boolean;
  }[];
  weekly_pattern: {
    day: string;
    avg_kwh: number;
    peak_kwh: number;
  }[];
  peak_vs_offpeak: {
    period: string;
    mean_kwh: number;
  }[];
}

export interface ExplorerResponse {
  rows_matched: number;
  hourly: { hour: number; label: string; mean_kwh: number }[];
  daily: { date: string; mean_kwh: number; max_kwh: number }[];
  monthly: { month: string; mean_kwh: number; total_kwh: number }[];
  weekday_vs_weekend: {
    hour: number;
    label: string;
    weekday_kwh: number;
    weekend_kwh: number;
  }[];
  heatmap: {
    dayofweek: number;
    day: string;
    hour: number;
    mean_kwh: number;
  }[];
  insights: string[];
}

export interface PeakLoadResponse {
  summary: {
    peak_hour_avg_kwh: number;
    peak_hour: number;
    lowest_hour_avg_kwh: number;
    lowest_hour: number;
    single_meter_max_kwh: number;
    elevated_threshold: number;
    critical_threshold: number;
    critical_days_count: number;
    elevated_days_count: number;
  };
  hourly_profile: {
    hour: number;
    label: string;
    mean_kwh: number;
    status: 'Normal' | 'Elevated' | 'Critical';
  }[];
  daily_peaks_recent: {
    date: string;
    daily_mean_kwh: number;
    peak_period_kwh: number;
    single_household_max_kwh: number;
    status: 'Normal' | 'Elevated' | 'Critical';
  }[];
  high_demand_alerts: {
    date: string;
    peak_period_kwh: number;
    daily_mean_kwh: number;
    severity: 'Elevated' | 'Critical';
  }[];
}

export interface ModelMetricRow {
  model: string;
  house_mae: number;
  house_wape: number;
  house_rmse: number;
  house_r2: number;
  group_wape: number;
  peak_wape: number;
}

export interface SamplePreset {
  name: string;
  household: string;
  timestamp: string;
  actual_kwh: number;
  features: DemandPredictionInput;
}

export interface ModelInsightsResponse {
  selected_model: string;
  splits: {
    train: { period: string; samples: number };
    validation: { period: string; samples: number };
    test: { period: string; samples: number };
  };
  validation_leaderboard: ModelMetricRow[];
  test_benchmark: ModelMetricRow[];
  feature_importance: { feature: string; importance: number }[];
  hour_correction_curve: { hour: number; label: string; correction_kwh: number }[];
  scatter_sample: { actual: number; predicted: number; residual: number; hour: number }[];
  residual_histogram: { bin: string; midpoint: number; count: number }[];
  presets: SamplePreset[];
}

export interface PredictionHistoryRecord {
  id: number;
  created_at: string;
  source: string;
  predicted_kwh: number;
  raw_model_prediction: number;
  hour_correction_applied: number;
  is_peak_period: boolean;
  model_used: string;
  actual_kwh: number | null;
  absolute_error: number | null;
  input_features: DemandPredictionInput;
}

export interface PredictionHistoryResponse {
  total: number;
  records: PredictionHistoryRecord[];
}
