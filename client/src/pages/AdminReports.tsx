import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "wouter";
import { KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { PageMeta } from "@/components/SiteShell";
import { downloadReport } from "@/components/ReportsPanel";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

const STATUS_TEXT: Record<string, string> = { awaiting_payment: "Awaiting payment", pending_review: "Needs review", paid: "Paid", rejected: "Rejected" };

export default function AdminReports() {
  const { user, loading } = useAuth();
  const isAdmin = user?.role === "admin";
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = trpc.reportOrders.adminList.useQuery(undefined, { enabled: isAdmin, retry: false });
  const review = trpc.reportOrders.adminReview.useMutation({ onSuccess: async () => { setMessage("Saved."); await list.refetch(); }, onError: error => setMessage(error.message) });
  const remove = trpc.reportOrders.adminDelete.useMutation({ onSuccess: async () => { setMessage("Report deleted."); await list.refetch(); }, onError: error => setMessage(error.message) });

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) { setMessage("Choose a PDF file."); return; }
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/report-orders", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: {
          "Content-Type": "application/pdf",
          "X-Report-Email": encodeURIComponent(String(data.get("email") ?? "")),
          "X-Report-Title": encodeURIComponent(String(data.get("title") ?? "")),
          "X-Report-Amount": encodeURIComponent(String(data.get("amount") ?? "")),
          "X-File-Name": encodeURIComponent(file.name),
        },
        body: file,
      });
      const body = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Upload failed.");
      form.reset(); setMessage("Report uploaded. The customer can now see it under Account → Reports.");
      await list.refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed."); }
    finally { setBusy(false); }
  }

  return <div className="page-wrap container">
    <PageMeta title="AVIRA report payments" description="Administrator tools for manually approved report payments." robots="noindex,nofollow" />
    <div className="page-intro"><span className="eyebrow"><KeyRound size={15} /> Restricted operations</span><h1>Report payments.</h1><p>Upload a PDF for a verified customer, then approve their UPI payment after you confirm the money in your bank or UPI app.</p><Link className="text-link" href="/admin">← Back to administration</Link></div>
    {loading ? <div className="notice-panel" role="status"><p>Checking administrator access…</p></div> : !isAdmin ? <div className="notice-panel" role="alert"><ShieldAlert size={20} /><div><h2>Administrator access required</h2><p>Sign in using the administrator password and authenticator factor.</p><Link className="button" href="/admin/login">Administrator sign-in</Link></div></div> : <>
      {message && <p role="status" className="form-success">{message}</p>}
      <section className="home-block">
        <h2 style={{ fontSize: 29 }}>Upload a report</h2>
        <form className="form-panel" onSubmit={upload}>
          <label className="field">Customer email (must have a verified AVIRA account)<input name="email" type="email" required maxLength={320} /></label>
          <label className="field">Report title<input name="title" required minLength={3} maxLength={200} /></label>
          <label className="field">Price in rupees<input name="amount" inputMode="decimal" required placeholder="499" /></label>
          <label className="field">PDF file (up to 5 MB)<input name="file" type="file" accept="application/pdf,.pdf" required /></label>
          <button className="button" type="submit" disabled={busy}>{busy ? "Uploading…" : "Upload report"}</button>
        </form>
      </section>
      <section className="home-block">
        <h2 style={{ fontSize: 29 }}>Reports ({list.data?.length ?? 0})</h2>
        {list.isLoading ? <p>Loading…</p> : list.error ? <p role="alert">Reports are unavailable. Check that the database migration has been run.</p> : list.data?.length ? <div className="admin-list">{list.data.map(item => <article className="admin-entry" key={item.id}>
          <strong>#{item.id} · {item.title}</strong>
          <p><strong>Customer:</strong> {item.customerName ?? "—"} · {item.customerEmail} · <strong>Price:</strong> ₹{(item.amountMinor / 100).toFixed(2)}</p>
          <p><strong>Status:</strong> {STATUS_TEXT[item.status]}{item.utr ? <> · <strong>UTR:</strong> {item.utr}</> : null}</p>
          {item.status === "rejected" && item.reviewNote && <p><strong>Note:</strong> {item.reviewNote}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {item.status === "pending_review" && <>
              <button className="button button--small" type="button" disabled={review.isPending} onClick={() => { if (window.confirm(`Approve ₹${(item.amountMinor / 100).toFixed(2)} for report #${item.id}? Only do this after you have seen the money in your bank or UPI app.`)) review.mutate({ orderId: item.id, decision: "approve" }); }}>Approve payment</button>
              <button className="button button--outline button--small" type="button" disabled={review.isPending} onClick={() => { const note = window.prompt("Reason shown to the customer (optional):") ?? undefined; review.mutate({ orderId: item.id, decision: "reject", note }); }}>Reject</button>
            </>}
            <button className="button button--outline button--small" type="button" onClick={async () => setMessage(await downloadReport(item.id))}>Download PDF</button>
            <button className="button button--outline button--small" type="button" disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete report #${item.id} permanently?`)) remove.mutate({ orderId: item.id }); }}>Delete</button>
          </div>
          <small>Created {new Date(item.createdAt).toLocaleString()}</small>
        </article>)}</div> : <p>No reports have been uploaded yet.</p>}
        <button className="button button--outline button--small" type="button" onClick={() => void list.refetch()}><RefreshCw size={14} /> Refresh</button>
      </section>
    </>}
  </div>;
}
