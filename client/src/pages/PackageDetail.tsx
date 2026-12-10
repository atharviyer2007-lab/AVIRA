import { ArrowLeft, ArrowRight, HeartPulse } from "lucide-react";
import { Link } from "wouter";
import { sampleLabel } from "@/data/catalog";
import { FAQList, PageMeta, SampleNotice } from "@/components/SiteShell";
import NotFound from "@/pages/NotFound";
import { trpc } from "@/lib/trpc";

export default function PackageDetail({ params }: { params: { slug: string } }) {
  const query = trpc.avira.catalogue.packageBySlug.useQuery({ slug: params.slug }, { retry: 1 });
  const item = query.data;
  if (query.isLoading) return <div className="page-wrap container"><p>Loading package concept…</p></div>;
  if (query.error) return <div className="page-wrap container"><div className="empty-state" role="alert"><h1>Package unavailable</h1><p>The AVIRA server could not load this concept.</p><button className="button button--outline" onClick={() => void query.refetch()}>Retry</button></div></div>;
  if (!item) return <NotFound />;
  return <div className="page-wrap container">
    <PageMeta title={`${item.name} · sample package`} description="AVIRA database sample health package concept. No clinical protocol, price or availability is verified." robots="noindex,nofollow" />
    <p><Link className="text-link" href="/health-packages"><ArrowLeft size={14} /> Back to health packages</Link></p>
    <div className="page-intro"><span className="eyebrow"><HeartPulse size={15} /> {item.category} · Sample package</span><span className="sample-tag">{sampleLabel}</span><h1>{item.name}</h1><p>{item.description}</p></div>
    <SampleNotice />
    <div className="detail-grid" style={{ marginTop: 24 }}><article className="detail-main"><h2>Sample catalogue breakdown</h2><p>These are demonstration links only, not a clinically designed combination or recommendation.</p><div className="result-list">{item.tests.map(test => <article className="catalogue-card" key={test.slug}><span className="catalogue-icon"><HeartPulse size={18} /></span><div><span className="sample-tag">{sampleLabel}</span><h3>{test.name}</h3><p>Clinical overview, sample requirements and preparation await qualified review.</p></div><Link className="button button--outline button--small card-action" href={`/lab-tests/${test.slug}`}>View sample <ArrowRight size={13} /></Link></article>)}</div><h2>Review before publication</h2><p>Final package contents and any health-related explanation need qualified clinical review before publication.</p></article>
      <aside className="detail-sidebar"><div className="detail-side-card"><h2>Availability & pricing</h2><p>No provider, clinical protocol, price, savings or availability has been verified.</p><dl className="detail-facts"><div><dt>Package price</dt><dd>Not verified</dd></div><div><dt>Bundle savings</dt><dd>Not verified</dd></div><div><dt>Lab availability</dt><dd>Not connected</dd></div></dl></div><div className="detail-side-card"><h2>Follow-up request only</h2><p>A request does not create a booking or confirm an appointment.</p><Link className="button button--outline" href="/booking">Request follow-up <ArrowRight size={13} /></Link></div></aside></div>
    <p className="form-hint">This information is educational and is not a substitute for professional medical advice, diagnosis or treatment.</p><div style={{ marginTop: 40 }}><FAQList title="About this package concept" items={[{ question: "Is this package clinically reviewed?", answer: "No. It is a demonstration concept only and needs qualified clinical review." }, { question: "Does it include verified tests or pricing?", answer: "No. Both the combination and price are unverified. No service may be booked through this preview." }]} /></div>
  </div>;
}
