import { ArrowLeft, ArrowRight, FlaskConical, ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { sampleLabel } from "@/data/catalog";
import { FAQList, PageMeta, SampleNotice } from "@/components/SiteShell";
import NotFound from "@/pages/NotFound";
import { trpc } from "@/lib/trpc";

export default function TestDetail({ params }: { params: { slug: string } }) {
  const query = trpc.avira.catalogue.testBySlug.useQuery({ slug: params.slug }, { retry: 1 });
  const test = query.data;
  if (query.isLoading) return <div className="page-wrap container"><p>Loading catalogue entry…</p></div>;
  if (query.error) return <div className="page-wrap container"><div className="empty-state" role="alert"><h1>Catalogue unavailable</h1><p>The AVIRA server could not load this listing.</p><button className="button button--outline" onClick={() => void query.refetch()}>Retry</button></div></div>;
  if (!test) return <NotFound />;
  return <div className="page-wrap container">
    <PageMeta title={`${test.name} · preview detail`} description="AVIRA preview catalogue entry. Clinical information and provider availability are not verified." robots="noindex,nofollow" />
    <p><Link className="text-link" href="/diagnostics"><ArrowLeft size={14} /> Back to diagnostics</Link></p>
    <div className="page-intro"><span className="eyebrow"><FlaskConical size={15} /> {test.category} · Preview detail</span><span className="sample-tag">{sampleLabel}</span><h1>{test.name}</h1><p>This preview entry explains the intended catalogue experience. It is not a clinical recommendation or available service.</p></div>
    <SampleNotice />
    <div className="detail-grid" style={{ marginTop: 24 }}><article className="detail-main"><h2>About this preview entry</h2><p>{test.description}</p><h2>Clinical information</h2><p><strong>What it measures:</strong> Not published; requires review by a qualified clinician.</p><p><strong>Clinical relevance:</strong> Not published; no diagnostic or treatment claims are made in this preview.</p><h2>Sample and preparation</h2><p><strong>Sample type:</strong> Not specified pending review by a connected, verified laboratory.</p><p><strong>Preparation:</strong> No instructions are provided. If a service is connected in the future, follow instructions issued by the verified provider and reviewed by a qualified clinician.</p><h2>Reporting and price</h2><p>Report timing and price are not available. AVIRA does not display estimates that have not been verified.</p><h2>Important information</h2><p>This preview entry supports navigation and interface review only. It is not available to book and does not replace advice from a qualified healthcare professional.</p></article>
      <aside className="detail-sidebar"><div className="detail-side-card"><h2>Listing details</h2><dl className="detail-facts"><div><dt>Category</dt><dd>{test.category}</dd></div><div><dt>Sample type</dt><dd>Awaiting review</dd></div><div><dt>Preparation</dt><dd>Not published</dd></div><div><dt>Turnaround</dt><dd>Not verified</dd></div><div><dt>Price</dt><dd>{test.labData?.prices.some(item => item.price.available) ? "See verified source below" : "Pricing and availability not available"}</dd></div></dl>{test.labData?.prices.length ? <div className="form-hint">{test.labData.prices.map(item => <p key={item.labId}>{item.labName} · {item.city}: {item.price.available ? `₹${item.price.priceInr} INR · source provided` : "Unverified price and availability"}</p>)}</div> : <p className="form-hint">No approved lab record is available. Missing tables and provider errors are handled as unavailable.</p>}</div><div className="detail-side-card"><h2>Not available to book</h2><p>No lab partners, verified prices, appointments or booking integrations are connected.</p><Link className="button button--outline" href="/booking">Request follow-up <ArrowRight size={14} /></Link></div><div className="notice-panel"><ShieldAlert size={18} /><div><h2>Clinical review needed</h2><p>All medical information requires qualified review before publication.</p></div></div></aside>
    </div>
    <div style={{ marginTop: 40 }}><FAQList title="About this preview entry" items={[{ question: "Can I use this information to choose a test?", answer: "No. This entry does not contain reviewed clinical guidance. Speak with a qualified healthcare professional about individual care." }, { question: "Can I see prices or appointment times?", answer: "No. No pricing feed or verified availability is connected to AVIRA." }, { question: "What preparation should I follow?", answer: "Preparation details are not published in this preview. A future verified provider must supply clinically reviewed instructions." }]} /></div>
  </div>;
}
