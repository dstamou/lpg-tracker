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

### Upgrading an existing install

Run `supabase db push` after pulling. It applies only the migrations your database doesn't have yet. Check first with `supabase db push --dry-run`. Until the latest migration is applied, the new features can't save, and neither can **Settings**, because it writes every settings column.

## Pressure log

Tracks slow water loss from the heating system and when it needs topping up.

### Setup

1. Make sure `20261220120000_pressure_logs.sql` is applied (`supabase db push`). It creates the `pressure_logs` table and adds three columns to `user_settings`.
2. In **Settings → Heating system pressure**, check the three levels against your boiler's manual:

   | Setting | Default | Used for |
   | --- | --- | --- |
   | Target | 1.8 bar | The green band on the chart. It also pre-fills the "Topped up to" field. |
   | Top up at | 1.2 bar | When a top-up is due, and the line the next-top-up date projects to. |
   | Too high above | 2.5 bar | Warns when pressure is too high. The safety valve usually opens at 3 bar. |

   The levels must go top-up < target < too high, or Settings won't save.

### Logging

On **Boiler log → Log system pressure**:

- **A reading:** date, pressure, and whether the system was **cold** or **hot**. Read it cold when you can, for example in the morning before the heating starts. Pressure rises by about 0.3–0.5 bar when the system is hot, so hot readings are shown faded and left out of the loss rate.
- **A top-up:** tick *I topped up the system* and enter the pressure **before** and the pressure you **topped up to**. This saves as one entry, and the chart shows it as a vertical jump.

### How the figures are worked out

- **Loss rate (bar/week):** a straight-line fit through the cold readings in each stretch between top-ups. A stretch needs at least 2 cold readings 3 or more days apart.
- **Next top-up:** projected from the latest cold reading down to the top-up level, at the current stretch's rate. Until that stretch has enough readings, it uses the median rate of the last three stretches. A loss below about 0.005 bar/week counts as none.
- **Trend:** the latest stretch's rate against the average of up to three stretches before it. More than 25% faster reads *Losing faster*, more than 25% slower reads *Losing slower*, and anything in between reads *Steady*.
- **Status:** red (*Top up now*) at or below the top-up level, or at or above the too-high level when read cold. Amber within 0.2 bar of the top-up level or 7 days of the next top-up, or when it reads high while hot. Green otherwise.
- **Faults:** each fault in the boiler log shows the pressure logged closest to it, within 7 days either side. The fault summary counts how many of those were at or below the top-up level.

## Assumptions and constants

- Propane density defaults to **0.51 kg/L** until a delivery records the real specific gravity.
- Energy content: **12.8 kWh/kg** (net calorific value).
- Heating degree days use an **18 °C** base.
- The heat-loss figure assumes a fixed boiler efficiency, set by `BOILER_EFF` in `index.html`.
- Baseline use (hot water and cooking) is estimated from warm periods, or from the use-vs-HDD fit when it's reliable (R² ≥ 0.5). It can be fixed in Settings instead.
