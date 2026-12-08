-- SiqRide: in-app notifications that people actually see
--
-- Approvals and booking updates already created notifications (via notify_user),
-- but messages didn't, and nothing was ever live. This migration:
--   1. notifies the other person when a message is sent (one unread notification
--      per conversation, updated in place, so a chat doesn't flood the list)
--   2. lets users change only the read flag of their own notifications
--   3. turns on Supabase Realtime for notifications and messages, so the unread
--      count and open chats update without reloading (Realtime applies RLS)

-- ============================================================
-- 1. MESSAGE NOTIFICATIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.notify_new_message()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c          conversations%ROWTYPE;
  v_to       uuid;
  v_link     text;
  v_title    text;
  v_preview  text;
BEGIN
  SELECT * INTO c FROM conversations WHERE id = NEW.conversation_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id = c.renter_id THEN
    v_to := c.owner_driver_id;
    v_link := '/owner/messages/' || c.id;
  ELSE
    v_to := c.renter_id;
    v_link := '/renter/messages/' || c.id;
  END IF;

  IF v_to IS NULL OR v_to = NEW.sender_id THEN
    RETURN NEW;
  END IF;

  SELECT 'New message from ' || coalesce(nullif(trim(full_name), ''), 'your host')
    INTO v_title FROM profiles WHERE id = NEW.sender_id;
  v_preview := CASE WHEN length(NEW.body) > 120 THEN left(NEW.body, 117) || '...' ELSE NEW.body END;

  -- Still unread from earlier messages in this chat? Bump it instead of adding another.
  UPDATE notifications
     SET title = v_title, body = v_preview, created_at = now()
   WHERE user_id = v_to AND link = v_link AND NOT read;

  IF NOT FOUND THEN
    INSERT INTO notifications (user_id, title, body, link)
    VALUES (v_to, v_title, v_preview, v_link);
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_notify_new_message AFTER INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION notify_new_message();

-- ============================================================
-- 2. USERS MAY ONLY MARK THEIR NOTIFICATIONS READ
-- ============================================================

-- The 00003 UPDATE policy limits rows to the user's own; this limits columns.
CREATE OR REPLACE FUNCTION public.guard_notifications_update()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF is_api_user()
     AND (NEW.user_id, NEW.title, NEW.body, NEW.link, NEW.created_at)
         IS DISTINCT FROM (OLD.user_id, OLD.title, OLD.body, OLD.link, OLD.created_at) THEN
    RAISE EXCEPTION 'Only the read flag of a notification can be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_guard_notifications_update BEFORE UPDATE ON notifications
  FOR EACH ROW EXECUTE FUNCTION guard_notifications_update();

-- ============================================================
-- 3. REALTIME
-- ============================================================

-- Supabase creates the supabase_realtime publication; plain Postgres (the
-- PGlite tests) doesn't have it, so skip there.
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['notifications', 'messages'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
