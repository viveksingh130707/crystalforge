import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Atom, Eye, EyeOff, Github, Hexagon, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { requireSupabase } from "../services/supabase";

function safeNext(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function authMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Please try again.";
  if (/invalid login credentials/i.test(message)) return "Email or password is incorrect.";
  if (/email not confirmed/i.test(message)) return "Please verify your email before signing in.";
  if (/already registered|user already exists/i.test(message)) return "An account already exists for this email. Sign in instead.";
  if (/password should be at least/i.test(message)) return "Choose a longer password and try again.";
  return message;
}

function CrystalMark() {
  return (
    <svg className="auth-crystal" viewBox="0 0 560 500" role="img" aria-label="Crystal lattice illustration">
      <defs>
        <linearGradient id="crystal-line" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#d7e79d" stopOpacity=".86" />
          <stop offset="1" stopColor="#91a8a0" stopOpacity=".34" />
        </linearGradient>
        <radialGradient id="crystal-glow">
          <stop stopColor="#c5d49a" stopOpacity=".18" />
          <stop offset="1" stopColor="#c5d49a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="280" cy="250" r="220" fill="url(#crystal-glow)" />
      <g fill="none" stroke="url(#crystal-line)" strokeWidth="1.4">
        <path d="M280 48 425 132v168l-145 84-145-84V132z" />
        <path d="m280 48 0 168 145 84M280 216l-145 84m0-168 145 84 145-84M135 132l145-84 145 84M135 300l145 84 145-84M208 90v252m144-252v252M135 216h290M208 90l144 252M352 90 208 342" />
        <path d="M280 48 208 90l-73 42m217-42 73 42-73 84 73 84m-73-84-72 84-72-84-73 84m145 84-72-168V48m72 42-72 126 72 126" strokeOpacity=".42" />
      </g>
      <g fill="#d7e79d" stroke="#172017" strokeWidth="4">
        <circle cx="280" cy="48" r="7"/><circle cx="425" cy="132" r="7"/><circle cx="425" cy="300" r="7"/>
        <circle cx="280" cy="384" r="7"/><circle cx="135" cy="300" r="7"/><circle cx="135" cy="132" r="7"/>
        <circle cx="280" cy="216" r="10"/><circle cx="208" cy="90" r="6"/><circle cx="352" cy="90" r="6"/>
        <circle cx="208" cy="342" r="6"/><circle cx="352" cy="342" r="6"/><circle cx="208" cy="174" r="6"/>
        <circle cx="352" cy="174" r="6"/><circle cx="208" cy="258" r="6"/><circle cx="352" cy="258" r="6"/>
      </g>
    </svg>
  );
}

function AuthFrame({ children, mode }: { children: React.ReactNode; mode: "login" | "register" | "recovery" }) {
  const { configured } = useAuth();
  const opposite = mode === "login" ? "/register" : "/login";
  return (
    <div className="auth-page">
      <div className="auth-workspace">
        <section className="auth-form-side">
          <div className="auth-topline">
            <Link className="brand auth-brand" to="/">
              <Hexagon size={25} strokeWidth={2.2} />
              <span>Crystal<span className="brand-light">Forge</span></span>
            </Link>
            {mode !== "recovery" && (
              <span className="auth-switch">
                {mode === "login" ? "New to CrystalForge?" : "Already have an account?"}{" "}
                <Link to={opposite}>{mode === "login" ? "Create account" : "Sign in"}</Link>
              </span>
            )}
          </div>
          <div className="auth-form-wrap">{children}</div>
          <p className="auth-legal">Secure access for materials research · Your account data stays private.</p>
        </section>
        <aside className="auth-visual" aria-label="CrystalForge materials intelligence">
          <div className="auth-visual-copy">
            <span className="eyebrow">MATERIAL INTELLIGENCE</span>
            <h2>Build a clearer picture of what materials can do.</h2>
            <p>Explore compositions, crystal structures, and evidence-backed predictions in one research workspace.</p>
          </div>
          <CrystalMark />
          <div className="auth-visual-foot"><span><i /> Crystal lattice · Structure view</span><span>CF / 01</span></div>
        </aside>
      </div>
      {!configured && (
        <div className="auth-config-note" role="status">
          Supabase setup is required before accounts can be created. Configure the public project URL and publishable key in the project-root <code>.env</code> file.
        </div>
      )}
    </div>
  );
}

function PasswordField({ label = "Password", value, onChange, autoComplete = "current-password" }: { label?: string; value: string; onChange: (value: string) => void; autoComplete?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="auth-field">
      <span>{label}</span>
      <span className="auth-input-wrap"><LockKeyhole size={16} aria-hidden="true" />
        <input type={visible ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required minLength={12} />
        <button type="button" className="auth-reveal" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
      </span>
      {label === "Password" && <small>Use at least 12 characters.</small>}
    </label>
  );
}

function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="auth-field"><span>Email address</span><span className="auth-input-wrap"><Mail size={16} aria-hidden="true" /><input type="email" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="email" required maxLength={254} /></span></label>;
}

function GoogleMark() {
  return (
    <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20.4 20.4 0 0 0 24 44z" />
      <path fill="#FBBC05" d="M12.6 27.6a12.3 12.3 0 0 1 0-7.2v-5.3H5.8a20.4 20.4 0 0 0 0 17.8z" />
      <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6 29.5 4 24 4A20.4 20.4 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12z" />
    </svg>
  );
}

function SocialButtons({ next }: { next: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function oauth(provider: "google" | "github") {
    setBusy(provider); setError("");
    try {
      const client = requireSupabase();
      const { error: authError } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}${next}` },
      });
      if (authError) throw authError;
    } catch (e) { setError(authMessage(e)); setBusy(""); }
  }
  return <>
    <div className="auth-socials">
      <button type="button" className="ghost auth-social" disabled={Boolean(busy)} onClick={() => void oauth("google")}><GoogleMark /> Continue with Google</button>
      <button type="button" className="ghost auth-social" disabled={Boolean(busy)} onClick={() => void oauth("github")}><Github size={16} aria-hidden="true" /> Continue with GitHub</button>
    </div>
    {busy && <p className="auth-inline-status" role="status">Connecting to {busy === "google" ? "Google" : "GitHub"}…</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </>;
}

export function LoginPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { configured } = useAuth();
  const next = safeNext(search.get("next"));
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const { error: authError } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      navigate(next, { replace: true });
    } catch (e) { setError(authMessage(e)); } finally { setBusy(false); }
  }
  return <AuthFrame mode="login"><div className="auth-heading-icon"><Atom size={22} /></div><span className="eyebrow">RESEARCH WORKSPACE</span><h1>Welcome back.</h1><p className="auth-intro">Sign in to continue your materials research.</p>
    <SocialButtons next={next} />
    <div className="auth-divider"><span>or use your email</span></div>
    <form className="auth-form" onSubmit={submit}>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField value={password} onChange={setPassword} />
      <div className="auth-forgot"><Link to="/forgot-password">Forgot password?</Link></div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="button auth-submit" disabled={busy || !configured} type="submit">{busy ? "Signing in…" : "Sign in"}<ArrowRight size={17} /></button>
    </form>
  </AuthFrame>;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false);
  const next = safeNext(search.get("next")); const { configured } = useAuth();
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(""); setNotice("");
    if (password.length < 12) { setError("Use a password with at least 12 characters."); return; }
    if (password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      const { data, error: authError } = await requireSupabase().auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/verify-email` },
      });
      if (authError) throw authError;
      if (data.session) navigate(next, { replace: true });
      else setNotice("Check your inbox for a verification link. Your account is ready after you confirm your email.");
    } catch (e) { setError(authMessage(e)); } finally { setBusy(false); }
  }
  return <AuthFrame mode="register"><div className="auth-heading-icon"><ShieldCheck size={22} /></div><span className="eyebrow">CREATE YOUR ACCOUNT</span><h1>Make room for discovery.</h1><p className="auth-intro">Your saved materials and predictions will stay with your account.</p>
    <SocialButtons next={next} /><div className="auth-divider"><span>or register with email</span></div>
    <form className="auth-form" onSubmit={submit}>
      <label className="auth-field"><span>Full name</span><span className="auth-input-wrap"><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} /></span></label>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField label="Create password" value={password} onChange={setPassword} autoComplete="new-password" />
      <label className="auth-field"><span>Confirm password</span><span className="auth-input-wrap"><LockKeyhole size={16} aria-hidden="true" /><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={12} /></span></label>
      {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-success" role="status">{notice}</p>}
      <button className="button auth-submit" disabled={busy || !configured} type="submit">{busy ? "Creating account…" : "Create account"}<ArrowRight size={17} /></button>
    </form>
  </AuthFrame>;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState(""); const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false); const { configured } = useAuth();
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const { error: authError } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      if (authError) throw authError;
      setNotice("If an account uses that email, a password reset link is on its way.");
    } catch (e) { setError(authMessage(e)); } finally { setBusy(false); }
  }
  return <AuthFrame mode="recovery"><div className="auth-heading-icon"><LockKeyhole size={22} /></div><span className="eyebrow">ACCOUNT RECOVERY</span><h1>Reset your password.</h1><p className="auth-intro">We’ll send a secure recovery link to the email address on your account.</p>
    <form className="auth-form" onSubmit={submit}><EmailField value={email} onChange={setEmail} />{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-success" role="status">{notice}</p>}<button className="button auth-submit" disabled={busy || !configured} type="submit">{busy ? "Sending link…" : "Send reset link"}<ArrowRight size={17} /></button></form>
    <Link className="auth-back-link" to="/login">Back to sign in</Link>
  </AuthFrame>;
}

