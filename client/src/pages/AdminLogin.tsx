import { useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { Link, useLocation } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export default function AdminLogin() {
  const [, navigate] = useLocation();
  const { user, refresh, logout } = useAuth();
  const enabled = Boolean(window.__AVIRA_CONFIG__?.flags?.PASSWORD_AUTH_ENABLED);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factorStep, setFactorStep] = useState(false);
  const [setupSecret, setSetupSecret] = useState("");
  const [message, setMessage] = useState("");
  const login = trpc.auth.adminPasswordLogin.useMutation({
    onSuccess: result => { setFactorStep(true); setSetupSecret(result.setupSecret ?? ""); setMessage(result.setupRequired ? "Set up an authenticator app with this secret, then enter its six-digit code." : "Enter the six-digit code from your authenticator app."); },
    onError: error => setMessage(error.message),
  });
  const verify = trpc.auth.adminMfaVerify.useMutation({
    onSuccess: async () => { await refresh(); navigate("/admin"); },
    onError: error => setMessage(error.message),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault(); setMessage("");
    if (!factorStep) login.mutate({ email, password });
    else verify.mutate({ code });
  };

  return <div className="page-wrap container">
    <PageMeta title="AVIRA administrator sign in" description="Role-protected administrator access with an authenticator factor." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><KeyRound size={15} /> Restricted operations</span><h1>Administrator access.</h1><p>Use your verified AVIRA email account and an authenticator code. Email-code and Google sign-in cannot create administrator sessions.</p></div>
    {user ? <section className="notice-panel" style={{ marginTop: 24 }}><ShieldCheck size={20} /><div><h2>{user.role === "admin" ? "Administrator session is active." : "This account is not an administrator."}</h2><p>Signed in as {user.name || user.email || "the current account"}.</p>{user.role === "admin" ? <Link className="button" href="/admin">Open admin console <ArrowRight size={14} /></Link> : <><p>Ask an authorized AVIRA operator to promote your verified account. Never share a password or admin secret.</p><button className="button button--outline" type="button" onClick={() => void logout()}>Sign out</button></>}</div></section> : <section className="form-panel" style={{ marginTop: 24, maxWidth: 620 }}>
      <span className="eyebrow"><ShieldCheck size={15} /> Administrator sign-in</span>
      {!enabled ? <div className="notice-panel" role="status"><p>Email authentication is disabled until email delivery and database configuration are complete.</p></div> : <form onSubmit={submit}>
        {!factorStep ? <>
          <label className="field">Administrator email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" /></label>
          <label className="field">Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="current-password" /></label>
        </> : <>
          {setupSecret && <div className="notice-panel" role="note"><div><h2>Authenticator setup</h2><p>In your authenticator app, add a time-based account for AVIRA and enter this setup key:</p><p><code>{setupSecret}</code></p><p>This key is shown only during setup. Store it privately.</p></div></div>}
          <label className="field">Six-digit authenticator code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
        </>}
        {message && <p className="form-hint" role="status">{message}</p>}
        <button className="button" type="submit" disabled={login.isPending || verify.isPending}>{login.isPending || verify.isPending ? "Please wait…" : factorStep ? "Verify authenticator code" : "Continue to authenticator check"} <ArrowRight size={14} /></button>
        {factorStep && <button className="text-link" type="button" style={{ marginLeft: 12 }} onClick={() => { setFactorStep(false); setCode(""); setSetupSecret(""); setMessage(""); }}>Start again with password</button>}
      </form>}
      <div className="notice-panel" style={{ marginTop: 18 }}><ShieldAlert size={18} /><div><h2>Admin access is assigned privately</h2><p>To add an administrator, first create and verify an account through customer sign-up, then run the owner-only admin grant command. The first admin sign-in requires authenticator enrollment.</p></div></div>
      <p className="form-hint" style={{ marginTop: 18 }}><Link className="text-link" href="/login">Customer sign in or account creation</Link> · <Link className="text-link" href="/">Return to AVIRA</Link></p>
    </section>}
  </div>;
}
