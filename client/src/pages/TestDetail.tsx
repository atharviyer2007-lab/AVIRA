import { ArrowLeft, ArrowRight, FlaskConical } from "lucide-react";
import { Link } from "wouter";
import { sampleLabel } from "@/data/catalog";
import { FAQList, PageMeta, SampleNotice } from "@/components/SiteShell";
import NotFound from "@/pages/NotFound";
import { trpc } from "@/lib/trpc";

export default function TestDetail({ params }: { params: { slug: string } }) {
  const query = trpc.avira.catalogue.testBySlug.useQuery({ slug: params.slug }, { retry: 1 });
  const test = query.data;
  const reviewedContent = test?.content?.reviewStatus === "clinician_reviewed";
  if (query.isLoading) return <div className="page-wrap container"><p>Loading catalogue entry…</p></div>;
  if (query.error) return <div className="page-wrap container"><div className="empty-state" role="alert"><h1>Catalogue unavailable</h1><p>The AVIRA server could not load this listing.</p><button className="button button--outline" onClick={() => void query.refetch()}>Retry</button></div></div>;
  if (!test) return <NotFound />;
  const content = reviewedContent ? test.content : null;
  const list = (items: string[]) => items.length ? <ul className="detail-list">{items.map(item => <li key={item}>{item}</li>)}</ul> : null;
  return <div className="page-wrap container">
    <PageMeta title={`${test.name} · preview detail`} description="AVIRA preview catalogue entry. Clinical information and provider availability are not verified." robots="noindex,nofollow" />
    <p><Link className="text-link" href="/diagnostics"><ArrowLeft size={14} /> Back to diagnostics</Link></p>
    <div className="page-intro"><span className="eyebrow"><FlaskConical size={15} /> {test.category} · Preview detail</span><span className="sample-tag">{sampleLabel}</span><h1>{test.name}</h1><p>{content ? "General educational information about this test. It is not medical advice and does not replace a doctor." : "This preview entry explains the intended catalogue experience. It is not a clinical recommendation or available service."}</p></div>
    <SampleNotice />
    <div className="detail-grid" style={{ marginTop: 24 }}><article className="detail-main">{content ? <>
        <h2>What this test is</h2><p>{test.description}</p><p>{content.overview}</p>
        <h2>Why it is done</h2>{list(content.orderedFor)}
        {content.symptoms.length > 0 && <><h2>Symptoms that may lead to this test</h2>{list(content.symptoms)}<p className="form-hint">Having one of these symptoms does not mean you have a condition. Many have several possible causes.</p></>}
        <h2>Sample and preparation</h2><p><strong>Sample:</strong> {content.sampleType}</p><p><strong>Fasting:</strong> {content.fasting}</p><p>{content.preparation}</p>
        <h2>Understanding results</h2><p>{content.resultsNote}</p>
        <h2>When to see a doctor</h2>{list(content.whenToSeeDoctor)}
        <h2>How related conditions are usually managed</h2><p>{content.managementNote}</p>
        {content.relatedSlugs.length > 0 && <p><strong>Related tests:</strong> {content.relatedSlugs.map((slug, index) => <span key={slug}>{index > 0 && ", "}<Link className="text-link" href={`/lab-tests/${slug}`}>{slug.replace(/-/g, " ")}</Link></span>)}</p>}
        {content.sources.length > 0 && <><h2>Where this information comes from</h2><ul className="detail-list">{content.sources.map(source => <li key={source.url}><a className="text-link" href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a></li>)}</ul></>}
        <h2>Reporting and price</h2><p>Report timing and price are not available. AVIRA does not display estimates that have not been verified.</p>
      </> : <p>{test.description}</p>}</article>
      <aside className="detail-sidebar"><div className="detail-side-card"><h2>Listing details</h2><dl className="detail-facts"><div><dt>Category</dt><dd>{test.category}</dd></div><div><dt>Turnaround</dt><dd>Not verified</dd></div><div><dt>Price</dt><dd>{test.labData?.prices.some(item => item.price.available) ? "See verified source below" : "Pricing and availability not available"}</dd></div></dl>{test.labData?.prices.length ? <div className="form-hint">{test.labData.prices.map(item => <p key={item.labId}>{item.labName} · {item.city}: {item.price.available ? `₹${item.price.priceInr} INR · source provided` : "Unverified price and availability"}</p>)}</div> : <p className="form-hint">No approved lab record is available. Missing tables and provider errors are handled as unavailable.</p>}</div><div className="detail-side-card"><h2>Not available to book</h2><p>No lab partners, verified prices, appointments or booking integrations are connected.</p><Link className="button button--outline" href="/booking">Request follow-up <ArrowRight size={14} /></Link></div></aside>
    </div>
    <div style={{ marginTop: 40 }}><FAQList title="About this preview entry" items={[{ question: "Can I use this information to choose a test?", answer: "No. This listing is for catalogue information only." }, { question: "Can I see prices or appointment times?", answer: "No. No pricing feed or verified availability is connected to AVIRA." }]} /></div><p className="form-hint">This information is educational and is not a substitute for professional medical advice, diagnosis or treatment.</p>
  </div>;
}
