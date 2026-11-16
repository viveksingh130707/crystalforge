import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Camera, FlaskConical, History, Layers3, LogOut, Shield, UserRound } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { requireSupabase } from "../services/supabase";

type Profile = { id: string; full_name: string; display_name: string; avatar_url: string | null; email: string | null; institution: string | null; course_or_role: string | null; created_at: string; updated_at: string; last_login_at: string | null };

export function DashboardPage() {
  const { user } = useAuth();
  const [counts, setCounts] = useState({ saved: 0, predictions: 0 });
  useEffect(() => {
    let live = true;
    void (async () => {
      const client = requireSupabase();
      const [saved, predictions] = await Promise.all([
        client.from("saved_materials").select("id", { count: "exact", head: true }),
        client.from("prediction_history").select("id", { count: "exact", head: true }),
      ]);
      if (live) setCounts({ saved: saved.count ?? 0, predictions: predictions.count ?? 0 });
    })();
    return () => { live = false; };
  }, []);
  return <div className="container account-page">
    <header className="page-head"><div><span className="eyebrow">YOUR RESEARCH / ACCOUNT</span><h1>Welcome{user?.user_metadata?.full_name ? `, ${user.user_metadata.full_name.split(" ")[0]}` : " back"}.</h1><p>Your CrystalForge work, connected to your account.</p></div></header>
    <div className="account-stats"><article className="metric"><span>Saved materials</span><strong>{counts.saved}</strong></article><article className="metric"><span>Predictions</span><strong>{counts.predictions}</strong></article><article className="metric"><span>Signed in as</span><strong className="account-email">{user?.email}</strong></article></div>
    <div className="account-link-grid">
      <Link className="account-link-card" to="/saved"><Layers3 /><span><b>Saved materials</b><small>Return to your shortlist and notes.</small></span><ArrowRight /></Link>
      <Link className="account-link-card" to="/history"><History /><span><b>Prediction history</b><small>Revisit and rerun your saved results.</small></span><ArrowRight /></Link>
      <Link className="account-link-card" to="/reports"><FlaskConical /><span><b>Research reports</b><small>Generate reports from your predictions.</small></span><ArrowRight /></Link>
      <Link className="account-link-card" to="/profile"><UserRound /><span><b>Profile</b><small>Update your name and research details.</small></span><ArrowRight /></Link>
      <Link className="account-link-card" to="/settings"><Shield /><span><b>Preferences & security</b><small>Manage your preferences and account.</small></span><ArrowRight /></Link>
    </div>
  </div>;
}

