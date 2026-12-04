-- ============================================================================
-- PeakSignal MySQL 8.0.16+ Normalized Database Schema
-- Requires MySQL 8.0.16+ for enforced CHECK constraints.
-- Run: mysql -u root -p < schema.sql
-- ============================================================================

CREATE DATABASE IF NOT EXISTS peaksignal
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE peaksignal;

-- 1. Users & Roles (planner = full CRUD, analyst = read-only)
CREATE TABLE IF NOT EXISTS users (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    username     VARCHAR(64)  NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    role         VARCHAR(16)  NOT NULL,
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT chk_users_role CHECK (role IN ('planner', 'analyst'))
) ENGINE=InnoDB;

-- Seed default users (idempotent)
INSERT IGNORE INTO users (id, username, display_name, role) VALUES
    (1, 'planner_default', 'Grid Planner', 'planner'),
    (2, 'analyst_default', 'Grid Analyst', 'analyst');

-- 2. Reference Household Metadata (180 London Smart Meter Trial meters)
CREATE TABLE IF NOT EXISTS households (
    household_id VARCHAR(32) PRIMARY KEY,
    acorn_group  VARCHAR(32) NOT NULL,
    is_tou       TINYINT     NOT NULL,
    CONSTRAINT chk_households_tou CHECK (is_tou IN (0, 1))
) ENGINE=InnoDB;

