import React, { useState, useRef, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
  useSearchParams,
  Navigate,
  Outlet,
  useNavigate,
} from "react-router-dom";
import { Hexagon, Menu, X, Layers, ChevronDown, Sun, Moon, LogIn } from "lucide-react";
import Home from "./pages/Home";
import Predict from "./pages/Predict";
import Discovery from "./pages/Discovery";
import Materials from "./pages/Materials";
import MaterialDetails from "./pages/MaterialDetails";
const Analytics = lazy(() => import("./pages/Analytics"));
const ModelInfo = lazy(() =>
  import("./pages/Analytics").then((m) => ({ default: m.ModelInfo })),
);
const Compare = lazy(() => import("./pages/Compare"));
import History, { Saved, Reports } from "./pages/History";
import { Context } from "./components/UI";
import Assistant from "./components/Assistant";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { supabase } from "./services/supabase";
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "./pages/Auth";
import { DashboardPage, ProfilePage, SettingsPage } from "./pages/Account";
import "./styles/index.css";

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="container"><div className="loading" role="status">Restoring your secure session…</div></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <Outlet />;
}

function GuestOnly() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return <div className="loading" role="status">Restoring your secure session…</div>;
  if (user) {
    const next = params.get("next");
    return <Navigate to={next?.startsWith("/") && !next.startsWith("//") ? next : "/"} replace />;
  }
  return <Outlet />;
}

function App() {
  const [menu, setMenu] = useState(false),
    [more, setMore] = useState(false),
    [toast, setToast] = useState(""),
    [compare, setCompare] = useState<string[]>(() => {
      try {
        return JSON.parse(localStorage.getItem("cf-compare") || "[]").slice(
          0,
          4,
        );
      } catch {
        return [];
      }
    });
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('cf-theme') || 
        (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    }
    return 'light';
  });
  const { user, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('cf-theme', theme);
    if (user && supabase) {
      void supabase.from("user_preferences").upsert({ user_id: user.id, theme }, { onConflict: "user_id" });
    }
  }, [theme, user]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const location = useLocation();
  React.useEffect(() => {
    setMenu(false);
    setMore(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  function notify(s: string) {
    setToast(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 4500);
  }
  function toggle(id: string) {
    if (!compare.includes(id) && compare.length === 4) {
      notify("Compare up to four materials. Remove one to add another.");
      return;
    }
    const c = compare.includes(id)
      ? compare.filter((x) => x !== id)
      : [...compare, id];
    setCompare(c);
    localStorage.setItem("cf-compare", JSON.stringify(c));
    notify(c.includes(id) ? "Added to comparison" : "Removed from comparison");
  }
  const authRoute = ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email"].includes(location.pathname);
  return (
    <Context.Provider value={{ compare, toggle, notify }}>
      {authRoute ? (
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>
          {/* Supabase recovery links establish a session that the reset page needs. */}
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      ) : (
      <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="navbar">
        <Link className="brand" to="/">
          <Hexagon size={27} strokeWidth={2.3} />
          <span>
            Crystal<span className="brand-light">Forge</span>
          </span>
        </Link>
        <button
          className="mobile-menu ghost"
          aria-label="Toggle navigation"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <nav
          aria-label="Primary navigation"
          className={menu ? "nav-links open" : "nav-links"}
        >
          {[
            ["/", "Home"],
            ["/predict", "Predict Material"],
            ["/discover", "Discovery Studio"],
            ["/materials", "Materials"],
            ["/analytics", "Analytics"],
            ["/history", "History"],
          ].map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"}>
              {label}
            </NavLink>
          ))}
          {!authLoading && !user && (
            <NavLink className="mobile-signin-link" to="/login">
              Sign in
            </NavLink>
          )}
        </nav>
        <div className="nav-tools">
          {!authLoading && !user && <Link className="nav-signin" to="/login"><LogIn size={16} /> Sign in</Link>}
          <button
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Link
            to="/compare"
            className="compare-button"
            aria-label={"Compare " + compare.length + " materials"}
          >
            <Layers size={18} />
            <span>{compare.length}</span>
          </Link>
          <div className="more-menu">
            <button
              className="ghost"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              Workspace
              <ChevronDown size={14} />
            </button>
            {more && (
              <div className="dropdown">
                {user && <Link to="/dashboard" className="account-menu-user">{user.email}</Link>}
                {(user ? [
                  ["/dashboard", "Account overview"],
                  ["/saved", "Saved materials"],
                  ["/compare", "Comparison lab"],
                  ["/reports", "Reports"],
                  ["/profile", "Profile"],
                  ["/settings", "Settings"],
                  ["/model", "Model information"],
                ] : [
                  ["/compare", "Comparison lab"],
                  ["/model", "Model information"],
                  ["/register", "Create account"],
                ]).map(([to, t]) => (
                  <Link to={to} key={to}>
                    {t}
                  </Link>
                ))}
                {user && <button className="dropdown-action" onClick={() => void signOut().then(() => { setMore(false); navigate("/"); }).catch((e) => notify(e.message))}>Sign out</button>}
              </div>
            )}
          </div>
        </div>
      </header>
      <main id="content">
        <Suspense fallback={<div className="loading">Loading workspace…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/predict" element={<Predict />} />
            <Route path="/discover" element={<Discovery />} />
            <Route path="/materials" element={<Materials />} />
            <Route path="/materials/:id" element={<MaterialDetails />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/model" element={<ModelInfo />} />
            <Route path="/compare" element={<Compare />} />
            <Route element={<RequireAuth />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage theme={theme} setTheme={setTheme} />} />
              <Route path="/history" element={<History />} />
              <Route path="/saved" element={<Saved />} />
              <Route path="/reports" element={<Reports />} />
            </Route>
            <Route
              path="*"
              element={
                <div className="container empty">
                  <h1>Page not found</h1>
                  <Link to="/">Return home</Link>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <Link className="brand" to="/">
          <Hexagon size={20} />
          CrystalForge
        </Link>
        <span>Material intelligence. Grounded in evidence.</span>
        <Link to="/model">Model & methodology</Link>
      </footer>
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {compare.length > 0 && location.pathname != "/compare" && (
        <Link className="compare-tray" to="/compare">
          <Layers size={18} />
          Compare shortlist <span>{compare.length}/4</span>
        </Link>
      )}
      <Assistant hasCompare={compare.length > 0 && location.pathname !== "/compare"} />
      </>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <AuthProvider><App /></AuthProvider>
  </BrowserRouter>,
);
