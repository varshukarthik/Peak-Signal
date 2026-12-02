# Addendum v3 Phase 0 Baseline Inventory

Captured from `clarity-ui-restyling` (`bcae8c3`) prior to Addendum v3 changes.
Serves as the "before" visual archive and the no-functionality-removed contract.

## `index.html`
- **Screenshots:** `index_1440x900.png`, `index_1280x720.png`
- **Headings:** `Household demand & day-ahead telemetry`, `Actual vs. calibrated LightGBM day-ahead forecast (MAC000010)`, `Day-ahead forecast`, `Peak-period WAPE ? WAPE: Weighted Absolute Percentage Error: sum of absolute errors divided by total actual consumption (%), emphasizing high-demand hours.`, `Demand by hour (daily avg)`, `Monitored portfolio capacity`, `Capacity adequacy ? headroom: Remaining capacity margin between allocated capacity (C) and coincident peak draw (P): H = C - P.`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `24 Hours`, `48 Hours`, `72 Hours`

## `portfolio.html`
- **Screenshots:** `portfolio_1440x900.png`, `portfolio_1280x720.png`
- **Headings:** `Household portfolio & capacity`, `Capacity utilisation ? headroom: Remaining capacity margin between allocated capacity (C) and coincident peak draw (P): H = C - P.`, `Portfolio configuration & household selection`, `Top 10 peak contributors`, `Peak contributor breakdown`, `Active monitored household IDs (60)`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `+ New portfolio`, `Set active`, `Delete`, `Apply`, `Select filtered`, `Clear all`, `Save portfolio changes`
- **Form Labels:** `Saved portfolios (6)`, `Portfolio name`, `Allocated capacity (kW)`, `Quick select first N`, `Filter by MAC ID ? MAC: Unique anonymous smart-meter identifier assigned to each participating London household (e.g., MAC000010).`, `ACORN group ? ACORN: A Classification of Residential Neighbourhoods: UK demographic segmentation (Affluent vs Comfortable households).`, `Tariff contract ? ToU: Time-of-Use tariff where per-kWh pricing changes by time of day (higher during evening peak, lower overnight).`

## `forecast.html`
- **Screenshots:** `forecast_1440x900.png`, `forecast_1280x720.png`
- **Headings:** `Day-ahead household demand forecast`, `Benchmark household presets`, `Day-ahead demand inputs`, `Day-ahead inference output`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Reset to baseline`, `Winter Evening Peak (18:00) 2013-12-31 18:00 Actual: 2.121 kWh`, `Morning Ramp-Up (09:00) 2013-12-31 09:00 Actual: 1.220 kWh`, `Weekend Afternoon (14:00) 2013-12-29 14:00 Actual: 3.297 kWh`, `Overnight Baseload (03:00) 2013-12-31 03:00 Actual: 0.338 kWh`, `Preview only`, `Run and save to audit log`
- **Form Labels:** `Lag 24h (yesterday, kWh) ? lag: Past electricity consumption from at least 24 hours earlier (yesterday, 2 days ago, 7 days ago), preventing same-day data leakage.`, `Lag 48h (2 days ago, kWh)`, `Lag 168h (7 days ago, kWh)`, `24h rolling mean (kWh)`, `Temperature (°C)`, `Apparent temp (°C)`, `Humidity (0.00-1.00)`, `UK clock hour (0-23)`, `Day of week`, `Weekend flag (auto-derived)`, `UK bank holiday`, `Tariff contract ? ToU: Time-of-Use tariff where per-kWh pricing changes by time of day (higher during evening peak, lower overnight).`, `Price band`, `ACORN segment ? ACORN: A Classification of Residential Neighbourhoods: UK demographic segmentation (Affluent vs Comfortable households).`

## `simulator.html`
- **Screenshots:** `simulator_1440x900.png`, `simulator_1280x720.png`
- **Headings:** `What-if scenario simulator`, `Counterfactual sensitivity sliders`, `24-hour baseline vs. modified counterfactual`, `Planner scenario presets & audit runs`, `Scenario simulation audit log (5)`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Reset to baseline`, `Run ML counterfactual comparison`, `Normal conditions ✓ ML baseline with standard inputs. ML model`, `Rainy weather Manual planner adjustment (not ML) preset. Manual (not ML)`, `Hot / heatwave Manual planner adjustment (not ML) preset. Manual (not ML)`, `Cold weather ML counterfactual with sub-zero temp. ML model`, `Festival period Manual planner adjustment (not ML): +% surge. Manual (not ML)`, `Weekend / holiday Manual planner adjustment (not ML) preset. Manual (not ML)`, `Custom ML vector Configure weather/calendar manually for ML. ML model`, `Alt. capacity sizing Manual planner adjustment (not ML) kW check. Manual (not ML)`, `Demand management Manual planner adjustment (not ML): -% shave. Manual (not ML)`, `Portfolio scaling Manual planner adjustment (not ML): +homes. Manual (not ML)`, `Preview only`, `Run and save to audit log`, `Details`, `Delete`, `Details`, `Delete`, `Details`, `Delete`, `Details`, `Delete`, `Details`, `Delete`, `Previous`, `Next`
- **Form Labels:** `Tariff structure ? ToU: Time-of-Use tariff where per-kWh pricing changes by time of day (higher during evening peak, lower overnight).`, `Price band`, `Scenario label`, `Target UK clock hour (0-23)`, `Scenario temp (°C)`, `Humidity (0 - 1)`

