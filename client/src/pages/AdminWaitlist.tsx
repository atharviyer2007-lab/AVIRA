import { Link } from "wouter";
import { KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { WAITLIST_INTEREST_LABELS } from "@shared/waitlist";

export default function AdminWaitlist() {
  const { user, loading } = useAuth();
  const isAdmin = user?.role === "admin";
  const records = trpc.waitlist.adminRecords.useQuery(undefined, { enabled: isAdmin, retry: false });
  return <div className="page-wrap container">
    <PageMeta title="AVIRA waitlist operations" description="MFA-protected waitlist and email delivery status." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><KeyRound size={15} /> Restricted operations</span><h1>Waitlist requests.</h1><p>Contact details are visible only in this administrator area. Email notifications themselves do not include contact addresses.</p><Link className="text-link" href="/admin">Back to admin console</Link></div>
    {loading ? <div className="notice-panel" role="status"><p>Checking administrator access…</p></div> : !isAdmin ? <div className="notice-panel" role="alert"><ShieldAlert size={20} /><div><h2>Administrator access required</h2><p>Sign in using the administrator password and authenticator factor.</p><Link className="text-link" href="/admin/login">Open administrator sign-in</Link></div></div> : <section className="home-block">
      <h2 style={{ fontSize: 29 }}>Requests ({records.data?.length ?? 0})</h2>
      {records.isLoading ? <p>Loading waitlist records…</p> : records.error ? <p role="alert">Waitlist records are unavailable.</p> : records.data?.length ? <div className="admin-list">{records.data.map(item => <article className="admin-entry" key={item.id}>
        <strong>#{item.id} · {item.name} · {item.postalCode}</strong>
        <p><strong>Email:</strong> {item.email}</p>
        <p><strong>Interest:</strong> {WAITLIST_INTEREST_LABELS[item.interest]}</p>
        <p><strong>Consent:</strong> {item.consentVersion} · {new Date(item.consentedAt).toLocaleString()}</p>
        <p><strong>User confirmation:</strong> {item.userEmailStatus} · <strong>Admin notification:</strong> {item.adminEmailStatus}</p>
        <small>Submitted {new Date(item.createdAt).toLocaleString()}</small>
      </article>)}</div> : <p>No waitlist requests have been received.</p>}
      <button className="button button--outline button--small" type="button" onClick={() => void records.refetch()}><RefreshCw size={14} /> Refresh</button>
    </section>}
  </div>;
}
