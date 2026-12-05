import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentUser } from "./auth";
import { DataForSeoError } from "./dataforseo/client";
import { QuotaError } from "./usage";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export async function apiUser() {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Non authentifié");
  return user;
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) return json({ error: err.message }, err.status);
  if (err instanceof QuotaError) return json({ error: err.message }, 402);
  if (err instanceof ZodError) return json({ error: err.issues.map((i) => i.message).join(", ") }, 400);
  if (err instanceof SyntaxError) return json({ error: "Corps JSON invalide" }, 400);
  if (err instanceof DataForSeoError) return json({ error: `DataForSEO : ${err.message}` }, 502);
  console.error(err);
  return json({ error: "Erreur interne" }, 500);
}

export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
