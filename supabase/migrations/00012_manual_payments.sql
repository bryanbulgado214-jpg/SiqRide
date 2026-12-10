-- SiqRide: manual GCash/Maya payments, and SiqRide's commission on each booking
--
-- For the MVP the renter pays the owner directly (GCash or Maya), uploads a
-- screenshot of the payment, and the owner confirms they received it:
--
--   accepted_awaiting_payment --submit_payment_proof()--> payment_submitted
--   payment_submitted --review_payment(received)--> paid_confirmed
--   payment_submitted --review_payment(not received, reason)--> accepted_awaiting_payment
--
-- SiqRide earns a commission that it bills to owners (like "pay at the
-- property" on hotel booking sites). Each booking records the rate and amount
-- when it's created, so later rate changes don't touch existing bookings. The
-- commission is owed once the owner confirms the payment. Admins record what
-- owners pay SiqRide in commission_payments; the balance is the difference.
--
-- Commission rate (percent of the rental total, default 10), SQL editor only:
--   INSERT INTO app_settings (key, value) VALUES ('commission_percent', '10')
--   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
--
-- Note: the new enum values below can't be used in the same transaction that
-- adds them, so this file only mentions them inside plpgsql function bodies
-- (checked when they run) or compares status::text.

-- ============================================================
-- 1. NEW STATES AND METHODS
-- ============================================================

ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'payment_submitted' AFTER 'accepted_awaiting_payment';
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'gcash';
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'maya';

-- A booking with a payment waiting for the owner still holds its dates.
CREATE OR REPLACE FUNCTION public.vehicle_is_booked(
  p_vehicle uuid, p_from date, p_to date, p_exclude uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM bookings
    WHERE vehicle_id = p_vehicle
      AND status::text IN ('accepted_awaiting_payment', 'payment_submitted', 'paid_confirmed')
      AND (p_exclude IS NULL OR id <> p_exclude)
      AND daterange(pickup_date, return_date) && daterange(p_from, p_to)
  );
$$;

-- ============================================================
-- 2. WHERE RENTERS SEND THE MONEY: the owner's GCash / Maya
-- ============================================================

CREATE TABLE public.owner_payment_details (
  owner_id     uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  gcash_number text CHECK (gcash_number ~ '^09[0-9]{9}$'),
  gcash_name   text CHECK (length(btrim(gcash_name)) BETWEEN 2 AND 80),
  maya_number  text CHECK (maya_number ~ '^09[0-9]{9}$'),
  maya_name    text CHECK (length(btrim(maya_name)) BETWEEN 2 AND 80),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_gcash_complete CHECK ((gcash_number IS NULL) = (gcash_name IS NULL)),
  CONSTRAINT chk_maya_complete CHECK ((maya_number IS NULL) = (maya_name IS NULL)),
  CONSTRAINT chk_some_method CHECK (gcash_number IS NOT NULL OR maya_number IS NOT NULL)
);

COMMENT ON TABLE owner_payment_details IS 'Where renters pay an owner (mobile numbers as 09XXXXXXXXX). Renters read it through get_booking_payment_details().';

ALTER TABLE owner_payment_details ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their own payment details"
  ON owner_payment_details FOR ALL
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid() AND get_user_role() IN ('owner', 'driver'));

CREATE POLICY "Admins can view payment details"
  ON owner_payment_details FOR SELECT
  USING (is_admin());

CREATE OR REPLACE FUNCTION public.touch_owner_payment_details()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER trg_touch_owner_payment_details BEFORE INSERT OR UPDATE ON owner_payment_details
  FOR EACH ROW EXECUTE FUNCTION touch_owner_payment_details();

-- The renter of an accepted booking (and its owner, and admins) can see where to pay.
CREATE OR REPLACE FUNCTION public.get_booking_payment_details(p_booking_id uuid)
RETURNS TABLE (gcash_number text, gcash_name text, maya_number text, maya_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND
     OR NOT (auth.uid() IN (b.renter_id, b.owner_id) OR is_admin())
     OR b.status::text NOT IN ('accepted_awaiting_payment', 'payment_submitted', 'paid_confirmed') THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT d.gcash_number, d.gcash_name, d.maya_number, d.maya_name
      FROM owner_payment_details d WHERE d.owner_id = b.owner_id;
END $$;

REVOKE ALL ON FUNCTION public.get_booking_payment_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_payment_details(uuid) TO authenticated;

-- ============================================================
-- 3. COMMISSION ON EACH BOOKING
-- ============================================================

ALTER TABLE bookings
  ADD COLUMN commission_rate NUMERIC(5,4) NOT NULL DEFAULT 0 CHECK (commission_rate BETWEEN 0 AND 0.5),
  ADD COLUMN commission_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0);