export function ProfilePage() {
  const { user, signOut } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loginEvents, setLoginEvents] = useState<any[]>([]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [confirmEmail, setConfirmEmail] = useState(""); const [deleting, setDeleting] = useState(false); const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      const client = requireSupabase();
      const [p, events] = await Promise.all([
        client.from("profiles").select("*").eq("id", user.id).single(),
        client.from("login_history").select("event_type,event_time,authentication_provider,success_status").eq("user_id", user.id).order("event_time", { ascending: false }).limit(8),
      ]);
      if (!live) return;
      if (p.error) { setError(p.error.message); return; }
      setProfile(p.data);
      setLoginEvents(events.data ?? []);
      if (p.data.avatar_url) {
        const { data } = await client.storage.from("avatars").createSignedUrl(p.data.avatar_url, 3600);
        if (live && data?.signedUrl) setAvatarUrl(data.signedUrl);
      }
    })().catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [user]);

  async function save(event: FormEvent) {
    event.preventDefault(); if (!user || !profile || busy) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await requireSupabase().from("profiles").update({
      full_name: profile.full_name.trim(), display_name: profile.display_name.trim(),
      institution: profile.institution?.trim() || null, course_or_role: profile.course_or_role?.trim() || null,
    }).eq("id", user.id);
    if (updateError) setError(updateError.message); else setNotice("Profile updated.");
    setBusy(false);
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file || !user) return;
    setError(""); setNotice("");
    if (!file.type.startsWith("image/") || file.size > 3 * 1024 * 1024) { setError("Choose an image under 3 MB."); return; }
    setBusy(true);
    try {
      const client = requireSupabase();
      const path = `${user.id}/avatar`;
      const { error: uploadError } = await client.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;
      const { error: profileError } = await client.from("profiles").update({ avatar_url: path }).eq("id", user.id);
      if (profileError) throw profileError;
      const { data } = await client.storage.from("avatars").createSignedUrl(path, 3600);
      setAvatarUrl(data?.signedUrl ?? ""); setProfile((p) => p ? { ...p, avatar_url: path } : p); setNotice("Profile image updated.");
    } catch (e) { setError(e instanceof Error ? e.message : "The image could not be uploaded."); }
    finally { setBusy(false); event.target.value = ""; }
  }

  async function deleteAccount() {
    if (!user?.email || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase() || deleting) return;
    setDeleting(true); setError("");
    try {
      const { data } = await requireSupabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Sign in again before deleting your account.");
      const response = await fetch("/api/account", { method: "DELETE", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ confirm_email: confirmEmail.trim() }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.detail || "Account deletion is unavailable."); }
      await signOut(); navigate("/", { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : "Account deletion failed."); }
    finally { setDeleting(false); }
  }

  return <div className="container account-page"><header className="page-head"><div><span className="eyebrow">ACCOUNT / PROFILE</span><h1>Your research identity.</h1><p>These details are visible only to your signed-in account.</p></div></header>
    <div className="profile-layout"><section className="panel profile-card"><div className="profile-avatar">{avatarUrl ? <img src={avatarUrl} alt="Your profile" /> : <UserRound size={30} />}</div><label className="button outline profile-upload"><Camera size={16} />Update avatar<input type="file" accept="image/*" onChange={uploadAvatar} disabled={busy} /></label><span className="muted profile-email">{user?.email}</span><p className="eyebrow">MEMBER SINCE</p><b>{profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : "—"}</b></section>
      <section className="panel"><h2>Profile details</h2>{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-success" role="status">{notice}</p>}{profile && <form className="account-form" onSubmit={save}>
        <label className="auth-field"><span>Full name</span><input value={profile.full_name ?? ""} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} maxLength={120} required /></label>
        <label className="auth-field"><span>Display name</span><input value={profile.display_name ?? ""} onChange={(e) => setProfile({ ...profile, display_name: e.target.value })} maxLength={80} /></label>
        <label className="auth-field"><span>Institution <small>Optional</small></span><input value={profile.institution ?? ""} onChange={(e) => setProfile({ ...profile, institution: e.target.value })} maxLength={180} /></label>
        <label className="auth-field"><span>Course or role <small>Optional</small></span><input value={profile.course_or_role ?? ""} onChange={(e) => setProfile({ ...profile, course_or_role: e.target.value })} maxLength={120} /></label>
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </form>}</section></div>
    <section className="panel account-activity"><div className="results-heading"><div><span className="eyebrow">ACCOUNT SECURITY</span><h2>Recent sign-in activity</h2></div><button className="ghost small" onClick={() => void signOut()}> <LogOut size={16} /> Sign out</button></div>
      {loginEvents.length ? loginEvents.map((event, i) => <div className="activity-row" key={`${event.event_time}-${i}`}><span className="activity-dot" /><span><b>{event.event_type === "sign_in" ? "Signed in" : "Signed out"}</b><small>{event.authentication_provider} · {new Date(event.event_time).toLocaleString()}</small></span></div>) : <p className="muted">New account sign-in activity will appear here.</p>}
    </section>
    <section className="panel account-delete"><span className="eyebrow">DANGER ZONE</span><h2>Delete account</h2><p>This permanently removes your profile and the saved materials, predictions, preferences, reports, and activity linked to it.</p><label className="auth-field"><span>Type your account email to confirm: <b>{user?.email}</b></span><input type="email" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" /></label><button className="button danger-button" disabled={confirmEmail.trim().toLowerCase() !== user?.email?.toLowerCase() || deleting} onClick={() => void deleteAccount()}>{deleting ? "Deleting account…" : "Permanently delete account"}</button></section>
  </div>;
}

export function SettingsPage({ theme, setTheme }: { theme: string; setTheme: (theme: string) => void }) {
  const { user } = useAuth(); const [units, setUnits] = useState("metric"); const [emailNotices, setEmailNotices] = useState(false);
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(""); const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    void requireSupabase().from("user_preferences").select("theme,preferred_units,notification_preferences").eq("user_id", user.id).maybeSingle().then(({ data, error: e }) => {
      if (e) { setError(e.message); return; }
      if (data) { if (data.theme && data.theme !== "system") setTheme(data.theme); setUnits(data.preferred_units || "metric"); setEmailNotices(Boolean(data.notification_preferences?.email)); }
    });
  }, [user, setTheme]);
  async function save() {
    if (!user || busy) return;
    setBusy(true); setError(""); setNotice("");
    const { error: saveError } = await requireSupabase().from("user_preferences").upsert({ user_id: user.id, theme, preferred_units: units, notification_preferences: { email: emailNotices } }, { onConflict: "user_id" });
    if (saveError) setError(saveError.message); else setNotice("Preferences saved to your account.");
    setBusy(false);
  }
  return <div className="container account-page"><header className="page-head"><div><span className="eyebrow">ACCOUNT / SETTINGS</span><h1>Set up your workspace.</h1><p>Preferences follow your account across sessions.</p></div></header>
    <section className="panel settings-panel"><label className="auth-field"><span>Appearance</span><select value={theme} onChange={(e) => setTheme(e.target.value)}><option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label className="auth-field"><span>Preferred units</span><select value={units} onChange={(e) => setUnits(e.target.value)}><option value="metric">Metric (SI)</option><option value="imperial">Imperial</option></select><small>Stored for your account. Existing scientific data remains in its documented units.</small></label><label className="preference-toggle"><span><b>Research email updates</b><small>Optional announcements about CrystalForge research features.</small></span><input type="checkbox" checked={emailNotices} onChange={(e) => setEmailNotices(e.target.checked)} /></label>{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-success" role="status">{notice}</p>}<button className="button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save preferences"}</button><p className="muted">Password and verified email are managed by Supabase Auth.</p></section>
    <div className="account-security-links"><Link to="/forgot-password">Change or reset password <ArrowRight size={15} /></Link><Link to="/profile">Profile and sign-in history <ArrowRight size={15} /></Link></div>
  </div>;
}
