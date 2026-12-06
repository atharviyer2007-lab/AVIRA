import { useState } from "react";
import { ArrowRight, CircleHelp, LifeBuoy, Mail, ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { FAQList, PageMeta } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { consentMessage, submissionError, validateEmail, validateRequired } from "@/lib/formFeedback";

const supportLinks = [
  { href: "/contact", label: "Contact AVIRA", detail: "Send a general enquiry for authorised review." },
  { href: "/support#support-faq", label: "FAQs", detail: "Read common questions about the preview experience." },
  { href: "/privacy", label: "Privacy", detail: "Learn how submitted information is handled." },
  { href: "/terms", label: "Terms", detail: "Review the terms for using this preview." },
  { href: "/refund-cancellation", label: "Refund & cancellation", detail: "Read the current refund and cancellation information." },
  { href: "/medical-disclaimer", label: "Medical disclaimer", detail: "Understand the limits of AVIRA's health information." },
];

export default function Support() {
  const [receipt, setReceipt] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = trpc.avira.enquiries.submit.useMutation({ onSuccess: result => setReceipt(result.reference) });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFormError(null);
    setReceipt(null);
    const requiredError = validateRequired({ name: String(form.get("name") ?? ""), email: String(form.get("email") ?? ""), message: String(form.get("message") ?? "") }, { name: "Name", email: "Email", message: "Message" });
    if (requiredError) { setFormError(requiredError); return; }
    const emailError = validateEmail(String(form.get("email") ?? ""));
    if (emailError) { setFormError(emailError); return; }
    const consentError = consentMessage(form.get("consent") === "on");
    if (consentError) { setFormError(consentError); return; }
    mutation.mutate({
      kind: "contact",
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      topic: String(form.get("topic") ?? "General support"),
      message: String(form.get("message") ?? ""),
      consent: true,
    });
  }

  return <div className="page-wrap container">
    <PageMeta title="Help & Support" description="Find help with AVIRA tests, packages, follow-up requests, privacy, payments, reports, refunds and lab availability." robots="noindex,nofollow" />
    <div className="page-intro">
      <span className="eyebrow"><LifeBuoy size={15} /> Help & support</span>
      <h1>Help & Support</h1>
      <p>Ask questions about tests, packages, follow-up requests, privacy, payments, reports, refunds or lab availability. AVIRA is a preview experience, so some services and response channels are not connected yet.</p>
    </div>

    <div className="notice-panel" role="alert">
      <ShieldAlert size={20} aria-hidden="true" />
      <div><h2>AVIRA does not provide emergency medical care.</h2><p>For urgent or life-threatening problems, contact your local emergency services or seek immediate help from a qualified healthcare professional.</p></div>
    </div>

    <section className="home-block" style={{ paddingBlock: 28 }}>
      <div className="form-layout">
        <div className="form-panel">
          <span className="eyebrow"><Mail size={14} /> Send a support question</span>
          <h2 style={{ fontSize: 28 }}>How can we help?</h2>
          <p>Your support question is saved for review. No response timeline is currently configured, and no customer email, SMS, WhatsApp or other reply channel is connected. Saving a question does not guarantee a reply.</p>
          <p>Keep your message general. Do not include medical records, diagnosis, prescriptions, reports, passwords or payment information.</p>
          <form noValidate onSubmit={submit}>
            <div className="field-grid">
              <label className="field">Name<input required name="name" autoComplete="name" maxLength={160} placeholder="Your name" /></label>
              <label className="field">Email<input required type="email" name="email" autoComplete="email" maxLength={320} placeholder="you@example.com" /></label>
              <label className="field field--full">Topic<select name="topic" defaultValue="General support"><option>General support</option><option>Tests or packages</option><option>Follow-up request</option><option>Privacy</option><option>Payments or refunds</option><option>Reports</option><option>Lab availability</option></select></label>
              <label className="field field--full">Message<textarea required name="message" maxLength={800} minLength={10} placeholder="How can we help? Please do not share sensitive information." /></label>
            </div>
            <label className="consent-check"><input type="checkbox" name="consent" required /> I consent to AVIRA storing and reviewing these details to process this support question. I understand that no reply channel is configured.</label>
            <p className="form-hint">Saving a support question does not create an appointment, confirm availability, provide medical advice or process a payment.</p>
            <button className="button" type="submit" disabled={mutation.isPending}><Mail size={14} /> {mutation.isPending ? "Saving…" : "Send support question"}</button>
          </form>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          {receipt !== null && <div className="form-success" role="status">Support question saved for review (reference #{receipt}). No response timeline or reply channel is currently configured, and saving this question does not guarantee a reply.</div>}
          {mutation.error && <p className="form-error" role="alert">{submissionError(mutation.error, "save your support question")}</p>}
        </div>

        <aside className="form-aside">
          <span className="eyebrow"><CircleHelp size={14} /> Useful links</span>
          <h2>Find the right information.</h2>
          <div className="support-link-list">{supportLinks.map(item => <Link className="text-link" href={item.href} key={item.href}><span><strong>{item.label}</strong><small>{item.detail}</small></span><ArrowRight size={14} aria-hidden="true" /></Link>)}</div>
        </aside>
      </div>
    </section>

    <div id="support-faq">
      <FAQList title="Frequently asked questions" items={[
        { question: "Does AVIRA confirm laboratory appointments?", answer: "No. AVIRA currently accepts follow-up requests only. A request is not a confirmed appointment." },
        { question: "Can I pay for a test through AVIRA?", answer: "Payments are not currently connected. Do not enter payment information." },
        { question: "Are the laboratory prices and availability live?", answer: "No. Current catalogue information may be sample content and should not be treated as a live offer." },
        { question: "Can I upload medical reports?", answer: "No. AVIRA does not currently accept medical records or diagnostic reports through the website." },
        { question: "Can AVIRA provide diagnosis or treatment advice?", answer: "No. AVIRA does not provide diagnosis, prescriptions, treatment, emergency support, or individual medical advice." },
        { question: "What happens after I submit a follow-up request?", answer: "The request is recorded for follow-up. It does not confirm a laboratory, date, time, price, payment, collection method, or appointment." },
        { question: "How does AVIRA use my information?", answer: "Information is handled according to the Privacy page. Users should submit only the information necessary for their enquiry." },
        { question: "What should I do in an emergency?", answer: "Contact local emergency services or go to the nearest emergency department. AVIRA is not an emergency-care service." },
      ]} />
    </div>
  </div>;
}
