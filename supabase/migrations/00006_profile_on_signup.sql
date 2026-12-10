-- SiqRide: Create the profile row when an auth account is created
--
-- Why: with email confirmation on (Supabase's default, and what production
-- should use), signUp() returns no session, so the app can't insert into
-- profiles as the new user (RLS sees auth.uid() = NULL). The standard Supabase
-- pattern is a trigger on auth.users that copies the sign-up metadata.
--
-- The app passes full_name, role and phone in signUp({ options: { data } }).
-- Role is limited to renter/owner/driver; anything else becomes renter, so
-- nobody can sign up as admin. Owners/drivers still need an approved
-- application before they can list or accept rides (see 00005).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_meta jsonb := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
  v_role text := v_meta->>'role';
BEGIN
  INSERT INTO profiles (id, role, full_name, email, phone)
  VALUES (
    NEW.id,
    CASE WHEN v_role IN ('renter', 'owner', 'driver') THEN v_role::user_role ELSE 'renter'::user_role END,
    coalesce(nullif(trim(v_meta->>'full_name'), ''), split_part(coalesce(NEW.email, ''), '@', 1), 'New user'),
    coalesce(NEW.email, ''),
    nullif(trim(v_meta->>'phone'), '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
