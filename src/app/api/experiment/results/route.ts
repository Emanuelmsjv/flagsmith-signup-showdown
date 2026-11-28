import { connection } from "next/server";
import { getExperimentResults } from "../../../../lib/flagsmith-admin";

export async function GET() {
  await connection();
  try {
    const payload = await getExperimentResults();
    const results =
      payload && typeof payload === "object" && "results" in payload
        ? (payload as { results: unknown }).results
        : payload;
    return Response.json({ results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read experiment results";
    return Response.json({ error: message }, { status: 500 });
  }
}
