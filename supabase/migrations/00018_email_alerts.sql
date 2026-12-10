-- SiqRide: email alerts
--
-- Until now every alert was in-app only, so nobody heard about a booking
-- request (which expires after an hour) or its answer while the app was closed.
-- Now every notification is also emailed, whoever created it (the app, a
-- trigger or the reminder job):
--   * a trigger queues each new notification in email_outbox
--   * send_pending_emails() runs every minute (pg_cron) and posts them to
--     Resend's API with pg_net, then records the result and retries failures
--   * chat messages wait 15 minutes and only go out if still unread; any alert
--     read in the app before it's sent is skipped
--   * people can turn email alerts off in their profile (profiles.email_alerts)
--   * mail goes to the sign-in address (auth.users), not the editable profile copy
--
-- Setup on hosted Supabase (see README): put the Resend API key in Vault as
-- 'resend_api_key', and set app_settings 'email_from' and 'app_url'. Without a
-- key nothing is sent; alerts older than two days are dropped, not sent late.

ALTER TABLE profiles ADD COLUMN email_alerts boolean NOT NULL DEFAULT true;

CREATE TABLE email_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  send_after      timestamptz NOT NULL DEFAULT now(),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts        integer NOT NULL DEFAULT 0,
  request_id      bigint,           -- pg_net request, to read Resend's answer
  requested_at    timestamptz,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz
);
CREATE INDEX idx_email_outbox_due ON email_outbox (send_after) WHERE status IN ('pending', 'sending');

ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY;
-- Only admins can look (to see what went out or failed); nobody writes through the API.
CREATE POLICY "Admins can view the email outbox" ON email_outbox FOR SELECT USING (is_admin());

-- Queue every new notification. Chats wait 15 minutes (the person may be
-- replying in the app already).
CREATE OR REPLACE FUNCTION public.queue_notification_email()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO email_outbox (notification_id, user_id, send_after)
  VALUES (NEW.id, NEW.user_id,
          now() + CASE WHEN NEW.link LIKE '%/messages/%' THEN interval '15 minutes' ELSE interval '0' END);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_queue_notification_email
  AFTER INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION queue_notification_email();

