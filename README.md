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

Client-side flag evaluation needs only the public environment key already in the code. That key is public by design — the Flagsmith SDK has to send it from the browser. Never put an admin token in a `NEXT_PUBLIC_*` variable.

Server-side reads need either:

```bash
npm install -g @flagsmith/cli
flagsmith login
```

or `FLAGSMITH_API_TOKEN` in `.env.local`.

The kill switch is **disabled by default**. To enable it, set `EXPERIMENT_CONTROL_TOKEN` in `.env.local`, restart the app, and enter that same value in the approval modal after typing `PAUSE`. The route also checks the request origin, requires the token on every mutation, rate-limits attempts, and returns generic errors to the browser.

## What the app demonstrates

1. **Stable identity** — a browser-local visitor ID is persisted and identified to Flagsmith before the flag is read.
2. **Real exposure** — `getExperimentFlag("pricing_variant")` records `$flag_exposure` only for enrolled identities.
3. **Real conversion** — choosing a plan emits `plan_selected` with the same identifier, then calls `flushEvents()`.
4. **Simulated crowd** — the console generates fresh identities; Flagsmith assigns each one, and the app emits exposure + conversion events.
5. **Local readouts** — exposures, conversions, and lift update instantly; Flagsmith's own Bayesian results are polled separately and honestly shown as pending until the warehouse processes them.
6. **Kill switch** — a two-step modal requires both the typed phrase `PAUSE` and the server control token before the route pauses experiment `1674`.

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
src/app/api/experiment/*             status, results, refresh, human-gated kill switch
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
4. **0:55–1:20** — Run 60 simulated identities, click **↻ Refresh Flagsmith**, and show local tally beside the official exposures, conversions, and lift.
5. **1:20–1:40** — Run the agent tool: `status`, `propose`, then show that `apply` refuses without `I_APPROVE`.
6. **1:40–2:00** — Open the kill switch, type `PAUSE`, enter the server control token, and explain the two-person gate. Close on the three-track summary.

## Honest notes for judges

- Flagsmith computes experiment results **on demand**, not continuously. The app's **↻ Refresh Flagsmith** button now calls Flagsmith's `exposures/refresh/` and `results/refresh/` endpoints through a server route, then polls until the `as_of` timestamp changes. Flagsmith enforces a 5-minute cooldown; during cooldown the button returns the latest computed data with a visible note instead of silently doing nothing.
- With 116 enrolled identities, Flagsmith reported `annual_first` at **+64.4% lift** and **94% chance to be best**, with a 95% credible interval of **-16.1% to 144.9%**. Because the interval crosses zero, the app does not claim statistical certainty. The experiment later showed as paused with a rollout recommendation; no pause was issued by the agent tool.
- Simulated traffic is explicitly labeled as simulated. Flagsmith handles real assignment and event collection; the app supplies realistic outcomes for the demo.
- The kill switch is human-gated three ways: typed `PAUSE` in the UI, a server-only control token enforced on every mutation, and an approval phrase in the agent CLI. The agent also rejects stale, consumed, or out-of-date proposals.

## Links

- Hackathon: https://www.wemakedevs.org/hackathons/flagsmith
- Demo video: https://github.com/Emanuelmsjv/flagsmith-signup-showdown/raw/main/demo/signup-showdown-demo.mp4
- Repository: https://github.com/Emanuelmsjv/flagsmith-signup-showdown
