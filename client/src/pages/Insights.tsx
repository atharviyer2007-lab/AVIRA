import { BookOpen, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { insightTopics } from "@/data/catalog";
import { PageMeta, SampleNotice } from "@/components/SiteShell";

export default function Insights() {
  return <div className="page-wrap container">
    <PageMeta title="Health insights" description="Educational topic previews across women's health. Clinical review is required before publication." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><BookOpen size={15} /> Read with awareness</span><h1>Health insights for every chapter.</h1><p>A starting point for a future library of accessible women's health education. These topic previews are not clinical advice.</p></div>
    <SampleNotice />
    <div className="notice-panel" style={{ marginTop: 14 }}><Sparkles size={18} /><div><h2>Educational content only · clinical review required</h2><p>All health-related copy and any future advice need qualified clinical review before publication. No diagnosis, prescription or personal recommendation is offered.</p></div></div>
    <section className="home-block" style={{ paddingBottom: 35 }}><div className="topic-grid">{insightTopics.map((topic) => <Link className="topic-card" href={`/health-insights/${topic.slug}`} key={topic.slug}><BookOpen size={18} /><h3>{topic.name}</h3><p>{topic.short}</p><span className="text-link">Read topic preview <span aria-hidden="true">→</span></span></Link>)}</div></section>
    <div className="article-body"><h2>How to use this preview</h2><p>Each page is a topic placeholder, not an article or care pathway. For questions about your own health, speak with a qualified healthcare professional who can understand your situation.</p><p>AVIRA does not interpret diagnostic results or advise on tests in this preview.</p></div>
  </div>;
}
