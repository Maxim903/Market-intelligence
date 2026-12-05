import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, json, route } from "@/lib/api";
import { normalizeDomain } from "@/lib/format";
import { getOwnedProject } from "@/lib/projects";

type P = { params: Promise<{ id: string }> };

const patch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  competitors: z.array(z.string().transform(normalizeDomain)).max(5).optional(),
});

export const PATCH = route(async (req: Request, { params }: P) => {
  const user = await apiUser();
  const p = await getOwnedProject(user.id, (await params).id);
  const body = patch.parse(await req.json());
  const project = await prisma.project.update({
    where: { id: p.id },
    data: { name: body.name, competitors: body.competitors ? JSON.stringify(body.competitors.filter(Boolean)) : undefined },
  });
  return json({ project });
});

export const DELETE = route(async (_req: Request, { params }: P) => {
  const user = await apiUser();
  const p = await getOwnedProject(user.id, (await params).id);
  await prisma.project.delete({ where: { id: p.id } });
  return json({ ok: true });
});
