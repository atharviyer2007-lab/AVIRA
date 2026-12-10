import { ArrowDownRight, ArrowRight, BookOpen, CalendarDays, ChevronRight, CircleCheck, FlaskConical, Heart, HeartPulse, MapPin, Microscope, ShieldCheck, Sparkles, Stethoscope, TestTube2 } from "lucide-react";
import { Link } from "wouter";
import { insightTopics, sampleLabel } from "@/data/catalog";
import { FAQList, PageMeta, SampleNotice, SectionHeading, SiteSearch, TextLink } from "@/components/SiteShell";
import { runtimeImage } from "@/lib/media";
import { trpc } from "@/lib/trpc";

const services = [
  { title: "Explore tests", desc: "Browse preview catalogue entries by topic.", icon: TestTube2, href: "/diagnostics" },
  { title: "Health packages", desc: "Browse awareness-first package concepts.", icon: HeartPulse, href: "/health-packages" },
  { title: "Find a lab", desc: "Check the honest availability state.", icon: MapPin, href: "/labs" },
  { title: "Booking preview", desc: "See how a future flow could work.", icon: CalendarDays, href: "/booking" },
];

const faqs = [
  { question: "Can I book a test through AVIRA right now?", answer: "Not yet. This is a preview only. No laboratory integrations, prices, appointments or payment processing are connected, so no booking can be completed." },
  { question: "Are these tests and packages available?", answer: <>Not yet. Catalogue entries are labelled <strong>{sampleLabel}</strong> and remain unavailable until clinical and provider verification is complete.</> },
  { question: "Does AVIRA provide medical advice?", answer: "No. This preview does not diagnose, interpret results or recommend treatment. Health information needs review by qualified clinicians before publication." },
  { question: "Can I create an account or view reports?", answer: "You can sign in with an email code, password, or Google when available to see your own follow-up requests. Private medical reports are not connected; please do not upload or share health records." },
];

