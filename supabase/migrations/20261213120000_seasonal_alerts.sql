-- Seasonal / automatic refill alerts.
-- alert_mode: 'auto'     = order point from daily use × lead time + safety floor
--             'seasonal' = fixed order level per season
--             'fixed'    = the original single alert_pct
ALTER TABLE user_settings
  ADD COLUMN alert_mode   TEXT         NOT NULL DEFAULT 'auto'
    CHECK (alert_mode IN ('auto','seasonal','fixed')),
  ADD COLUMN lead_days    NUMERIC(5,1) NOT NULL DEFAULT 7,
  ADD COLUMN safety_pct   NUMERIC(5,2) NOT NULL DEFAULT 25,
  ADD COLUMN winter_pct   NUMERIC(5,2) NOT NULL DEFAULT 35,
  ADD COLUMN shoulder_pct NUMERIC(5,2) NOT NULL DEFAULT 30,
  ADD COLUMN summer_pct   NUMERIC(5,2) NOT NULL DEFAULT 20;
