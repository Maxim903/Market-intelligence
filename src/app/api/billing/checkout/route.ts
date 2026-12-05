import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { appUrl, ensureCustomer, priceForPlan, stripe, stripeEnabled, syncSubscription } from "@/lib/billing/stripe";

const schema = z.object({ plan: z.enum(["pro", "agency"]) });

/**
 * Sans abonnement : crée une session Stripe Checkout et renvoie son URL.
 * Avec un abonnement actif : change de prix (prorata) sans repasser par Checkout.
 */
export const POST = route(async (req: Request) => {
  if (!stripeEnabled()) throw new HttpError(503, "Paiement non configuré");
  const session = await apiUser();
  const { plan } = schema.parse(await req.json());
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.id } });
  const price = priceForPlan(plan);

  if (user.stripeSubscriptionId && user.subscriptionStatus && ["active", "trialing", "past_due"].includes(user.subscriptionStatus)) {
    const sub = await stripe().subscriptions.retrieve(user.stripeSubscriptionId);
    const item = sub.items.data[0];
    if (item?.price.id === price) return json({ updated: true });
    await stripe().subscriptions.update(sub.id, {
      items: [{ id: item.id, price }],
      proration_behavior: "create_prorations",
      cancel_at_period_end: false,
      metadata: { ...sub.metadata, userId: user.id },
    });
    await syncSubscription(sub.id);
    return json({ updated: true });
  }

  const customer = await ensureCustomer(user);
  const checkout = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { userId: user.id, plan } },
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === "true" },
    customer_update: process.env.STRIPE_AUTOMATIC_TAX === "true" ? { address: "auto", name: "auto" } : undefined,
    tax_id_collection: { enabled: true },
    locale: "fr",
    success_url: `${appUrl()}/app/settings?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/app/settings?checkout=cancel`,
  });
  if (!checkout.url) throw new HttpError(502, "Stripe n'a pas renvoyé d'URL de paiement");
  return json({ url: checkout.url });
});
