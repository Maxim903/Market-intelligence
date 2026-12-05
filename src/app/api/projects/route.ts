import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiUser, HttpError, json, route } from "@/lib/api";
import { normalizeDomain } from "@/lib/format";
import { isValidMarket } from "@/lib/locations";
import { getPlan } from "@/lib/plans";

const schema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(80),
  domain: z.string().trim().min(3).transform(normalizeDomain),
  location: z.coerce.number().int(),
  language: z.string(),
  competitors: z.array(z.string().transform(normalizeDomain)).max(5).default([]),
});

export const GET = route(async () => {
  const user = await apiUser();
  const projects = await prisma.project.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  return json({ projects });
});

export const POST = route(async (req: Request) => {
  const user = await apiUser();
  const body = schema.parse(await req.json());
  if (!isValidMarket(body.location, body.language)) throw new HttpError(400, "Marché / langue non supporté");
  const count = await prisma.project.count({ where: { userId: user.id } });
  if (count >= getPlan(user.plan).projects) throw new HttpError(402, "Limite de projets atteinte pour votre plan");
  const project = await prisma.project.create({
    data: { ...body, competitors: JSON.stringify(body.competitors.filter(Boolean)), userId: user.id },
  });
  return json({ project }, 201);
});
