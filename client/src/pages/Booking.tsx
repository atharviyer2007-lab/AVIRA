import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, CreditCard, FlaskConical, LockKeyhole, MapPin, ShieldAlert, UserRound } from "lucide-react";
import { Link, useLocation } from "wouter";
import { PageMeta, SampleNotice } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { submissionError } from "@/lib/formFeedback";

const steps = ["Select a sample", "Verified lab", "Collection", "Real slot", "Patient details", "Review & payment"];
const stepIcons = [FlaskConical, MapPin, CalendarDays, CalendarDays, UserRound, CreditCard];
export default function Booking() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState("");
  const [city, setCity] = useState("");
  const [consent, setConsent] = useState(false);
  const [requestId, setRequestId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const bookingEnabled = Boolean(window.__AVIRA_CONFIG__?.flags?.BOOKING_ENABLED);
  const createBooking = trpc.avira.bookings.create.useMutation({ onSuccess: result => setFormError(`Booking hold created with status ${result.booking.status}. It is not confirmed; payment is not connected.`), onError: error => setFormError(error.message) });
  const { user } = useAuth();
  const addresses = trpc.avira.account.listAddresses.useQuery(undefined, { enabled: bookingEnabled && Boolean(user), retry: false });
  const tests = trpc.avira.catalogue.tests.useQuery(undefined, { retry: 1 });
  const packages = trpc.avira.catalogue.packages.useQuery(undefined, { retry: 1 });
  const createRequest = trpc.avira.requests.create.useMutation({ onSuccess: result => setRequestId(result.id) });
  const selectedTest = tests.data?.find(item => item.slug === selected);
  const selectedPackage = packages.data?.find(item => item.slug === selected);
  const selectedName = selectedTest?.name ?? selectedPackage?.name;
  const sampleItems = [...(tests.data ?? []).slice(0, 5), ...(packages.data ?? []).slice(0, 2)];
  function continuePreview() { if (selected) setStep(1); }
  function requestFollowUp() {
    setFormError(null);
    if (!selected) { setFormError("Please select a sample test or package first."); return; }
    if (!consent) { setFormError("Please tick the consent checkbox before submitting."); return; }
    if (!user) { setFormError("Please sign in with email before submitting a follow-up request."); setLocation("/login?returnTo=/booking"); return; }
    createRequest.mutate({ itemType: selectedTest ? "test" : "package", itemSlug: selected, city: city.trim() || undefined, consent: true });
  }
  return <div className="page-wrap container">
    <PageMeta title="Follow-up request" description="Authenticated, database-backed request for follow-up only. This does not book or confirm an appointment." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><CalendarDays size={15} /> Follow-up request</span><h1>Ask AVIRA to review an item.</h1><p>A follow-up request can be saved to your AVIRA account. It is not a healthcare booking or appointment.</p></div>
    <SampleNotice />
    <div className="notice-panel" style={{ marginTop: 16 }}><ShieldAlert size={20} /><div><h2>REQUEST ONLY — NOT A BOOKING</h2><p>No partners, appointments, prices, secure clinical record system or payment credentials are connected. No appointment can be confirmed.</p></div></div>
    {requestId !== null && <div className="form-success" role="status">Your request was received. This is not a confirmed appointment. Request #{requestId} was saved to your account for follow-up only. Check Account → Requests to view it.</div>}
    <div className="stepper" role="group" aria-label="Booking journey preview steps">{steps.map((label, index) => { const Icon = stepIcons[index]; return <button type="button" key={label} aria-current={step === index ? "step" : undefined} disabled={index > step || index > 0} onClick={() => setStep(index)}><span className="stepper-number">{index + 1}</span><span className="stepper-label">{label}</span><Icon size={14} aria-hidden="true" /></button>; })}</div>
    <section className="booking-panel"><div><span className="eyebrow">Step {step + 1} of {steps.length}</span>
      {step === 0 ? <><h2 style={{ fontSize: 29 }}>Choose a sample item</h2><p>Every example is non-bookable. Select one only if you want an administrator to review a follow-up request.</p>
        {tests.isLoading || packages.isLoading ? <div className="empty-state"><p>Loading sample tests and packages…</p></div> : tests.error || packages.error ? <div className="empty-state" role="alert"><h2>Sample catalogue unavailable</h2><p>AVIRA could not load the sample items. Please try again.</p><button className="button button--outline" type="button" onClick={() => { void tests.refetch(); void packages.refetch(); }}>Retry</button></div> : sampleItems.length ? <div className="booking-items" role="radiogroup" aria-label="Choose a sample test or package">{sampleItems.map(item => <label key={item.slug} className={`booking-choice${selected === item.slug ? " booking-choice--selected" : ""}`}><input type="radio" name="sample" value={item.slug} checked={selected === item.slug} onChange={() => { setSelected(item.slug); setRequestId(null); setFormError(null); }} /><span><strong>{item.name}</strong><br /><small>DEMO · NOT AVAILABLE TO BOOK</small></span></label>)}</div> : <div className="empty-state"><p>No sample tests or packages are available right now.</p></div>}
        {bookingEnabled && selectedTest && <BookingPanel test={selectedTest} user={user} addresses={addresses.data ?? []} createBooking={createBooking} />}
        {selected && <div className="form-panel" style={{ marginTop: 18 }}><h3>Optional location interest</h3><label className="field">City only (do not enter an address)<input value={city} maxLength={100} onChange={event => setCity(event.target.value)} placeholder="City (optional)" /></label><label className="consent-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> I consent to AVIRA saving this follow-up request with my AVIRA account. I understand it is not a booking and there is no reply or appointment guarantee.</label>
          {!user && <p className="form-hint">Sign in with email to see your own request history. Authentication does not create an AVIRA lab account.</p>}
          <button type="button" className="button" disabled={createRequest.isPending} onClick={requestFollowUp}>{createRequest.isPending ? "Saving request…" : user ? "Save follow-up request" : "Sign in with email to request"} <ArrowRight size={14} /></button>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          {createRequest.error && <p className="form-error" role="alert">{submissionError(createRequest.error, "save your follow-up request")}</p>}
          {requestId !== null && <p className="form-hint">Request saved: {selectedName}</p>}
        </div>}
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 18 }}><button type="button" className="button button--outline" disabled={!selected} onClick={continuePreview}>View unavailable steps <ArrowRight size={14} /></button>{selectedName && <span style={{ color: "#746b78", fontSize: 11 }}>Selected: {selectedName}</span>}</div>
      </> : <><h2 style={{ fontSize: 29 }}>{steps[step]}</h2><p>You are viewing an unavailable stage of the demonstration flow. No service has been connected.</p><button type="button" className="button button--outline" onClick={() => setStep(0)}><ArrowLeft size={14} /> Back to sample selection</button></>}
    </div><aside className="booking-blocked"><LockKeyhole size={20} color="#80658f" /><h2>{step === 0 ? "A request is not an appointment" : "This step is unavailable"}</h2><p>{step === 0 ? "The follow-up request is stored in your account and visible to AVIRA administrators. Verified laboratory selection, supported collection, real slots, patient health information, review, payment and final confirmation remain disabled." : step === 1 ? "No verified laboratory directory or partner connection is available." : step === 2 ? "Collection methods are not supported until a verified provider is connected." : step === 3 ? "There are no real appointment slots to display." : step === 4 ? "Patient health details are intentionally not collected. Secure infrastructure and consent review are required first." : "Payment and appointment confirmation are disabled."}</p><button className="button button--outline button--small" type="button" disabled aria-disabled="true">Payment unavailable</button></aside></section>
    <p className="form-hint" style={{ marginTop: 14 }}>A saved request is for administrator review only. No lab or appointment is booked or confirmed.</p><div style={{ marginTop: 25 }}><Link className="text-link" href="/labs">View lab availability status <ArrowRight size={14} /></Link></div>
  </div>;
}