COMMENT ON COLUMN bookings.commission_rate IS 'SiqRide''s commission as a fraction of total_amount, fixed when the booking is created';
COMMENT ON COLUMN bookings.commission_amount IS 'What the owner owes SiqRide for this booking once the payment is confirmed';

CREATE OR REPLACE FUNCTION public.commission_rate()
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v text := btrim(coalesce(app_setting('commission_percent'), ''));
BEGIN
  IF v ~ '^[0-9]+(\.[0-9]+)?$' AND v::numeric <= 50 THEN
    RETURN round(v::numeric / 100, 4);
  END IF;
  RETURN 0.10; -- default 10%
END $$;

REVOKE ALL ON FUNCTION public.commission_rate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commission_rate() TO authenticated;

-- Runs after trg_guard_bookings_insert (triggers fire in name order), so the
-- total is already the database's own.
CREATE OR REPLACE FUNCTION public.set_booking_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.commission_rate := commission_rate();
  NEW.commission_amount := round(NEW.total_amount * NEW.commission_rate, 2);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_set_booking_commission BEFORE INSERT ON bookings
  FOR EACH ROW EXECUTE FUNCTION set_booking_commission();

-- API users can't change the commission, and owners need somewhere to be paid
-- before they accept a booking.
CREATE OR REPLACE FUNCTION public.guard_booking_payments()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT is_api_user() OR is_admin() THEN
    RETURN NEW;
  END IF;
  IF (NEW.commission_rate, NEW.commission_amount) IS DISTINCT FROM (OLD.commission_rate, OLD.commission_amount) THEN
    RAISE EXCEPTION 'The commission is set by SiqRide' USING ERRCODE = '42501';
  END IF;
  -- Only for the owner: anyone else trying this gets guard_bookings_update's
  -- refusal (this trigger fires first, by name).
  IF NEW.status = 'accepted_awaiting_payment' AND OLD.status = 'pending_owner_response'
     AND auth.uid() = OLD.owner_id
     AND NOT EXISTS (SELECT 1 FROM owner_payment_details WHERE owner_id = OLD.owner_id) THEN
    RAISE EXCEPTION 'Add your GCash or Maya details (Profile → Payment details) so the renter can pay you, then accept'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_booking_payments BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION guard_booking_payments();

-- What owners have paid SiqRide in commission. Recorded by admins.
CREATE TABLE public.commission_payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES profiles(id),
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  method      text CHECK (length(method) <= 40),
  reference   text CHECK (length(reference) <= 60),
  note        text CHECK (length(note) <= 300),
  received_on date NOT NULL DEFAULT manila_today(),
  recorded_by uuid REFERENCES profiles(id) DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_commission_payments_owner ON commission_payments(owner_id);

ALTER TABLE commission_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view their commission payments"
  ON commission_payments FOR SELECT
  USING (owner_id = auth.uid());

CREATE POLICY "Admins manage commission payments"
  ON commission_payments FOR ALL
  USING (is_admin())
  WITH CHECK (is_admin());

-- ============================================================
-- 4. PAYMENT PROOF
-- ============================================================

ALTER TABLE payments
  ADD COLUMN proof_url TEXT,
  ADD COLUMN reference_number TEXT,
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN reviewed_by UUID REFERENCES profiles(id),
  ADD COLUMN rejection_reason TEXT;

COMMENT ON COLUMN payments.proof_url IS 'Screenshot path in the private payment-proofs bucket ({renter_id}/...)';
COMMENT ON COLUMN payments.reference_number IS 'GCash/Maya reference number typed by the renter';

-- The same screenshot or the same GCash/Maya reference can't pay twice.
CREATE UNIQUE INDEX uq_payments_proof ON payments(proof_url) WHERE proof_url IS NOT NULL;
CREATE UNIQUE INDEX uq_payments_reference ON payments(method, reference_number)
  WHERE reference_number IS NOT NULL AND status <> 'failed';

