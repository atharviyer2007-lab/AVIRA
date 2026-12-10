import { useState, type FormEvent } from "react";
import { ArrowRight, MailCheck, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { WAITLIST_CONSENT_TEXT, WAITLIST_CONSENT_VERSION, WAITLIST_INTEREST_LABELS, WAITLIST_INTERESTS, type WaitlistInterest } from "@shared/waitlist";

export default function Waitlist() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [interest, setInterest] = useState<WaitlistInterest>("service_updates");
  const [consented, setConsented] = useState(false);
  const [website, setWebsite] = useState("");
  const [message, setMessage] = useState("");
  const submit = trpc.waitlist.submit.useMutation({ onSuccess: () => setMessage("Your request has been received. If email delivery is available, a confirmation will be sent."), onError: error => setMessage(error.message) });
  function onSubmit(event: FormEvent) {
    event.preventDefault(); setMessage("");
    submit.mutate({ name, email, postalCode, interest, consentVersion: WAITLIST_CONSENT_VERSION, ...(website ? { website } : {}) });
  }
  return <div className="page-wrap container">
    <PageMeta title="AVIRA waitlist and callback" description="Request non-clinical AVIRA service updates or a callback." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><MailCheck size={15} /> Stay in touch</span><h1>Join the AVIRA waitlist.</h1><p>Request service updates or a callback. This form is not for health details, appointments, or urgent medical needs.</p></div>
    <section className="form-panel" aria-labelledby="waitlist-heading" style={{ marginTop: 24, maxWidth: 720 }}>
      <h2 id="waitlist-heading">Your request</h2>
      <p>Share only the contact and location details needed for this request. Do not include medical information.</p>
      <form onSubmit={onSubmit}>
        <label className="field">Name<input value={name} onChange={event => setName(event.target.value.replace(/[\u0000-\u001f\u007f]/g, ""))} minLength={2} maxLength={160} autoComplete="name" required /></label>
        <label className="field">Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" maxLength={320} required /></label>
        <label className="field">PIN code<input type="text" inputMode="numeric" autoComplete="postal-code" value={postalCode} onChange={event => setPostalCode(event.target.value.replace(/\D/g, "").slice(0, 6))} pattern="[0-9]{6}" minLength={6} maxLength={6} required /></label>
        <label className="field">What would you like to hear about?<select value={interest} onChange={event => setInterest(event.target.value as WaitlistInterest)}>{WAITLIST_INTERESTS.map(value => <option key={value} value={value}>{WAITLIST_INTEREST_LABELS[value]}</option>)}</select></label>
        <label className="consent-check"><input type="checkbox" checked={consented} onChange={event => setConsented(event.target.checked)} required /> <span>{WAITLIST_CONSENT_TEXT}</span></label>
        <span className="form-hint">Consent notice version: {WAITLIST_CONSENT_VERSION}</span>
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}><label>Website (leave blank)<input value={website} onChange={event => setWebsite(event.target.value)} tabIndex={-1} autoComplete="off" /></label></div>
        {message && <p className="form-hint" role="status">{message}</p>}
        <button className="button" type="submit" disabled={submit.isPending || !consented}>{submit.isPending ? "Please wait…" : "Send my request"} <ArrowRight size={14} /></button>
      </form>
    </section>
    <div className="notice-panel" style={{ marginTop: 20 }}><ShieldCheck size={18} /><div><h2>Privacy and withdrawal</h2><p>Your request is stored with the consent version and time. The confirmation email contains a private link; opening it will not delete anything. You must press the delete button on the page.</p><Link className="text-link" href="/privacy">Read the privacy draft</Link></div></div>
  </div>;
}
