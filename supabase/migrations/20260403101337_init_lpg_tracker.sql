CREATE TABLE readings (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date       DATE NOT NULL,
  level      NUMERIC(5,2) NOT NULL CHECK (level >= 0 AND level <= 100),
  price      NUMERIC(10,4),
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_settings (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  capacity   NUMERIC(10,2) NOT NULL DEFAULT 1000,
  price      NUMERIC(10,4) NOT NULL DEFAULT 0.627,
  alert_pct  NUMERIC(5,2)  NOT NULL DEFAULT 25,
  currency   TEXT          NOT NULL DEFAULT '€',
  city       TEXT,
  lat        NUMERIC(9,6),
  lon        NUMERIC(9,6),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX readings_user_date ON readings(user_id, date DESC);

ALTER TABLE readings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "r_sel" ON readings FOR SELECT USING (auth.uid()=user_id);
CREATE POLICY "r_ins" ON readings FOR INSERT WITH CHECK (auth.uid()=user_id);
CREATE POLICY "r_upd" ON readings FOR UPDATE USING (auth.uid()=user_id);
CREATE POLICY "r_del" ON readings FOR DELETE USING (auth.uid()=user_id);

CREATE POLICY "s_sel" ON user_settings FOR SELECT USING (auth.uid()=user_id);
CREATE POLICY "s_ins" ON user_settings FOR INSERT WITH CHECK (auth.uid()=user_id);
CREATE POLICY "s_upd" ON user_settings FOR UPDATE USING (auth.uid()=user_id);
