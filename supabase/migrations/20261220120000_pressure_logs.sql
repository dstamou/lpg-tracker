-- Heating system water pressure, to track slow water loss and top-ups.
-- A row with refilled_to set is a top-up: bar is the pressure before it,
-- refilled_to the pressure after. Readings taken hot run higher than cold
-- ones, so system_hot marks them for the trend to set aside.
CREATE TABLE pressure_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  bar         NUMERIC(4,2) NOT NULL CHECK (bar BETWEEN 0 AND 6),
  refilled_to NUMERIC(4,2) CHECK (refilled_to BETWEEN 0 AND 6),
  system_hot  BOOLEAN NOT NULL DEFAULT false,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX pressure_logs_user_date ON pressure_logs(user_id, date DESC);

ALTER TABLE pressure_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "p_sel" ON pressure_logs FOR SELECT USING (auth.uid()=user_id);
CREATE POLICY "p_ins" ON pressure_logs FOR INSERT WITH CHECK (auth.uid()=user_id);
CREATE POLICY "p_upd" ON pressure_logs FOR UPDATE USING (auth.uid()=user_id);
CREATE POLICY "p_del" ON pressure_logs FOR DELETE USING (auth.uid()=user_id);

-- Target pressure, the level to top up at, and the level that counts as too high.
ALTER TABLE user_settings
  ADD COLUMN pressure_target NUMERIC(3,2) NOT NULL DEFAULT 1.8,
  ADD COLUMN pressure_min    NUMERIC(3,2) NOT NULL DEFAULT 1.2,
  ADD COLUMN pressure_max    NUMERIC(3,2) NOT NULL DEFAULT 2.5;