INSERT INTO storage.buckets (id, name, public) VALUES ('payment-proofs', 'payment-proofs', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Renters can upload their payment proofs"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Renters can view their payment proofs"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE OR REPLACE FUNCTION public.can_view_payment_proof(p_path text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT is_admin() OR EXISTS (
    SELECT 1 FROM payments p JOIN bookings b ON b.id = p.booking_id
     WHERE p.proof_url = p_path AND b.owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.can_view_payment_proof(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_payment_proof(text) TO authenticated;

CREATE POLICY "Owners and admins can view payment proofs"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'payment-proofs' AND can_view_payment_proof(name));

-- The renter says "I paid": records the payment as pending, holds the booking
-- for the owner to confirm, opens the chat (so they can sort out problems) and
-- tells the owner.
CREATE OR REPLACE FUNCTION public.submit_payment_proof(
  p_booking_id uuid, p_method text, p_reference text, p_proof_path text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE;
  d owner_payment_details%ROWTYPE;
  v_ref text := upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'));
  v_payment uuid;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.renter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted_awaiting_payment' THEN
    RAISE EXCEPTION 'This booking is not waiting for payment' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO d FROM owner_payment_details WHERE owner_id = b.owner_id;
  IF p_method = 'gcash' AND d.gcash_number IS NULL OR p_method = 'maya' AND d.maya_number IS NULL
     OR p_method IS NULL OR p_method NOT IN ('gcash', 'maya') THEN
    RAISE EXCEPTION 'Pay with one of the methods the owner accepts' USING ERRCODE = 'P0001';
  END IF;

  IF v_ref !~ '^[A-Z0-9-]{6,30}$' THEN
    RAISE EXCEPTION 'Enter the reference number from your % receipt', initcap(p_method) USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM payments WHERE method::text = p_method AND reference_number = v_ref AND status <> 'failed') THEN
    RAISE EXCEPTION 'This reference number has already been used for a payment' USING ERRCODE = 'P0001';
  END IF;

  IF NOT is_own_upload('payment-proofs', p_proof_path) THEN
    RAISE EXCEPTION 'Upload a screenshot of your payment' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM payments WHERE proof_url = p_proof_path) THEN
    RAISE EXCEPTION 'This screenshot has already been used' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO payments (booking_id, payer_id, amount, method, status, proof_url, reference_number)
  VALUES (b.id, b.renter_id, b.total_amount, p_method::payment_method, 'pending', p_proof_path, v_ref)
  RETURNING id INTO v_payment;

  UPDATE bookings SET status = 'payment_submitted', updated_at = now() WHERE id = b.id;

  INSERT INTO conversations (booking_id, renter_id, owner_driver_id)
  VALUES (b.id, b.renter_id, b.owner_id)
  ON CONFLICT (booking_id) DO NOTHING;

  INSERT INTO notifications (user_id, title, body, link)
  VALUES (b.owner_id, 'Payment sent: please confirm',
          'The renter says they paid ₱' || to_char(b.total_amount, 'FM999,999,990.00') || ' by ' ||
          CASE p_method WHEN 'gcash' THEN 'GCash' ELSE 'Maya' END ||
          '. Check your account and confirm.',
          '/owner/bookings/' || b.id);

  RETURN v_payment;
END $$;

REVOKE ALL ON FUNCTION public.submit_payment_proof(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_payment_proof(uuid, text, text, text) TO authenticated;

-- The owner checks their GCash/Maya and confirms the money arrived, or says it
-- didn't (with a reason the renter sees, and the renter can send proof again).
CREATE OR REPLACE FUNCTION public.review_payment(p_payment_id uuid, p_received boolean, p_reason text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p payments%ROWTYPE;
  b bookings%ROWTYPE;
  v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  SELECT * INTO p FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO b FROM bookings WHERE id = p.booking_id FOR UPDATE;
  END IF;
  IF NOT FOUND OR p.booking_id IS NULL OR NOT (b.owner_id = auth.uid() OR is_admin()) THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;
  IF p.status <> 'pending' OR b.status <> 'payment_submitted' THEN
    RAISE EXCEPTION 'This payment has already been reviewed' USING ERRCODE = 'P0001';
  END IF;

  IF p_received THEN
    UPDATE payments SET status = 'paid', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
     WHERE id = p.id;
    UPDATE bookings SET status = 'paid_confirmed', updated_at = now() WHERE id = b.id;
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (b.renter_id, 'Payment confirmed!',
            'The owner received your payment. Your scooter is booked. Bring your driver''s license to pickup.',
            '/renter/bookings/' || b.id);
    RETURN 'paid';
  END IF;

  IF length(v_reason) < 5 THEN
    RAISE EXCEPTION 'Tell the renter what''s wrong with the payment' USING ERRCODE = 'P0001';
  END IF;
  UPDATE payments SET status = 'failed', rejection_reason = left(v_reason, 300),
         reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   WHERE id = p.id;
  UPDATE bookings SET status = 'accepted_awaiting_payment', updated_at = now() WHERE id = b.id;
  INSERT INTO notifications (user_id, title, body, link)
  VALUES (b.renter_id, 'Payment not received',
          'The owner couldn''t find your payment: ' || left(v_reason, 200),
          '/renter/bookings/' || b.id || '/payment');
  RETURN 'failed';
END $$;

REVOKE ALL ON FUNCTION public.review_payment(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_payment(uuid, boolean, text) TO authenticated;
