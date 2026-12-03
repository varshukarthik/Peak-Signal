# PeakSignal Viva Questions & Answers (40 Questions)

### JavaScript, Async & Browser Fundamentals

1. **How does `async/await` work in `js/api.js` and the page scripts?**
   `async` marks a function as returning a `Promise`. Inside it, `await` pauses that function's execution until the `fetch()` Promise settles without blocking the browser UI thread.
2. **What is a `Promise` and what states can it be in?**
   A `Promise` represents an eventual async value in one of three states: `pending`, `fulfilled` (resolved with data), or `rejected` (failed with an error, caught by `try/catch`).
3. **Why did we use `Promise.all` and `Promise.allSettled` in `js/overview.js`?**
   `Promise.allSettled` fires `/analytics/overview`, `/api/portfolio/insights`, and `/api/portfolio/capacity` concurrently so total load time equals the slowest request while allowing optional cards to degrade gracefully if one fails.
4. **How does the JavaScript Event Loop prevent the UI from freezing during `fetch()`?**
   Network I/O runs outside the single JS call stack. When `fetch()` finishes, its continuation is queued as a microtask and executed by the Event Loop only after the current call stack clears.
5. **Why does `apiRequest()` wrap `fetch()` with `try/catch` and `if (!response.ok)`?**
   `fetch()` only rejects on network failures or aborts—HTTP `403`, `404`, `422`, or `500` responses still resolve! Checking `response.ok` ensures FastAPI error JSON (`detail`) is thrown into `catch`.
6. **How does `AbortController` enforce request timeouts in `js/api.js`?**
   `apiRequest()` creates `new AbortController()`, passes `controller.signal` to `fetch()`, and schedules `setTimeout(() => controller.abort(), timeoutMs)` (`60s` for predictions, `30s` for others), clearing the timer in `finally`.
7. **Why do we use `finally { clearTimeout(timerId); }`?**
   To guarantee the timeout timer is always cancelled whether the request succeeds or throws, avoiding dangling timers and false aborts.
8. **What is Event Delegation and where did we use it?**
   Instead of attaching click listeners to every dynamic row or button, we attach one listener to a parent container (e.g., `#hh-selector-tbody` in `portfolio.js`, `#hist-tbody` in `history.js`, `#scen-history-list` in `simulator.js`) and inspect `e.target.closest("[data-...]")`.
9. **Why is Event Delegation better for dynamic lists?**
   It uses one listener instead of hundreds, works automatically after `innerHTML` re-renders, and prevents memory leaks from orphaned listeners.
10. **Why did we write `escapeHtml()` in `js/common.js`?**
    Any string rendered inside `innerHTML` (portfolio names, scenario notes, search text) is escaped (`<`, `>`, `&`, `"`, `'`) to prevent Cross-Site Scripting (XSS).
11. **What is `localStorage` used for in PeakSignal, and what is NOT stored there?**
    `localStorage` stores only lightweight UI preferences across pages (`peaksignal_role`, `peaksignal_user_id`, `peaksignal_active_portfolio_id`). All domain data lives in MySQL.
12. **Why does the app use 10 separate `.html` files instead of a single-page hash router?**
    Multi-page `<a href="...">` navigation keeps each page independent, eliminates client-side routing logic, lets the browser manage history natively, and is simpler to trace and debug.
13. **Why does the frontend run via `python -m http.server 5500` instead of `file://`?**
    Serving over `http://127.0.0.1:5500` gives pages a consistent HTTP Origin so FastAPI CORS rules can explicitly whitelist `:5500` rather than allowing `Origin: null`.

### HTTP, CORS, REST & FastAPI

14. **What is CORS and how is it configured in `backend-mysql/main.py`?**
    Cross-Origin Resource Sharing controls whether browser JS on `:5500` can read responses from `:8000`. `CORSMiddleware` explicitly allows `http://127.0.0.1:5500` and `http://localhost:5500`.
15. **Why does changing `X-User-Id` / `X-User-Role` headers trigger a CORS preflight `OPTIONS` request?**
    Custom headers (`X-User-Id`, `X-User-Role`) and `Content-Type: application/json` make the request non-simple, so the browser sends an `OPTIONS` preflight check before the actual `POST`/`PATCH`/`DELETE`.
16. **Explain the REST HTTP methods used in PeakSignal.**
    `GET` reads data (`/analytics/overview`, `/api/portfolio`), `POST` creates resources or runs inference (`/api/portfolio`, `/predict`), `PUT` replaces a portfolio (`/api/portfolio/{id}`), `PATCH` partially updates actual kWh (`/predictions/history/{id}/actual`), and `DELETE` removes records.
