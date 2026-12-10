import { useEffect, useRef, useState } from "react";
import { ArrowRight, KeyRound, LockKeyhole, MailCheck, ShieldCheck } from "lucide-react";
import { Link, useLocation } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

/** Turn tRPC / network failures into messages people can act on. */
function friendlyAuthError(error: { message?: string; data?: { code?: string } | null }): string {
  const code = error.data?.code;
  if (code === "TOO_MANY_REQUESTS") return "Too many attempts. Please wait about 15 minutes, then try again.";
  if (code === "SERVICE_UNAVAILABLE") return "We're having trouble right now. Please try again in a few minutes.";
  if (!code) return "We couldn't reach AVIRA. Check your connection and try again.";
  return error.message || "Something went wrong. Please try again.";
}

export default function Login() {
  const { user, loading, logout, refresh } = useAuth();
  const [location, navigate] = useLocation();
  const requestedReturnTo = new URLSearchParams(location.split("?")[1] ?? "").get("returnTo");
  const allowedReturnPaths = ["/account", "/booking", "/partner", "/partner/login", "/partner/portal"];
  const returnTo = allowedReturnPaths.includes(requestedReturnTo ?? "") ? requestedReturnTo! : "/account";
  const returnLabel = returnTo === "/booking" ? "your follow-up request" : returnTo.startsWith("/partner") ? "your partner workspace" : "your AVIRA account";
  const passwordEnabled = Boolean(window.__AVIRA_CONFIG__?.flags?.PASSWORD_AUTH_ENABLED);
  const googleClientId = window.__AVIRA_CONFIG__?.googleClientId;
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const params = new URLSearchParams(location.split("?")[1] ?? "");
  const verifyToken = params.get("verify");
  const resetToken = params.get("reset");
  const [mode, setMode] = useState<"login" | "register" | "reset-request" | "reset">(resetToken ? "reset" : "login");
  const [codeMode, setCodeMode] = useState(false);
  const [codeRequested, setCodeRequested] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");

  const goToAccount = async () => { await refresh(); navigate(returnTo); };
  const register = trpc.auth.passwordRegister.useMutation({ onSuccess: () => { setMessage("If this email can be registered, a verification message will be sent."); setPassword(""); }, onError: error => setMessage(friendlyAuthError(error)) });
  const login = trpc.auth.passwordLogin.useMutation({ onSuccess: goToAccount, onError: error => setMessage(friendlyAuthError(error)) });
  const verify = trpc.auth.passwordVerifyEmail.useMutation({ onSuccess: () => setMessage("Email verified. You can now sign in."), onError: error => setMessage(friendlyAuthError(error)) });
  const requestReset = trpc.auth.passwordRequestReset.useMutation({ onSuccess: () => setMessage("If an account matches, reset instructions will be sent."), onError: error => setMessage(friendlyAuthError(error)) });
  const reset = trpc.auth.passwordReset.useMutation({ onSuccess: () => { setMessage("Password reset. You can now sign in."); setMode("login"); }, onError: error => setMessage(friendlyAuthError(error)) });
  const requestCode = trpc.auth.emailCodeRequest.useMutation({ onSuccess: () => { setCodeRequested(true); setMessage("If an eligible account matches, a sign-in code will be sent."); }, onError: error => setMessage(friendlyAuthError(error)) });
  const verifyCode = trpc.auth.emailCodeVerify.useMutation({ onSuccess: goToAccount, onError: error => setMessage(friendlyAuthError(error)) });
  const googleLogin = trpc.auth.googleLogin.useMutation({ onSuccess: goToAccount, onError: error => setMessage(friendlyAuthError(error)) });

  // True only when the Google button's <div> is actually on screen.
  const showGoogle = Boolean(
    passwordEnabled && googleClientId && !loading && !user && mode === "login" && !codeMode
  );

  useEffect(() => { if (passwordEnabled && verifyToken) verify.mutate({ token: verifyToken }); }, [passwordEnabled, verifyToken]);

  useEffect(() => {
    if (!showGoogle || !googleButtonRef.current) return;
    let cancelled = false;
    const renderButton = () => {
      if (cancelled || !googleButtonRef.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({ client_id: googleClientId, callback: response => {
        if (!response.credential) { setMessage("Google sign-in could not be completed."); return; }
        googleLogin.mutate({ credential: response.credential });
      } });
      window.google.accounts.id.renderButton(googleButtonRef.current, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: 320 });
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (window.google?.accounts?.id) renderButton();
    else if (existing) existing.addEventListener("load", renderButton, { once: true });
    else { const script = document.createElement("script"); script.src = "https://accounts.google.com/gsi/client"; script.async = true; script.defer = true; script.onload = renderButton; document.head.appendChild(script); }
    return () => { cancelled = true; };
  }, [showGoogle, googleClientId]);

  const pending = register.isPending || login.isPending || verify.isPending || requestReset.isPending || reset.isPending || requestCode.isPending || verifyCode.isPending || googleLogin.isPending;
  const submit = (event: React.FormEvent) => {
    event.preventDefault(); setMessage("");
    if (mode === "register") register.mutate({ name, email, password });
    else if (mode === "login" && codeMode) { if (codeRequested) verifyCode.mutate({ email, code }); else requestCode.mutate({ email }); }
    else if (mode === "login") login.mutate({ email, password });
    else if (mode === "reset-request") requestReset.mutate({ email });
    else if (resetToken) reset.mutate({ token: resetToken, password });
  };

  return <div className="page-wrap container">
    <PageMeta title="Sign in" description="Secure AVIRA account access with email." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><LockKeyhole size={15} /> Secure account access</span><h1>Sign in to AVIRA.</h1><p>Manage your own AVIRA follow-up requests and account details. A follow-up request is not a confirmed appointment.</p></div>
    {loading ? <div className="notice-panel" role="status"><LockKeyhole size={18} /><div><h2>Checking your session…</h2><p>AVIRA is checking whether you are already signed in.</p></div></div> : user ? <div className="detail-grid" style={{ marginTop: 24 }}><section className="notice-panel" role="status"><ShieldCheck size={20} /><div><h2>You are already signed in.</h2><p>{user.name ? `Signed in as ${user.name}.` : "Your account is connected."} You can continue to your account.</p><Link className="button" href="/account">Open my account <ArrowRight size={14} /></Link><button type="button" className="button button--outline button--small" style={{ marginLeft: 10 }} onClick={() => void logout()}>Sign out</button></div></section></div> : <div className="detail-grid" style={{ marginTop: 24 }}>
      <section className="form-panel" aria-labelledby="login-title">
        <span className="eyebrow"><ShieldCheck size={15} /> Account sign-in</span>
        <h2 id="login-title">{mode === "register" ? "Create an account" : mode === "reset-request" ? "Reset your password" : mode === "reset" ? "Choose a new password" : "Sign in"}</h2>
        <p>{mode === "register" ? "Use your email and a password. Email verification is required before sign-in." : mode === "reset-request" ? "Enter your email. We use the same message whether or not an account exists." : mode === "reset" ? "Use at least 12 characters. The reset link is single-use and expires." : `Continue to ${returnLabel}.`}</p>
        {!passwordEnabled && <div className="notice-panel" role="status" style={{ margin: "16px 0" }}><KeyRound size={18} /><div><h3>Email sign-in is not enabled in this Preview.</h3><p>Sign-in requires the database migration, verified email provider, protected configuration, and controlled activation.</p></div></div>}
        {passwordEnabled && <form onSubmit={submit}>
          {mode === "register" && <label className="field">Name<input value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={160} required autoComplete="name" /></label>}
          {mode !== "reset" && <label className="field">Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" /></label>}
          {(mode === "login" && !codeMode || mode === "register" || mode === "reset") && <label className="field">Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} maxLength={128} required autoComplete={mode === "login" ? "current-password" : "new-password"} /><span className="form-hint">Use 12–128 characters. Never share your password.</span></label>}
          {mode === "login" && codeMode && codeRequested && <label className="field">Six-digit email code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>}
          {mode !== "login" && password.length > 0 && password.length < 12 && <p className="form-hint" role="status">{12 - password.length} more character{12 - password.length === 1 ? "" : "s"} needed.</p>}
          {message && <p className="form-hint" role="alert">{message}</p>}
          <button className="button" type="submit" disabled={pending}>{pending ? "Please wait…" : mode === "register" ? "Create account" : mode === "reset-request" ? "Send reset instructions" : mode === "reset" ? "Reset password" : mode === "login" && codeMode ? codeRequested ? "Verify sign-in code" : "Send sign-in code" : "Sign in"} <ArrowRight size={14} /></button>
        </form>}
        {passwordEnabled && <div className="form-hint" style={{ marginTop: 16 }}>{mode === "login" && <><button className="text-link" type="button" onClick={() => { setMode("reset-request"); setMessage(""); }}>Forgot password?</button> · <button className="text-link" type="button" onClick={() => { setMode("register"); setMessage(""); }}>Create an account</button> · <button className="text-link" type="button" onClick={() => { setCodeMode(value => !value); setCodeRequested(false); setCode(""); setMessage(""); }}>{codeMode ? "Use password instead" : "Use an email code"}</button></>}{mode !== "login" && <button className="text-link" type="button" onClick={() => { setMode("login"); setCodeMode(false); setMessage(""); }}>Back to sign in</button>}</div>}
        {passwordEnabled && mode === "login" && !codeMode && <div style={{ marginTop: 20 }}><p className="form-hint">Or continue with Google</p>{googleClientId ? <div ref={googleButtonRef} aria-label="Continue with Google" /> : <p className="form-hint">Google sign-in is not configured for this deployment.</p>}</div>}
        <p className="form-hint" style={{ marginTop: 18 }}><Link className="text-link" href="/admin/login">Administrator sign in</Link></p>
      </section>
      <aside className="detail-sidebar"><div className="notice-panel"><MailCheck size={18} /><div><h2>Account safety</h2><p>AVIRA does not ask for medical records, diagnoses, prescriptions, reports, passwords, or payment information in support forms.</p><Link className="text-link" href="/privacy">Read the privacy draft <ArrowRight size={13} /></Link></div></div><div className="detail-side-card"><span className="eyebrow">Email authentication</span><h2>One-time email code or password</h2><p>Code sign-in is single-use and expires. Password sign-in uses verified email, hashed passwords, and single-use recovery links.</p></div></aside>
    </div>}
  </div>;
}
