import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_secret");
vi.stubEnv("STRIPE_PRICE_PRO", "price_pro");
vi.stubEnv("STRIPE_PRICE_AGENCY", "price_agency");

import { prisma } from "../src/lib/db";
import { stripe } from "../src/lib/billing/stripe";
import { POST } from "../src/app/api/stripe/webhook/route";

let subscription: Record<string, unknown>;
let userId: string;
const DAY = 86400;

function sub(status: string, price: string, extra: Record<string, unknown> = {}) {
  return {
    id: "sub_1", object: "subscription", status, customer: "cus_1", metadata: { userId }, cancel_at_period_end: false, cancel_at: null,
    items: { data: [{ id: "si_1", price: { id: price }, current_period_end: Math.floor(Date.now() / 1000) + 30 * DAY }] },
    ...extra,
  };
}

let seq = 0;
function webhook(type: string, object: Record<string, unknown>, opts: { badSignature?: boolean; id?: string } = {}) {
  const payload = JSON.stringify({ id: opts.id ?? `evt_${++seq}`, object: "event", type, data: { object } });
  const header = stripe().webhooks.generateTestHeaderString({ payload, secret: opts.badSignature ? "whsec_wrong" : "whsec_test_secret" });
  return POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } }));
}

beforeEach(async () => {
  await prisma.stripeEvent.deleteMany();
  await prisma.user.deleteMany({ where: { email: "pay@test.fr" } });
  userId = (await prisma.user.create({ data: { email: "pay@test.fr", passwordHash: "x" } })).id;
  // L'état de l'abonnement est relu auprès de Stripe : on simule l'API.
  vi.spyOn(stripe().subscriptions, "retrieve").mockImplementation((async () => subscription) as never);
});

const user = () => prisma.user.findUniqueOrThrow({ where: { id: userId } });

describe("webhook Stripe", () => {
  it("refuse une signature invalide", async () => {
    const res = await webhook("customer.subscription.updated", sub("active", "price_pro"), { badSignature: true });
    expect(res.status).toBe(400);
    expect((await user()).plan).toBe("free");
  });

  it("active le plan après le checkout", async () => {
    subscription = sub("active", "price_pro");
    const res = await webhook("checkout.session.completed", { id: "cs_1", object: "checkout.session", mode: "subscription", subscription: "sub_1", customer: "cus_1", client_reference_id: userId });
    expect(res.status).toBe(200);
    const u = await user();
    expect(u).toMatchObject({ plan: "pro", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", subscriptionStatus: "active", cancelAtPeriodEnd: false });
    expect(u.currentPeriodEnd!.getTime()).toBeGreaterThan(Date.now());
  });

  it("est idempotent", async () => {
    subscription = sub("active", "price_agency");
    await webhook("customer.subscription.updated", sub("active", "price_agency"), { id: "evt_dup" });
    const again = await (await webhook("customer.subscription.updated", sub("active", "price_agency"), { id: "evt_dup" })).json();
    expect(again.duplicate).toBe(true);
    expect((await user()).plan).toBe("agency");
  });

  it("relit l'état réel : un événement périmé ne réactive pas un abonnement résilié", async () => {
    subscription = sub("canceled", "price_pro");
    // Payload ancien disant "active", mais Stripe dit "canceled".
    await webhook("customer.subscription.updated", sub("active", "price_pro"));
    expect(await user()).toMatchObject({ plan: "free", subscriptionStatus: "canceled", stripeSubscriptionId: null });
  });

  it("garde le plan pendant un impayé (relances), le retire quand l'abonnement est supprimé", async () => {
    subscription = sub("past_due", "price_pro");
    await webhook("invoice.payment_failed", { id: "in_1", object: "invoice", parent: { subscription_details: { subscription: "sub_1" } } });
    expect(await user()).toMatchObject({ plan: "pro", subscriptionStatus: "past_due" });
    subscription = sub("canceled", "price_pro");
    await webhook("customer.subscription.deleted", subscription);
    expect((await user()).plan).toBe("free");
  });

  it("signale une résiliation programmée", async () => {
    subscription = sub("active", "price_pro", { cancel_at_period_end: true });
    await webhook("customer.subscription.updated", subscription);
    expect(await user()).toMatchObject({ plan: "pro", cancelAtPeriodEnd: true });
  });

  it("ignore un prix inconnu (pas d'accès payant)", async () => {
    subscription = sub("active", "price_inconnu");
    await webhook("customer.subscription.created", subscription);
    expect((await user()).plan).toBe("free");
  });

  it("renvoie 500 et libère l'événement si le traitement échoue (Stripe relancera)", async () => {
    vi.spyOn(stripe().subscriptions, "retrieve").mockRejectedValueOnce(new Error("réseau"));
    const res = await webhook("customer.subscription.updated", sub("active", "price_pro"), { id: "evt_retry" });
    expect(res.status).toBe(500);
    expect(await prisma.stripeEvent.findUnique({ where: { id: "evt_retry" } })).toBeNull();
  });
});

void Stripe;
