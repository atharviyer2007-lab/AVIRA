import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, ChevronDown, CircleHelp, HeartPulse, Menu, Search, ShieldCheck, X } from "lucide-react";
import { insightTopics, sampleLabel } from "@/data/catalog";
import { trpc } from "@/lib/trpc";

const mainNav = [
  { href: "/diagnostics", label: "Diagnostics" },
  { href: "/health-packages", label: "Health packages" },
  { href: "/labs", label: "Find a lab" },
  { href: "/health-insights", label: "Health insights" },
];

const footerGroups = [
  { label: "Explore", items: [{ href: "/diagnostics", label: "Diagnostics" }, { href: "/health-packages", label: "Health packages" }, { href: "/labs", label: "Find a lab" }, { href: "/health-insights", label: "Health insights" }] },
  { label: "AVIRA", items: [{ href: "/about", label: "About us" }, { href: "/partner", label: "Partner with us" }, { href: "/contact", label: "Contact" }] },
  { label: "Information", items: [{ href: "/privacy", label: "Privacy" }, { href: "/terms", label: "Terms" }, { href: "/refund-cancellation", label: "Refunds & cancellations" }, { href: "/medical-disclaimer", label: "Medical disclaimer" }] },
];

type RobotsDirective = "index,follow" | "noindex,follow" | "noindex,nofollow";
function updateMeta(attribute: "name" | "property", key: string, value: string) {
  let element = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = value;
}

export function PageMeta({ title, description, robots = "index,follow" }: { title: string; description: string; robots?: RobotsDirective }) {
  useEffect(() => {
    document.title = `${title} | AVIRA`;
    updateMeta("name", "description", description);
    updateMeta("property", "og:title", `${title} | AVIRA`);
    updateMeta("property", "og:description", description);
    updateMeta("name", "robots", robots);
  }, [title, description, robots]);
  return null;
}

