# Reference UX Patterns Study (`Addendum v3 — Section 10`)

- **Method Note:** The `chrome_devtools` MCP browser server could not attach because Chrome remote debugging (`DevToolsActivePort`) was unavailable on the desktop browser session. Per Section CONTEXT fallback rules, live pattern research was conducted using web search across the four specified public reference sources (GOV.UK Design System, Met Office / BBC Weather hourly strips, Monzo / Wise / UPI consumer patterns, and Octopus Energy / EDF / OVO smart-meter plain-English guides). Zero proprietary code, colors, brands, or assets were copied.

---

## 1. GOV.UK Design System (`design-system.service.gov.uk`)
- **Single-goal, plain-language page intros (`<= 15 words`):** Lead each route with `"What is this page for?"` directly under the `<h1>` so a first-time user never guesses where they landed.
- **Error Summary + Field Repair Pattern:** Never expose HTTP codes or Python exceptions (`500`, `422`, `NullPointer`). State cleanly *what is wrong* AND *how to fix it* (e.g., `"Humidity must be between 0% and 100%. Try 75%."`).
- **Summary Lists & Confirmations:** Present structured key-value facts clearly and insert a confirmation step before irreversible deletes (`Delete group 'Block A'? This cannot be undone.`).
- **Typography & Tap Targets:** Keep body text comfortable (`>= 16px`) and primary controls spacious (`>= 44px` tall) so users with weak mouse/touch accuracy never misclick.

## 2. Public Weather Service Hourly Strips (Met Office / BBC Weather)
- **Horizontal 24-Hour Capsule / Strip Layout:** Display a single-row left-to-right hourly strip where each hour block stacks **Time -> Intensity/Status (`Quiet / Normal / Busy / Very busy`) -> Load Number -> Peak Marker**.
- **Peak Window Callout:** Visually emphasize the high-risk evening band (`17:00-19:00`) and name the busiest hours in plain words at the top (`"Busiest hours: 5 pm to 7 pm"`), without forcing the user to read a line chart first.
- **Progressive Disclosure:** Surface the simple human answer immediately and tuck technical meteorological/lag parameters inside a collapsible `"Advanced settings"` / `"Detailed"` layer.

## 3. Consumer Fintech & UPI Home Hubs (Wise / Monzo / UPI Patterns)
- **Verdict First ("How safe is my limit?"):** Just like an account balance or spending limit check, Home leads with one unmistakable verdict sentence + status badge (`"Your 60 homes may use up to ... Your limit is 50 kW. You have about ... to spare."`).
- **Three Big Task Tiles Below the Verdict:** Isolate high-frequency daily tasks as large clickable navigation tiles (`"Check the forecast day's demand"`, `"Try a what-if"`, `"See which homes use most"`) below the hourly strip so users never hunt through submenus.
- **Reversible Undo vs. Safe Confirmation:** Provide transparent `"After action"` confirmation messages with a direct next-step link (`"Saved. Find it under What If? > Saved plans"`) and explicit friction before destructive deletes.

## 4. UK Energy Supplier Smart-Meter Guides (Octopus / EDF / OVO)
- **kW vs. kWh Speed-vs-Distance Analogy:** Explain technical electricity units with the concrete everyday analogy used in supplier In-Home Display guides: **kW = speed right now** (power draw at one moment), **kWh = distance traveled** (total energy used over an hour).
- **Peak vs. Off-Peak Plain Framing:** Replace jargon like `"Diurnal ToU peak-period coincident draw"` in Simple view with plain phrases like `"Time-based electricity price"` and `"Busiest evening hours (5 pm to 7 pm)"`.
- **Heatmap Read-Me Line:** Pair color-coded hourly heat grids with an explicit 3-word legend cue (`"Darker = busier"`).
