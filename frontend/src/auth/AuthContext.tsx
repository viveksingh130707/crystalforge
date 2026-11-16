import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { requireSupabase, supabase } from "../services/supabase";

type AuthValue = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue>({
  user: null,
  session: null,
  loading: true,
  configured: Boolean(supabase),
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const client = supabase;

    let active = true;
    let authEventVersion = 0;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      authEventVersion += 1;
      if (active) {
        setSession(nextSession);
        setLoading(false);
      }

      if (event === "SIGNED_IN" && nextSession?.user) {
        // Keep Supabase calls out of the auth callback to avoid holding its lock.
        window.setTimeout(() => {
          void client
            .from("login_history")
            .insert({
              user_id: nextSession.user.id,
              event_type: "sign_in",
              authentication_provider:
                nextSession.user.app_metadata?.provider ?? "email",
              success_status: true,
            });
          void client
            .from("profiles")
            .update({ last_login_at: new Date().toISOString() })
            .eq("id", nextSession.user.id);
        }, 0);
      }
    });

    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      // An auth event can arrive while this initial read is in flight (notably
      // when completing an OAuth redirect). Never let that older read replace
      // the newer session state delivered by onAuthStateChange.
      if (!error && authEventVersion === 0) setSession(data.session);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = requireSupabase();
    const current = session;
    if (current?.user) {
      await client.from("login_history").insert({
        user_id: current.user.id,
        event_type: "sign_out",
        authentication_provider:
          current.user.app_metadata?.provider ?? "email",
        success_status: true,
      });
    }
    const { error } = await client.auth.signOut();
    if (error) throw error;
  }, [session]);

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        configured: Boolean(supabase),
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
