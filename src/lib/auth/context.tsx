"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import type { Profile } from "@/lib/schemas";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isConfigured: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  isConfigured: false,
});

export function useAuth() {
  return useContext(AuthContext);
}

export function useProfile() {
  const { profile } = useAuth();
  return profile;
}

export function useRequireAuth() {
  const auth = useAuth();
  if (!auth.loading && !auth.user) {
    throw new Error("Authentication required");
  }
  return auth;
}

function isSupabaseConfigured() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!url && url !== "your-supabase-url-here";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();

    async function getSession() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      setUser(currentUser);

      if (currentUser) {
        const { data } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", currentUser.id)
          .single();
        setProfile(data as Profile | null);
      }

      setLoading(false);
    }

    getSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const newUser = session?.user ?? null;
      setUser(newUser);

      if (newUser) {
        const { data } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", newUser.id)
          .single();
        setProfile(data as Profile | null);
      } else {
        setProfile(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [configured]);

  // Login and logout are server actions: they change the session cookie on the
  // server, and the browser client fires no auth event for that. So on every
  // page change, compare the cookie's user with ours and catch up if the
  // account changed (otherwise the badge and chats keep using the old user).
  const pathname = usePathname();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!configured || loading) return;
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      // Reads the cookie, no network call.
      const { data: { session } } = await supabase.auth.getSession();
      const sessionUserId = session?.user.id ?? null;
      if (cancelled || sessionUserId === userId) return;

      // Live updates must use the new account's token before anything subscribes.
      await supabase.realtime.setAuth(session?.access_token ?? null);
      if (!session) {
        setUser(null);
        setProfile(null);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();
      if (cancelled) return;
      setUser(session.user);
      setProfile(data as Profile | null);
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, configured, loading, userId]);

  return (
    <AuthContext.Provider value={{ user, profile, loading, isConfigured: configured }}>
      {children}
    </AuthContext.Provider>
  );
}
