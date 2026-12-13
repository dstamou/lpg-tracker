-- One row per gas delivery, with the figures from the supplier's invoice.
CREATE TABLE deliveries (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date             DATE NOT NULL,
  litres           NUMERIC(10,2) NOT NULL CHECK (litres > 0),
  litres_15c       NUMERIC(10,2),          -- volume corrected to 15 °C
  kg               NUMERIC(10,2),
  specific_gravity NUMERIC(6,4),
  net_amount       NUMERIC(10,2),          -- invoice amount excluding VAT
  vat              NUMERIC(10,2),          -- VAT amount
  total            NUMERIC(10,2),          -- invoice total including VAT
  supplier         TEXT,
  level_before     NUMERIC(5,2) CHECK (level_before BETWEEN 0 AND 100),
  level_after      NUMERIC(5,2) CHECK (level_after  BETWEEN 0 AND 100),
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX deliveries_user_date ON deliveries(user_id, date DESC);

ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "d_sel" ON deliveries FOR SELECT USING (auth.uid()=user_id);
CREATE POLICY "d_ins" ON deliveries FOR INSERT WITH CHECK (auth.uid()=user_id);
CREATE POLICY "d_upd" ON deliveries FOR UPDATE USING (auth.uid()=user_id);
CREATE POLICY "d_del" ON deliveries FOR DELETE USING (auth.uid()=user_id);
