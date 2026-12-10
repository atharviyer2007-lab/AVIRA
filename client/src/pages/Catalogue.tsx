import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, SlidersHorizontal, Search, TestTube2 } from "lucide-react";
import { categories, sampleLabel } from "@/data/catalog";
import { TestCard, type DatabaseTest } from "@/components/CatalogueCards";
import { PageMeta, SampleNotice, SectionHeading } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";

const lifeStages = ["Teens", "20s-30s", "Pregnancy and planning", "40s+", "Menopause"] as const;

export default function Catalogue() {
  const [location, setLocation] = useLocation();
  const params = new URLSearchParams(window.location.search);
  const [query, setQuery] = useState(params.get("search") ?? "");
  const [selected, setSelected] = useState<string[]>(params.get("category") ? [params.get("category")!] : []);
  const [lifeStage, setLifeStage] = useState(params.get("lifeStage") ?? "");
  const [sort, setSort] = useState("relevance");
  useEffect(() => {
    const next = new URLSearchParams(window.location.search);
    setQuery(next.get("search") ?? "");
    const category = next.get("category") ?? "";
    setSelected(category ? [category] : []);
    setLifeStage(next.get("lifeStage") ?? "");
  }, [location]);
  const catalogue = trpc.avira.catalogue.tests.useQuery(lifeStage ? { lifeStage } : undefined, { retry: 1 });
  const items = (catalogue.data ?? []) as DatabaseTest[];
  const visibleCategories = [...new Set([...categories, ...items.map(item => item.category)])];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = items.filter(item => {
      const matchesQuery = !needle || `${item.name} ${item.category} ${item.description} ${item.keywords.join(" ")}`.toLowerCase().includes(needle);
      const matchesCategory = selected.length === 0 || selected.includes(item.category);
      const matchesLifeStage = !lifeStage || item.lifeStage?.split(",").map(value => value.trim()).includes(lifeStage);
      return matchesQuery && matchesCategory && matchesLifeStage;
    });
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  }, [items, query, selected, sort, lifeStage]);
  function toggleCategory(category: string) { setSelected(current => current.includes(category) ? current.filter(value => value !== category) : [...current, category]); }
  function clearFilters() { setQuery(""); setSelected([]); setLifeStage(""); setSort("relevance"); setLocation("/diagnostics"); }

  return <div className="page-wrap container">
    <PageMeta title="Diagnostics catalogue" description="Search and filter AVIRA's preview diagnostic catalogue. Listings remain non-bookable until clinical and provider verification is complete." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><TestTube2 size={15} /> Diagnostics discovery</span><h1>Find a test by what matters to you.</h1><p>Explore the AVIRA preview catalogue. Listings become bookable only after clinical review and a verified provider connection.</p></div>
    <SampleNotice />
    <section className="home-block" style={{ paddingBlock: 27 }}>
      <SectionHeading eyebrow="Search & refine" title="Browse preview tests" text="Use search and categories to explore the interface. Prices, protocols, laboratory details and appointment availability are not yet connected." />
      <div className="category-layout">
        <aside className="filter-panel" aria-label="Catalogue filters"><h2><SlidersHorizontal size={15} /> Refine results</h2><div className="filter-group"><h3>Life stage</h3>{lifeStages.filter(stage => items.some(item => item.lifeStage?.split(",").map(value => value.trim()).includes(stage))).map(stage => <label className="filter-check" key={stage}><input type="radio" name="catalogue-life-stage" checked={lifeStage === stage} onChange={() => setLifeStage(current => current === stage ? "" : stage)} />{stage}</label>)}</div><div className="filter-group"><h3>Categories</h3>{visibleCategories.map(category => <label className="filter-check" key={category}><input type="checkbox" checked={selected.includes(category)} onChange={() => toggleCategory(category)} />{category}</label>)}</div><button className="button button--outline button--small" type="button" onClick={clearFilters}>Clear filters</button></aside>
        <div>
          <div className="catalogue-toolbar"><p><strong>{catalogue.isLoading ? "…" : filtered.length}</strong> preview {filtered.length === 1 ? "entry" : "entries"} · {sampleLabel}</p><label className="sort-control">Sort by <select value={sort} onChange={event => setSort(event.target.value)}><option value="relevance">Relevance</option><option value="name">Name A–Z</option></select></label></div>
          <label className="field" style={{ marginBottom: 14, fontWeight: 400 }}><span className="sr-only">Search tests</span><span className="search-form"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tests, categories or topics" /><button className="search-submit" type="button" aria-label="Clear search" onClick={() => setQuery("")}>×</button></span></label>
          {lifeStage && <p className="form-hint" role="note">General information only, not medical advice.</p>}
          {catalogue.isLoading ? <div className="empty-state"><p>Loading the catalogue…</p></div> : catalogue.error ? <div className="empty-state" role="alert"><h2>Catalogue temporarily unavailable</h2><p>The AVIRA server could not load these entries. Please try again.</p><button className="button button--outline" onClick={() => void catalogue.refetch()}>Retry</button></div> : filtered.length > 0 ? <div className="result-list">{filtered.map(test => <TestCard key={test.slug} test={test} />)}</div> : <div className="empty-state"><Search size={23} /><h2>No preview entries found</h2><p>Try another term or clear the filters. Bookable services appear only after verification.</p><button className="button button--outline" type="button" onClick={clearFilters}>Clear all filters</button></div>}
        </div>
      </div>
    </section>
    <div className="notice-panel"><SlidersHorizontal size={19} /><div><h2>Clinical content is pending review.</h2><p>Descriptions of measurements, clinical relevance, sample requirements and preparation will be published only after qualified review.</p><Link className="text-link" href="/medical-disclaimer">Read the medical disclaimer <ArrowRight size={13} /></Link></div></div>
  </div>;
}
