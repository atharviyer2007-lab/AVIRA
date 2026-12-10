import { ArrowRight, FlaskConical, HeartPulse } from "lucide-react";
import { Link } from "wouter";
import type { HealthPackage, TestListing } from "@/data/catalog";
import { sampleLabel } from "@/data/catalog";

export type DatabaseTest = Omit<TestListing, "category"> & { category: string; lifeStage?: string | null; labData?: { prices: Array<{ price: { available: boolean } }>; slots: unknown[] } };
export type DatabasePackage = Omit<HealthPackage, "category"> & { category: string; lifeStage?: string | null };

export function TestCard({ test }: { test: DatabaseTest }) {
  return <article className="catalogue-card">
    <span className="catalogue-icon"><FlaskConical size={18} aria-hidden="true" /></span>
    <div><span className="sample-tag">{sampleLabel}</span><h3>{test.name}</h3><p>{test.description}</p><div className="card-meta"><span>{test.category}</span><span>{test.labData?.prices.some(item => item.price.available) ? "Verified price available" : "Pricing and availability not available"}</span></div></div>
    <Link className="button button--outline button--small card-action" href={`/lab-tests/${test.slug}`}>View details <ArrowRight size={13} aria-hidden="true" /></Link>
  </article>;
}

export function PackageCard({ item }: { item: DatabasePackage }) {
  return <article className="package-card">
    <span className="service-icon"><HeartPulse size={20} aria-hidden="true" /></span><span className="sample-tag">{sampleLabel}</span>
    <h3>{item.name}</h3><p>{item.description}</p>
    <div className="card-meta"><span>{item.category}</span><span>{item.testSlugs.length} sample test {item.testSlugs.length === 1 ? "concept" : "concepts"}</span></div>
    <Link className="text-link" href={`/health-packages/${item.slug}`}>Explore concept <ArrowRight size={14} aria-hidden="true" /></Link>
  </article>;
}
