"""
PeakSignal: Production Model Training & Serialization Script
Module: train_model.py

Trains the winning LightGBM Regressor pipeline for residential electricity demand forecasting,
calibrates seasonal hourly residual bias on October validation data, re-trains on Jan-Oct,
benchmarks on the held-out Nov-Dec test set, and exports the deployment bundle to:
- models/best_model_pipeline.pkl
"""

import sys
import time
from pathlib import Path
import pandas as pd
import numpy as np
import joblib

from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.metrics import mean_absolute_error
from lightgbm import LGBMRegressor


def wape(actual: pd.Series, predicted: pd.Series) -> float:
    """Computes Weighted Absolute Percentage Error (WAPE)."""
    return round(float((actual - predicted).abs().sum() / actual.sum() * 100), 2)


def evaluate_split(data: pd.DataFrame, pred_col: str, split_name: str = "Test") -> dict:
    """Computes multi-level metrics: House MAE, House WAPE, Group WAPE, and Peak WAPE."""
    hours_total = data['timestamp_uk'].nunique()
    hours_per_home = data.groupby('household')['timestamp_uk'].count()
    full_homes = hours_per_home[hours_per_home == hours_total].index

    # Aggregated feeder load (substation level)
    group = data[data['household'].isin(full_homes)].groupby('timestamp_uk')[['kwh', pred_col, 'hour']].agg({
        'kwh': 'sum',
        pred_col: 'sum',
        'hour': 'first'
    })

    # UK clock peak hours: 17:00, 18:00, 19:00 (5:00 - 8:00 PM)
    peak = group[group['hour'].isin([17, 18, 19])]

    mae = round(float(mean_absolute_error(data['kwh'], data[pred_col])), 4)
    h_wape = wape(data['kwh'], data[pred_col])
    g_wape = wape(group['kwh'], group[pred_col])
    p_wape = wape(peak['kwh'], peak[pred_col])

    return {
        "Split": split_name,
        "Model": pred_col,
        "House MAE": mae,
        "House WAPE (%)": h_wape,
        "Group WAPE (%)": g_wape,
        "Peak WAPE (%)": p_wape
    }


