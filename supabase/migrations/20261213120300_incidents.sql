-- Boiler faults and other incidents, to see whether they cluster at low
-- tank levels or in cold weather.
CREATE TABLE incidents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date         DATE NOT NULL,
  code         TEXT,                     -- e.g. F.28
  level        NUMERIC(5,2) CHECK (level BETWEEN 0 AND 100),
  outside_temp NUMERIC(4,1),
  action       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX incidents_user_date ON incidents(user_id, date DESC);

ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "i_sel" ON incidents FOR SELECT USING (auth.uid()=user_id);
CREATE POLICY "i_ins" ON incidents FOR INSERT WITH CHECK (auth.uid()=user_id);
CREATE POLICY "i_upd" ON incidents FOR UPDATE USING (auth.uid()=user_id);
CREATE POLICY "i_del" ON incidents FOR DELETE USING (auth.uid()=user_id);
