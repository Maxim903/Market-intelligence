import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { handleStripeEvent, stripe } from "@/lib/billing/stripe";

export const dynamic = "force-dynamic";

/**
 * Webhook Stripe. Le corps brut est nécessaire pour vérifier la signature.
 * Événements à activer : checkout.session.completed, checkout.session.async_payment_succeeded,
 * customer.subscription.created|updated|deleted|paused|resumed, invoice.paid, invoice.payment_failed.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Signature manquante" }, { status: 400 });

  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(payload, signature, secret);
  } catch (e) {
    return NextResponse.json({ error: `Signature invalide : ${(e as Error).message}` }, { status: 400 });
  }

  try {
    const r = await handleStripeEvent(event);
    return NextResponse.json({ received: true, ...r });
  } catch (e) {
    console.error("[stripe] échec du traitement", event.type, event.id, e);
    return NextResponse.json({ error: "Traitement échoué" }, { status: 500 });
  }
}
