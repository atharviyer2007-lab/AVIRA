import { useState } from "react";
import { ArrowRight, ExternalLink, MapPin, Search, ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { FAQList, PageMeta } from "@/components/SiteShell";
import { publicProviders } from "@/data/providers";
import { runtimeImage } from "@/lib/media";

export default function Labs() {
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (!value) { setError("Enter a city or six-digit PIN code."); return; }
    if (!/^(\d{6}|[A-Za-z][A-Za-z .'-]{1,59})$/.test(value)) { setError("Use a city name or a six-digit PIN code."); return; }
    setError(""); setSearched(true);
  }
  const normalizedQuery = query.trim().toLowerCase();
  const visibleProviders = normalizedQuery
    ? publicProviders.filter(provider => `${provider.name} ${provider.coverage} ${provider.services} ${provider.searchable.join(" ")}`.toLowerCase().includes(normalizedQuery))
    : publicProviders;
  return <div className="page-wrap container">
    <PageMeta title="Diagnostic provider directory" description="Explore public information from official Indian diagnostic provider websites. AVIRA does not claim partnership, availability, pricing or booking." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><MapPin size={15} /> Diagnostic providers</span><h1>Explore verified sources, clearly.</h1><p>Browse public provider information and open each organisation's official locator. AVIRA does not claim partnership, live availability, pricing or booking for these providers.</p></div>
    <section className="home-block" style={{ paddingBlock: 28 }}>
      <div className="form-layout"><div className="form-panel"><h2 style={{ fontSize: 27 }}>Find a provider by city</h2><p>Searches this public directory by provider coverage and service description. It does not query provider systems or indicate appointment availability.</p>
        <form onSubmit={submit} noValidate><div className="field-grid"><label className="field field--full">City or PIN code<input value={query} onChange={(event) => { setQuery(event.target.value); setSearched(false); setError(""); }} placeholder="For example, Pune or 560001" aria-invalid={Boolean(error)} aria-describedby={error ? "location-error" : undefined} /></label></div>{error && <p id="location-error" role="alert" style={{ color: "#8b3b4c", marginTop: 8 }}>{error}</p>}<p className="form-hint">Use a city name or six-digit PIN code. Open the provider's official locator for current centre details.</p><button className="button" type="submit">Search directory <Search size={14} /></button></form>
        {searched && <div className="form-success" role="status"><strong>{visibleProviders.length ? `${visibleProviders.length} public provider profile${visibleProviders.length === 1 ? "" : "s"} found.` : "No public provider profile matched that search."}</strong><br />Provider locations, hours, services and contact details can change. Confirm current information on the official provider website.</div>}
      </div><aside className="form-aside"><span className="eyebrow"><ShieldAlert size={14} /> Directory only</span><h2>Public information, not a booking feed.</h2><p>These profiles link to official provider pages. AVIRA has no laboratory partnership, booking connection, pricing feed or live availability feed enabled.</p><Link className="text-link" href="/partner">Explore provider onboarding <ArrowRight size={14} /></Link><figure className="lab-photo-strip"><img src={runtimeImage("/images/diagnostic-collection.webp")} alt="A healthcare professional collecting a blood sample from a patient" loading="lazy" /><figcaption>Illustrative diagnostic imagery; no AVIRA provider relationship is implied.</figcaption></figure></aside></div>
    </section>
    <section className="home-block" style={{ paddingTop: 20 }}><div className="section-heading"><div><span className="eyebrow">Public sources</span><h2>Provider profiles</h2><p>Information below is sourced from official provider pages and is provided for discovery only.</p></div></div><div className="value-grid">{visibleProviders.map(provider => <article className="value-card" key={provider.name}><span className="eyebrow"><MapPin size={13} /> Public profile</span><h3>{provider.name}</h3><p>{provider.summary}</p><p><strong>Coverage:</strong> {provider.coverage}</p><p><strong>Services:</strong> {provider.services}</p><div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 17 }}><a className="text-link" href={provider.sourceUrl} target="_blank" rel="noreferrer">{provider.sourceLabel} <ExternalLink size={13} /></a><a className="text-link" href={provider.locatorUrl} target="_blank" rel="noreferrer">{provider.locatorLabel} <ExternalLink size={13} /></a></div></article>)}</div>{visibleProviders.length === 0 && <div className="empty-state" style={{ marginTop: 14 }}><Search size={23} /><h2>No provider profile found</h2><p>Try a provider name or a city such as Mumbai, Pune, Delhi or Bengaluru.</p></div>}</section>
    <FAQList title="Provider directory, clearly explained" items={[{ question: "Are these providers partnered with AVIRA?", answer: "No. These are public links to official provider information only. AVIRA does not represent a partnership or endorsement." }, { question: "Can I book through AVIRA?", answer: "No. Online booking, prices and appointment availability are disabled. Use the official provider website for current information." }, { question: "Is accreditation independently verified by AVIRA?", answer: "No. Any quality or accreditation statement belongs to the provider's source page. AVIRA has not independently verified provider credentials." }]} />
  </div>;
}
