import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, FlaskConical, HeartPulse, Search } from "lucide-react";
import { Link } from "wouter";
import { insightTopics, sampleLabel } from "@/data/catalog";
import { PageMeta, SampleNotice } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";

function iconFor(type: string) { return type === "Database sample test" ? FlaskConical : type === "Database sample package" ? HeartPulse : BookOpen; }
function readSearchQuery() { return new URLSearchParams(window.location.hash.slice(1)).get("q") ?? ""; }
export default function SearchResults() {
  const [query, setQuery] = useState(readSearchQuery);
  useEffect(() => {
    const syncQuery = () => setQuery(readSearchQuery());
    window.addEventListener("popstate", syncQuery);
    window.addEventListener("hashchange", syncQuery);
    window.addEventListener("avira:search", syncQuery);
    return () => {
      window.removeEventListener("popstate", syncQuery);
      window.removeEventListener("hashchange", syncQuery);
      window.removeEventListener("avira:search", syncQuery);
    };
  }, []);
  function updateQuery(value: string) {
    setQuery(value);
    const hash = value.trim() ? `#q=${encodeURIComponent(value.trim())}` : "";
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${hash}`);
  }
  const tests = trpc.avira.catalogue.tests.useQuery({ search: query.trim() || undefined }, { retry: 1 });
  const packages = trpc.avira.catalogue.packages.useQuery({ search: query.trim() || undefined }, { retry: 1 });
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const dbResults = [
      ...(tests.data ?? []).map(item => ({ title: item.name, type: "Database sample test", href: `/lab-tests/${item.slug}`, keywords: [item.category, ...item.keywords] })),
      ...(packages.data ?? []).map(item => ({ title: item.name, type: "Database sample package", href: `/health-packages/${item.slug}`, keywords: [item.category] })),
    ];
    const topics = insightTopics.filter(item => `${item.name} ${item.short}`.toLowerCase().includes(needle)).map(item => ({ title: item.name, type: "Health insight", href: `/health-insights/${item.slug}`, keywords: [item.name] }));
    return [...dbResults, ...topics];
  }, [query, tests.data, packages.data]);
  const loading = tests.isLoading || packages.isLoading;
  return <div className="page-wrap container">
    <PageMeta title="Search results" description="Search AVIRA's database-backed sample tests, package concepts and educational topic previews." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><Search size={15} /> Site-wide search</span><h1>Explore across AVIRA.</h1><p>Search backend-managed diagnostic listings, package concepts and educational topic previews. This is not a live-service directory.</p></div>
    <SampleNotice />
    <section className="home-block" style={{ paddingBlock: 27 }}>
      <label className="field" style={{ maxWidth: 640, marginBottom: 18, fontWeight: 400 }}><span>Search tests, packages and health topics</span><span className="search-form"><Search size={16} /><input value={query} onChange={event => updateQuery(event.target.value)} placeholder="Enter a topic, test or package" /><button className="search-submit" type="button" aria-label="Clear search" onClick={() => updateQuery("")}>×</button></span></label>
      {query.trim() ? loading ? <div className="empty-state"><p>Searching the AVIRA database…</p></div> : tests.error || packages.error ? <div className="empty-state" role="alert"><h2>Search temporarily unavailable</h2><p>AVIRA's server could not complete the catalogue search.</p></div> : <><div className="catalogue-toolbar"><p><strong>{results.length}</strong> result{results.length === 1 ? "" : "s"} for <strong>“{query.trim()}”</strong></p><span className="sample-tag">{sampleLabel}</span></div>{results.length ? <div className="result-list">{results.map(item => { const Icon = iconFor(item.type); return <article className="catalogue-card" key={`${item.type}-${item.href}`}><span className="catalogue-icon"><Icon size={18} /></span><div><span className="sample-tag">{item.type === "Health insight" ? "EDUCATIONAL TOPIC PREVIEW" : sampleLabel}</span><h3>{item.title}</h3><p>{item.type === "Health insight" ? "Educational topic preview · clinical review needed" : "Database-managed sample listing · not available to book"}</p></div><Link className="button button--outline button--small card-action" href={item.href}>View result <ArrowRight size={13} /></Link></article>; })}</div> : <div className="empty-state"><Search size={23} /><h2>No matching catalogue entries</h2><p>Try another topic or browse the full sample catalogues. Searches do not query a provider network.</p><div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 9 }}><Link className="button button--outline" href="/diagnostics">Browse tests</Link><Link className="button button--outline" href="/health-packages">Browse packages</Link><Link className="button button--outline" href="/health-insights">Browse topics</Link></div></div>}</> : <div className="empty-state"><Search size={23} /><h2>Search the AVIRA preview</h2><p>Enter a word such as “thyroid”, “PCOS” or “pregnancy” to search backend listings and health topics.</p></div>}
    </section>
  </div>;
}
