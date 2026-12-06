import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type PaymentProviderId = "mock" | "razorpay" | "cashfree" | "payu";
export type ProviderPaymentState = "created" | "authorized" | "captured" | "failed";
export type ProviderOrder = { orderId: string; amountMinor: number; currency: "INR" };
export type ProviderPayment = { orderId: string; paymentId: string; amountMinor: number; currency: "INR"; status: ProviderPaymentState };
export type VerifiedWebhookEvent = { eventId: string; type: string; orderId: string | null; paymentId: string | null; amountMinor: number | null; currency: string | null; status: string | null };
export type ProviderRefund = { refundId: string; amountMinor: number; status: "processed" | "failed" };
export interface PaymentProvider {
  readonly id: PaymentProviderId;
  readonly isMock: boolean;
  createOrder(input: { amountMinor: number; currency: "INR"; idempotencyKey: string }): Promise<ProviderOrder>;
  verifyPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<boolean>;
  parseAndVerifyWebhook(rawBody: Buffer, signature: string): Promise<VerifiedWebhookEvent[]>;
  refund(input: { paymentId: string; amountMinor: number; idempotencyKey: string }): Promise<ProviderRefund>;
  fetchPayment(paymentId: string): Promise<ProviderPayment | null>;
  /** Only present for the mock: server-side deterministic test harness, never a client status setter. */
  simulateCapture?(orderId: string): Promise<{ payment: ProviderPayment; signature: string }>;
}
export class PaymentProviderNotConfiguredError extends Error {
  constructor() { super("Payment provider is not configured."); this.name = "PaymentProviderNotConfiguredError"; }
}

const hex = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export function constantTimeHexEqual(left: string, right: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right)) return false;
  const a = Buffer.from(left, "hex"); const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Non-network test provider. Its signatures and simulated captures are explicitly test-only. */
export class MockPaymentProvider implements PaymentProvider {
  readonly id = "mock" as const;
  readonly isMock = true;
  private readonly orders = new Map<string, ProviderOrder>();
  private readonly captured = new Map<string, ProviderPayment>();
  private readonly refunds = new Map<string, ProviderRefund>();

  async createOrder(input: { amountMinor: number; currency: "INR"; idempotencyKey: string }): Promise<ProviderOrder> {
    const orderId = `mock_ord_${hex(input.idempotencyKey).slice(0, 32)}`;
    const order = { orderId, amountMinor: input.amountMinor, currency: input.currency } as const;
    this.orders.set(orderId, order);
    return order;
  }
  async verifyPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<boolean> {
    const expected = createHmac("sha256", process.env.MOCK_PAYMENT_SECRET ?? "").update(`${input.orderId}:${input.paymentId}:captured`).digest("hex");
    return constantTimeHexEqual(expected, input.signature);
  }
  async parseAndVerifyWebhook(rawBody: Buffer, signature: string): Promise<VerifiedWebhookEvent[]> {
    if (!constantTimeHexEqual(createHmac("sha256", process.env.MOCK_WEBHOOK_SECRET ?? "").update(rawBody).digest("hex"), signature)) throw new Error("Invalid webhook signature.");
    let decoded: unknown;
    try { decoded = JSON.parse(rawBody.toString("utf8")); } catch { throw new Error("Invalid webhook payload."); }
    if (!Array.isArray(decoded)) throw new Error("Invalid webhook payload.");
    return decoded.map((item: any) => {
      if (!item || typeof item.eventId !== "string" || typeof item.type !== "string" || item.eventId.length > 180 || item.type.length > 80) throw new Error("Invalid webhook payload.");
      const data = item.data && typeof item.data === "object" ? item.data : {};
      return { eventId: item.eventId, type: item.type, orderId: typeof data.orderId === "string" ? data.orderId : null, paymentId: typeof data.paymentId === "string" ? data.paymentId : null, amountMinor: Number.isSafeInteger(data.amountMinor) ? data.amountMinor : null, currency: typeof data.currency === "string" ? data.currency.slice(0, 3) : null, status: typeof data.status === "string" ? data.status.slice(0, 32) : null };
    });
  }
  async refund(input: { paymentId: string; amountMinor: number; idempotencyKey: string }): Promise<ProviderRefund> {
    const prior = this.refunds.get(input.idempotencyKey);
    if (prior) return prior;
    const result = { refundId: `mock_ref_${hex(input.idempotencyKey).slice(0, 32)}`, amountMinor: input.amountMinor, status: "processed" as const };
    this.refunds.set(input.idempotencyKey, result);
    return result;
  }
  async fetchPayment(paymentId: string): Promise<ProviderPayment | null> {
    const cached = this.captured.get(paymentId); if (cached) return cached;
    const match = /^mock_pay_(mock_ord_[0-9a-f]{32})_(\d+)$/.exec(paymentId);
    if (!match) return null;
    const amountMinor = Number(match[2]); if (!Number.isSafeInteger(amountMinor)) return null;
    return { orderId: match[1], paymentId, amountMinor, currency: "INR", status: "captured" };
  }
  async simulateCapture(orderId: string): Promise<{ payment: ProviderPayment; signature: string }> {
    const order = this.orders.get(orderId);
    if (!order) throw new Error("Mock order not found.");
    const paymentId = `mock_pay_${orderId}_${order.amountMinor}`;
    const payment: ProviderPayment = { orderId, paymentId, amountMinor: order.amountMinor, currency: order.currency, status: "captured" };
    this.captured.set(paymentId, payment);
    return { payment, signature: createHmac("sha256", process.env.MOCK_PAYMENT_SECRET ?? "").update(`${orderId}:${paymentId}:captured`).digest("hex") };
  }
}

