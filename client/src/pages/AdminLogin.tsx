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
  const [message, setMessage] = useState("");
  const login = trpc.auth.adminPasswordLogin.useMutation({
    onSuccess: async () => { await refresh(); navigate("/admin"); },
    onError: error => setMessage(error.message),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    login.mutate({ email, password });
  };

  return <div className="page-wrap container">
    <PageMeta title="AVIRA administrator sign in" description="Separate role-protected administrator access." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><KeyRound size={15} /> Restricted operations</span><h1>Administrator access.</h1><p>Use your verified AVIRA email account. Access is granted only to accounts promoted by an authorized operator.</p></div>
    {user ? <section className="notice-panel" style={{ marginTop: 24 }}><ShieldCheck size={20} /><div><h2>{user.role === "admin" ? "Administrator session is active." : "This account is not an administrator."}</h2><p>Signed in as {user.name || user.email || "the current account"}.</p>{user.role === "admin" ? <Link className="button" href="/admin">Open admin console <ArrowRight size={14} /></Link> : <><p>Ask an authorized AVIRA operator to promote your verified account. Never share a password or admin secret.</p><button className="button button--outline" type="button" onClick={() => void logout()}>Sign out</button></>}</div></section> : <section className="form-panel" style={{ marginTop: 24, maxWidth: 620 }}>
      <span className="eyebrow"><ShieldCheck size={15} /> Administrator sign in</span>
      {!enabled ? <div className="notice-panel" role="status"><p>Email/password authentication is disabled until email delivery and database configuration are complete.</p></div> : <form onSubmit={submit}>
        <label className="field">Administrator email<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" /></label>
        <label className="field">Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="current-password" /></label>
        {message && <p className="form-hint" role="status">{message}</p>}
        <button className="button" type="submit" disabled={login.isPending}>{login.isPending ? "Please wait…" : "Sign in as administrator"} <ArrowRight size={14} /></button>
      </form>}
      <div className="notice-panel" style={{ marginTop: 18 }}><ShieldAlert size={18} /><div><h2>Admin access is assigned privately</h2><p>To add an administrator, create and verify an account through customer email sign-up, then ask an authorized operator to promote that exact email using the server-side admin grant command.</p></div></div>
      <p className="form-hint" style={{ marginTop: 18 }}><Link className="text-link" href="/login">Customer sign in or account creation</Link> · <Link className="text-link" href="/">Return to AVIRA</Link></p>
    </section>}
  </div>;
}
