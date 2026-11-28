# Signup Showdown

A multi-track Flagsmith hackathon entry: a real A/B experiment, an agent-callable control tool, and an installable Agent Skill — built around one question:

> Does showing the annual plan first increase plan selection versus monthly-first?

Flagsmith owns assignment, exposure tracking, and conversion events. The app owns the two pricing experiences and a local, transparent tally while Flagsmith's warehouse catches up.

## Track coverage

| Track | Prize | What ships |
|---|---|---|
| 01 — Experimentation | $2,000 | Running multivariate experiment `1674`, metric `plan_selected`, 100% rollout, 50/50 split, simulated traffic, results panel, kill switch |
| 02 — AI Agent Tool | $1,000 | `agent/flagsmith-agent.mjs` + `agent/manifest.json`: read, evaluate, propose, apply — with a human approval gate |
| 04 — Agent Skill | $500 | `skills/flagsmith-experiment-ops/SKILL.md`: a token-efficient setup → instrument → simulate → control workflow |

Track 03 is intentionally skipped; one strong experiment story is better than four shallow demos.

## Live Flagsmith configuration

| Object | Value |
|---|---|
| Project | `56936` |
| Environment | Development · `ksztQFVDmAZWaofwQhZ2LZ` |
| Flag | `pricing_variant` (multivariate) |
| Control | `control` → monthly-first order |
| Treatment | `annual_first` → annual-first order |
| Metric | `plan_selected` · occurrence · higher is better |
| Experiment | `1674` · running · 100% traffic · 50/50 split |

The variation `annual_first` has an explicit key, so exposures are recorded correctly.

## Quick start

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000.

Client-side flag evaluation needs only the public environment key already in the code. Server-side experiment control needs either:

```bash
npm install -g @flagsmith/cli
flagsmith login
```

or `FLAGSMITH_API_TOKEN` in `.env`.

## What the app demonstrates

1. **Stable identity** — a browser-local visitor ID is persisted and identified to Flagsmith before the flag is read.
2. **Real exposure** — `getExperimentFlag("pricing_variant")` records `$flag_exposure` only for enrolled identities.
3. **Real conversion** — choosing a plan emits `plan_selected` with the same identifier, then calls `flushEvents()`.
4. **Simulated crowd** — the console generates fresh identities; Flagsmith assigns each one, and the app emits exposure + conversion events.
5. **Local readouts** — exposures, conversions, and lift update instantly; Flagsmith's own Bayesian results are polled separately and honestly shown as pending until the warehouse processes them.
6. **Kill switch** — a two-step modal requires the typed phrase `PAUSE` before the server route pauses experiment `1674`.

## Agent tool

```bash
npm run agent:status       # read experiment + results
npm run agent:evaluate     # resolve variants for transient probe identities
node agent/flagsmith-agent.mjs propose --action pause --reason "Guardrail breached"
node agent/flagsmith-agent.mjs apply --approve I_APPROVE
```

`propose` only writes `agent/proposal.json`. `apply` refuses stale proposals and refuses to run without the exact human approval phrase. See `agent/manifest.json` for tool schemas.

## Headless simulation

```bash
npm run experiment:simulate 60
```

This uses the same SDK event pipeline. Outcomes are simulated with fixed propensities (36% annual, 26% monthly); assignment is still done by Flagsmith.

## Agent Skill

Copy `skills/flagsmith-experiment-ops/` into an agent's skills directory. The skill includes the exact project IDs, CLI commands, SDK instrumentation snippet, approval rules, and troubleshooting notes discovered while building this project.

## Architecture

```text
src/app/page.tsx                     server entry
src/components/signup-showdown.tsx   client experiment UI + SDK events
src/app/api/experiment/*             status, results, human-gated kill switch
src/lib/flagsmith-admin.ts           server-side Admin API / CLI bridge
agent/                               tool manifest + approval-gated CLI
skills/flagsmith-experiment-ops/     installable Agent Skill
scripts/                             experiment payloads + headless simulator
```

## Design

Editorial charcoal/coral treatment inspired by Techyscouts, with Instrument Serif italic accents in the spirit of Casa di Solare. Space Grotesk carries the typography; a fine grid texture keeps the "control room" feel without burying the experiment.

## Demo video

A 55-second walkthrough is committed at `demo/signup-showdown-demo.mp4` and available publicly here:

https://github.com/Emanuelmsjv/flagsmith-signup-showdown/raw/main/demo/signup-showdown-demo.mp4

It covers the hypothesis, live assignment, event instrumentation, simulated traffic, the agent tool, the human approval gate, and the honest results state. The slides are regenerated with `powershell -File scripts/create-demo-slides.ps1`.

## Live demo script (~2 minutes)

1. **0:00–0:15** — "This is Signup Showdown. One Flagsmith experiment enters three hackathon tracks."
2. **0:15–0:35** — Show the hypothesis and experiment status; point to the 50/50 multivariate flag and `plan_selected` metric.
3. **0:35–0:55** — Show the assigned variant, click a plan, and explain the exposure/conversion pair with the same identifier.
4. **0:55–1:20** — Run 60 simulated identities; show exposures, conversions, lift, and the event stream.
5. **1:20–1:40** — Run the agent tool: `status`, `propose`, then show that `apply` refuses without `I_APPROVE`.
6. **1:40–2:00** — Open the kill switch, type `PAUSE`, and explain the typed human gate. Close on the three-track summary.

## Honest notes for judges

- Results can take hours because the Flagsmith warehouse was still `pending_connection` during the build. The app shows that status instead of faking statistical significance.
- Simulated traffic is explicitly labeled as simulated. Flagsmith handles real assignment and event collection; the app supplies realistic outcomes for the demo.
- The kill switch is human-gated twice: typed confirmation in the UI, and an approval phrase in the agent CLI.

## Links

- Hackathon: https://www.wemakedevs.org/hackathons/flagsmith
- Demo video: https://github.com/Emanuelmsjv/flagsmith-signup-showdown/raw/main/demo/signup-showdown-demo.mp4
- Repository: https://github.com/Emanuelmsjv/flagsmith-signup-showdown