/**
 * Razorpay's server-side adapter. Secrets never leave the server. The
 * booking flow still remains disabled until verified provider data and
 * operational approvals exist.
 */
export class RazorpayPaymentProvider implements PaymentProvider {
  readonly id = "razorpay" as const;
  readonly isMock = false;
  constructor(private readonly options: { keyId: string; keySecret: string; webhookSecret: string; fetcher?: typeof fetch }) {}
  private async request(path: string, init: RequestInit = {}): Promise<any> {
    const response = await (this.options.fetcher ?? fetch)(`https://api.razorpay.com/v1${path}`, { ...init, headers: { Authorization: `Basic ${Buffer.from(`${this.options.keyId}:${this.options.keySecret}`).toString("base64")}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`Razorpay API request failed (${response.status}).`);
    return body;
  }
  async createOrder(input: { amountMinor: number; currency: "INR"; idempotencyKey: string }): Promise<ProviderOrder> {
    const result = await this.request("/orders", { method: "POST", body: JSON.stringify({ amount: input.amountMinor, currency: input.currency, receipt: hex(input.idempotencyKey).slice(0, 40), payment_capture: 1 }) });
    if (typeof result?.id !== "string" || result.currency !== "INR" || result.amount !== input.amountMinor) throw new Error("Razorpay returned an invalid order.");
    return { orderId: result.id, amountMinor: result.amount, currency: "INR" };
  }
  async verifyPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<boolean> {
    const expected = createHmac("sha256", this.options.keySecret).update(`${input.orderId}|${input.paymentId}`).digest("hex");
    return constantTimeHexEqual(expected, input.signature);
  }
  async parseAndVerifyWebhook(rawBody: Buffer, signature: string): Promise<VerifiedWebhookEvent[]> {
    const expected = createHmac("sha256", this.options.webhookSecret).update(rawBody).digest("hex");
    if (!constantTimeHexEqual(expected, signature)) throw new Error("Invalid Razorpay webhook signature.");
    const payload = JSON.parse(rawBody.toString("utf8")) as any;
    const eventId = typeof payload?.id === "string" ? payload.id : "";
    const event = typeof payload?.event === "string" ? payload.event : "";
    const paymentEntity = payload?.payload?.payment?.entity ?? {};
    const orderEntity = payload?.payload?.order?.entity ?? {};
    if (!eventId || !event) throw new Error("Invalid Razorpay webhook payload.");
    const status = event === "payment.captured" || event === "order.paid" ? "captured" : event === "payment.authorized" ? "authorized" : event === "payment.failed" ? "failed" : event;
    return [{ eventId, type: event, orderId: typeof paymentEntity.order_id === "string" ? paymentEntity.order_id : typeof orderEntity.id === "string" ? orderEntity.id : null, paymentId: typeof paymentEntity.id === "string" ? paymentEntity.id : null, amountMinor: Number.isSafeInteger(paymentEntity.amount) ? paymentEntity.amount : Number.isSafeInteger(orderEntity.amount) ? orderEntity.amount : null, currency: typeof paymentEntity.currency === "string" ? paymentEntity.currency : typeof orderEntity.currency === "string" ? orderEntity.currency : null, status }];
  }
  async refund(input: { paymentId: string; amountMinor: number; idempotencyKey: string }): Promise<ProviderRefund> {
    const result = await this.request(`/payments/${encodeURIComponent(input.paymentId)}/refund`, { method: "POST", headers: { "X-Razorpay-Idempotency": input.idempotencyKey }, body: JSON.stringify({ amount: input.amountMinor, speed: "normal", notes: { avira_refund_key: input.idempotencyKey } }) });
    if (typeof result?.id !== "string") throw new Error("Razorpay returned an invalid refund.");
    return { refundId: result.id, amountMinor: result.amount, status: result.status === "processed" ? "processed" : "failed" };
  }
  async fetchPayment(paymentId: string): Promise<ProviderPayment | null> {
    const result = await this.request(`/payments/${encodeURIComponent(paymentId)}`);
    if (typeof result?.id !== "string" || typeof result?.order_id !== "string") return null;
    const status: ProviderPaymentState = result.status === "captured" ? "captured" : result.status === "authorized" ? "authorized" : result.status === "failed" ? "failed" : "created";
    return { orderId: result.order_id, paymentId: result.id, amountMinor: result.amount, currency: result.currency, status };
  }
}

const defaultMockProvider = new MockPaymentProvider();
/** Never silently downgrade an explicitly-selected real provider to mock mode. */
export function getPaymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProvider {
  const configured = (env.PAYMENT_PROVIDER ?? "mock").trim().toLowerCase();
  if (configured === "mock") return defaultMockProvider;
  if (configured === "razorpay") {
    const keyId = env.RAZORPAY_KEY_ID?.trim();
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!keyId || !keySecret || !webhookSecret) throw new PaymentProviderNotConfiguredError();
    return new RazorpayPaymentProvider({ keyId, keySecret, webhookSecret });
  }
  throw new PaymentProviderNotConfiguredError();
}
export function mockWebhookSignature(rawBody: Buffer, secret = process.env.MOCK_WEBHOOK_SECRET ?? ""): string { return createHmac("sha256", secret).update(rawBody).digest("hex"); }
