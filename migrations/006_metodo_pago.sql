-- Método de pago que el cliente ya usó, para ofrecerlo la próxima vez.
ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS payment_method TEXT;