export function ResetPasswordPage() {
  const { user, loading, configured } = useAuth(); const navigate = useNavigate();
  const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(""); if (password.length < 12) { setError("Use a password with at least 12 characters."); return; }
    if (password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true);
    try { const { error: authError } = await requireSupabase().auth.updateUser({ password }); if (authError) throw authError; setNotice("Password updated. You can continue to your workspace."); }
    catch (e) { setError(authMessage(e)); } finally { setBusy(false); }
  }
  return <AuthFrame mode="recovery"><div className="auth-heading-icon"><LockKeyhole size={22} /></div><span className="eyebrow">SECURE YOUR ACCOUNT</span><h1>Choose a new password.</h1>
    {loading ? <p className="auth-inline-status">Checking your recovery link…</p> : user ? <form className="auth-form" onSubmit={submit}><PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" /><label className="auth-field"><span>Confirm new password</span><span className="auth-input-wrap"><LockKeyhole size={16} aria-hidden="true" /><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={12} /></span></label>{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-success" role="status">{notice}</p>}<button className="button auth-submit" disabled={busy || !configured} type="submit">{busy ? "Updating…" : "Update password"}<ArrowRight size={17} /></button>{notice && <button type="button" className="ghost auth-secondary" onClick={() => navigate("/", { replace: true })}>Continue to workspace</button>}</form> : <><p className="auth-intro">This recovery link is invalid or expired. Request a new one to continue.</p><Link className="button auth-submit" to="/forgot-password">Request another link<ArrowRight size={17} /></Link></>}
  </AuthFrame>;
}

export function VerifyEmailPage() {
  const { user, loading } = useAuth();
  return <AuthFrame mode="recovery"><div className="auth-heading-icon"><Mail size={22} /></div><span className="eyebrow">EMAIL VERIFICATION</span><h1>{loading ? "Checking your email link…" : user ? "Email confirmed." : "Check your inbox."}</h1><p className="auth-intro">{loading ? "One moment while we verify your session." : user ? `Your account${user.email ? ` (${user.email})` : ""} is ready. Continue to your CrystalForge workspace.` : "We sent a verification link when you registered. Open it to activate your account, then return here."}</p>{!loading && <Link className="button auth-submit" to={user ? "/" : "/login"}>{user ? "Continue to workspace" : "Back to sign in"}<ArrowRight size={17} /></Link>}</AuthFrame>;
}
