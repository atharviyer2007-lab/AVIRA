import { useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { PageMeta } from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";

export default function WaitlistWithdraw() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const [message, setMessage] = useState("");
  const withdraw = trpc.waitlist.withdraw.useMutation({ onSuccess: result => setMessage(result.deleted ? "Your waitlist request and its consent record have been deleted." : "This link is invalid, expired, or has already been used."), onError: error => setMessage(error.message) });
  return <div className="page-wrap container">
    <PageMeta title="Delete waitlist request" description="Confirm deletion of an AVIRA waitlist request." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><ShieldCheck size={15} /> Waitlist privacy</span><h1>Delete your waitlist request.</h1><p>Opening this page did not delete anything. Deletion happens only after you press the button below.</p></div>
    <section className="form-panel" aria-labelledby="withdraw-title" style={{ marginTop: 24, maxWidth: 620 }}>
      <h2 id="withdraw-title">Confirm deletion</h2>
      <p>This deletes the waitlist request and its linked consent record. It does not affect any separate AVIRA account or request.</p>
      {message && <p className="form-hint" role="status">{message}</p>}
      <button className="button" type="button" disabled={!token || withdraw.isPending || Boolean(message)} onClick={() => withdraw.mutate({ token })}>{withdraw.isPending ? "Deleting…" : "Delete my waitlist request"} <ArrowRight size={14} /></button>
    </section>
  </div>;
}
