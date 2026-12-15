import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Radio, Users, Zap } from "lucide-react";
import { useAuth } from "../../store/auth";
import { ThemeToggle } from "../../components/ui";

export function passwordScore(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) s++;
  if (pw.length >= 12) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

export function validateRegister(f: { name: string; username: string; email: string; password: string }) {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = "Name is required";
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(f.username.trim())) e.username = "3-20 letters, numbers or _";
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Enter a valid email";
  if (f.password.length < 8) e.password = "At least 8 characters";
  else if (!/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = "Use letters and numbers";
  return e;
}

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const nav = useNavigate();
  const loc = useLocation();
  const next = new URLSearchParams(loc.search).get("next") || "/";
  const { login, register } = useAuth();
  const [form, setForm] = useState({ name: "", username: "", email: "", identifier: "", password: "" });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const go = (m: "login" | "register") => nav(`/${m}${loc.search}`);

  async function submit(e: FormEvent, demo = false) {
    e.preventDefault();
    setServerError("");
    if (mode === "register" && !demo) {
      const errs = validateRegister(form);
      setErrors(errs);
      if (Object.keys(errs).length) return;
    } else if (!demo && (!form.identifier.trim() || !form.password)) {
      setErrors({ identifier: form.identifier.trim() ? "" : "Enter your email or username", password: form.password ? "" : "Enter your password" });
      return;
    }
    setBusy(true);
    try {
      if (demo) await login("demo", "demo1234");
      else if (mode === "login") await login(form.identifier, form.password);
      else await register({ name: form.name, username: form.username, email: form.email, password: form.password });
      nav(next, { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const score = passwordScore(form.password);

  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="brand">
          <img src="/logo.svg" alt="" /> Collab Board
        </div>
        <div>
          <h1>
            Plan together, <em>live.</em>
          </h1>
          <p>One board for your whole team. Move a card and everyone sees it the same second, no refresh.</p>
          <div className="hero-board" aria-hidden="true">
            {[
              ["To do", ["Design login screen", "Write API docs"]],
              ["In progress", ["Socket.IO sync", "Dark mode"]],
              ["Done", ["Prisma schema"]],
            ].map(([t, cards], i) => (
              <div className="hero-col glass" key={t as string}>
                <b>{t as string}</b>
                {(cards as string[]).map((c, j) => (
                  <div className={`hero-card ${i === 1 && j === 0 ? "float" : ""}`} key={c}>{c}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="hero-points">
          <span><Radio size={16} /> Real-time sync</span>
          <span><Users size={16} /> Roles and invites</span>
          <span><Lock size={16} /> Secure login</span>
          <span><Zap size={16} /> Instant drag and drop</span>
        </div>
      </section>

      <section className="auth-panel">
        <div style={{ position: "absolute", top: 14, right: 14 }}>
          <ThemeToggle />
        </div>
        <div className="auth-card glass">
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {mode === "login" ? "Log in to see your boards." : "It's free. Takes ten seconds."}
          </p>
          <form onSubmit={(e) => submit(e)} noValidate>
            {mode === "register" ? (
              <>
                <label className="field">
                  <span>Full name</span>
                  <input className="input" value={form.name} onChange={set("name")} autoComplete="name" placeholder="Riya Kapoor" />
                  {errors.name && <small className="field-error">{errors.name}</small>}
                </label>
                <label className="field">
                  <span>Username</span>
                  <input className="input" value={form.username} onChange={set("username")} autoComplete="username" placeholder="riya_k" />
                  {errors.username && <small className="field-error">{errors.username}</small>}
                </label>
                <label className="field">
                  <span>Email</span>
                  <input className="input" type="email" value={form.email} onChange={set("email")} autoComplete="email" placeholder="you@example.com" />
                  {errors.email && <small className="field-error">{errors.email}</small>}
                </label>
              </>
            ) : (
              <label className="field">
                <span>Email or username</span>
                <input className="input" value={form.identifier} onChange={set("identifier")} autoComplete="username" placeholder="you@example.com" />
                {errors.identifier && <small className="field-error">{errors.identifier}</small>}
              </label>
            )}
            <label className="field">
              <span>Password</span>
              <div className="pw-wrap">
                <input
                  className="input"
                  type={show ? "text" : "password"}
                  value={form.password}
                  onChange={set("password")}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder="••••••••"
                />
                <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {mode === "register" && form.password && (
                <div className="strength" aria-label={`Password strength ${score} of 4`}>
                  {[0, 1, 2, 3].map((i) => <i key={i} className={i < score ? "on" : ""} />)}
                </div>
              )}
              {errors.password && <small className="field-error">{errors.password}</small>}
            </label>
            {serverError && <div className="field-error" role="alert">{serverError}</div>}
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </button>
            <div className="divider">or</div>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={(e) => submit(e, true)}>
              Try the demo account
            </button>
          </form>
          <div className="auth-switch">
            {mode === "login" ? (
              <>New here? <button onClick={() => go("register")}>Create an account</button></>
            ) : (
              <>Already have an account? <button onClick={() => go("login")}>Log in</button></>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
