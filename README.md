# LPG Tank Tracker

A single-page web app for keeping track of a domestic LPG (propane) tank: log gauge readings and deliveries, see how much gas the house uses, and get a weather-based forecast of when the tank needs refilling.

It is one static `index.html`. There's no build step. Data lives in Supabase, and each user's rows are protected by row-level security.

## Features

- **Dashboard.** A tank gauge, current level, days left and order status. Consumption bars for each period between readings, drawn against a temperature line.
- **Readings.** Log the gauge percentage, with an optional price and note. Use is shown in litres, kg, kWh and cost, with error ranges based on the gauge's accuracy.
- **When to order.** Three alert modes:
  - `auto`: order point = daily use × supplier lead time + a safety floor
  - `seasonal`: a separate order level for winter, shoulder and summer
  - `fixed`: a single alert percentage
- **Deliveries.** Invoice details (litres, litres at 15 °C, kg, specific gravity, net, VAT, total, supplier, level before and after). Includes price history, a quote checker, and a gauge check that compares the gauge's jump with the litres delivered.
- **Weather and forecast.** Heating degree days (base 18 °C) from Open-Meteo. Use is modelled as `daily L = baseline + k × HDD`, and the tank is stepped forward day by day using forecast HDD, then three-year normals for each calendar day. This gives expected refill and empty dates.
- **Season outlook.** The expected cost for each month of the heating season, plus the refills it will need.
- **House heat loss.** A building heat-loss coefficient (W/°C) worked out from litres per HDD, for each heating season. Insulation or draught-proofing should show up as a drop.
- **Boiler log.** Record fault codes (e.g. `F.28`) with the tank level and outside temperature, to see whether faults cluster at low levels or in cold weather.
- **System pressure.** Log the boiler's water pressure, marked hot or cold, and each top-up with the pressure before and after. Shows a sawtooth chart, the loss rate in bar per week for each stretch between top-ups (from cold readings only), the expected next top-up date, and whether the loss is speeding up. A dashboard card shows the latest pressure and status, and each fault in the boiler log shows the pressure logged nearest to it.
- Responsive layout with light and dark themes.

## Tech stack

| Part | Used |
| --- | --- |
| Frontend | Plain HTML, CSS and JS (ES modules) in `index.html` |
| Charts | [Chart.js](https://www.chartjs.org/) 4.4 (CDN) |
| Auth and DB | [Supabase](https://supabase.com/) (email/password auth, Postgres, RLS) via `@supabase/supabase-js@2` (CDN) |
| Weather | [Open-Meteo](https://open-meteo.com/): forecast, historical archive and geocoding APIs (no key needed) |
| Fonts | Bricolage Grotesque and Instrument Sans (Google Fonts) |

## Project layout

```
index.html                 # the whole app: markup, styles and logic
supabase/
  migrations/              # database schema, applied in order
    20260403101337_init_lpg_tracker.sql     # readings, user_settings, RLS
    20261213120000_seasonal_alerts.sql      # alert modes, lead time, seasonal levels
    20261213120100_deliveries.sql           # deliveries table
    20261213120200_consumption_settings.sql # gauge error, fixed baseline use
    20261213120300_incidents.sql            # boiler / incident log
    20261220120000_pressure_logs.sql        # heating system pressure log + settings
```

## Data model

All tables use `user_id` to reference `auth.users`, with RLS policies limited to `auth.uid() = user_id`.

- `readings`: date, level (0–100 %), price, note
- `deliveries`: one row per delivery, holding the invoice figures
- `incidents`: boiler faults with code, level, outside temperature and action taken
- `pressure_logs`: heating system pressure in bar, hot/cold, and `refilled_to` for top-ups
- `user_settings`: tank capacity, price, currency, location (city/lat/lon), alert mode and thresholds, lead days, gauge error, optional baseline litres per day, pressure target / top-up / too-high levels

## Setup

1. **Create a Supabase project**, then apply the migrations:
   ```sh
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
2. **Point the app at your project.** In `index.html`, find the `SUPABASE CONFIG` block and set:
   ```js
   const SUPABASE_URL  = 'https://<your-project-ref>.supabase.co';
   const SUPABASE_ANON = '<your-anon-key>';
   ```
   The anon key is meant to be public. RLS is what keeps each user's data private.
3. **Serve the file.** Any static server works:
   ```sh
   python3 -m http.server 8000
   # open http://localhost:8000
   ```
   It can also be deployed as-is to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages…).
4. Sign up in the app, then open **Settings** and set the tank capacity, gas price and your location (for weather).

## Assumptions and constants

- Propane density defaults to **0.51 kg/L** until a delivery records the real specific gravity.
- Energy content: **12.8 kWh/kg** (net calorific value).
- Heating degree days use an **18 °C** base.
- The heat-loss figure assumes a fixed boiler efficiency, set by `BOILER_EFF` in `index.html`.
- Baseline use (hot water and cooking) is estimated from warm periods, or from the use-vs-HDD fit when it's reliable (R² ≥ 0.5). It can be fixed in Settings instead.
