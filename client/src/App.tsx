import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import { SiteShell } from "@/components/SiteShell";
import ErrorBoundary from "./components/ErrorBoundary";

const Home = lazy(() => import("@/pages/Home"));
const Catalogue = lazy(() => import("@/pages/Catalogue"));
const Packages = lazy(() => import("@/pages/Packages"));
const TestDetail = lazy(() => import("@/pages/TestDetail"));
const PackageDetail = lazy(() => import("@/pages/PackageDetail"));
const Labs = lazy(() => import("@/pages/Labs"));
const Booking = lazy(() => import("@/pages/Booking"));
const Account = lazy(() => import("@/pages/Account"));
const Login = lazy(() => import("@/pages/Login"));
const AdminLogin = lazy(() => import("@/pages/AdminLogin"));
const About = lazy(() => import("@/pages/About"));
const Partner = lazy(() => import("@/pages/Partner"));
const PartnerLogin = lazy(() => import("@/pages/PartnerLogin"));
const PartnerPortal = lazy(() => import("@/pages/PartnerPortal"));
const Contact = lazy(() => import("@/pages/Contact"));
const Support = lazy(() => import("@/pages/Support"));
const Insights = lazy(() => import("@/pages/Insights"));
const InsightDetail = lazy(() => import("@/pages/InsightDetail"));
const Legal = lazy(() => import("@/pages/Legal"));
const Admin = lazy(() => import("@/pages/Admin"));
const Waitlist = lazy(() => import("@/pages/Waitlist"));
const WaitlistWithdraw = lazy(() => import("@/pages/WaitlistWithdraw"));
const AdminWaitlist = lazy(() => import("@/pages/AdminWaitlist"));
const AdminReports = lazy(() => import("@/pages/AdminReports"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const SearchResults = lazy(() => import("@/pages/SearchResults"));

function Router() {
  return (
    <SiteShell>
      <Suspense fallback={<div className="route-loading" role="status" aria-live="polite">Loading AVIRA preview…</div>}>
        <Switch>
        <Route path="/" component={Home} />
        <Route path="/diagnostics" component={Catalogue} />
        <Route path="/lab-tests" component={Catalogue} />
        <Route path="/search" component={SearchResults} />
        <Route path="/lab-tests/:slug" component={TestDetail} />
        <Route path="/health-packages" component={Packages} />
        <Route path="/health-packages/:slug" component={PackageDetail} />
        <Route path="/labs" component={Labs} />
        <Route path="/booking" component={Booking} />
        <Route path="/login" component={Login} />
        <Route path="/admin/login" component={AdminLogin} />
        <Route path="/admin/waitlist" component={AdminWaitlist} />
        <Route path="/admin/reports" component={AdminReports} />
        <Route path="/waitlist/withdraw" component={WaitlistWithdraw} />
        <Route path="/waitlist" component={Waitlist} />
        <Route path="/account" component={Account} />
        <Route path="/about" component={About} />
        <Route path="/partner" component={Partner} />
        <Route path="/partner/login" component={PartnerLogin} />
        <Route path="/partner/portal" component={PartnerPortal} />
        <Route path="/contact" component={Contact} />
        <Route path="/support" component={Support} />
        <Route path="/health-insights" component={Insights} />
        <Route path="/health-insights/:slug" component={InsightDetail} />
        <Route path="/privacy"><Legal page="privacy" /></Route>
        <Route path="/terms"><Legal page="terms" /></Route>
        <Route path="/refund-cancellation"><Legal page="refund" /></Route>
        <Route path="/medical-disclaimer"><Legal page="medical" /></Route>
        <Route path="/grievance"><Legal page="grievance" /></Route>
        <Route path="/admin" component={Admin} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
        </Switch>
      </Suspense>
    </SiteShell>
  );
}

export default function App() {
  return <ErrorBoundary><Router /></ErrorBoundary>;
}
