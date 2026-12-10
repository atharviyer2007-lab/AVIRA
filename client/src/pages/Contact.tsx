import { useState } from "react";
import { ArrowRight, Mail, MessageCircle } from "lucide-react";
import { Link } from "wouter";
import { FAQList, PageMeta } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { consentMessage, submissionError, validateEmail, validateRequired } from "@/lib/formFeedback";

export default function Contact() {
  const [receipt, setReceipt] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = trpc.avira.enquiries.submit.useMutation({ onSuccess: result => setReceipt(result.reference) });
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFormError(null);
    setReceipt(null);
    const requiredError = validateRequired({ name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), message: String(form.get("message") ?? "") }, { name: "Your name", email: "Email address", message: "Message" });
    if (requiredError) { setFormError(requiredError); return; }
    const emailError = validateEmail(String(form.get("email") ?? ""));
    if (emailError) { setFormError(emailError); return; }
    const consentError = consentMessage(form.get("consent") === "on");
    if (consentError) { setFormError(consentError); return; }
    mutation.mutate({
      kind: "contact",
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      topic: String(form.get("topic") ?? "General enquiry"),
      message: String(form.get("message") ?? ""),
      consent: true,
      website: String(form.get("website") ?? ""),
    });
  }
  return <div className="page-wrap container">
    <PageMeta title="Contact AVIRA" description="Send a consented contact enquiry to AVIRA's backend. No reply channel is configured." />
    <div className="page-intro"><span className="eyebrow"><MessageCircle size={15} /> Contact AVIRA</span><h1>We're shaping a clearer way to connect.</h1><p>This form saves a minimal contact enquiry in AVIRA's database for an authorised administrator to review. No email or customer response channel is connected.</p></div>
    <section className="home-block" style={{ paddingBlock: 28 }}><div className="form-layout"><div className="form-panel"><h2 style={{ fontSize: 28 }}>Send an enquiry</h2><p>Do not include symptoms, test results, health records or other sensitive information. Information is retained in AVIRA's database and visible only to authorised administrators.</p>
      <form noValidate aria-describedby={formError ? "contact-form-error" : undefined} onSubmit={submit}><div className="field-grid"><label className="field">Your name<input required name="name" autoComplete="name" maxLength={160} placeholder="Name" /></label><label className="field">Email address<input required type="email" name="email" autoComplete="email" maxLength={320} placeholder="you@example.com" /></label><label className="field field--full">Topic<select name="topic" defaultValue="General enquiry"><option>General enquiry</option><option>Healthcare content</option><option>Laboratory partnership</option><option>Technical feedback</option></select></label><label className="field field--full">Message<textarea required name="message" maxLength={800} minLength={10} placeholder="How can we help? Do not share health details." /></label></div>
        <label className="consent-check"><input type="checkbox" name="consent" required /> I consent to AVIRA storing and reviewing these details to process this enquiry. I understand no reply channel is configured.</label>
        <label className="website-field" aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <p className="form-hint">Enquiries are rate-limited. Submitting does not create a lab partnership, booking or response commitment.</p><button className="button" type="submit" disabled={mutation.isPending}><Mail size={14} /> {mutation.isPending ? "Saving…" : "Submit enquiry"}</button>
      </form>
      {formError && <p id="contact-form-error" className="form-error" role="alert">{formError}</p>}
      {receipt !== null && <div className="form-success" role="status">Enquiry saved (reference #{receipt}). This is not a confirmation that AVIRA has replied. You can request deletion through the project owner.</div>}
      {mutation.error && <p className="form-error" role="alert">{submissionError(mutation.error, "save your enquiry")}</p>}
    </div><aside className="form-aside"><span className="eyebrow">Enquiry channel connected</span><h2>Clear, honest communication.</h2><p>Your enquiry is saved for authorised review. AVIRA has not connected an email or telephone service, so a response cannot be promised.</p><Link className="text-link" href="/partner">Laboratory partner enquiry <ArrowRight size={14} /></Link></aside></div></section>
    <div id="faq"><FAQList title="Common questions" items={[{ question: "Will AVIRA receive this form?", answer: "Yes. A minimal enquiry is stored in the project database and available to authorised administrators. No reply channel is connected." }, { question: "Should I include health details?", answer: "No. Do not share symptoms, test results, medical records or sensitive health information." }, { question: "Can I get booking support?", answer: "This form is not a booking. No live lab directory or appointment service is connected." }, { question: "Where can I report a medical emergency?", answer: "This website is not an emergency service. Contact local emergency services or seek immediate help from a qualified healthcare provider." }]} /></div>
  </div>;
}
