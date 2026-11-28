# Signup Showdown

Built by Melwin Siril Joel ([@emanuelmsjv](https://github.com/Emanuelmsjv)).

I built this as **one Flagsmith project that enters three tracks**, not three separate demos. The question I wanted to answer was simple:

> Do people pick the annual plan more often when I show it first?

Flagsmith handles assignment, exposure tracking, and conversion events. My app handles the two pricing layouts, a local tally I can watch while traffic runs, and a refresh button that actually asks Flagsmith to recompute the result.

## What I entered

| Track | Prize | What I shipped |
|---|---|---|
| 01 — Experimentation | $2,000 | Multivariate experiment `1674`, metric `plan_selected`, 100% rollout, 50/50 split, simulated traffic, results panel, and a gated kill switch |
| 02 — AI Agent Tool | $1,000 | `agent/flagsmith-agent.mjs` + `agent/manifest.json`: status, evaluate, propose, apply — with a human approval gate |
| 04 — Agent Skill | $500 | `skills/flagsmith-experiment-ops/SKILL.md`: the short setup → instrument → simulate → control workflow I used |

I skipped Track 03 on purpose. I’d rather tell one clean story than submit four shallow demos.

## The Flagsmith setup I used

| Object | Value |
|---|---|
| Project | `56936` |
| Environment | Development · `ksztQFVDmAZWaofwQhZ2LZ` |
| Flag | `pricing_variant` (multivariate) |
| Control | `control` → monthly-first order |
| Treatment | `annual_first` → annual-first order |
| Metric | `plan_selected` · occurrence · higher is better |
| Experiment | `1674` · 116 enrolled · currently paused · 100% traffic · 50/50 split |

I gave `annual_first` an explicit key. Without that, Flagsmith doesn’t record exposures properly.

## Run it locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

The environment key in the code is public by design — the SDK has to send it from the browser. I never put an admin token in a `NEXT_PUBLIC_*` variable.

For server-side reads I use either:

```bash
npm install -g @flagsmith/cli
flagsmith login
```

or `FLAGSMITH_API_TOKEN` in `.env.local`.

The kill switch is disabled by default. To turn it on, I set `EXPERIMENT_CONTROL_TOKEN` in `.env.local`, restarted the app, and entered that same value in the modal after typing `PAUSE`. The route checks the request origin, requires the token on every mutation, rate-limits attempts, and returns generic errors to the browser.

## What the app actually does

1. I persist a browser-local visitor ID and identify it to Flagsmith before reading the flag.
2. `getExperimentFlag("pricing_variant")` records the exposure for enrolled identities.
3. Clicking a plan emits `plan_selected` with the same identifier, then I call `flushEvents()`.
4. The crowd simulator creates fresh identities; Flagsmith assigns them, and the app emits exposure + conversion events.
5. I keep the local tally separate from Flagsmith’s own result. The local numbers update instantly; the official numbers come from Flagsmith.
6. The kill switch needs both the typed phrase `PAUSE` and the server control token before experiment `1674` is paused.

## The agent tool

I wrapped the admin actions in a small CLI so an agent can operate the experiment without being able to change it silently:

```bash
npm run agent:status       # read experiment + results
npm run agent:evaluate     # resolve variants for transient probe identities
node agent/flagsmith-agent.mjs propose --action pause --reason "Guardrail breached"
node agent/flagsmith-agent.mjs apply --approve I_APPROVE
```

`propose` only writes `agent/proposal.json`. `apply` refuses stale, consumed, or out-of-date proposals and will not run without the exact approval phrase. The schemas are in `agent/manifest.json`.

## Headless simulation

I also made a terminal version of the same event pipeline:

```bash
npm run experiment:simulate 60
```

Outcomes use fixed propensities (36% annual, 26% monthly). Assignment is still done by Flagsmith — I only simulate the outcome.

## The Agent Skill

I packed what I learned into `skills/flagsmith-experiment-ops/SKILL.md`. It has the exact project IDs, CLI commands, SDK snippet, approval rules, and the troubleshooting notes I hit while building this. Copy that folder into an agent’s skills directory to use it.

## Layout

```text
src/app/page.tsx                     server entry
src/components/signup-showdown.tsx   client experiment UI + SDK events
src/app/api/experiment/*             status, results, refresh, gated kill switch
src/lib/flagsmith-admin.ts           server-side Admin API / CLI bridge
agent/                               tool manifest + approval-gated CLI
skills/flagsmith-experiment-ops/     installable Agent Skill
scripts/                             experiment payloads + headless simulator
```

## Design

I went with charcoal and coral, a fine grid texture, and italic Instrument Serif accents. The layout is inspired by Techyscouts and Casa di Solare. Space Grotesk carries the UI type; I wanted it to feel like a control room, not a generic dashboard.

## Demo video

I recorded a 48-second walkthrough at `https://www.youtube.com/watch?v=K8z-5q6r7qk`:

https://github.com/Emanuelmsjv/flagsmith-signup-showdown/raw/main/demo/signup-showdown-demo.mp4

It covers the hypothesis, live assignment, event instrumentation, simulated traffic, the agent tool, the approval gate, and the honest results state. I regenerate the slides with:

```bash
powershell -File scripts/create-demo-slides.ps1
```

## How I present it live (~2 minutes)

1. **0:00–0:15** — “This is Signup Showdown. One Flagsmith experiment, three tracks.”
2. **0:15–0:35** — I show the hypothesis and the 50/50 multivariate flag with the `plan_selected` metric.
3. **0:35–0:55** — I show the assigned variant, click a plan, and point to the exposure/conversion pair on the same identity.
4. **0:55–1:20** — I run 60 simulated identities, click **↻ Refresh Flagsmith**, and compare my local tally with Flagsmith’s counts.
5. **1:20–1:40** — I run the agent: `status`, `propose`, then show `apply` refusing without `I_APPROVE`.
6. **1:40–2:00** — I open the kill switch, type `PAUSE`, enter the server token, and explain why an agent can’t do that alone.

## Notes I want judges to see

- I learned that Flagsmith computes results **on demand**. My first refresh button only re-fetched the old payload, so it looked broken. I fixed it by calling `exposures/refresh/` and `results/refresh/` through a server route, then polling until `as_of` changed. Flagsmith allows one refresh every five minutes; during cooldown I show a note instead of pretending something happened.
- After 116 enrolled identities, Flagsmith reported `annual_first` at **+64.4% lift** with a **94% chance to be best**. The 95% credible interval was **-16.1% to 144.9%**, so I did **not** claim statistical certainty. The experiment later showed as paused with a rollout recommendation; I did not issue a pause from the agent tool.
- The traffic is simulated, and I say that out loud. Flagsmith still performs the assignment and records the events.
- I gated the kill switch three ways: typed `PAUSE` in the UI, a server-only control token on every mutation, and an approval phrase in the agent CLI.

## Links

- Hackathon: https://www.wemakedevs.org/hackathons/flagsmith
- Demo video: https://github.com/Emanuelmsjv/flagsmith-signup-showdown/raw/main/demo/signup-showdown-demo.mp4
- Repository: https://github.com/Emanuelmsjv/flagsmith-signup-showdown
