-- SiqRide: developer-controlled settings table
--
-- Hosted Supabase doesn't let the postgres role run
--   ALTER DATABASE postgres SET app.allow_mock_payments = 'on';
-- (permission denied for custom parameters), so feature switches live in a
-- table instead. API users (anon/authenticated) can't read or write it: RLS is
-- on with no policies and their privileges are revoked. Change it from the SQL
-- editor:
--   INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on')
--   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

CREATE TABLE IF NOT EXISTS public.app_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_settings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_setting(p_key text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT value FROM app_settings WHERE key = p_key
$$;

REVOKE ALL ON FUNCTION public.app_setting(text) FROM PUBLIC, anon, authenticated;

-- Mock payments are on if the table says so, or (for local Postgres and the
-- PGlite tests) if the session/database parameter is set.
CREATE OR REPLACE FUNCTION public.confirm_mock_payment(p_booking_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  v_payment uuid;
BEGIN
  IF coalesce(app_setting('allow_mock_payments'), '') <> 'on'
     AND coalesce(current_setting('app.allow_mock_payments', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Mock payments are disabled' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'This booking is not awaiting payment' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO payments (booking_id, payer_id, amount, method, status, provider_ref)
  VALUES (b.id, b.renter_id, b.total_amount, 'mock', 'paid',
          'MOCK-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS'))
  RETURNING id INTO v_payment;

  UPDATE bookings SET status = 'paid_confirmed' WHERE id = b.id;

  INSERT INTO conversations (booking_id, renter_id, owner_driver_id)
  VALUES (b.id, b.renter_id, b.owner_id)
  ON CONFLICT (booking_id) DO NOTHING;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (b.owner_id, 'Payment received!',
          'The renter has completed payment. You can now message each other.',
          '/owner/bookings/' || b.id);

  RETURN v_payment;
END $$;

REVOKE ALL ON FUNCTION public.confirm_mock_payment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_mock_payment(uuid) TO authenticated;
