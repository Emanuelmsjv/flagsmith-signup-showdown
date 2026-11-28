import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const PROJECT_ID = "56936";
export const ENVIRONMENT_KEY = "ksztQFVDmAZWaofwQhZ2LZ";
export const EXPERIMENT_ID = "1674";
export const EXPERIMENT_NAME = "Pricing layout showdown";
export const FEATURE_NAME = "pricing_variant";
export const METRIC_NAME = "plan_selected";

const ADMIN_API = "https://api.flagsmith.com";
const EXPERIMENTS_PATH = `api/v1/environments/${ENVIRONMENT_KEY}/experiments`;

type RequestOptions = {
  method?: "GET" | "POST";
};

function parseJson<T>(text: string): T {
  const start = text.search(/[[{]/);
  if (start === -1) {
    throw new Error(`Flagsmith CLI returned no JSON: ${text.slice(0, 240)}`);
  }
  return JSON.parse(text.slice(start)) as T;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const token = process.env.FLAGSMITH_API_TOKEN;

  if (token) {
    const response = await fetch(`${ADMIN_API}/${path}`, {
      method,
      headers: {
        Authorization: `Token ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Flagsmith API ${method} ${path} failed (${response.status}): ${text.slice(0, 240)}`);
    }
    return parseJson<T>(text);
  }

  // Local fallback: reuse the Flagsmith CLI session from `flagsmith login`.
  // On Windows, invoke the CLI's JS entrypoint directly with Node. Spawning the
  // .cmd shim with execFile fails with EINVAL inside Next.js server bundles.
  let command = process.platform === "win32" ? "flagsmith.cmd" : "flagsmith";
  const args = ["api", path];
  if (method !== "GET") args.push("-X", method);
  args.push("--json");

  if (process.platform === "win32" && process.env.APPDATA) {
    const cliEntry = join(process.env.APPDATA, "npm", "node_modules", "@flagsmith", "cli", "index.js");
    if (existsSync(cliEntry)) {
      command = process.execPath;
      args.unshift(cliEntry);
    }
  }

  const result = spawnSync(/* turbopackIgnore: true */ command, args, {
    encoding: "utf8",
    env: process.env,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
    timeout: 15_000,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "Flagsmith CLI failed").trim();
    throw new Error(detail.slice(0, 400));
  }

  return parseJson<T>(result.stdout);
}

export type ExperimentRecord = {
  id: number;
  name: string;
  hypothesis: string;
  status: "created" | "running" | "paused" | "completed";
  started_at: string | null;
  ended_at: string | null;
  feature?: { id: number; name: string; type?: string } | number;
};

export async function getExperiment(): Promise<ExperimentRecord> {
  return request<ExperimentRecord>(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/`);
}

export async function getExperimentResults(): Promise<unknown> {
  return request<unknown>(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/results/`);
}

export async function pauseExperiment(): Promise<ExperimentRecord> {
  return request<ExperimentRecord>(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/pause/`, { method: "POST" });
}

export async function startExperiment(): Promise<ExperimentRecord> {
  return request<ExperimentRecord>(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/start/`, { method: "POST" });
}
