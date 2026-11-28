import { connection } from "next/server";
import { EXPERIMENT_NAME, FEATURE_NAME, getExperiment, PROJECT_ID } from "../../../lib/flagsmith-admin";

export async function GET() {
  await connection();
  try {
    const experiment = await getExperiment();
    return Response.json({
      id: experiment.id,
      name: experiment.name || EXPERIMENT_NAME,
      status: experiment.status,
      startedAt: experiment.started_at,
      endedAt: experiment.ended_at,
      feature: FEATURE_NAME,
      projectId: PROJECT_ID,
    });
  } catch (error) {
    console.error("[experiment status] Failed to read experiment", error);
    return Response.json({ error: "Unable to read experiment status. Check server logs." }, { status: 502 });
  }
}
