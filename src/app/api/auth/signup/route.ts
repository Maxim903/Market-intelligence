import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { HttpError, json, route } from "@/lib/api";

const schema = z.object({
  name: z.string().trim().max(80).optional(),
  email: z.string().trim().toLowerCase().email("Email invalide"),
  password: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères"),
});

export const POST = route(async (req: Request) => {
  const body = schema.parse(await req.json());
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) throw new HttpError(409, "Un compte existe déjà avec cet email");
  const user = await prisma.user.create({
    data: { email: body.email, name: body.name || null, passwordHash: await bcrypt.hash(body.password, 10) },
  });
  await createSession(user.id);
  return json({ ok: true });
});