type BookingPanelProps = { test: any; user: any; addresses: Array<{ id?: number; label?: string; line1?: string; city?: string }>; createBooking: any };
function BookingPanel({ test, user, addresses, createBooking }: BookingPanelProps) {
  const [slotId, setSlotId] = useState<number | null>(null);
  const [addressId, setAddressId] = useState<number | null>(null);
  const attemptKey = useRef<{ fingerprint: string; key: string } | null>(null);
  useEffect(() => { if (createBooking.isSuccess) attemptKey.current = null; }, [createBooking.isSuccess, createBooking.data]);
  const offer = test.labData?.prices?.find((item: any) => item.price?.available && item.labTestId);
  const slot = test.labData?.slots?.find((item: any) => item.id === slotId) ?? test.labData?.slots?.[0];
  const canSubmit = Boolean(user && offer && slot && (addresses.length === 0 || addressId));
  const submitBooking = () => {
    if (!offer || !slot) return;
    const fingerprint = `${test.slug}:${offer.labId}:${offer.labTestId}:${slot.id}:${addressId ?? "none"}`;
    if (attemptKey.current?.fingerprint !== fingerprint) attemptKey.current = { fingerprint, key: `booking-${crypto.randomUUID()}` };
    createBooking.mutate({ labId: offer.labId, labLocationId: slot.labLocationId, labTestId: offer.labTestId, testSlug: test.slug, slotId: slot.id, addressId, idempotencyKey: attemptKey.current.key });
  };
  return <div className="form-panel" style={{ marginTop: 18 }}><h3>Book a real slot</h3><p>This gated flow uses only approved, sourced and fresh pricing. A slot hold is not a confirmation; payment and confirmation are not implemented.</p>{!user ? <p className="form-hint">Sign in with email to book.</p> : !offer || !slot ? <p role="status">No verified slots are available for this test.</p> : <><label className="field">Slot<select value={slotId ?? slot.id} onChange={event => setSlotId(Number(event.target.value))}>{test.labData.slots.filter((item: any) => item.reservedCount < item.capacity).map((item: any) => <option key={item.id} value={item.id}>{new Date(item.startsAt).toLocaleString()} · {item.capacity - item.reservedCount} left</option>)}</select></label>{addresses.length ? <label className="field">Saved address<select value={addressId ?? ""} onChange={event => setAddressId(event.target.value ? Number(event.target.value) : null)}><option value="">Choose an address</option>{addresses.map(address => <option key={address.id ?? address.label} value={address.id ?? ""}>{address.label} — {address.city}</option>)}</select></label> : <p className="form-hint">Add a saved address in Account → Profile before booking.</p>}<p><strong>Review:</strong> ₹{offer.price.priceInr} · {offer.price.source} · {offer.price.freshness}</p><p className="form-hint">{offer.price.cancellationPolicy ?? "Cancellation policy is not configured yet."}</p><button className="button" type="button" disabled={!canSubmit || createBooking.isPending} onClick={submitBooking}>{createBooking.isPending ? "Reserving slot…" : "Submit booking request"}</button></>}</div>;
}
