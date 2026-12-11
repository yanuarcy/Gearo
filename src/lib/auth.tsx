"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, recovery } from "./supabase";
import type { PermKey, Permissions, Profile } from "./types";

interface AuthState {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  perms: Permissions;
  reloadProfile: () => Promise<void>;
}

const AuthCtx = createContext<AuthState>({ ready: false, session: null, profile: null, perms: {}, reloadProfile: async () => {} });

export function useAuth() {
  return useContext(AuthCtx);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [perms, setPerms] = useState<Permissions>({});

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      return;
    }
    const { data } = await sb().from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    const p = (data as Profile) ?? null;
    if (p && p.role !== "pending") {
      const { data: st } = await sb().from("settings").select("permissions").order("id").limit(1).maybeSingle();
      setPerms(((st as { permissions?: Permissions } | null)?.permissions as Permissions) ?? {});
    }
    setProfile(p);
  }, []);

  useEffect(() => {
    let alive = true;
    sb()
      .auth.getSession()
      .then(async ({ data }) => {
        if (!alive) return;
        setSession(data.session);
        await loadProfile(data.session);
        if (alive) setReady(true);
      });
    const { data: sub } = sb().auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        void loadProfile(s);
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Opened from a reset email: set the new password before anything else.
  useEffect(() => {
    if (ready && session && recovery.pending() && window.location.pathname !== "/atur-password") window.location.replace("/atur-password");
  }, [ready, session]);

  const reloadProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  return <AuthCtx.Provider value={{ ready, session, profile, perms, reloadProfile }}>{children}</AuthCtx.Provider>;
}

/** True when the signed-in role may do this without the owner's PIN. */
export function hasPerm(profile: Profile | null, perms: Permissions, key: PermKey) {
  if (!profile) return false;
  if (profile.role === "pemilik") return true;
  if (profile.role === "kasir") return !!perms.kasir?.[key];
  if (profile.role === "mekanik") return !!perms.mekanik?.[key];
  return false;
}

export function usePerm() {
  const { profile, perms } = useAuth();
  return useCallback((key: PermKey) => hasPerm(profile, perms, key), [profile, perms]);
}

export const can = {
  desk: (p: Profile | null) => p?.role === "pemilik" || p?.role === "kasir",
  owner: (p: Profile | null) => p?.role === "pemilik",
};
