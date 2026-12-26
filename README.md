# LPG Tank Tracker

A single-page web app for keeping track of a domestic LPG (propane) tank: log gauge readings and deliveries, see how much gas the house uses, and get a weather-based forecast of when the tank needs refilling.

The app is one static page, `app/index.html`, and the repo root holds a landing page that links to it. There's no build step. Data lives in Supabase, and each user's rows are protected by row-level security.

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
| Frontend | Plain HTML, CSS and JS (ES modules) in `app/index.html` |
| Charts | [Chart.js](https://www.chartjs.org/) 4.4 (CDN) |
| Auth and DB | [Supabase](https://supabase.com/) (email/password auth, Postgres, RLS) via `@supabase/supabase-js@2` (CDN) |
| Weather | [Open-Meteo](https://open-meteo.com/): forecast, historical archive and geocoding APIs (no key needed) |
| Fonts | Bricolage Grotesque and Instrument Sans (Google Fonts) |

## Project layout

```
index.html                 # landing page (what the site root shows)
app/
  index.html               # the whole app: markup, styles and logic
supabase/
  migrations/              # database schema, applied in order
    20260403101337_init_lpg_tracker.sql     # readings, user_settings, RLS
    20261213120000_seasonal_alerts.sql      # alert modes, lead time, seasonal levels
    20261213120100_deliveries.sql           # deliveries table
    20261213120200_consumption_settings.sql # gauge error, fixed baseline use
    20261213120300_incidents.sql            # boiler / incident log
    20261220120000_pressure_logs.sql        # heating system pressure log + settings
  functions/
    assistant/index.ts     # narrow write API for the Telegram assistant
n8n/
  lpg-telegram-assistant.json  # importable n8n workflow (Telegram bot → Claude → Supabase)
landing/
  img/                     # screenshots used by the landing page (light and dark)
  tools/capture.mjs        # regenerates the screenshots from the real app with sample data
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
2. **Point the app at your project.** In `app/index.html`, find the `SUPABASE CONFIG` block and set:
   ```js
   const SUPABASE_URL  = 'https://<your-project-ref>.supabase.co';
   const SUPABASE_ANON = '<your-anon-key>';
   ```
   The anon key is meant to be public. RLS is what keeps each user's data private.
3. **Serve the file.** Any static server works:
   ```sh
   python3 -m http.server 8000
   # landing page: http://localhost:8000/   app: http://localhost:8000/app/
   ```
   It can also be deployed as-is to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages…).
   With GitHub Pages serving the repo root, the landing page opens at `https://<user>.github.io/<repo>/` and the app at `…/<repo>/app/`.
   In Supabase → Authentication → URL Configuration, add the app's URL (ending in `/app/`) to the redirect URLs, so sign-up confirmation emails bring people back to the app.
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

## Landing page

The root `index.html` is a static marketing page. Its "Open the app" buttons link to `app/`. Its images are in `landing/img/`.

The screenshots come from the real app, filled with sample data. `landing/tools/capture.mjs` loads `app/index.html` with a stubbed Supabase client and synthetic weather, so it never touches a real database. To regenerate them after a UI change:

```sh
node landing/tools/capture.mjs   # needs Playwright with Chromium, and Python with Pillow for the WebP step
```

The sample data and the page's clock are pinned to 21 Dec 2026, so every screenshot shows the same moment. Set `CAPTURE_DATE=YYYY-MM-DD` to pick another day. Phone shots are 390×797 (an iPhone screen minus the status bar, which the landing page draws), so the framed screen is a true 390×844.

If the machine can't reach the CDNs, set `VENDOR` to a folder where `chart.js@4.4.1`, `@fontsource/bricolage-grotesque` and `@fontsource/instrument-sans` are installed with npm.

## Assumptions and constants

- Propane density defaults to **0.51 kg/L** until a delivery records the real specific gravity.
- Energy content: **12.8 kWh/kg** (net calorific value).
- Heating degree days use an **18 °C** base.
- The heat-loss figure assumes a fixed boiler efficiency, set by `BOILER_EFF` in `app/index.html`.
- Baseline use (hot water and cooking) is estimated from warm periods, or from the use-vs-HDD fit when it's reliable (R² ≥ 0.5). It can be fixed in Settings instead.

## Telegram assistant (n8n)

Send a photo or a short message to a Telegram bot, and it logs the reading and replies with what it did. It runs as a workflow on your own n8n server.

| Send | It does |
| --- | --- |
| Photo of the tank gauge | Logs a tank reading |
| Photo of the boiler pressure gauge | Logs a pressure reading (cold, unless the caption says `hot`) |
| `topped up to 1.8` | Marks today's latest pressure reading as a top-up |
| Photo of a boiler error, or `F.22, reset the boiler` | Logs a fault |
| `pressure 1.5`, `tank 45%` | Logs the value without a photo |
| A question, e.g. `what's my pressure?` | Answers from your recent data |
| `undo` | Removes the last thing it logged (repeat to go further back, up to 10, within 24 hours) |
| `help` | Lists the above |

If it isn't sure of a reading (glare, a steep angle, a value far from recent ones), it asks first: reply `yes`, send the right value, or `no`.

### How it fits together

```
Telegram → n8n → Claude reads the photo and picks the action
            ↓
  Supabase Edge Function "assistant" → readings / pressure_logs / incidents → the app
```

n8n holds no database key or password. It holds a token for the `assistant` Edge Function, which acts for one user only and can only read recent data, add readings, pressure entries and faults, mark or unmark a top-up, and delete entries made in the last 24 hours. The function uses the service-role key that Supabase gives it, which never leaves Supabase.

### Setup

1. **Create the bot.** In Telegram, message @BotFather, send `/newbot` and keep the token. Message @userinfobot to get your own chat id.
2. **Deploy the Edge Function.** Find your user id under Supabase → Authentication → Users. Then:
   ```sh
   openssl rand -hex 32             # the assistant token: keep it, n8n needs it in step 4
   supabase secrets set ASSISTANT_TOKEN=<that token> ASSISTANT_USER_ID=<your user id>
   supabase functions deploy assistant --no-verify-jwt
   ```
   Supabase shows only a hash of a stored secret, so keep the token somewhere safe, such as a password manager. `--no-verify-jwt` is needed because the function checks its own token instead of a Supabase login.
3. **Get an Anthropic API key** at console.anthropic.com. It's billed separately from any Claude subscription; expect roughly 2–3 cents per photo.
4. **Add three credentials in n8n.** The names must match, because the workflow refers to them by name:

   | Name | Type | Value |
   | --- | --- | --- |
   | `LPG Telegram bot` | Telegram API | the bot token |
   | `Anthropic API key` | Header Auth | header name `x-api-key`, value: your API key |
   | `LPG assistant token` | Header Auth | header name `x-assistant-token`, value: the `ASSISTANT_TOKEN` |
5. **Import the workflow.** In n8n, import `n8n/lpg-telegram-assistant.json`. Open the **Prepare** node and set `ALLOWED_CHAT_ID` (your chat id), `TIMEZONE`, and `FUNCTION_URL` if your Supabase project differs. If n8n shows a credential as missing, pick it on the node.
6. **Activate the workflow.** Telegram needs n8n on a public HTTPS address to deliver messages. Send `help` to the bot to check it's working.

### Notes

- **Undo history and pending readings** are kept in the workflow's static data, which n8n saves only while the workflow is active. They don't carry over from manual test runs.
- **Only your chat id gets an answer.** Messages from anyone else are ignored.
- **Privacy:** photos go to the Anthropic API to be read. n8n also keeps each execution's data, including the photo, according to its execution-saving settings. Turn off saving successful executions, or prune them, if you don't want the photos kept.
- **Model:** the workflow uses `claude-opus-5-5` at `medium` effort, set in the **Build Claude request** node. If a safety check declines a request, the API retries it on another model (`fallbacks: "default"`).
- **Entries from Telegram** carry the note `via Telegram` and appear in the app the next time it loads.
