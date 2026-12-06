import { useState } from "react";
import { ArrowRight, Building2, CircleCheck, LockKeyhole } from "lucide-react";
import { Link } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { consentMessage, submissionError, validateEmail, validateRequired } from "@/lib/formFeedback";

function value(form: FormData, name: string) { return String(form.get(name) ?? "").trim(); }

export default function Partner() {
  const { user, loading } = useAuth();
  const utils = trpc.useUtils();
  const application = trpc.avira.partners.application.useQuery(undefined, { enabled: Boolean(user), retry: false });
  const [receipt, setReceipt] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const submit = trpc.avira.partners.submitApplication.useMutation({ onSuccess: async result => { setReceipt(result.id); await utils.avira.partners.application.invalidate(); } });

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFormError(null);
    setReceipt(null);
    const requiredError = validateRequired({ organisation: value(form, "organisation"), email: value(form, "email"), city: value(form, "city"), servicesOverview: value(form, "servicesOverview") }, { organisation: "Organisation name", email: "Business email", city: "City", servicesOverview: "Services overview" });
    if (requiredError) { setFormError(requiredError); return; }
    const emailError = validateEmail(value(form, "email"));
    if (emailError) { setFormError(emailError); return; }
    const consentError = consentMessage(form.get("consent") === "on");
    if (consentError) { setFormError(consentError); return; }
    submit.mutate({
      organisationName: value(form, "organisation"),
      businessEmail: value(form, "email"),
      city: value(form, "city"),
      servicesOverview: value(form, "servicesOverview"),
      consent: true,
      website: value(form, "website"),
    });
  }

  return <div className="page-wrap container">
    <PageMeta title="Laboratory partner onboarding" description="Apply to AVIRA using your verified email account. Applications require administrator review; no lab is represented as connected and no customer bookings are available." />
    <div className="page-intro"><span className="eyebrow"><Building2 size={15} /> For laboratory teams</span><h1>Better discovery starts with clear connections.</h1><p>Apply for AVIRA partner onboarding using your verified email account. Every application remains pending until a project administrator reviews it.</p></div>
    <section className="home-block" style={{ paddingBlock: 20 }}><div className="value-grid"><article className="value-card"><CircleCheck size={19} color="#80658f" /><h3>Administrator-reviewed access</h3><p>Partners use email/password sign-in. Applications do not grant operational access until an administrator approves them.</p></article><article className="value-card"><Building2 size={19} color="#80658f" /><h3>Private operations setup</h3><p>Approved partners can maintain internal locations and service-price records. These are not public listings or customer quotes.</p></article><article className="value-card"><LockKeyhole size={19} color="#80658f" /><h3>Documents stay offline for now</h3><p>AVIRA does not accept identity, accreditation, patient or medical files. Use an owner-approved secure channel for any verification documents.</p></article></div></section>
    <section className="form-panel partner-application-panel">
      <h2 style={{ fontSize: 28 }}>Laboratory partner account</h2>
      <p>Use a business contact email. Do not include patient information, credentials or document contents. Submitting records your consent for administrator review; it does not create a contract, verified lab listing or reply commitment.</p>
      {loading ? <div className="notice-panel"><LockKeyhole size={18} /><div><h2>Checking your account</h2><p>Partner applications require email sign-in.</p></div></div> : !user ? <div className="notice-panel"><LockKeyhole size={18} /><div><h2>Sign in to apply</h2><p>Use your verified email and password to access partner onboarding.</p><Link className="button" href="/login?returnTo=%2Fpartner">Continue to email sign in <ArrowRight size={14} /></Link><p style={{ marginTop: 12 }}>Already applied? <Link className="text-link" href="/partner/login">Partner login <ArrowRight size={13} /></Link></p></div></div> : application.isLoading ? <p>Loading your application status…</p> : application.error ? <p className="form-error" role="alert">Unable to load your application. Please retry.</p> : application.data?.status === "approved" ? <div className="form-success" role="status"><strong>Partner application approved.</strong><p>Your workspace is available. Partner-entered records remain private and are not live customer availability or prices.</p><Link className="button" href="/partner/portal">Open partner portal <ArrowRight size={14} /></Link></div> : application.data && ["pending", "reviewing"].includes(application.data.status) ? <div className="notice-panel" role="status"><CircleCheck size={18} /><div><h2>Application {application.data.status}</h2><p>Reference #{application.data.id}. Administrator review is pending. No agreement, operational access, service verification or response is confirmed.</p><Link className="text-link" href="/partner/login">Partner sign-in <ArrowRight size={13} /></Link></div></div> : application.data?.status === "suspended" ? <div className="notice-panel" role="status"><LockKeyhole size={18} /><div><h2>Partner access suspended</h2><p>Contact the AVIRA project administrator through an approved business channel for review. This form cannot reactivate the account.</p></div></div> : <form noValidate onSubmit={onSubmit}>
        <div className="field-grid"><label className="field">Organisation name<input name="organisation" autoComplete="organization" required minLength={2} maxLength={180} defaultValue={application.data?.organisationName ?? ""} /></label><label className="field">Business email<input type="email" name="email" autoComplete="email" required maxLength={320} defaultValue={application.data?.businessEmail ?? ""} /></label><label className="field">City<input name="city" required minLength={2} maxLength={100} defaultValue={application.data?.city ?? ""} /></label><label className="field field--full">Services overview<textarea name="servicesOverview" required minLength={10} maxLength={800} defaultValue={application.data?.servicesOverview ?? ""} placeholder="Briefly describe your organisation's diagnostic services (business information only)." /></label></div>
        <label className="consent-check"><input type="checkbox" name="consent" required /> I consent to AVIRA storing and reviewing these business details for partner onboarding.</label><label className="website-field" aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <p className="form-hint">No document upload, customer booking, payment or notification service is connected.</p><button className="button" type="submit" disabled={submit.isPending}>{submit.isPending ? "Submitting…" : application.data ? "Resubmit application" : "Submit partner application"} <ArrowRight size={14} /></button>
      </form>}
      {formError && <p className="form-error" role="alert">{formError}</p>}
      {receipt !== null && <p className="form-success" role="status">Application #{receipt} was saved as pending administrator review. No partnership or service connection is confirmed.</p>}
      {submit.error && <p className="form-error" role="alert">{submissionError(submit.error, "submit your partner application")}</p>}
    </section>
    <p className="form-hint" style={{ marginTop: 20 }}>Existing enquiry records remain in AVIRA administration. The new application is a separate authenticated partner workflow.</p>
  </div>;
}
