import { ArrowLeft, ArrowRight, BookOpen, ShieldAlert } from "lucide-react";
import { Link } from "wouter";
import { insightTopics } from "@/data/catalog";
import { PageMeta, SampleNotice } from "@/components/SiteShell";
import NotFound from "@/pages/NotFound";

export default function InsightDetail({ params }: { params: { slug: string } }) {
  const topic = insightTopics.find((item) => item.slug === params.slug);
  if (!topic) return <NotFound />;
  return <div className="page-wrap container">
    <PageMeta title={`${topic.name} · health insight`} description="Educational topic placeholder. Clinical review is required before health guidance is published." robots="noindex,nofollow" />
    <p><Link className="text-link" href="/health-insights"><ArrowLeft size={14} /> Back to health insights</Link></p>
    <div className="page-intro"><span className="eyebrow"><BookOpen size={15} /> Health insight · Topic preview</span><h1>{topic.name}</h1><p>{topic.short}</p></div>
    <SampleNotice />
    <div className="detail-grid" style={{ marginTop: 22 }}><article className="article-body"><h2>Topic overview</h2><p>This page is an educational placeholder for the AVIRA health-insights experience. Clinically reviewed educational content has not yet been prepared for this topic.</p><h2>What this page does not do</h2><p>It does not provide diagnosis, recommend testing or treatment, explain individual results or replace care from a qualified healthcare professional.</p><h2>Before publication</h2><p>A qualified clinical reviewer must assess future health information for accuracy and suitability. Editorial review is not yet complete.</p><p>For questions about your own health, seek guidance from a qualified healthcare professional who understands your circumstances.</p></article><aside className="detail-sidebar"><div className="notice-panel"><ShieldAlert size={19} /><div><h2>Clinical review needed</h2><p>Educational topic preview only. No personal medical advice.</p></div></div><Link className="text-link" href="/medical-disclaimer">Read the medical disclaimer <ArrowRight size={14} /></Link></aside></div>
  </div>;
}
