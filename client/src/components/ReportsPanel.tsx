import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { trpc } from "@/lib/trpc";

const STATUS_TEXT: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  pending_review: "Payment under review",
  paid: "Paid — ready to download",
  rejected: "Payment not confirmed",
};

export async function downloadReport(id: number): Promise<string | null> {
  try {
    const response = await fetch(`/api/report-orders/${id}/download`, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      return body?.error ?? "The report could not be downloaded.";
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url; link.download = `avira-report-${id}.pdf`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return null;
  } catch { return "The report could not be downloaded. Check your connection and try again."; }
}

export default function ReportsPanel() {
  const reports = trpc.reportOrders.mine.useQuery(undefined, { retry: false });
  const info = trpc.reportOrders.paymentInfo.useQuery(undefined, { retry: false });
  const [utrById, setUtrById] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const submit = trpc.reportOrders.submitUtr.useMutation({
    onSuccess: async () => { setMessage("Thank you. We will check your payment and unlock the report."); await reports.refetch(); },
    onError: error => setMessage(error.message),
  });

  if (reports.isLoading) return <p role="status">Loading your reports…</p>;
  if (reports.error) return <p role="alert">Your reports are temporarily unavailable. Please try again in a few minutes.</p>;
  if (!reports.data?.length) return <p>No reports have been shared with you yet. When AVIRA prepares one, it will appear here.</p>;

  return <section>
    {message && <p role="status">{message}</p>}
    <div className="result-list">{reports.data.map(item => {
      const amount = (item.amountMinor / 100).toFixed(2);
      const canPay = item.status === "awaiting_payment" || item.status === "rejected";
      const upi = info.data?.configured ? info.data : null;
      const upiLink = upi ? `upi://pay?pa=${encodeURIComponent(upi.upiId)}&pn=${encodeURIComponent(upi.upiName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(`AVIRA report ${item.id}`)}` : null;
      return <article className="catalogue-card request-card" key={item.id}>
        <span className="catalogue-icon"><FileText size={18} /></span>
        <div>
          <h3>{item.title}</h3>
          <p><strong>₹{amount}</strong> · {STATUS_TEXT[item.status]}</p>
          {item.status === "rejected" && item.reviewNote && <p role="alert">{item.reviewNote}</p>}
          {canPay && (upi ? <>
            <p>Pay <strong>₹{amount}</strong> to UPI ID <strong>{upi.upiId}</strong>, then enter the UPI transaction reference (UTR) below.</p>
            {upiLink && <p><a className="text-link" href={upiLink}>Open my UPI app</a></p>}
            <form onSubmit={event => { event.preventDefault(); setMessage(null); submit.mutate({ orderId: item.id, utr: utrById[item.id] ?? "" }); }}>
              <label className="field">UTR / transaction reference<input required minLength={8} maxLength={30} autoComplete="off" value={utrById[item.id] ?? ""} onChange={event => setUtrById({ ...utrById, [item.id]: event.target.value })} /></label>
              <button className="button button--small" type="submit" disabled={submit.isPending}>Submit payment reference</button>
            </form>
          </> : <p>Payment details are not available yet. Please contact AVIRA support.</p>)}
          {item.status === "pending_review" && <p>Reference submitted. We check each payment by hand, so this can take some time.</p>}
          {item.status === "paid" && <button className="button button--small" type="button" onClick={async () => setMessage(await downloadReport(item.id))}><Download size={14} /> Download report</button>}
        </div>
      </article>;
    })}</div>
  </section>;
}
