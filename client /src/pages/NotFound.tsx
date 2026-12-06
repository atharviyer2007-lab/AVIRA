import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { useLocation } from "wouter";
import { PageMeta } from "@/components/SiteShell";

export default function NotFound() {
  const [, setLocation] = useLocation();
  return <div className="page-wrap container"><PageMeta title="Page not found" description="This AVIRA page could not be found." robots="noindex,nofollow" /><section className="empty-state" style={{ marginTop: 35 }}><Search size={24} /><span className="eyebrow">404 · Page not found</span><h1 style={{ fontSize: "clamp(2.2rem,5vw,3.4rem)" }}>We couldn't find that page.</h1><p>The link may have changed, or this sample item is not part of the AVIRA preview.</p><div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}><button type="button" className="button button--outline" onClick={() => window.history.length > 1 ? window.history.back() : setLocation("/")}><ArrowLeft size={14} /> Go back</button><button type="button" className="button" onClick={() => setLocation("/")}>Return home <ArrowRight size={14} /></button></div></section></div>;
}
