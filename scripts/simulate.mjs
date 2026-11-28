#!/usr/bin/env node

/** Headless simulated traffic generator for the Signup Showdown experiment. */

import { createFlagsmithInstance } from "@flagsmith/flagsmith";

const ENVIRONMENT_KEY = "ksztQFVDmAZWaofwQhZ2LZ";
const FEATURE_NAME = "pricing_variant";
const METRIC_NAME = "plan_selected";
const EXPERIMENT_ID = 1674;
const parsedCount = Number(process.argv[2] ?? process.env.COUNT ?? 40);
const count = Math.max(1, Math.min(500, Math.floor(Number.isFinite(parsedCount) ? parsedCount : 40)));

const client = createFlagsmithInstance();
await client.init({
  environmentID: ENVIRONMENT_KEY,
  enableEvents: true,
  eventProcessorConfig: { flushInterval: 2000 },
  fetch: globalThis.fetch,
});

const tally = {
  control: { exposures: 0, conversions: 0 },
  annual_first: { exposures: 0, conversions: 0 },
};

for (let index = 0; index < count; index += 1) {
  const id = `cli_sim_${Date.now().toString(36)}_${index}`;
  await client.identify(id, { source: "cli_simulation", helper: "scripts/simulate.mjs" }, true);

  const feature = client.getExperimentFlag(FEATURE_NAME);
  const value = String(feature?.value ?? "control");
  const key = value === "annual_first" ? "annual_first" : "control";
  tally[key].exposures += 1;

  const converts = Math.random() < (key === "annual_first" ? 0.36 : 0.26);
  if (converts) {
    client.trackEvent(METRIC_NAME, {
      identifier: id,
      value: 1,
      traits: { plan: key === "annual_first" ? "annual" : "monthly", assigned_variant: key },
      metadata: { experiment_id: EXPERIMENT_ID, source: "cli_simulation" },
    });
    tally[key].conversions += 1;
  }
}

await client.flushEvents();
await client.close(5000);

const rate = (bucket) => (bucket.exposures ? bucket.conversions / bucket.exposures : 0);
const monthly = rate(tally.control);
const annual = rate(tally.annual_first);
const lift = monthly > 0 ? ((annual - monthly) / monthly) * 100 : 0;

process.stdout.write(`${JSON.stringify({
  experimentId: EXPERIMENT_ID,
  simulated: count,
  tally,
  observed: {
    monthlyFirstRate: monthly,
    annualFirstRate: annual,
    liftPercent: lift,
  },
  note: "Flagsmith assigned variants and collected events; outcomes are simulated.",
}, null, 2)}\n`);
