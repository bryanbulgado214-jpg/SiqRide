import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

/** For Server Components: whether a user is signed in (guests can browse /renter). */
export async function isSignedIn(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return !!user;
}
