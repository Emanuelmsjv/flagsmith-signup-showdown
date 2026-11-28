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
    console.error("[experiment results] Failed to read results", error);
    return Response.json({ error: "Unable to read experiment results. Check server logs." }, { status: 502 });
  }
}