export function SiteSearch({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const normalizedQuery = query.trim();
  const testsQuery = trpc.avira.catalogue.tests.useQuery({ search: normalizedQuery || undefined }, { enabled: normalizedQuery.length >= 2, retry: false });
  const packagesQuery = trpc.avira.catalogue.packages.useQuery({ search: normalizedQuery || undefined }, { enabled: normalizedQuery.length >= 2, retry: false });
  const matches = normalizedQuery.length >= 2 ? [
    ...(testsQuery.data ?? []).map(item => ({ title: item.name, type: "Diagnostic sample", href: `/lab-tests/${item.slug}` })),
    ...(packagesQuery.data ?? []).map(item => ({ title: item.name, type: "Package sample", href: `/health-packages/${item.slug}` })),
    ...insightTopics.filter(item => `${item.name} ${item.short}`.toLowerCase().includes(normalizedQuery.toLowerCase())).map(item => ({ title: item.name, type: "Health insight", href: `/health-insights/${item.slug}` })),
  ].slice(0, 5) : [];

  function navigateToResults(value: string) {
    if (!value) return;
    setLocation(`/search#q=${encodeURIComponent(value)}`);
    window.dispatchEvent(new Event("avira:search"));
    setOpen(false);
    onNavigate?.();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateToResults(query.trim());
  }

  return (
    <div className={`site-search ${compact ? "site-search--compact" : ""}`} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      <form className="search-form" role="search" onSubmit={submit}>
        <Search size={18} aria-hidden="true" />
        <label className="sr-only" htmlFor={compact ? "site-search-compact" : "site-search-main"}>Search tests, packages and health topics</label>
        <input
          id={compact ? "site-search-compact" : "site-search-main"}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={compact ? "Search tests & topics" : "Try “thyroid”, “vitamin D” or “menstrual health”"}
          autoComplete="off"
        />
        <button type="submit" className="search-submit" aria-label="Search catalogue"><ArrowRight size={17} /></button>
      </form>
      {open && matches.length > 0 && (
        <div id="site-search-suggestions" className="search-suggestions" role="group" aria-label="Suggested catalogue results">
          {matches.map((item) => (
            <Link key={`${item.type}-${item.href}`} href={item.href} className="suggestion" onClick={() => { setOpen(false); onNavigate?.(); }}>
              <span><strong>{item.title}</strong><small>{item.type === "Health insight" ? "EDUCATIONAL TOPIC PREVIEW" : `${sampleLabel} · NOT AVAILABLE TO BOOK`}</small></span><ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
          <button type="button" className="suggestion-all" onMouseDown={(event) => event.preventDefault()} onClick={() => navigateToResults(query.trim())}>See all results</button>
        </div>
      )}
      {open && normalizedQuery.length >= 2 && (testsQuery.isFetching || packagesQuery.isFetching) && <span className="sr-only" role="status">Searching AVIRA sample listings</span>}
    </div>
  );
}

export function SampleNotice({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`sample-notice ${compact ? "sample-notice--compact" : ""}`} role="note">
      <span className="sample-notice__icon"><ShieldCheck size={compact ? 15 : 17} aria-hidden="true" /></span>
      <div><strong>DEMO PREVIEW</strong><span>{compact ? "No live labs, prices or bookings are connected." : "Sample listings only. No live lab availability, prices, payments or bookings are connected."}</span></div>
    </div>
  );
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [, setLocation] = useLocation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="announcement"><span>A healthier future starts with awareness.</span><Link href="/about">Discover the AVIRA approach <ArrowRight size={13} aria-hidden="true" /></Link></div>
      <header className="site-header">
        <div className="header-main container">
          <Link href="/" className="brand" aria-label="AVIRA home" onClick={() => setMenuOpen(false)}><span className="brand-name">AVIRA</span><span className="brand-caption">WOMEN'S HEALTH, CONSIDERED</span></Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {mainNav.map((item) => <Link href={item.href} key={item.href}>{item.label}</Link>)}
          </nav>
          <div className="header-actions">
            <button type="button" className="icon-link account-link" onClick={() => setLocation("/account")} aria-label="Open AVIRA account"><HeartPulse size={18} /><span>Account</span></button>
            <button ref={menuButtonRef} type="button" className="mobile-menu-button" onClick={() => setMenuOpen((value) => !value)} aria-expanded={menuOpen} aria-controls="site-mobile-nav" aria-label={menuOpen ? "Close navigation" : "Open navigation"}>{menuOpen ? <X /> : <Menu />}</button>
          </div>
        </div>
        <div className="header-search-row container"><span className="header-search-label"><Search size={14} /> Find care, your way</span><SiteSearch compact /></div>
        <nav id="site-mobile-nav" className="mobile-nav" aria-label="Mobile navigation" hidden={!menuOpen} onKeyDown={event => { if (event.key === "Escape") { setMenuOpen(false); menuButtonRef.current?.focus(); } }}>{mainNav.map((item) => <Link href={item.href} key={item.href} onClick={() => setMenuOpen(false)}>{item.label}<ArrowRight size={16} /></Link>)}<Link href="/booking" onClick={() => setMenuOpen(false)}>Request follow-up<ArrowRight size={16} /></Link><Link href="/account" onClick={() => setMenuOpen(false)}>Account<ArrowRight size={16} /></Link></nav>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-main container">
        <div className="footer-brand-block">
          <Link href="/" className="brand brand--footer"><span className="brand-name">AVIRA</span><span className="brand-caption">WOMEN'S HEALTH, CONSIDERED</span></Link>
          <p>A healthier future starts with awareness.</p>
          <p className="footer-note">This preview is not a booking service. Clinical content and legal pages require qualified review before launch.</p>
        </div>
        {footerGroups.map((group) => <div className="footer-group" key={group.label}><h2>{group.label}</h2>{group.items.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}</div>)}
        <div className="footer-group"><h2>Next steps</h2><Link href="/booking">Request follow-up</Link><Link href="/admin">Admin (restricted)</Link><Link href="/medical-disclaimer">Medical disclaimer</Link></div>
      </div>
      <div className="footer-bottom container"><span>© {new Date().getFullYear()} AVIRA · Preview experience</span><span>Not for diagnosis, treatment or emergency care.</span></div>
    </footer>
  );
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  return <><a href="#main-content" className="skip-link">Skip to content</a><SiteHeader /><main id="main-content">{children}</main><SiteFooter /></>;
}

export function SectionHeading({ eyebrow, title, text, action }: { eyebrow?: string; title: string; text?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{text && <p>{text}</p>}</div>{action && <div className="section-heading__action">{action}</div>}</div>;
}

export function FAQList({ items, title = "A few things you may be wondering" }: { items: { question: string; answer: React.ReactNode }[]; title?: string }) {
  return <section className="faq-block"><div className="faq-intro"><span className="eyebrow"><CircleHelp size={15} /> A little clarity</span><h2>{title}</h2></div><div className="faq-list">{items.map((item, index) => <details className="faq-item" key={item.question}><summary><span>{item.question}</span><ChevronDown size={18} aria-hidden="true" /></summary><div className="faq-answer">{item.answer}</div></details>)}</div></section>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="text-link" href={href}>{children}<ArrowRight size={16} aria-hidden="true" /></Link>;
}
