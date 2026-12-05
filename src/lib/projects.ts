import { prisma } from "./db";
import { HttpError } from "./api";

export async function getOwnedProject(userId: string, id: string) {
  const p = await prisma.project.findFirst({ where: { id, userId } });
  if (!p) throw new HttpError(404, "Projet introuvable");
  return p;
}

export function parseCompetitors(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
