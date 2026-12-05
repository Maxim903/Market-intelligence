import { prisma } from "./db";
import { FEATURE_COST, Feature, getPlan } from "./plans";

export class QuotaError extends Error {
  status = 402;
}

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export async function creditsUsedThisMonth(userId: string) {
  const agg = await prisma.usageEvent.aggregate({
    where: { userId, createdAt: { gte: monthStart() } },
    _sum: { credits: true },
  });
  return agg._sum.credits ?? 0;
}

export async function getUsageSummary(userId: string, planId: string) {
  const plan = getPlan(planId);
  const used = await creditsUsedThisMonth(userId);
  return { used, limit: plan.credits, remaining: Math.max(0, plan.credits - used) };
}

export async function assertCredits(userId: string, planId: string, feature: Feature, units = 1) {
  const cost = FEATURE_COST[feature] * units;
  const { remaining } = await getUsageSummary(userId, planId);
  if (remaining < cost) {
    throw new QuotaError(`Crédits insuffisants : ${cost} requis, ${remaining} restants ce mois-ci. Passez à un plan supérieur.`);
  }
  return cost;
}

export async function recordUsage(userId: string, feature: Feature, opts: { units?: number; apiCost: number; cached: boolean }) {
  const credits = opts.cached ? 0 : FEATURE_COST[feature] * (opts.units ?? 1);
  await prisma.usageEvent.create({
    data: { userId, feature, credits, apiCost: opts.apiCost, cached: opts.cached },
  });
}