-- 3. Pre-aggregated 24-hour Diurnal Profile per Household
CREATE TABLE IF NOT EXISTS household_hourly_profiles (
    household_id VARCHAR(32)   NOT NULL,
    hour         TINYINT       NOT NULL,
    mean_kwh     DECIMAL(10,4) NOT NULL,
    max_kwh      DECIMAL(10,4) NOT NULL,
    PRIMARY KEY (household_id, hour),
    CONSTRAINT chk_hh_profile_hour CHECK (hour BETWEEN 0 AND 23),
    CONSTRAINT chk_hh_profile_vals CHECK (mean_kwh >= 0 AND max_kwh >= 0),
    CONSTRAINT fk_hh_profile_household
        FOREIGN KEY (household_id) REFERENCES households(household_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Pre-aggregated Household Peak & Overall Demand Stats (3NF: demographics stay in households)
CREATE TABLE IF NOT EXISTS household_peak_stats (
    household_id       VARCHAR(32)   PRIMARY KEY,
    overall_mean_kwh   DECIMAL(10,4) NOT NULL,
    peak_hour_mean_kwh DECIMAL(10,4) NOT NULL,
    max_kwh            DECIMAL(10,4) NOT NULL,
    CONSTRAINT chk_hh_stats_vals CHECK (
        overall_mean_kwh >= 0 AND peak_hour_mean_kwh >= 0 AND max_kwh >= 0
    ),
    CONSTRAINT fk_hh_stats_household
        FOREIGN KEY (household_id) REFERENCES households(household_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Named Residential Portfolios
CREATE TABLE IF NOT EXISTS portfolios (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    portfolio_name        VARCHAR(120)  NOT NULL,
    allocated_capacity_kw DECIMAL(10,2) NOT NULL DEFAULT 50.00,
    is_active             TINYINT       NOT NULL DEFAULT 1,
    is_deleted            TINYINT(1)    NOT NULL DEFAULT 0,
    deleted_at            DATETIME      NULL,
    created_by            INT           NOT NULL DEFAULT 1,
    created_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_portfolios_cap     CHECK (allocated_capacity_kw > 0),
    CONSTRAINT chk_portfolios_active  CHECK (is_active IN (0, 1)),
    CONSTRAINT chk_portfolios_deleted CHECK (is_deleted IN (0, 1)),
    CONSTRAINT fk_portfolios_user
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_port_deleted ON portfolios(is_deleted, deleted_at);

-- 6. Junction Table: Portfolio <-> Households (M:N)
CREATE TABLE IF NOT EXISTS portfolio_households (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    portfolio_id INT         NOT NULL,
    household_id VARCHAR(32) NOT NULL,
    added_at     DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_portfolio_household UNIQUE (portfolio_id, household_id),
    CONSTRAINT fk_ph_portfolio
        FOREIGN KEY (portfolio_id) REFERENCES portfolios(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_ph_household
        FOREIGN KEY (household_id) REFERENCES households(household_id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE INDEX idx_ph_portfolio ON portfolio_households(portfolio_id);

-- 7. Prediction History Ledger (core forecast output)
CREATE TABLE IF NOT EXISTS prediction_history (
    id                      INT AUTO_INCREMENT PRIMARY KEY,
    created_by              INT           NOT NULL DEFAULT 1,
    created_at              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    source                  VARCHAR(40)   NOT NULL DEFAULT 'live_forecast',
    predicted_kwh           DECIMAL(10,4) NOT NULL,
    raw_model_prediction    DECIMAL(10,4) NOT NULL,
    hour_correction_applied DECIMAL(10,4) NOT NULL,
    is_peak_period          TINYINT       NOT NULL,
    model_used              VARCHAR(80)   NOT NULL,
    actual_kwh              DECIMAL(10,4) NULL,
    is_deleted              TINYINT(1)    NOT NULL DEFAULT 0,
    deleted_at              DATETIME      NULL,
    delete_batch_id         VARCHAR(64)   NULL,
    CONSTRAINT chk_pred_values CHECK (
        predicted_kwh >= 0 AND (actual_kwh IS NULL OR actual_kwh >= 0)
    ),
    CONSTRAINT chk_pred_peak    CHECK (is_peak_period IN (0, 1)),
    CONSTRAINT chk_pred_deleted CHECK (is_deleted IN (0, 1)),
    CONSTRAINT fk_pred_user
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_pred_deleted ON prediction_history(is_deleted, deleted_at);
CREATE INDEX idx_pred_batch   ON prediction_history(delete_batch_id);

-- 8. Normalized Prediction Input Features (1:1 with prediction_history; replaces input_json)
CREATE TABLE IF NOT EXISTS prediction_inputs (
    prediction_id   INT           PRIMARY KEY,
    lag_24          DECIMAL(10,4) NOT NULL,
    lag_48          DECIMAL(10,4) NOT NULL,
    lag_168         DECIMAL(10,4) NOT NULL,
    rolling_mean_24 DECIMAL(10,4) NOT NULL,
    is_weekend      TINYINT       NOT NULL,
    holiday         TINYINT       NOT NULL,
    temp            DECIMAL(6,2)  NOT NULL,
    apparent_temp   DECIMAL(6,2)  NOT NULL,
    humidity        DECIMAL(4,3)  NOT NULL,
    is_tou          TINYINT       NOT NULL,
    hour            TINYINT       NOT NULL,
    dayofweek       TINYINT       NOT NULL,
    price_band      VARCHAR(16)   NOT NULL,
    acorn_group     VARCHAR(32)   NOT NULL,
    CONSTRAINT chk_pi_lags     CHECK (lag_24 >= 0 AND lag_48 >= 0 AND lag_168 >= 0 AND rolling_mean_24 >= 0),
    CONSTRAINT chk_pi_flags    CHECK (is_weekend IN (0, 1) AND holiday IN (0, 1) AND is_tou IN (0, 1)),
    CONSTRAINT chk_pi_humidity CHECK (humidity BETWEEN 0.000 AND 1.000),
    CONSTRAINT chk_pi_hour     CHECK (hour BETWEEN 0 AND 23),
    CONSTRAINT chk_pi_dow      CHECK (dayofweek BETWEEN 0 AND 6),
    CONSTRAINT fk_pi_prediction
        FOREIGN KEY (prediction_id) REFERENCES prediction_history(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. Scenario Simulation Runs
CREATE TABLE IF NOT EXISTS scenario_runs (
    id                     INT AUTO_INCREMENT PRIMARY KEY,
    portfolio_id           INT           NULL,
    created_by             INT           NOT NULL DEFAULT 1,
    scenario_name          VARCHAR(120)  NOT NULL,
    scenario_type          VARCHAR(32)   NOT NULL,
    baseline_prediction    DECIMAL(10,4) NOT NULL,
    scenario_prediction    DECIMAL(10,4) NOT NULL,
    absolute_difference    DECIMAL(10,4) NOT NULL,
    percentage_difference  DECIMAL(8,2)  NOT NULL,
    is_peak_period         TINYINT       NOT NULL DEFAULT 0,
    is_festival_adjustment TINYINT       NOT NULL DEFAULT 0,
    festival_note          TEXT          NULL,
    is_deleted             TINYINT(1)    NOT NULL DEFAULT 0,
    deleted_at             DATETIME      NULL,
    created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_sr_type CHECK (
        scenario_type IN ('normal','rainy','hot','cold','festival','weekend','custom','capacity','reduction','scaling')
    ),
    CONSTRAINT chk_sr_preds   CHECK (baseline_prediction >= 0 AND scenario_prediction >= 0),
    CONSTRAINT chk_sr_flags   CHECK (is_peak_period IN (0, 1) AND is_festival_adjustment IN (0, 1)),
    CONSTRAINT chk_sr_deleted CHECK (is_deleted IN (0, 1)),
    CONSTRAINT fk_sr_portfolio
        FOREIGN KEY (portfolio_id) REFERENCES portfolios(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_sr_user
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_scen_deleted ON scenario_runs(is_deleted, deleted_at);

-- 10. Scenario Parameters (1:1 with scenario_runs; typed columns only, no JSON or key-value)
-- Type-specific columns are nullable because each scenario_type only populates its relevant
-- parameters (e.g. festival_name/festival_adjustment_pct for 'festival', temp/humidity for weather).
CREATE TABLE IF NOT EXISTS scenario_parameters (
    run_id                  INT           PRIMARY KEY,
    temp                    DECIMAL(6,2)  NULL,
    apparent_temp           DECIMAL(6,2)  NULL,
    humidity                DECIMAL(4,3)  NULL,
    is_weekend              TINYINT       NULL,
    holiday                 TINYINT       NULL,
    festival_name           VARCHAR(120)  NULL,
    festival_adjustment_pct DECIMAL(6,2)  NULL,
    baseline_kwh            DECIMAL(10,4) NULL,
    current_capacity_kw     DECIMAL(10,2) NULL,
    alternative_capacity_kw DECIMAL(10,2) NULL,
    demand_reduction_pct    DECIMAL(6,2)  NULL,
    current_households      INT           NULL,
    additional_households   INT           NULL,
    total_households        INT           NULL,
    CONSTRAINT chk_sp_flags CHECK (
        (is_weekend IS NULL OR is_weekend IN (0, 1))
        AND (holiday IS NULL OR holiday IN (0, 1))
    ),
    CONSTRAINT fk_sp_run
        FOREIGN KEY (run_id) REFERENCES scenario_runs(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. Scenario Result Metrics (1:1 per run; each scenario evaluates one target hour)
CREATE TABLE IF NOT EXISTS scenario_result_metrics (
    run_id                   INT           PRIMARY KEY,
    target_hour              TINYINT       NOT NULL,
    dayofweek                TINYINT       NOT NULL,
    price_band               VARCHAR(16)   NOT NULL,
    acorn_group              VARCHAR(32)   NOT NULL,
    effective_capacity_kw    DECIMAL(10,2) NOT NULL,
    scenario_utilization_pct DECIMAL(8,2)  NOT NULL,
    scenario_headroom_kw     DECIMAL(10,2) NOT NULL,
    CONSTRAINT chk_srm_hour CHECK (target_hour BETWEEN 0 AND 23),
    CONSTRAINT chk_srm_dow  CHECK (dayofweek BETWEEN 0 AND 6),
    CONSTRAINT chk_srm_cap  CHECK (effective_capacity_kw > 0),
    CONSTRAINT fk_srm_run
        FOREIGN KEY (run_id) REFERENCES scenario_runs(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12. Pre-aggregated 2013 Smart Meter Slice Table for Explorer & Peak Load Queries
CREATE TABLE IF NOT EXISTS explorer_daily_hourly_agg (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    obs_date    DATE          NOT NULL,
    month_label CHAR(7)       NOT NULL,
    dayofweek   TINYINT       NOT NULL,
    hour        TINYINT       NOT NULL,
    is_weekend  TINYINT       NOT NULL,
    is_peak     TINYINT       NOT NULL,
    is_tou      TINYINT       NOT NULL,
    acorn_group VARCHAR(32)   NOT NULL,
    sum_kwh     DECIMAL(12,4) NOT NULL,
    max_kwh     DECIMAL(10,4) NOT NULL,
    row_count   INT           NOT NULL,
    CONSTRAINT chk_exp_dow   CHECK (dayofweek BETWEEN 0 AND 6),
    CONSTRAINT chk_exp_hour  CHECK (hour BETWEEN 0 AND 23),
    CONSTRAINT chk_exp_flags CHECK (is_weekend IN (0, 1) AND is_peak IN (0, 1) AND is_tou IN (0, 1)),
    CONSTRAINT chk_exp_vals  CHECK (row_count > 0 AND max_kwh >= 0)
) ENGINE=InnoDB;

CREATE INDEX idx_explorer_date    ON explorer_daily_hourly_agg(obs_date);
CREATE INDEX idx_explorer_filters ON explorer_daily_hourly_agg(is_tou, acorn_group, obs_date);

-- 13. Read-only cache of precomputed analytics generated by seed.py;
--     all core operational and reference data is normalized in the tables above.
CREATE TABLE IF NOT EXISTS analytics_snapshots (
    cache_key  VARCHAR(64) PRIMARY KEY,
    payload_json JSON      NOT NULL,
    updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

