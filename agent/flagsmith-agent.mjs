#!/usr/bin/env node

/**
 * Flagsmith Experiment Ops — a narrow, agent-callable tool.
 *
 * Read commands are always allowed. Mutating commands require BOTH a proposal
 * file and an explicit human approval phrase (`--approve I_APPROVE`).
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFlagsmithInstance } from "@flagsmith/flagsmith";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROPOSAL_PATH = join(HERE, "proposal.json");
const ENVIRONMENT_KEY = "ksztQFVDmAZWaofwQhZ2LZ";
const EXPERIMENT_ID = "1674";
const FEATURE_NAME = "pricing_variant";
const EXPERIMENTS_PATH = `api/v1/environments/${ENVIRONMENT_KEY}/experiments`;
const ADMIN_API = "https://api.flagsmith.com";

function parseJson(text) {
  const start = text.search(/[[{]/);
  if (start === -1) throw new Error(`No JSON in response: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start));
}

async function api(path, method = "GET") {
  const token = process.env.FLAGSMITH_API_TOKEN;
  if (token) {
    const response = await fetch(`${ADMIN_API}/${path}`, {
      method,
      headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Flagsmith ${method} ${path} failed (${response.status}): ${text.slice(0, 200)}`);
    return parseJson(text);
  }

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

  const result = spawnSync(command, args, {
    encoding: "utf8",
    env: process.env,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
    timeout: 15_000,
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "Flagsmith CLI failed").trim().slice(0, 400));
  }
  return parseJson(result.stdout);
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 || index + 1 >= process.argv.length ? fallback : process.argv[index + 1];
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function status() {
  const experiment = await api(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/`);
  const results = await api(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/results/`);
  print({
    experiment: {
      id: experiment.id,
      name: experiment.name,
      status: experiment.status,
      startedAt: experiment.started_at,
      endedAt: experiment.ended_at,
    },
    results: results.results ?? null,
    note: results.results === null
      ? "Flagsmith warehouse has not produced results yet. Exposure and conversion events are still collected."
      : "Results available in Flagsmith.",
  });
}

async function evaluate() {
  const parsedCount = Number(arg("count", "6"));
  const count = Math.max(1, Math.min(20, Math.floor(Number.isFinite(parsedCount) ? parsedCount : 6)));
  const client = createFlagsmithInstance();
  await client.init({ environmentID: ENVIRONMENT_KEY, fetch: globalThis.fetch });
  const assignments = [];

  for (let index = 0; index < count; index += 1) {
    const id = `agent_probe_${Date.now().toString(36)}_${index}`;
    await client.identify(id, { source: "agent_tool" }, true);
    const feature = client.getExperimentFlag(FEATURE_NAME);
    assignments.push({
      identifier: id,
      value: feature?.value ?? null,
      inExperiment: Boolean(feature?.experiment?.inExperiment),
    });
  }

  print({ feature: FEATURE_NAME, assignments, exposuresRecorded: false });
}

async function propose() {
  const experiment = await api(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/`);
  const action = arg("action", "pause");
  if (!["pause", "start"].includes(action)) {
    throw new Error("Unsupported action. Use --action pause or --action start.");
  }

  const proposal = {
    version: 1,
    experimentId: EXPERIMENT_ID,
    currentStatus: experiment.status,
    action,
    reason: arg("reason", "Agent recommendation pending human review"),
    createdAt: new Date().toISOString(),
    approvalPhrase: "I_APPROVE",
    consumed: false,
  };
  writeFileSync(PROPOSAL_PATH, `${JSON.stringify(proposal, null, 2)}\n`);

  print({
    ok: true,
    proposalPath: PROPOSAL_PATH,
    proposal,
    next: "node agent/flagsmith-agent.mjs apply --approve I_APPROVE",
    warning: "Nothing was changed in Flagsmith. Human approval is required.",
  });
}

async function apply() {
  if (arg("approve") !== "I_APPROVE") {
    throw new Error("Refusing to mutate: pass --approve I_APPROVE after a human reviews the proposal.");
  }

  const proposal = JSON.parse(readFileSync(PROPOSAL_PATH, "utf8"));
  const ageMinutes = (Date.now() - new Date(proposal.createdAt).getTime()) / 60000;
  if (!Number.isFinite(ageMinutes) || ageMinutes > 30) {
    throw new Error("Proposal is missing, malformed, or older than 30 minutes. Run `propose` again.");
  }
  if (proposal.experimentId !== EXPERIMENT_ID || !["pause", "start"].includes(proposal.action)) {
    throw new Error("Proposal targets an unsupported experiment or action.");
  }
  if (proposal.approvalPhrase !== "I_APPROVE" || proposal.consumed) {
    throw new Error("Proposal is invalid or already consumed. Run `propose` again.");
  }

  const live = await api(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/`);
  if (live.status !== proposal.currentStatus) {
    throw new Error("Experiment state changed since the proposal. Run `propose` again.");
  }

  const endpoint = proposal.action === "pause" ? "pause" : "start";
  const experiment = await api(`${EXPERIMENTS_PATH}/${EXPERIMENT_ID}/${endpoint}/`, "POST");
  writeFileSync(
    PROPOSAL_PATH,
    `${JSON.stringify({ ...proposal, consumed: true, consumedAt: new Date().toISOString() }, null, 2)}\n`,
  );
  print({
    ok: true,
    approvedBy: "human",
    action: proposal.action,
    reason: proposal.reason,
    status: experiment.status,
  });
}

const command = process.argv[2] ?? "status";
const commands = { status, evaluate, propose, apply };

try {
  if (!commands[command]) {
    throw new Error(`Unknown command "${command}". Available: ${Object.keys(commands).join(", ")}`);
  }
  await commands[command]();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