export default function Home() {
  const testsQuery = trpc.avira.catalogue.tests.useQuery(undefined, { retry: 1 });
  const packagesQuery = trpc.avira.catalogue.packages.useQuery(undefined, { retry: 1 });
  const tests = testsQuery.data ?? [];
  const packages = packagesQuery.data ?? [];
  return <>
    <PageMeta title="Women's health & diagnostics" description="Thoughtful healthcare discovery and diagnostics designed around every stage of a woman's life. AVIRA marketplace preview." />
    <section className="hero">
      <div className="hero-inner container">
        <div className="hero-copy">
          <span className="eyebrow"><Sparkles size={14} /> Care, made more considered</span>
          <h1>Your Health.<br />Your Journey.<br /><em>Our Care.</em></h1>
          <p>Thoughtful healthcare and reliable diagnostics designed around every stage of a woman's life.</p>
          <div className="hero-search"><SiteSearch /><div className="hero-search-caption"><ShieldCheck size={13} /> Search the preview catalogue. No live services are connected.</div></div>
          <div className="hero-actions"><Link className="button" href="/diagnostics">Explore diagnostics <ArrowRight size={15} /></Link><Link className="button button--outline" href="/health-packages">Explore health packages</Link></div>
        </div>
        <div className="hero-photo-wrap">
          <img className="hero-photo" src={runtimeImage("/images/mother-daughter-wellbeing.webp")} alt="A mother and daughter sharing a close moment, representing care across life stages" fetchPriority="high" />
          <div className="hero-photo-note">A healthier future starts with awareness.</div>
          <div className="hero-sample" aria-hidden="true"><Heart size={25} strokeWidth={1.4} /></div>
        </div>
      </div>
    </section>

    <div className="container" style={{ paddingTop: 22 }}><SampleNotice compact />{(testsQuery.error || packagesQuery.error) && <p className="form-error" role="alert">Some catalogue content could not be loaded from AVIRA's backend.</p>}</div>

    <section className="home-block container">
      <SectionHeading eyebrow="A thoughtful starting point" title="How can we support your next step?" text="Explore the parts of a women's health journey that matter to you. Availability is not yet connected in this preview." />
      <div className="quick-services">{services.map(({ title, desc, icon: Icon, href }) => <Link className="quick-service" href={href} key={title}><span className="service-icon"><Icon size={20} /></span><span><strong>{title}</strong><small>{desc}</small></span></Link>)}</div>
    </section>

    <section className="home-block home-block--white">
      <div className="container">
        <SectionHeading eyebrow="Browse by area" title="Explore diagnostics" text="Preview entries help you find your way around. Details and availability require clinical review and verified lab connections." action={<TextLink href="/diagnostics">View all preview entries</TextLink>} />
        <div className="topic-strip">{[...new Set(tests.map((test) => test.category))].map((category) => <Link className="topic-chip" href={`/diagnostics?category=${encodeURIComponent(category)}`} key={category}>{category}</Link>)}</div>
        <div className="result-list" style={{ marginTop: 22 }}>
          {tests.slice(0, 3).map((test) => <article className="catalogue-card" key={test.slug}><span className="catalogue-icon"><FlaskConical size={19} /></span><div><span className="sample-tag">{sampleLabel}</span><h3>{test.name}</h3><p>{test.description}</p><div className="card-meta"><span>{test.category}</span><span>Clinical review needed</span></div></div><Link className="button button--outline button--small card-action" href={`/lab-tests/${test.slug}`}>View details <ArrowRight size={13} /></Link></article>)}
        </div>
      </div>
    </section>

    <section className="home-block container">
      <SectionHeading eyebrow="Care through change" title="For every chapter of her health" text="Explore topic groupings for discovery—not personal recommendations or a substitute for clinical care." />
      <div className="life-stage-grid">{["Everyday wellbeing", "Hormonal health", "Planning a family", "Pregnancy", "Midlife & menopause", "Thyroid awareness", "Nutrition", "Preventive care"].map((item, index) => <Link className="life-stage" key={item} href={`/health-packages?topic=${encodeURIComponent(item)}`}><strong>{item}</strong><span>Discover an awareness-first pathway <ArrowDownRight size={12} /></span></Link>)}</div>
    </section>

    <section className="home-block home-block--white">
      <div className="container">
        <SectionHeading eyebrow="Package discovery" title="A considered way to explore" text="These concepts support navigation only. No bundle protocol, savings, pricing or availability has been verified." action={<TextLink href="/health-packages">Browse package concepts</TextLink>} />
        <div className="package-grid">{packages.slice(0, 3).map((item, index) => { const Icon = [HeartPulse, Microscope, Stethoscope][index]; return <article className="package-card" key={item.slug}><span className="service-icon"><Icon size={21} /></span><span className="sample-tag">{sampleLabel}</span><h3>{item.name}</h3><p>{item.description}</p><Link className="text-link" href={`/health-packages/${item.slug}`}>See preview breakdown <ArrowRight size={14} /></Link></article>; })}</div>
      </div>
    </section>

    <section className="home-block container">
      <SectionHeading eyebrow="Designed to be clear" title="A simpler path to informed care" text="A future AVIRA journey should keep each step understandable and transparent." />
      <div className="roadmap-list"><div className="roadmap-item"><strong>Explore</strong><span>Search a reviewed catalogue of services.</span></div><div className="roadmap-item"><strong>Compare</strong><span>See only verified details from connected labs.</span></div><div className="roadmap-item"><strong>Choose</strong><span>Select a supported service and collection option.</span></div><div className="roadmap-item"><strong>Follow up</strong><span>Access private results after secure systems are live.</span></div></div>
      <div style={{ marginTop: 18 }}><SampleNotice compact /></div>
    </section>

    <section className="split-photo">
      <img src={runtimeImage("/images/clinical-blood-testing.webp")} alt="A healthcare professional collecting a blood sample in a clinical setting" loading="lazy" />
      <div className="split-photo__copy"><span className="eyebrow">Transparent by design</span><h2>Clear information matters at every step.</h2><p>AVIRA is being built around awareness and informed choices. Real providers, prices and appointment options will appear only after verified integrations are in place.</p><Link className="button button--outline" href="/labs">See lab discovery status <ArrowRight size={15} /></Link></div>
    </section>

    <section className="home-block container">
      <SectionHeading eyebrow="Read & reflect" title="Health insights, thoughtfully approached" text="Educational topic previews only. A qualified clinical review is needed before health guidance is published." action={<TextLink href="/health-insights">Browse all topics</TextLink>} />
      <div className="topic-grid">{insightTopics.slice(0, 4).map((topic) => <Link className="topic-card" href={`/health-insights/${topic.slug}`} key={topic.slug}><BookOpen size={18} /><h3>{topic.name}</h3><p>{topic.short}</p><span className="text-link">Explore topic <ChevronRight size={13} /></span></Link>)}</div>
    </section>

    <section className="home-block home-block--white"><div className="container"><FAQList items={faqs} /></div></section>
    <section className="home-block container"><div className="notice-panel"><CircleCheck size={20} /><div><h2>Thoughtful care begins with honest information.</h2><p>AVIRA's catalogue, services and health content are still a preview. No provider, clinician, laboratory or customer service is represented as connected.</p></div></div></section>
  </>;
}
