import { pauseExperiment, startExperiment } from "../../../../lib/flagsmith-admin";

type KillBody = {
  action?: "pause" | "start";
  confirm?: string;
};

export async function POST(request: Request) {
  let body: KillBody;
  try {
    body = (await request.json()) as KillBody;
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
    const message = error instanceof Error ? error.message : "Experiment control failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
