-- Ficha del negocio: horarios, delivery, pagos y preguntas frecuentes.
-- Bárbara solo responde datos del local desde aquí.

CREATE TABLE IF NOT EXISTS store_profile (
  id INT PRIMARY KEY DEFAULT 1,
  hours TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  pickup TEXT NOT NULL DEFAULT '',
  payment_methods TEXT NOT NULL DEFAULT '',
  gives_credit BOOLEAN NOT NULL DEFAULT FALSE,
  returns_policy TEXT NOT NULL DEFAULT '',
  delivery_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  faq JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_profile_one CHECK (id = 1)
);

INSERT INTO store_profile (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE usage_events DROP CONSTRAINT IF EXISTS usage_events_kind_chk;
ALTER TABLE usage_events ADD CONSTRAINT usage_events_kind_chk CHECK (kind IN (
  'inbound', 'outbound_bot', 'outbound_seller', 'template', 'gemini', 'gemini_media', 'embedding'
));
