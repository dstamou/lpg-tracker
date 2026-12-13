-- Gauge accuracy (± percentage points) used for uncertainty ranges, and an
-- optional fixed baseline use (hot water + cooking). NULL = estimate it.
ALTER TABLE user_settings
  ADD COLUMN gauge_err    NUMERIC(4,1) NOT NULL DEFAULT 5,
  ADD COLUMN baseline_lpd NUMERIC(6,2);
