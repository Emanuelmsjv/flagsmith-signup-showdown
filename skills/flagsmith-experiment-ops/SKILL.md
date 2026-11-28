---
name: flagsmith-experiment-ops
description: Operate a Flagsmith A/B experiment end to end — inspect flags, create metrics, launch experiments, instrument exposures and conversions, simulate traffic, read results, and pause or resume with a human approval gate. Use when a user asks to set up, debug, or control a Flagsmith experiment.
---

# Flagsmith Experiment Ops

This is the workflow I used for Signup Showdown: read what I need, prove the instrumentation, and ask a human before anything mutates.

## The setup I work against

- Project: `56936`
- Environment: `ksztQFVDmAZWaofwQhZ2LZ` (Development)
- Feature: `pricing_variant` (multivariate)
- Control: `control` → monthly-first UI
- Treatment: `annual_first` → annual-first UI
- Metric: `plan_selected`, aggregation `occurrence`, direction `up`
- Experiment: `1674` · 116 enrolled · currently paused · 100% rollout · 50/50 split

## Rules I follow

1. I read freely. I only mutate after a person says exactly what to change.
2. I never set flag values from client code. The SDK reads only.
3. I use `createFlagsmithInstance()`, not `new Flagsmith()`.
4. I identify before evaluating. Exposure and conversion must share one identifier.
5. I keep `I_APPROVE` for the CLI and `PAUSE` / `START` for the UI kill switch.
6. Flagsmith computes results on demand. I refresh through the server route.

## Setup

```bash
npm install -g @flagsmith/cli
flagsmith login
flagsmith init --project 56936
```

Or I set `FLAGSMITH_API_TOKEN` in the environment. I never print or commit it.

## Read state

```bash
flagsmith api api/v1/projects/56936/features/ --json --jq '[.results[] | {id,name,type}]'
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiment-metrics/ --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/ --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/1674/results/ --json
```

Or I use the repo tool:

```bash
node agent/flagsmith-agent.mjs status
node agent/flagsmith-agent.mjs evaluate --count 6
```

## If I need a new experiment

I create a keyed multivariate flag, then the metric from the exact event name. The payload in `scripts/create-experiment.json` uses the feature id, metric id, 100% rollout, and 50/50 split.

```bash
flagsmith api api/v1/projects/56936/features/ --input scripts/create-feature.json --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiment-metrics/ --input scripts/create-metric.json --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/ --input scripts/create-experiment.json --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/<id>/start/ -X POST --json
```

## Instrumentation

I need `@flagsmith/flagsmith` 12.4.0 or newer:

```ts
const client = createFlagsmithInstance()
await client.init({
  environmentID: "ksztQFVDmAZWaofwQhZ2LZ",
  enableEvents: true,
  eventProcessorConfig: { flushInterval: 2000 },
})
await client.identify(visitorId, { source: "signup-showdown" })

const feature = client.getExperimentFlag("pricing_variant") // records exposure
const variant = feature?.value // "control" | "annual_first"

client.trackEvent("plan_selected", {
  identifier: visitorId,
  value: 1,
  traits: { plan: "annual", assigned_variant: variant },
  metadata: { experiment_id: 1674 },
})
await client.flushEvents()
```

For simulated traffic I use a fresh identifier per visitor and the same identifier for both events. I only call `trackExposureEvent()` when the identity is not enrolled.

## Simulate traffic

I use the app console at `/`, or `npm run experiment:simulate`. Outcomes use fixed propensities (36% annual, 26% monthly): Flagsmith assigns, I simulate the outcome.

## Refresh results

I call the server route:

```bash
curl -X POST http://localhost:3000/api/experiment/refresh
```

It POSTs to `exposures/refresh/` and `results/refresh/`, then polls until `as_of` changes. Flagsmith allows one refresh every five minutes. A `429` is a cooldown, so I show the note and keep the last data.

## Pause, resume, and approve

In the UI I click **Kill switch** or **Resume experiment**, type `PAUSE` or `START`, and enter the server token. In the CLI:

```bash
node agent/flagsmith-agent.mjs propose --action pause --reason "Lift interval crossed zero"
node agent/flagsmith-agent.mjs apply --approve I_APPROVE
```

`apply` refuses stale, consumed, or out-of-date proposals and anything without the exact approval phrase.

## Troubleshooting

- “Not enrolled”: check rollout, flag enabled state, and variation keys.
- No conversions: check the event name `plan_selected` and the identifier.
- No results: call the refresh route once; on cooldown, show the last `as_of`.
- CLI `401`: run `flagsmith login` again or refresh `FLAGSMITH_API_TOKEN`.
