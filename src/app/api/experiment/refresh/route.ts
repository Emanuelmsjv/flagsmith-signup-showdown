import { connection } from "next/server";
import { getExperimentResults, refreshExperimentResults } from "../../../../lib/flagsmith-admin";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function extractResults(payload: unknown): unknown {
  if (payload && typeof payload === "object" && "results" in payload) {
    return (payload as { results: unknown }).results;
  }
  return payload;
}

function asOf(results: unknown): string | null {
  if (!results || typeof results !== "object") return null;
  const direct = (results as { as_of?: unknown }).as_of;
  if (typeof direct === "string") return direct;
  const nested = (results as { payload?: { as_of?: unknown } }).payload?.as_of;
  return typeof nested === "string" ? nested : null;
}

export async function POST() {
  await connection();
  try {
    const before = asOf(extractResults(await getExperimentResults()));
    const refresh = await refreshExperimentResults();
    let results = extractResults(await getExperimentResults());

    if (refresh.requested) {
      for (let attempt = 0; attempt < 4 && asOf(results) === before; attempt += 1) {
        await sleep(1200);
        results = extractResults(await getExperimentResults());
      }
    }

    return Response.json({ results, refresh });
  } catch (error) {
    console.error("[experiment refresh] Failed to refresh results", error);
    return Response.json({ error: "Unable to refresh Flagsmith results. Check server logs." }, { status: 502 });
  }
}
