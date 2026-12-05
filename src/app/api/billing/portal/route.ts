import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { appUrl, stripe, stripeEnabled } from "@/lib/billing/stripe";

/** Portail client Stripe : moyens de paiement, factures, changement ou résiliation. */
export const POST = route(async () => {
  if (!stripeEnabled()) throw new HttpError(503, "Paiement non configuré");
  const session = await apiUser();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.id } });
  if (!user.stripeCustomerId) throw new HttpError(400, "Aucun abonnement associé à ce compte");
  const portal = await stripe().billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${appUrl()}/app/settings`,
    locale: "fr",
  });
  return json({ url: portal.url });
});
