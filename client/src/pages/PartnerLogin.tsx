import { ArrowRight, Building2, KeyRound } from "lucide-react";
import { Link } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

export default function PartnerLogin() {
  const { user, loading } = useAuth();
  const application = trpc.avira.partners.application.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
  });
  return (
    <div className="page-wrap container">
      <PageMeta
        title="Laboratory partner login"
        description="Partner portal sign-in uses an AVIRA email code, password, or Google account when available. Access requires administrator approval."
        robots="noindex,nofollow"
      />
      <div className="page-intro">
        <span className="eyebrow"><Building2 size={15} /> Laboratory partners</span>
        <h1>Partner sign-in.</h1>
        <p>Use your verified email account. Partner access is granted only after an AVIRA administrator approves the application.</p>
      </div>
      <section className="notice-panel">
        <KeyRound size={20} />
        <div>
          <h2>{loading ? "Checking your account…" : user ? "Email account connected" : "Sign in with email"}</h2>
          {loading ? <p>Checking authentication status.</p> : !user ? (
            <>
              <p>Sign in or create an account using an email code, password, or Google when available. Signing in alone does not grant partner permissions.</p>
              <Link className="button" href="/login?returnTo=%2Fpartner%2Flogin">Continue to email sign in <ArrowRight size={14} /></Link>
            </>
          ) : application.isLoading ? <p>Checking partner application…</p> : application.error ? <p role="alert">Unable to check the partner application. Please retry.</p> : application.data?.status === "approved" ? (
            <><p>Your account has an approved partner application.</p><Link className="button" href="/partner/portal">Open partner portal <ArrowRight size={14} /></Link></>
          ) : application.data ? (
            <><p>Your application status is <strong>{application.data.status}</strong>. Partner operations remain unavailable until approval.</p><Link className="button button--outline" href="/partner">View application status <ArrowRight size={14} /></Link></>
          ) : (
            <><p>This email account has no partner application yet.</p><Link className="button" href="/partner">Start partner application <ArrowRight size={14} /></Link></>
          )}
        </div>
      </section>
    </div>
  );
}