17. **What do HTTP status codes `200`, `201`, `403`, `404`, `422`, and `503` mean in our API?**
    `200` OK, `201` Created (`POST /api/portfolio`), `403` Forbidden (Analyst attempting a write), `404` Not Found (missing ID), `422` Unprocessable Entity (Pydantic validation failure), `503` Service Unavailable (unseeded snapshot).
18. **How does FastAPI + Pydantic enforce input validation automatically?**
    Request schemas like `DemandPredictionInput` and `BatchPredictionInput` declare bounds (`ge=0`, `le=23`, `max_length=168`). Invalid payloads automatically return `422` before reaching business logic.
19. **How is the Analyst read-only role enforced in both backend and UI?**
    In UI (`common.js`), `applyRolePermissions()` disables `[data-write-action]` buttons and shows a warning banner. In API (`main.py`), `require_planner()` inspects `X-User-Id` / `X-User-Role` and raises HTTP `403` for `analyst`, so bypassing the UI still fails.
20. **Why is `POST /predict` capped at 168 records in `POST /predict/batch`?**
    `max_length=168` (7 days × 24 hours) prevents unbounded payload memory/CPU exhaustion attacks on the inference endpoint.

### MySQL 8, Normalization & SQL

21. **Why do we require MySQL 8.0.16+ for `schema.sql`?**
    Versions before 8.0.16 parse `CHECK` constraints and silently ignore them. MySQL 8.0.16+ actually enforces constraints like `hour BETWEEN 0 AND 23` and `allocated_capacity_kw > 0`.
22. **What is the difference between `INNER JOIN` and `LEFT JOIN` in `db.py`?**
    `LEFT JOIN` in `get_all_portfolios()` (`portfolios LEFT JOIN portfolio_households`) keeps portfolios even if they have 0 households (`COUNT` = 0), whereas `INNER JOIN` in `get_portfolio_peak_contributors()` returns only households present in both tables.
23. **Why did we remove `household_count` from `portfolios` in MySQL?**
    Storing a derived count alongside `portfolio_households` creates update anomalies if rows change. Computing `COUNT(ph.household_id)` via `LEFT JOIN` guarantees consistency (3NF).
24. **Why did we replace `input_json` in `prediction_history` with `prediction_inputs`?**
    Storing 14 fields inside a JSON string violates First Normal Form (1NF) and prevents typed `CHECK` constraints or SQL column indexing. Moving them to `prediction_inputs` makes every feature typed and queryable.
25. **Why does `scenario_result_metrics` have `run_id` as its primary key (1:1) instead of `(run_id, hour)`?**
    Each scenario evaluation computes metrics for one target clock hour (`target_hour`, `effective_capacity_kw`, `scenario_utilization_pct`, `scenario_headroom_kw`), not a 24-hour curve, so there is strictly one row per run.
26. **Why are type-specific columns in `scenario_parameters` nullable?**
    Different `scenario_type` values use different parameters (e.g., `festival_adjustment_pct` for `festival`, `alternative_capacity_kw` for `capacity`). Keeping typed nullable columns avoids JSON blobs and key-value EAV tables while preserving strong types.
27. **Explain `ON DELETE CASCADE`, `ON DELETE RESTRICT`, and `ON DELETE SET NULL` in `schema.sql`.**
    Deleting a portfolio `CASCADE`-deletes its `portfolio_households` rows automatically; deleting a `users` row referenced by a portfolio is blocked (`RESTRICT`) to preserve audit history; deleting a portfolio sets `scenario_runs.portfolio_id` to `NULL` (`SET NULL`) so scenario logs survive.
28. **How does `db.py` prevent SQL injection?**
    Every user-supplied value is passed via `%s` parameterized query tuples (`cur.execute(sql, params)`) to `mysql-connector-python`, never formatted into SQL strings with f-strings.
29. **Why does `seed.py` insert in chunks of 2,000 rows (`_batch_execute`)?**
    `explorer_daily_hourly_agg` has ~35,036 rows; chunking `executemany` avoids exceeding MySQL's `max_allowed_packet` limit and keeps transactions fast.
30. **Why is `analytics_snapshots` kept as JSON if core tables are normalized?**
    As documented in `schema.sql`, `analytics_snapshots` is strictly a read-only precomputed view generated by `seed.py` (for charts like scatter samples and feature importances), while all operational and reference data is normalized in 3NF tables.

### Machine Learning & Energy Domain

