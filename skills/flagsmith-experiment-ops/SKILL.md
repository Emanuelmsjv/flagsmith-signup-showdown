---
name: flagsmith-experiment-ops
description: Operate a Flagsmith A/B experiment end to end — inspect flags, create metrics, launch experiments, instrument exposures and conversions, simulate traffic, read results, and pause or resume with a human approval gate. Use when a user asks to set up, debug, or control a Flagsmith experiment.
---

# Flagsmith Experiment Ops

Token-efficient workflow for the Signup Showdown experiment. Every mutating step requires explicit human approval.

## Fixed context

- Project: `56936`
- Environment: `ksztQFVDmAZWaofwQhZ2LZ` (Development)
- Feature: `pricing_variant` (multivariate)
- Control value: `control` → monthly-first UI
- Treatment value: `annual_first` → annual-first UI
- Metric: `plan_selected`, aggregation `occurrence`, direction `up`
- Experiment: `1674`, status `running`, 100% rollout, 50/50 split

## Rules

1. Read freely; mutate only after a human says exactly what to change.
2. Never set flag values from client code. The SDK reads only.
3. Use `createFlagsmithInstance()`, not `new Flagsmith()`.
4. Identify before evaluating an experiment. Exposure and conversion must use the same identifier.
5. Keep the approval phrase `I_APPROVE` for the CLI tool and `PAUSE` / `START` for the UI kill switch.
6. Assume Flagsmith results lag; the warehouse can take hours to process the first events.

## Setup

```bash
npm install -g @flagsmith/cli
flagsmith login
flagsmith init --project 56936
```

Alternatively set `FLAGSMITH_API_TOKEN` in the environment. Do not print or commit it.

## Read state

```bash
flagsmith api api/v1/projects/56936/features/ --json --jq '[.results[] | {id,name,type}]'
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiment-metrics/ --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/ --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/1674/results/ --json
```

Or use the repo tool:

```bash
node agent/flagsmith-agent.mjs status
node agent/flagsmith-agent.mjs evaluate --count 6
```

## Create a new experiment (when no experiment exists)

1. Create a multivariate flag with a keyed variation. Every variation needs a `key` or exposures are not recorded.

```bash
flagsmith api api/v1/projects/56936/features/ \
  --input scripts/create-feature.json --json
```

2. Create the metric from the exact event name the app emits.

```bash
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiment-metrics/ \
  --input scripts/create-metric.json --json
```

3. Create and start the experiment. The payload in `scripts/create-experiment.json` uses the feature id, metric id, 100% rollout, and a 50/50 split.

```bash
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/ \
  --input scripts/create-experiment.json --json
flagsmith api api/v1/environments/ksztQFVDmAZWaofwQhZ2LZ/experiments/<id>/start/ -X POST --json
```

## Instrument the app

Client SDK (`@flagsmith/flagsmith` 12.4.0+ required):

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

For simulated traffic, use a fresh identifier per visitor, then `getExperimentFlag()` and `trackEvent()` with that same identifier. Use `trackExposureEvent("pricing_variant", { identifier, value })` only when the identity is not enrolled in the experiment.

## Simulate traffic

Use the app console at `/` or:

```bash
npm run experiment:simulate
```

The demo uses fixed propensities (36% annual, 26% monthly) so the story stays honest: Flagsmith performs assignment; the app simulates outcomes.

## Pause, resume, and approve

UI: click **Kill switch** or **Resume experiment**, then type `PAUSE` or `START`. The server route rejects anything else.

CLI:

```bash
node agent/flagsmith-agent.mjs propose --action pause --reason "Lift interval crossed zero"
node agent/flagsmith-agent.mjs apply --approve I_APPROVE
```

`apply` refuses stale proposals older than 30 minutes and never runs without the exact approval phrase.

## Troubleshooting

- `getExperimentFlag` logs "not enrolled": the identity is not in the running experiment; check rollout, flag enabled state, and variation keys.
- No conversions: confirm the event name is exactly `plan_selected` and that `trackEvent` receives an identifier.
- No results: check `warehouse-connections/` status. A `pending_connection` state can take hours before the first event is processed.
- CLI 401: run `flagsmith login` again or refresh `FLAGSMITH_API_TOKEN`.
