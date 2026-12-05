import Stripe from "stripe";
import { prisma } from "../db";
import type { PlanId } from "../plans";

let client: Stripe | null = null;

export function stripeEnabled() {
  return !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && process.env.STRIPE_PRICE_PRO && process.env.STRIPE_PRICE_AGENCY);
}

/** Instanciation paresseuse : la clé n'est pas requise au build. */
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY manquant");
  client ??= new Stripe(key, { appInfo: { name: "Marketscope" }, maxNetworkRetries: 2 });
  return client;
}

export function priceForPlan(plan: Exclude<PlanId, "free">) {
  const id = plan === "pro" ? process.env.STRIPE_PRICE_PRO : process.env.STRIPE_PRICE_AGENCY;
  if (!id) throw new Error(`Prix Stripe manquant pour le plan ${plan}`);
  return id;
}

export function planForPrice(priceId: string | null | undefined): PlanId | null {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_PRO) return "pro";
  if (priceId === process.env.STRIPE_PRICE_AGENCY) return "agency";
  return null;
}

/** Statuts donnant accès au plan payant. `past_due` = période de grâce pendant les relances de paiement. */
const ENTITLED = new Set<Stripe.Subscription.Status>(["active", "trialing", "past_due"]);

export function appUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

type BillingUser = { id: string; email: string; name: string | null; stripeCustomerId: string | null };

export async function ensureCustomer(user: BillingUser) {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await stripe().customers.create(
    { email: user.email, name: user.name ?? undefined, metadata: { userId: user.id } },
    { idempotencyKey: `customer-${user.id}` },
  );
  // updateMany + condition : si deux requêtes concurrentes créent un client, la première gagne.
  await prisma.user.updateMany({ where: { id: user.id, stripeCustomerId: null }, data: { stripeCustomerId: customer.id } });
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { stripeCustomerId: true } });
  return fresh.stripeCustomerId!;
}

/**
 * Applique l'état d'un abonnement Stripe au compte. Toujours relu depuis l'API Stripe
 * (source de vérité) : les webhooks peuvent arriver dans le désordre ou en double.
 */
export async function syncSubscription(subscriptionId: string) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const user =
    (sub.metadata?.userId && (await prisma.user.findUnique({ where: { id: sub.metadata.userId } }))) ||
    (await prisma.user.findUnique({ where: { stripeCustomerId: customerId } }));
  if (!user) {
    console.warn(`[stripe] aucun compte pour l'abonnement ${sub.id} (client ${customerId})`);
    return null;
  }

  const item = sub.items.data[0];
  const paidPlan = planForPrice(item?.price?.id);
  const entitled = ENTITLED.has(sub.status) && !!paidPlan;

  // Un compte ne suit qu'un abonnement : on ignore un ancien abonnement terminé
  // si le compte en a déjà un autre.
  if (!entitled && user.stripeSubscriptionId && user.stripeSubscriptionId !== sub.id) return user.plan;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.status === "canceled" ? null : sub.id,
      subscriptionStatus: sub.status,
      plan: entitled ? paidPlan! : "free",
      currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
    },
  });
  return entitled ? paidPlan : "free";
}

/** Traite un événement webhook une seule fois (table StripeEvent). */
export async function handleStripeEvent(event: Stripe.Event) {
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch {
    return { duplicate: true };
  }
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object;
        if (s.mode === "subscription" && s.subscription) {
          const subId = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
          if (s.client_reference_id && s.customer) {
            const customerId = typeof s.customer === "string" ? s.customer : s.customer.id;
            await prisma.user.updateMany({ where: { id: s.client_reference_id, stripeCustomerId: null }, data: { stripeCustomerId: customerId } });
          }
          await syncSubscription(subId);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await syncSubscription(event.data.object.id);
        break;
      case "invoice.paid":
      case "invoice.payment_failed": {
        const sub = event.data.object.parent?.subscription_details?.subscription;
        if (sub) await syncSubscription(typeof sub === "string" ? sub : sub.id);
        break;
      }
      default:
        break;
    }
    return { duplicate: false };
  } catch (err) {
    // On libère l'événement pour que la relance automatique de Stripe le retraite.
    await prisma.stripeEvent.delete({ where: { id: event.id } }).catch(() => {});
    throw err;
  }
}
