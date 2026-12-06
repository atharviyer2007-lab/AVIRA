import { useState } from "react";
import { ArrowRight, Building2, MapPin, Save, ShieldAlert, TestTube2 } from "lucide-react";
import { Link } from "wouter";
import { PageMeta } from "@/components/SiteShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

function getValue(form: FormData, name: string) { return String(form.get(name) ?? "").trim(); }

export default function PartnerPortal() {
  const { user, loading } = useAuth();
  const [message, setMessage] = useState("");
  const utils = trpc.useUtils();
  const portal = trpc.avira.partners.portal.useQuery(undefined, { enabled: Boolean(user), retry: false });
  const saveProfile = trpc.avira.partners.updateProfile.useMutation({ onSuccess: async () => { setMessage("Partner profile saved."); await utils.avira.partners.portal.invalidate(); } });
  const saveLocation = trpc.avira.partners.saveLocation.useMutation({ onSuccess: async () => { setMessage("Location saved to the private partner workspace."); await utils.avira.partners.portal.invalidate(); } });
  const archiveLocation = trpc.avira.partners.archiveLocation.useMutation({ onSuccess: async () => { setMessage("Location archived in the private partner workspace."); await utils.avira.partners.portal.invalidate(); } });
  const saveService = trpc.avira.partners.saveService.useMutation({ onSuccess: async () => { setMessage("Partner-entered service and price saved privately."); await utils.avira.partners.portal.invalidate(); } });
  const archiveService = trpc.avira.partners.archiveService.useMutation({ onSuccess: async () => { setMessage("Service archived in the private partner workspace."); await utils.avira.partners.portal.invalidate(); } });
  const [editLocation, setEditLocation] = useState<number | null>(null);
  const [editService, setEditService] = useState<number | null>(null);
  const failure = portal.error ?? saveProfile.error ?? saveLocation.error ?? archiveLocation.error ?? saveService.error ?? archiveService.error;

  function profileSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    saveProfile.mutate({ organisationName: getValue(f, "organisationName"), businessEmail: getValue(f, "businessEmail"), city: getValue(f, "city"), servicesOverview: getValue(f, "servicesOverview") });
  }
  function locationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); const id = Number(f.get("id"));
    saveLocation.mutate({ ...(id > 0 ? { id } : {}), name: getValue(f, "name"), address: getValue(f, "address"), city: getValue(f, "locationCity"), postalCode: getValue(f, "postalCode") });
    setEditLocation(null);
  }
  function serviceSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); const id = Number(f.get("id"));
    saveService.mutate({ ...(id > 0 ? { id } : {}), name: getValue(f, "serviceName"), description: getValue(f, "serviceDescription"), priceInr: Number(f.get("priceInr")) });
    setEditService(null);
  }
  async function submitCredential(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const file = form.get("credential");
    if (!(file instanceof File) || !file.size) { setMessage("Choose a PDF credential file."); return; }
    const type = String(form.get("documentType") ?? "other_credential");
    try {
      const response = await fetch(`/api/private/partner-documents?type=${encodeURIComponent(type)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": file.type, "X-File-Name": file.name }, body: file });
      if (!response.ok) throw new Error("Document upload is unavailable or was not accepted.");
      setMessage("Document submitted to the private review queue."); event.currentTarget.reset(); await utils.avira.partners.portal.invalidate();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Document upload failed."); }
  }
  async function openCredential(id: number) {
    try {
      const response = await fetch(`/api/private/partner-documents/${id}/download`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("Document download is unavailable.");
      const result = await response.json() as { url: string };
      const link = document.createElement("a"); link.href = result.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.click();
    } catch { setMessage("Document download is unavailable."); }
  }

  return <div className="page-wrap container">
    <PageMeta title="Laboratory partner portal" description="Private AVIRA laboratory partner workspace for profile, location and service setup; customer bookings and live availability are not connected." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><Building2 size={15} /> Laboratory partner workspace</span><h1>Partner operations.</h1><p>This private area uses your verified email account and an administrator-approved partner application.</p></div>
    {loading ? <div className="notice-panel"><Building2 size={20} /><div><h2>Checking identity</h2><p>Loading your account session…</p></div></div> : !user ? <div className="notice-panel"><ShieldAlert size={20} /><div><h2>Sign in required</h2><p>Use your email and password to access your own approved partner workspace.</p><Link className="button" href="/login?returnTo=%2Fpartner%2Fportal">Continue to email sign in <ArrowRight size={14} /></Link></div></div> : portal.isLoading ? <div className="notice-panel"><Building2 size={20} /><div><h2>Loading partner workspace</h2><p>Checking administrator-approved access…</p></div></div> : portal.error ? <div className="notice-panel"><ShieldAlert size={20} /><div><h2>Partner approval required</h2><p>{portal.error.data?.code === "FORBIDDEN" ? "This email account does not have an approved partner application. Use the partner page to apply or review an existing request." : "Unable to load the partner workspace. Please retry."}</p><Link className="text-link" href="/partner/login">Partner sign-in <ArrowRight size={14} /></Link></div></div> : portal.data ? <>
      <div className="notice-panel"><ShieldAlert size={20} /><div><h2>Internal setup only — not live customer information</h2><p>Locations and prices here are partner-entered records. They are not independently verified, shown to customers, or connected to booking, payment or live availability.</p></div></div>
      {message && <p role="status" className="form-success">{message}</p>}
      {failure && <p className="form-error" role="alert">{failure.message}</p>}
      <section className="portal-section"><h2><Building2 size={18} /> Partner profile</h2><form className="portal-form" onSubmit={profileSubmit} key={`profile-${portal.data.application.id}`}><div className="field-grid"><label className="field">Organisation name<input name="organisationName" required minLength={2} maxLength={180} defaultValue={portal.data.application.organisationName} /></label><label className="field">Business email<input type="email" name="businessEmail" required maxLength={320} defaultValue={portal.data.application.businessEmail} /></label><label className="field">City<input name="city" required minLength={2} maxLength={100} defaultValue={portal.data.application.city} /></label><label className="field field--full">Services overview<textarea name="servicesOverview" required minLength={10} maxLength={800} defaultValue={portal.data.application.servicesOverview} /></label></div><button className="button button--small" disabled={saveProfile.isPending}><Save size={14} /> {saveProfile.isPending ? "Saving…" : "Save profile"}</button></form></section>
      <section className="portal-section"><h2><MapPin size={18} /> Service locations</h2><p>Locations remain private to AVIRA operations and your approved account; no customer availability is implied.</p><div className="portal-records">{portal.data.locations.map(item => <article className="portal-record" key={item.id}><div><strong>{item.name}</strong><p>{item.address}, {item.city} {item.postalCode}</p><small>{item.isActive ? "Partner-entered · internal draft" : "Archived"}</small></div><div className="portal-actions"><button className="button button--outline button--small" type="button" onClick={() => setEditLocation(editLocation === item.id ? null : item.id)}>Edit</button>{item.isActive && <button className="button button--outline button--small" type="button" onClick={() => archiveLocation.mutate({ id: item.id })}>Archive</button>}</div></article>)}{!portal.data.locations.length && <p>No service locations have been added.</p>}</div>
        <form className="portal-form" onSubmit={locationSubmit} key={`location-${editLocation ?? "new"}`}><h3>{editLocation ? "Edit location" : "Add a location"}</h3><input type="hidden" name="id" value={editLocation ?? ""} /><div className="field-grid"><label className="field">Location name<input name="name" required minLength={2} maxLength={180} defaultValue={portal.data.locations.find(item => item.id === editLocation)?.name ?? ""} /></label><label className="field">City<input name="locationCity" required minLength={2} maxLength={100} defaultValue={portal.data.locations.find(item => item.id === editLocation)?.city ?? ""} /></label><label className="field field--full">Street address<input name="address" required minLength={5} maxLength={500} defaultValue={portal.data.locations.find(item => item.id === editLocation)?.address ?? ""} /></label><label className="field">PIN code<input name="postalCode" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} defaultValue={portal.data.locations.find(item => item.id === editLocation)?.postalCode ?? ""} /></label></div><button className="button button--small" disabled={saveLocation.isPending}><Save size={14} /> Save location</button>{editLocation && <button type="button" className="button button--outline button--small" onClick={() => setEditLocation(null)}>Cancel edit</button>}</form>
      </section>
      <section className="portal-section"><h2><TestTube2 size={18} /> Services and price records</h2><p>Partner-entered INR values are private operational inputs, not AVIRA customer prices or a checkout quote. Reconcile every value offline before any future launch.</p><div className="portal-records">{portal.data.services.map(item => <article className="portal-record" key={item.id}><div><strong>{item.name}</strong><p>{item.description}</p><small>{item.isActive ? "Partner-entered · not verified" : "Archived"} · ₹{Number(item.priceInr).toFixed(2)} INR</small></div><div className="portal-actions"><button className="button button--outline button--small" type="button" onClick={() => setEditService(editService === item.id ? null : item.id)}>Edit</button>{item.isActive && <button className="button button--outline button--small" type="button" onClick={() => archiveService.mutate({ id: item.id })}>Archive</button>}</div></article>)}{!portal.data.services.length && <p>No service price records have been added.</p>}</div>
        <form className="portal-form" onSubmit={serviceSubmit} key={`service-${editService ?? "new"}`}><h3>{editService ? "Edit service" : "Add a service record"}</h3><input type="hidden" name="id" value={editService ?? ""} /><div className="field-grid"><label className="field">Service name<input name="serviceName" required minLength={2} maxLength={180} defaultValue={portal.data.services.find(item => item.id === editService)?.name ?? ""} /></label><label className="field">Partner-entered price (INR)<input type="number" name="priceInr" required min="0.01" max="99999999.99" step="0.01" defaultValue={portal.data.services.find(item => item.id === editService)?.priceInr ?? ""} /></label><label className="field field--full">Service description<textarea name="serviceDescription" required minLength={5} maxLength={800} defaultValue={portal.data.services.find(item => item.id === editService)?.description ?? ""} /></label></div><button className="button button--small" disabled={saveService.isPending}><Save size={14} /> Save service</button>{editService && <button type="button" className="button button--outline button--small" onClick={() => setEditService(null)}>Cancel edit</button>}</form>
      </section>
      {portal.data.documentsEnabled && <section className="portal-section"><h2>Private partner credentials</h2><p>PDF only, maximum 10 MB. Files are private and require an administrator-configured private storage bucket and malware scanner; feature availability does not imply production readiness.</p><form className="portal-form" onSubmit={submitCredential}><div className="field-grid"><label className="field">Document category<select name="documentType"><option value="nabl_certificate">NABL certificate</option><option value="laboratory_licence">Laboratory licence</option><option value="identity_document">Identity document</option><option value="other_credential">Other credential</option></select></label><label className="field">PDF file<input name="credential" type="file" accept="application/pdf,.pdf" required /></label></div><button className="button button--small" type="submit">Submit for review</button></form><div className="portal-records">{portal.data.documents.map(doc => <article className="portal-record" key={doc.id}><div><strong>{doc.documentType.replaceAll("_", " ")}</strong><p>Status: {doc.status}{doc.note ? ` · Review note: ${doc.note}` : ""}</p><small>Submitted {new Date(doc.submittedAt).toLocaleString()}</small></div><button className="button button--outline button--small" type="button" onClick={() => void openCredential(doc.id)}>Open securely</button></article>)}{!portal.data.documents.length && <p>No credentials submitted.</p>}</div></section>}
      <section className="portal-section portal-section--blocked"><h2>Not connected here</h2><p>Assigned bookings remain unavailable/read-only because no verified partner-to-laboratory assignment exists. Customer booking acceptance/rejection, payment status/refunds, live availability, and health-report uploads remain unavailable pending provider contracts, infrastructure and operational review.</p></section>
    </> : null}
  </div>;
}