## `explorer.html`
- **Screenshots:** `explorer_1440x900.png`, `explorer_1280x720.png`
- **Headings:** `Historical demand explorer (2013 trial)`, `24-hour diurnal load curve`, `Weekday vs. weekend profile`, `Daily mean trajectory`, `Monthly average consumption`, `7 x 24 day-of-week & hour heatmap (kWh)`, `Slice insights`, `Individual household demand profile`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Reset filters`, `Apply`, `Load profile`
- **Form Labels:** `Start date`, `End date`, `Tariff contract ? ToU: Time-of-Use tariff where per-kWh pricing changes by time of day (higher during evening peak, lower overnight).`, `ACORN segment ? ACORN: A Classification of Residential Neighbourhoods: UK demographic segmentation (Affluent vs Comfortable households).`, `Search MAC ID`, `Household (60 in portfolio)`

## `peak-load.html`
- **Screenshots:** `peak-load_1440x900.png`, `peak-load_1280x720.png`
- **Headings:** `Peak load & configurable alert thresholds`, `24-hour diurnal load & threshold profile`, `Recent 30-day evening peak (17:00-19:00)`, `Top coincident peak contributors (60 Households with Exclusions)`, `High-demand evening stress events`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Recalculate alerts`
- **Form Labels:** `Elevated load threshold (Watch)`, `Critical stress threshold (Poor)`

## `model-insights.html`
- **Screenshots:** `model-insights_1440x900.png`, `model-insights_1280x720.png`
- **Headings:** `Selected architecture: LightGBM + October Hour Calibration (day-ahead)`, `Model selection leaderboard (Oct validation)`, `Final held-out test benchmark (Nov-Dec)`, `Validation MAE`, `Validation RMSE`, `Validation R-squared`, `Top LightGBM feature importances`, `24-hour seasonal residual calibration ? calibration: Hourly mean residual correction learned on October validation data to offset winter evening bias.`, `Actual vs. predicted scatter (Nov-Dec test)`, `Residual error distribution`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`

## `reports.html`
- **Screenshots:** `reports_1440x900.png`, `reports_1280x720.png`
- **Headings:** `Exportable reports & capacity brief`, `Exportable intelligence datasets`, `Residential portfolio capacity planning report`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Print executive summary`, `Download CSV`, `Download CSV`, `Download CSV`, `Download CSV`, `Download CSV`

## `history.html`
- **Screenshots:** `history_1440x900.png`, `history_1280x720.png`
- **Headings:** `Prediction & scenario audit log`, `Audit log filters & export`, `Prediction audit log (2)`, `Scenario audit log (5)`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`, `Search`, `Export CSV`, `Clear all`, `Record actual`, `Delete`, `Record actual`, `Delete`, `Previous`, `Next`, `Delete`, `Delete`, `Delete`, `Delete`, `Delete`, `Previous`, `Next`
- **Form Labels:** `UK peak only (17:00-19:00)`

## `about.html`
- **Screenshots:** `about_1440x900.png`, `about_1280x720.png`
- **Headings:** `Architecture & methodology`, `Dataset & forecasting pipeline summary`, `Portfolio objectives & capacity framing`, `Feature leakage prevention & calibration`, `Technical glossary`, `System architecture`
- **Buttons/Controls:** `Colour key`, `10`, `V`, `Refresh telemetry`
