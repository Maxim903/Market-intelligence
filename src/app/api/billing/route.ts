import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, json, route } from "@/lib/api";

const schema = z.object({ plan: z.enum(["free", "pro", "agency"]) });

// Changement de plan direct. En production, remplacez par une session Stripe Checkout
// et mettez à jour `plan` depuis le webhook `checkout.session.completed`.
export const POST = route(async (req: Request) => {
  const user = await apiUser();
  const { plan } = schema.parse(await req.json());
  await prisma.user.update({ where: { id: user.id }, data: { plan } });
  return json({ ok: true, plan });
});
