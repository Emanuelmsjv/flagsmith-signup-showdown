import { timingSafeEqual } from "node:crypto";
import { pauseExperiment, startExperiment } from "../../../../lib/flagsmith-admin";

type KillBody = {
  action?: "pause" | "start";
  confirm?: string;
};

function safeEqual(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(actualBytes, expectedBytes);
}

const attempts = new Map<string, number[]>();

function rateLimited(key: string) {
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((time) => now - time < 60_000);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > 5;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Origin not allowed" }, { status: 403 });
  }

  const expectedToken = process.env.EXPERIMENT_CONTROL_TOKEN;
  if (!expectedToken) {
    return Response.json(
      { error: "Experiment control is disabled. Configure EXPERIMENT_CONTROL_TOKEN on the server." },
      { status: 503 },
    );
  }

  const suppliedToken = request.headers.get("x-control-token") ?? "";
  const clientKey = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(clientKey)) {
    return Response.json({ error: "Too many control attempts. Try again shortly." }, { status: 429 });
  }
  if (!safeEqual(suppliedToken, expectedToken)) {
    return Response.json({ error: "Admin control token required" }, { status: 401 });
  }

  const raw = await request.text();
  if (raw.length > 1024) {
    return Response.json({ error: "Request body too large" }, { status: 413 });
  }

  let body: KillBody;
  try {
    body = JSON.parse(raw) as KillBody;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = body.action;
  const requiredPhrase = action === "pause" ? "PAUSE" : action === "start" ? "START" : null;

  if (!requiredPhrase || body.confirm !== requiredPhrase) {
    return Response.json(
      { error: `Human approval required. Send confirm: "${requiredPhrase ?? "PAUSE or START"}".` },
      { status: 400 },
    );
  }

  try {
    const experiment = action === "pause" ? await pauseExperiment() : await startExperiment();
    return Response.json({ ok: true, status: experiment.status, action });
  } catch (error) {
    console.error("[experiment kill] Flagsmith control failed", error);
    return Response.json({ error: "Flagsmith control failed. Check server logs." }, { status: 502 });
  }
}