CREATE OR REPLACE FUNCTION public.html_escape(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(replace(replace(replace(replace(coalesce(p, ''),
    '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;

CREATE OR REPLACE FUNCTION public.app_setting(p_key text, p_default text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT nullif(trim(value), '') FROM app_settings WHERE key = p_key), p_default)
$$;
REVOKE EXECUTE ON FUNCTION public.app_setting(text, text) FROM PUBLIC, anon, authenticated;

-- The email for a notification: subject, HTML and plain text. Uses the
-- notification as it is now (a chat alert shows the latest message).
CREATE OR REPLACE FUNCTION public.render_alert_email(p_notification uuid)
RETURNS TABLE (subject text, html text, body_text text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n         notifications%ROWTYPE;
  v_role    user_role;
  v_app     text := rtrim(app_setting('app_url', 'http://localhost:3000'), '/');
  v_url     text;
  v_profile text;
BEGIN
  SELECT * INTO n FROM notifications WHERE id = p_notification;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT role INTO v_role FROM profiles WHERE id = n.user_id;
  -- Only links inside the app (notify_user already insists on that)
  v_url := v_app || CASE WHEN n.link LIKE '/%' AND n.link NOT LIKE '//%' THEN n.link ELSE '/' END;
  v_profile := v_app || CASE v_role WHEN 'admin' THEN '/admin/profile'
                                    WHEN 'renter' THEN '/renter/profile'
                                    ELSE '/owner/profile' END;

  subject := left(n.title, 150);
  body_text := n.title || E'\n\n' || n.body || E'\n\nOpen SiqRide: ' || v_url
    || E'\n\n--\nYou get these emails because you have a SiqRide account. Turn them off in your profile: ' || v_profile;
  html :=
    '<!doctype html><html><body style="margin:0;padding:0;background:#f6f1ea;font-family:Arial,Helvetica,sans-serif;color:#2b2118">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px">'
    || '<tr><td style="padding:24px 24px 0;font-size:20px;font-weight:bold"><span style="color:#2b2118">Siq</span><span style="color:#0f8b8d">Ride</span></td></tr>'
    || '<tr><td style="padding:16px 24px 0;font-size:18px;font-weight:bold">' || html_escape(n.title) || '</td></tr>'
    || '<tr><td style="padding:8px 24px 0;font-size:15px;line-height:22px;color:#4a3f35">' || html_escape(n.body) || '</td></tr>'
    || '<tr><td style="padding:20px 24px 24px"><a href="' || html_escape(v_url) || '" style="display:inline-block;background:#0f8b8d;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:12px">Open SiqRide</a></td></tr>'
    || '</table>'
    || '<p style="max-width:480px;font-size:12px;line-height:18px;color:#8a7f75;padding:12px">You get these emails because you have a SiqRide account. '
    || '<a href="' || html_escape(v_profile) || '" style="color:#8a7f75">Turn them off in your profile</a>.</p>'
    || '</td></tr></table></body></html>';
  RETURN NEXT;
END $$;
REVOKE EXECUTE ON FUNCTION public.render_alert_email(uuid) FROM PUBLIC, anon, authenticated;

/**
 * Sends what's due. Run by pg_cron every minute; safe to run by hand.
 * Returns how many emails were handed to pg_net this run.
 */
CREATE OR REPLACE FUNCTION public.send_pending_emails(p_now timestamptz DEFAULT now(), p_limit integer DEFAULT 10)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_has_net boolean := to_regclass('net._http_response') IS NOT NULL;
  v_key     text;
  v_from    text := app_setting('email_from', 'SiqRide <onboarding@resend.dev>');
  r         record;
  m         record;
  v_req     bigint;
  v_sent    integer := 0;
BEGIN
  -- 1. Results of earlier sends
  IF v_has_net THEN
    FOR r IN
      SELECT o.id, o.attempts, o.requested_at, resp.status_code, resp.error_msg, resp.timed_out, left(resp.content, 300) AS content
        FROM email_outbox o
        LEFT JOIN net._http_response resp ON resp.id = o.request_id
       WHERE o.status = 'sending'
    LOOP
      IF r.status_code BETWEEN 200 AND 299 THEN
        UPDATE email_outbox SET status = 'sent', sent_at = p_now, last_error = NULL WHERE id = r.id;
      ELSIF r.status_code IS NOT NULL OR r.timed_out OR r.error_msg IS NOT NULL
            OR r.requested_at < p_now - interval '1 hour' THEN -- no answer recorded
        UPDATE email_outbox
           SET status = CASE WHEN r.attempts >= 5 THEN 'failed' ELSE 'pending' END,
               send_after = p_now + r.attempts * interval '5 minutes',
               last_error = coalesce(r.status_code::text || ' ' || r.content, r.error_msg, 'No answer from the email service')
         WHERE id = r.id;
      END IF;
    END LOOP;
  END IF;

  -- 2. Nothing to send: read in the app already, turned off, no address, or too old
  UPDATE email_outbox o
     SET status = 'skipped',
         last_error = CASE WHEN n.read THEN 'Read in the app'
                           WHEN NOT p.email_alerts THEN 'Email alerts turned off'
                           WHEN o.created_at < p_now - interval '2 days' THEN 'Too old to send'
                           ELSE 'No email address' END
    FROM notifications n, profiles p
   WHERE o.status = 'pending' AND o.send_after <= p_now
     AND n.id = o.notification_id AND p.id = o.user_id
     AND (n.read OR NOT p.email_alerts OR o.created_at < p_now - interval '2 days'
          OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id AND u.email LIKE '%_@_%'));

  -- 3. Send (only where pg_net and the key exist: hosted Supabase)
  IF NOT v_has_net THEN
    RETURN 0;
  END IF;
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    EXECUTE $q$SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'resend_api_key' LIMIT 1$q$ INTO v_key;
  END IF;
  v_key := coalesce(nullif(trim(v_key), ''), app_setting('resend_api_key', NULL));
  IF v_key IS NULL THEN
    RETURN 0;
  END IF;

  FOR r IN
    SELECT o.id, o.notification_id, u.email
      FROM email_outbox o JOIN auth.users u ON u.id = o.user_id
     WHERE o.status = 'pending' AND o.send_after <= p_now
     ORDER BY o.send_after
     LIMIT p_limit
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    SELECT * INTO m FROM render_alert_email(r.notification_id);
    v_req := net.http_post(
      url := 'https://api.resend.com/emails',
      body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(r.email),
                                 'subject', m.subject, 'html', m.html, 'text', m.body_text),
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      timeout_milliseconds := 10000
    );
    UPDATE email_outbox SET status = 'sending', request_id = v_req, requested_at = p_now, attempts = attempts + 1 WHERE id = r.id;
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $$;
REVOKE EXECUTE ON FUNCTION public.send_pending_emails(timestamptz, integer) FROM PUBLIC, anon, authenticated;

-- Every minute where pg_cron and pg_net exist (hosted Supabase). Tests call
-- send_pending_emails() directly.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net')
     AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net;
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('siqride-send-emails', '* * * * *', 'SELECT public.send_pending_emails()');
  ELSE
    RAISE NOTICE 'pg_net or pg_cron is not available: email alerts will not be sent';
  END IF;
END $$;
