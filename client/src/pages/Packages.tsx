import { useEffect, useMemo, useState } from "react";
import { ArrowRight, HeartPulse, Search } from "lucide-react";
import { useLocation } from "wouter";
import { sampleLabel, type PackageCategory } from "@/data/catalog";
import { PackageCard, type DatabasePackage } from "@/components/CatalogueCards";
import { PageMeta, SampleNotice, SectionHeading } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";

const packageCategories: PackageCategory[] = ["Women's wellness", "Preventive", "Hormonal", "PCOS-related", "Thyroid", "Fertility", "Pregnancy", "Menopause", "Nutrition"];
const lifeStages = ["Teens", "20s-30s", "Pregnancy and planning", "40s+", "Menopause"] as const;
const topicCategory: Record<string, PackageCategory> = { "Everyday wellbeing": "Women's wellness", "Hormonal health": "Hormonal", "Planning a family": "Fertility", Pregnancy: "Pregnancy", "Midlife & menopause": "Menopause", "Thyroid awareness": "Thyroid", Nutrition: "Nutrition", "Preventive care": "Preventive" };
export default function Packages() {
  const [location, setLocation] = useLocation();
  const [category, setCategory] = useState<PackageCategory | "">("");
  const [lifeStage, setLifeStage] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => { const params = new URLSearchParams(window.location.search); const topic = params.get("topic") ?? ""; const requested = params.get("category") ?? ""; setCategory(topicCategory[topic] ?? (packageCategories.includes(requested as PackageCategory) ? requested as PackageCategory : "")); setLifeStage(params.get("lifeStage") ?? ""); }, [location]);
  const catalogue = trpc.avira.catalogue.packages.useQuery(lifeStage ? { lifeStage } : undefined, { retry: 1 });
  const items = (catalogue.data ?? []) as DatabasePackage[];
  const visible = useMemo(() => items.filter(item => (!category || item.category === category) && (!lifeStage || item.lifeStage?.split(",").map(value => value.trim()).includes(lifeStage)) && (!search || `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(search.toLowerCase()))), [items, category, lifeStage, search]);
  function clear() { setCategory(""); setLifeStage(""); setSearch(""); setLocation("/health-packages"); }
  return <div className="page-wrap container">
    <PageMeta title="Health packages" description="Explore AVIRA's database-backed sample health package concepts. No prices or savings are verified." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><HeartPulse size={15} /> Packages for discovery</span><h1>Explore health, one considered step at a time.</h1><p>Browse database-managed package concepts across wellness and life stages. Sample selections have no confirmed clinical protocol, pricing or availability.</p></div>
    <SampleNotice />
    <section className="home-block" style={{ paddingBlock: 28 }}><SectionHeading eyebrow="Browse by focus" title="Women's health packages" text="Choose a category to narrow the sample concepts. No savings or bundle claims are shown." />
      <div className="topic-strip" style={{ marginBottom: 18 }}><span className="sr-only" id="life-stage-label">Life-stage filters</span>{lifeStages.filter(stage => items.some(item => item.lifeStage?.split(",").map(value => value.trim()).includes(stage))).map(item => <button className="topic-chip" type="button" aria-pressed={lifeStage === item} onClick={() => setLifeStage(current => current === item ? "" : item)} key={item}>{item}</button>)}</div>
      <div className="topic-strip" style={{ marginBottom: 18 }}>{packageCategories.map(item => <button className="topic-chip" type="button" aria-pressed={category === item} onClick={() => setCategory(current => current === item ? "" : item)} key={item}>{item}</button>)}</div>
      <label className="field" style={{ maxWidth: 550, marginBottom: 18, fontWeight: 400 }}><span>Search package concepts</span><span className="search-form"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Try PCOS, preventive or nutrition" /><button className="search-submit" type="button" aria-label="Clear package search" onClick={() => setSearch("")}>×</button></span></label>
      <div className="catalogue-toolbar"><p><strong>{catalogue.isLoading ? "…" : visible.length}</strong> sample concepts · {sampleLabel}</p>{(category || lifeStage || search) && <button type="button" className="text-link" onClick={clear}>Clear filters <ArrowRight size={13} /></button>}</div>
      {lifeStage && <p className="form-hint" role="note">General information only, not medical advice.</p>}
      {catalogue.isLoading ? <div className="empty-state"><p>Loading package concepts…</p></div> : catalogue.error ? <div className="empty-state" role="alert"><h2>Packages temporarily unavailable</h2><p>The AVIRA server could not load these concepts.</p><button className="button button--outline" onClick={() => void catalogue.refetch()}>Retry</button></div> : visible.length ? <div className="package-grid">{visible.map(item => <PackageCard item={item} key={item.slug} />)}</div> : <div className="empty-state"><Search size={23} /><h2>No matching concepts</h2><p>Try another search or clear the selected category.</p><button className="button button--outline" onClick={clear} type="button">Clear filters</button></div>}
    </section>
    <div className="notice-panel"><HeartPulse size={20} /><div><h2>Packages need clinical design before launch.</h2><p>Test combinations, indications and content must be reviewed by qualified clinicians. No package shown here is a care recommendation.</p></div></div>
  </div>;
}