31. **Why is PeakSignal a day-ahead model rather than a 1-hour-ahead model?**
    Every autoregressive feature (`lag_24`, `lag_48`, `lag_168`, and `rolling_mean_24` shifted by 24h) is lagged at least 24 hours, so predictions require no intraday readings from the past 23 hours.
32. **What is data leakage and how does PeakSignal prevent it?**
    Data leakage occurs when future or same-day target information leaks into training features (e.g., `lag_1` or unshifted rolling means, or random train/test splits). PeakSignal enforces `lag >= 24h` and strict chronological splits.
33. **Why is a chronological split mandatory instead of random k-fold CV?**
    Random shuffling lets December observations train a model tested on October, inflating accuracy via temporal correlation. Chronological splitting (Jan–Sep train → Oct val → Nov–Dec test) mimics real deployment.
34. **Why LightGBM instead of Ridge Regression or Random Forest?**
    On the October validation split, LightGBM achieved the lowest House MAE (`0.2012`), lowest RMSE (`0.3764`), highest $R^2$ (`0.5678`), and lowest Group WAPE (`7.15%`) while running sub-millisecond single-row inference.
35. **What does the October hourly residual calibration curve do?**
    Autumn-to-winter residential heating causes systematic bias at specific UK clock hours (especially 17:00–19:00). Adding the mean October validation residual per hour cuts Nov–Dec Peak WAPE from `7.00%` to `5.74%`.
36. **What is WAPE and why is it preferred over MAPE for household electricity data?**
    Weighted Absolute Percentage Error is $\frac{\sum |y_i - \hat{y}_i|}{\sum |y_i|}$. Unlike MAPE, WAPE does not blow up to infinity when individual overnight hours approach `0.00 kWh`.
37. **Explain MAE vs RMSE.**
    MAE (`mean |y - y_hat|`) weights all errors linearly; RMSE (`sqrt(mean((y - y_hat)^2))`) penalizes large evening spike misses more heavily.
38. **How is coincident peak demand computed on the Portfolio page?**
    By summing simultaneous household demands at matching clock timestamps (`17:00–19:00`), preventing the inflation caused by summing each household's individual peak regardless of hour.
39. **Why is 1 kWh over 1 hour equal to 1 kW average power?**
    Energy = Power × Time ($\text{kWh} = \text{kW} \times 1\text{ h}$), so hourly energy totals in kWh directly represent 1-hour average power draw in kW when checking transformer capacity limits.
40. **Why are Festival / Rainy / Hot / Weekend presets labeled "Manual planner adjustment (not ML)"?**
    LightGBM was not trained on festival holidays or manual demand-response curtailments; those presets apply transparent planner-defined percentage assumptions alongside the ML baseline rather than pretending to be ML outputs.
41. **How are capacity status thresholds kept consistent between backend, UI, and exports?**
    `backend-mysql/db.py` defines `CAPACITY_WARN_PCT = 80.0`, `CAPACITY_LIMIT_PCT = 100.0`, and `classify_capacity()` (`< 80%` `OK`, `80–100%` `Getting close`, `> 100%` `Over limit`). Every capacity, scenario, daily-curve, and report endpoint returns `status` and `thresholds`, and the Vanilla JS frontend consumes those values directly.
42. **How does `GET /api/portfolio/daily-curve` differ from `/api/portfolio/capacity`?**
    `/api/portfolio/daily-curve` sums `household_hourly_profiles.mean_kwh` across the active portfolio's members for each clock hour (`0..23`) over all 2013 days pooled (peaking at `45.79 kW` at `18:00` for 60 homes), whereas `/api/portfolio/capacity` reports the `17:00–19:00` window average (`44.23 kW`, `88.5%` → `Getting close`).
43. **How do soft-delete, real Undo, and 30-day purge work in MySQL 8?**
    Deletes set `is_deleted = 1` and `deleted_at = UTC_TIMESTAMP()` (plus a shared `delete_batch_id` for bulk clear-all), preserving `portfolio_households` and `prediction_inputs`. Planners can restore via Undo toasts, `GET /api/deleted` ("Recently deleted" panels), or `POST .../restore` endpoints; `purge_soft_deleted.py --days 30` permanently deletes rows older than 30 days.
44. **How do you upgrade an existing MySQL schema to support soft-delete?**
    Run `python backend-mysql/migrations/001_soft_delete.py`, which uses `information_schema` checks (since MySQL 8 lacks `ADD COLUMN IF NOT EXISTS`) to add the soft-delete columns and indexes idempotently.
