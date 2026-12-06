import { useEffect, useState } from "react";
import { ArrowRight, KeyRound, LockKeyhole, MailCheck, ShieldCheck } from "lucide-react";
import { Link, useLocation } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export default function Login() {
  const { user, loading, logout, refresh } = useAuth();
  const [location, navigate] = useLocation();
  const requestedReturnTo = new URLSearchParams(location.split("?")[1] ?? "").get("returnTo");
  const allowedReturnPaths = ["/account", "/booking", "/partner", "/partner/login", "/partner/portal"];
  const returnTo = allowedReturnPaths.includes(requestedReturnTo ?? "") ? requestedReturnTo! : "/account";
  const returnLabel = returnTo === "/booking" ? "your follow-up request" : returnTo.startsWith("/partner") ? "your partner workspace" : "your AVIRA account";
  const passwordEnabled = Boolean(window.__AVIRA_CONFIG__?.flags?.PASSWORD_AUTH_ENABLED);
  const params = new URLSearchParams(location.split("?")[1] ?? "");
  const verifyToken = params.get("verify");
  const resetToken = params.get("reset");
  const [mode, setMode] = useState<"login" | "register" | "reset-request" | "reset">(resetToken ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const register = trpc.auth.passwordRegister.useMutation({ onSuccess: () => { setMessage("If this email can be registered, a verification message will be sent."); setPassword(""); }, onError: error => setMessage(error.message) });
  const login = trpc.auth.passwordLogin.useMutation({ onSuccess: async () => { await refresh(); navigate(returnTo); }, onError: error => setMessage(error.message) });
  const verify = trpc.auth.passwordVerifyEmail.useMutation({ onSuccess: () => setMessage("Email verified. You can now sign in."), onError: error => setMessage(error.message) });
  const requestReset = trpc.auth.passwordRequestReset.useMutation({ onSuccess: () => setMessage("If an account matches, reset instructions will be sent.") , onError: error => setMessage(error.message) });
  const reset = trpc.auth.passwordReset.useMutation({ onSuccess: () => { setMessage("Password reset. You can now sign in."); setMode("login"); }, onError: error => setMessage(error.message) });

  useEffect(() => { if (passwordEnabled && verifyToken) verify.mutate({ token: verifyToken }); }, [passwordEnabled, verifyToken]);

  const pending = register.isPending || login.isPending || verify.isPending || requestReset.isPending || reset.isPending;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    if (mode === "register") register.mutate({ name, email, password });
    else if (mode === "login") login.mutate({ email, password });
    else if (mode === "reset-request") requestReset.mutate({ email });
    else if (resetToken) reset.mutate({ token: resetToken, password });
  };

  return <div className="page-wrap container">
    <PageMeta title="Sign in" description="Secure AVIRA account access with email and password." robots="noindex,nofollow" />
    <div className="page-intro">
      <span className="eyebrow"><LockKeyhole size={15} /> Secure account access</span>
      <h1>Sign in to AVIRA.</h1>
      <p>Manage your own AVIRA follow-up requests and account details. A follow-up request is not a confirmed appointment.</p>
    </div>
    {loading ? <div className="notice-panel" role="status"><LockKeyhole size={18} /><div><h2>Checking your session…</h2><p>AVIRA is checking whether you are already signed in.</p></div></div> : user ? <div className="detail-grid" style={{ marginTop: 24 }}>
      <section className="notice-panel" role="status"><ShieldCheck size={20} /><div><h2>You are already signed in.</h2><p>{user.name ? `Signed in as ${user.name}.` : "Your account is connected."} You can continue to your account.</p><Link className="button" href="/account">Open my account <ArrowRight size={14} /></Link><button type="button" className="button button--outline button--small" style={{ marginLeft: 10 }} onClick={() => void logout()}>Sign out</button></div></section>
    </div> : <div className="detail-grid" style={{ marginTop: 24 }}>
      <section className="form-panel" aria-labelledby="login-title">
        <span className="eyebrow"><ShieldCheck size={15} /> Account sign-in</span>
        <h2 id="login-title">{mode === "register" ? "Create an account" : mode === "reset-request" ? "Reset your password" : mode === "reset" ? "Choose a new password" : "Sign in"}</h2>
        <p>{mode === "register" ? "Use your email and a password. Email verification is required before sign-in." : mode === "reset-request" ? "Enter your email. We use the same message whether or not an account exists." : mode === "reset" ? "Use at least 12 characters. The reset link is single-use and expires." : `Continue to ${returnLabel}.`}</p>
        {!passwordEnabled && <div className="notice-panel" role="status" style={{ margin: "16px 0" }}><KeyRound size={18} /><div><h3>Email/password sign-in is not enabled in this Preview.</h3><p>The secure implementation is present but activation is intentionally off until the additive migration, a real email provider, protected configuration, and controlled approval are complete.</p></div></div>}
        {passwordEnabled && <form onSubmit={submit}>
          {mode === "register" && <label className="field">Name<input value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={160} required autoComplete="name" /></label>}
          {mode !== "reset" && <label className="field">Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" /></label>}
          {(mode === "login" || mode === "register" || mode === "reset") && <label className="field">Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} maxLength={128} required autoComplete={mode === "login" ? "current-password" : "new-password"} /><span className="form-hint">Use 12–128 characters. Never share your password.</span></label>}
          {message && <p className="form-hint" role="status">{message}</p>}
          <button className="button" type="submit" disabled={pending}>{pending ? "Please wait…" : mode === "register" ? "Create account" : mode === "reset-request" ? "Send reset instructions" : mode === "reset" ? "Reset password" : "Sign in"} <ArrowRight size={14} /></button>
        </form>}
        {passwordEnabled && <div className="form-hint" style={{ marginTop: 16 }}>{mode === "login" && <><button className="text-link" type="button" onClick={() => { setMode("reset-request"); setMessage(""); }}>Forgot password?</button> · <button className="text-link" type="button" onClick={() => { setMode("register"); setMessage(""); }}>Create an account</button></>}{mode !== "login" && <button className="text-link" type="button" onClick={() => { setMode("login"); setMessage(""); }}>Back to sign in</button>}</div>}
        <p className="form-hint" style={{ marginTop: 18 }}><Link className="text-link" href="/admin/login">Administrator sign in</Link></p>
      </section>
      <aside className="detail-sidebar"><div className="notice-panel"><MailCheck size={18} /><div><h2>Account safety</h2><p>AVIRA does not ask for medical records, diagnoses, prescriptions, reports, passwords, or payment information in support forms.</p><Link className="text-link" href="/privacy">Read the privacy draft <ArrowRight size={13} /></Link></div></div><div className="detail-side-card"><span className="eyebrow">Email authentication</span><h2>One secure sign-in method</h2><p>Email/password access uses hashed passwords, verified email, single-use reset tokens, session protection, and rate limiting.</p></div></aside>
    </div>}
  </div>;
}
