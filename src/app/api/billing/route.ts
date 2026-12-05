import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { stripeEnabled } from "@/lib/billing/stripe";

const schema = z.object({ plan: z.enum(["free", "pro", "agency"]) });

/**
 * Changement de plan SANS paiement : uniquement en développement et quand Stripe
 * n'est pas configuré (pour tester les quotas). En production, tout passe par Stripe.
 */
export const POST = route(async (req: Request) => {
  const allowed = process.env.NODE_ENV !== "production" || process.env.ALLOW_PLAN_SWITCH_WITHOUT_PAYMENT === "true";
  if (stripeEnabled() || !allowed) {
    throw new HttpError(403, "Les changements de plan passent par Stripe");
  }
  const user = await apiUser();
  const { plan } = schema.parse(await req.json());
  await prisma.user.update({ where: { id: user.id }, data: { plan } });
  return json({ ok: true, plan });
});