def train_and_export():
    start_time = time.time()
    print("==================================================================")
    print(" PeakSignal: Model Training & Deployment Pipeline")
    print("==================================================================")

    # 1. Load data
    data_path = Path("data/processed/hourly_2013_final.csv")
    if not data_path.exists():
        data_path = Path("../data/processed/hourly_2013_final.csv")
    if not data_path.exists():
        raise FileNotFoundError(f"Cleaned dataset not found at {data_path}")

    print(f"[1/6] Loading data from {data_path}...")
    df = pd.read_csv(data_path)
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df = df.sort_values(['household', 'timestamp']).reset_index(drop=True)

    # 2. Timezone localization (GMT/UTC to local UK clock time)
    print("[2/6] Converting timestamps to Europe/London clock time...")
    df['timestamp_uk'] = df['timestamp'].dt.tz_localize('UTC').dt.tz_convert('Europe/London')
    df['hour'] = df['timestamp_uk'].dt.hour
    df['dayofweek'] = df['timestamp_uk'].dt.dayofweek
    df['is_weekend'] = (df['dayofweek'] >= 5).astype(int)

    # 3. Leak-free feature engineering
    print("[3/6] Engineering per-household lag features and rolling baselines...")
    by_house = df.groupby('household')['kwh']
    df['lag_24'] = by_house.shift(24)
    df['lag_48'] = by_house.shift(48)
    df['lag_168'] = by_house.shift(168)
    df['rolling_mean_24'] = by_house.transform(lambda s: s.shift(24).rolling(24, min_periods=1).mean())

    w1 = by_house.shift(168 * 1)
    w2 = by_house.shift(168 * 2)
    w3 = by_house.shift(168 * 3)
    w4 = by_house.shift(168 * 4)
    df['avg_4week'] = pd.concat([w1, w2, w3, w4], axis=1).mean(axis=1)

    df_clean = df.dropna().reset_index(drop=True)
    print(f"      Clean dataset shape: {df_clean.shape} ({len(df_clean):,} samples)")

    # 4. Feature schema & Chronological Splits
    numeric_features = [
        'lag_24', 'lag_48', 'lag_168', 'rolling_mean_24',
        'is_weekend', 'holiday',
        'temp', 'apparent_temp', 'humidity', 'is_tou'
    ]
    categorical_features = ['hour', 'dayofweek', 'price_band', 'acorn_group']
    feature_cols = numeric_features + categorical_features
    target_col = 'kwh'

    train = df_clean[df_clean['timestamp'] < '2013-10-01']
    val = df_clean[(df_clean['timestamp'] >= '2013-10-01') & (df_clean['timestamp'] < '2013-11-01')].copy()
    test = df_clean[df_clean['timestamp'] >= '2013-11-01'].copy()

    print(f"[4/6] Chronological Splits: Train (Jan-Sep)={len(train):,}, Val (Oct)={len(val):,}, Test (Nov-Dec)={len(test):,}")

    # Build Pipeline
    preprocessor = ColumnTransformer(
        transformers=[
            ('num', StandardScaler(), numeric_features),
            ('cat', OneHotEncoder(drop='first', handle_unknown='ignore'), categorical_features)
        ]
    )

    lgbm_model = LGBMRegressor(
        n_estimators=200,
        learning_rate=0.05,
        num_leaves=31,
        min_child_samples=50,
        random_state=42,
        verbose=-1,
        n_jobs=-1
    )

    pipeline = Pipeline([
        ('preprocessor', preprocessor),
        ('model', lgbm_model)
    ])

    # Fit on Jan-Sep, evaluate on October to compute seasonal residual bias
    print("[5/6] Fitting pipeline on Jan-Sep training data...")
    pipeline.fit(train[feature_cols], train[target_col])
    val_preds = pipeline.predict(val[feature_cols])
    val['pred'] = val_preds

    # October hourly residual correction (seasonal winter lighting/heating bias)
    hour_correction = (val['kwh'] - val['pred']).groupby(val['hour']).mean().to_dict()

    val_res = evaluate_split(val, 'pred', 'October Val')
    print("      October Validation Result:", val_res)

    # Re-train on combined Jan-Oct before deployment to capture autumn transition
    train_and_val = df_clean[df_clean['timestamp'] < '2013-11-01']
    print(f"      Re-fitting LightGBM pipeline on combined Jan-Oct data ({len(train_and_val):,} rows)...")
    pipeline.fit(train_and_val[feature_cols], train_and_val[target_col])

    # Test evaluation
    raw_test_preds = pipeline.predict(test[feature_cols])
    corrected_test_preds = np.clip(raw_test_preds + test['hour'].map(hour_correction).values, 0, None)
    test['Raw LightGBM'] = raw_test_preds
    test['Final (corrected)'] = corrected_test_preds

    test_raw_res = evaluate_split(test, 'Raw LightGBM', 'Nov-Dec Test')
    test_corr_res = evaluate_split(test, 'Final (corrected)', 'Nov-Dec Test')

    print("\n---------------- Final Test Benchmark (Nov-Dec 2013) ----------------")
    benchmark_df = pd.DataFrame([test_raw_res, test_corr_res])
    print(benchmark_df.to_string(index=False))
    print("---------------------------------------------------------------------\n")

    # 6. Export deployment bundle
    print("[6/6] Serializing production deployment bundle...")
    bundle = {
        "pipeline": pipeline,
        "features": feature_cols,
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "hour_correction": hour_correction,
        "model_name": "LightGBM",
        "benchmark_test": test_corr_res
    }

    # Save to models/
    models_dir = Path("models")
    models_dir.mkdir(parents=True, exist_ok=True)
    pkl_dest = models_dir / "best_model_pipeline.pkl"
    joblib.dump(bundle, pkl_dest)
    print(f"      Saved: {pkl_dest} ({pkl_dest.stat().st_size / 1024:.1f} KB)")

    # Also save to root directory for convenient direct loading
    root_dest = Path("best_model_pipeline.pkl")
    joblib.dump(bundle, root_dest)
    print(f"      Saved: {root_dest} ({root_dest.stat().st_size / 1024:.1f} KB)")

    # Quick test inference check
    sample_row = test[feature_cols].iloc[:1]
    sample_actual = test[target_col].iloc[0]
    sample_hour = int(sample_row['hour'].iloc[0])
    raw_val = float(pipeline.predict(sample_row)[0])
    final_val = max(raw_val + hour_correction.get(sample_hour, 0.0), 0.0)

    print("\nInference Verification Test:")
    print(f"  Hour: {sample_hour} (UK Clock Time)")
    print(f"  Actual kWh:    {sample_actual:.4f}")
    print(f"  Predicted kWh: {final_val:.4f} (Raw: {raw_val:.4f}, Hour Correction: {hour_correction.get(sample_hour, 0.0):+.4f})")
    print(f"  Total pipeline run time: {round(time.time() - start_time, 1)} seconds.")
    print("==================================================================")
    print(" Model Training & Export Complete! API is ready to serve.")
    print("==================================================================")


if __name__ == "__main__":
    train_and_export()
