"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFlagsmithInstance } from "@flagsmith/flagsmith";

const ENVIRONMENT_KEY = "ksztQFVDmAZWaofwQhZ2LZ";
const EXPERIMENT_ID = 1674;
const EXPERIMENT_NAME = "Pricing layout showdown";
const FEATURE_NAME = "pricing_variant";
const METRIC_NAME = "plan_selected";
const STORAGE_KEY = "signup-showdown:visitor";

type Bucket = "Monthly first" | "Annual first";
type Stat = { exposures: number; conversions: number };
type LedgerRow = { id: string; bucket: Bucket; plan: string; converted: boolean };
type Official = {
  id?: number;
  name?: string;
  status?: string;
  startedAt?: string | null;
  feature?: string;
  error?: string;
};

type RefreshData = {
  results?: unknown;
  refresh?: { requested: boolean; cooldownSeconds?: number };
  error?: string;
};

type OfficialSummary = {
  asOf: string | null;
  controlN: number | null;
  controlConversions: number | null;
  annualN: number | null;
  annualConversions: number | null;
  lift: number | null;
  chance: number | null;
  ciLow: number | null;
  ciHigh: number | null;
};

type ExperimentFeature = {
  enabled: boolean;
  value: unknown;
  variant?: string;
  experiment?: { id: number; name: string; inExperiment: boolean };
};

type FlagsmithClient = ReturnType<typeof createFlagsmithInstance>;

const emptyStats = (): Record<Bucket, Stat> => ({
  "Monthly first": { exposures: 0, conversions: 0 },
  "Annual first": { exposures: 0, conversions: 0 },
});

function makeVisitorId(prefix = "visitor") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeVariant(raw: unknown): Bucket {
  return String(raw ?? "") === "annual_first" ? "Annual first" : "Monthly first";
}

function rate(stat: Stat) {
  return stat.exposures ? stat.conversions / stat.exposures : 0;
}

function pct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function shortId(id: string) {
  return id.length > 18 ? `${id.slice(0, 10)}…${id.slice(-5)}` : id;
}

function summarizeResults(value: unknown): OfficialSummary {
  const result = value as {
    as_of?: unknown;
    payload?: {
      metrics?: Array<{
        variants?: Record<string, { n?: number; sum?: number }>;
        inference?: Record<string, { lift?: number; chance_to_win?: number; ci_low?: number; ci_high?: number }>;
      }>;
    };
  } | null;
  const metric = result?.payload?.metrics?.[0];
  const variants = metric?.variants ?? {};
  const inference = metric?.inference?.annual_first;
  const numberOrNull = (input: unknown) => (typeof input === "number" ? input : null);

  return {
    asOf: typeof result?.as_of === "string" ? result.as_of : null,
    controlN: numberOrNull(variants.control?.n),
    controlConversions: numberOrNull(variants.control?.sum),
    annualN: numberOrNull(variants.annual_first?.n),
    annualConversions: numberOrNull(variants.annual_first?.sum),
    lift: numberOrNull(inference?.lift),
    chance: numberOrNull(inference?.chance_to_win),
    ciLow: numberOrNull(inference?.ci_low),
    ciHigh: numberOrNull(inference?.ci_high),
  };
}

export default function SignupShowdown() {
  const clientRef = useRef<FlagsmithClient | null>(null);
  const bootedRef = useRef(false);
  const [visitorId, setVisitorId] = useState("—");
  const [bucket, setBucket] = useState<Bucket>("Monthly first");
  const [rawVariant, setRawVariant] = useState("loading");
  const [inExperiment, setInExperiment] = useState(false);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [stats, setStats] = useState<Record<Bucket, Stat>>(emptyStats);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [simulating, setSimulating] = useState(false);
  const [simCount, setSimCount] = useState(60);
  const [simProgress, setSimProgress] = useState(0);
  const [official, setOfficial] = useState<Official>({});
  const [results, setResults] = useState<unknown>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [killOpen, setKillOpen] = useState(false);
  const [killPhrase, setKillPhrase] = useState("");
  const [controlToken, setControlToken] = useState("");
  const [killBusy, setKillBusy] = useState(false);
  const [killError, setKillError] = useState<string | null>(null);

  const pushLog = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    setLogs((previous) => [`${time}  ${message}`, ...previous].slice(0, 8));
  }, []);

  const loadOfficial = useCallback(async () => {
    try {
      const response = await fetch("/api/experiment", { cache: "no-store" });
      const data = (await response.json()) as Official;
      if (!response.ok) throw new Error(data.error ?? "Unable to read experiment");
      setOfficial(data);
    } catch (error) {
      setOfficial({ error: error instanceof Error ? error.message : "Unable to read experiment" });
    }
  }, []);

  const loadResults = useCallback(async () => {
    try {
      setResultsError(null);
      const response = await fetch("/api/experiment/results", { cache: "no-store" });
      const data = (await response.json()) as { results?: unknown; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Unable to read results");
      setResults(data.results ?? null);
    } catch (error) {
      setResultsError(error instanceof Error ? error.message : "Unable to read results");
    }
  }, []);

  const refreshFlagsmith = useCallback(async () => {
    setRefreshing(true);
    setRefreshNote(null);
    try {
      const response = await fetch("/api/experiment/refresh", { method: "POST", cache: "no-store" });
      const data = (await response.json()) as RefreshData;
      if (!response.ok) throw new Error(data.error ?? "Unable to refresh results");
      setResults(data.results ?? null);
      await loadOfficial();
      if (data.refresh && !data.refresh.requested) {
        const seconds = data.refresh.cooldownSeconds;
        setRefreshNote(
          seconds
            ? `Flagsmith refresh is cooling down (${seconds}s). Showing the latest computed results.`
            : "Flagsmith refreshed recently. Showing the latest computed results.",
        );
      } else {
        setRefreshNote("Flagsmith recomputed the latest results.");
        pushLog("Requested fresh Flagsmith results");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to refresh results";
      setRefreshNote(message);
      pushLog(`Refresh failed · ${message}`);
    } finally {
      setRefreshing(false);
    }
  }, [loadOfficial, pushLog]);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    const boot = async () => {
      try {
        let id = window.localStorage.getItem(STORAGE_KEY);
        if (!id) {
          id = makeVisitorId("demo");
          window.localStorage.setItem(STORAGE_KEY, id);
        }
        setVisitorId(id);

        const client = createFlagsmithInstance();
        await client.init({
          environmentID: ENVIRONMENT_KEY,
          enableEvents: true,
          eventProcessorConfig: { flushInterval: 2000 },
        });
        await client.identify(id, {
          source: "signup-showdown",
          surface: "web",
          experiment: "pricing_layout_showdown",
        });

        const feature = client.getExperimentFlag(FEATURE_NAME) as ExperimentFeature | null;
        const assigned = normalizeVariant(feature?.value);
        setBucket(assigned);
        setRawVariant(String(feature?.value ?? "unavailable"));
        setInExperiment(Boolean(feature?.experiment?.inExperiment));
        clientRef.current = client;

        if (feature?.experiment?.inExperiment) {
          setStats((previous) => ({
            ...previous,
            [assigned]: { ...previous[assigned], exposures: previous[assigned].exposures + 1 },
          }));
        }
        await client.flushEvents();
        pushLog(`Exposure recorded · ${id} → ${assigned} (${String(feature?.value ?? "unknown")})`);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Flagsmith init failed";
        setInitError(message);
        pushLog(`Init failed · ${message}`);
      } finally {
        setReady(true);
      }
    };

    void boot();
    void loadOfficial();
    void loadResults();
  }, [loadOfficial, loadResults, pushLog]);

  const selectPlan = useCallback(
    async (plan: "monthly" | "annual") => {
      const client = clientRef.current;
      if (!client || visitorId === "—") return;

      const planLabel = plan === "annual" ? "Annual · $8/mo" : "Monthly · $12/mo";
      client.trackEvent(METRIC_NAME, {
        identifier: visitorId,
        value: 1,
        traits: { plan, assigned_variant: bucket },
        metadata: { experiment_id: EXPERIMENT_ID, source: "live_pricing_card" },
      });
      await client.flushEvents();

      setStats((previous) => ({
        ...previous,
        [bucket]: {
          ...previous[bucket],
          conversions: previous[bucket].conversions + 1,
        },
      }));
      setLedger((previous) =>
        [{ id: visitorId, bucket, plan: planLabel, converted: true }, ...previous].slice(0, 8),
      );
      pushLog(`plan_selected · ${shortId(visitorId)} chose ${planLabel}`);
    },
    [bucket, pushLog, visitorId],
  );

  const simulate = useCallback(async () => {
    const client = clientRef.current;
    if (!client || simulating) return;

    const total = Math.max(1, Math.min(500, simCount));
    setSimulating(true);
    setSimProgress(0);
    pushLog(`Starting simulated traffic · ${total} identities`);

    try {
      for (let index = 0; index < total; index += 1) {
        const id = makeVisitorId("sim");
        await client.identify(id, {
          source: "simulated_traffic",
          cohort: "signup-showdown-demo",
        });

        const feature = client.getExperimentFlag(FEATURE_NAME) as ExperimentFeature | null;
        const assigned = normalizeVariant(feature?.value);

        client.trackExposureEvent(FEATURE_NAME, {
          identifier: id,
          value: String(feature?.value ?? "control"),
          metadata: { experiment_id: EXPERIMENT_ID, source: "simulated_traffic" },
        });

        const converts = Math.random() < (assigned === "Annual first" ? 0.36 : 0.26);
        if (converts) {
          const plan = assigned === "Annual first" ? "annual" : "monthly";
          client.trackEvent(METRIC_NAME, {
            identifier: id,
            value: 1,
            traits: { plan, assigned_variant: assigned },
            metadata: { experiment_id: EXPERIMENT_ID, source: "simulated_traffic" },
          });
        }

        setStats((previous) => ({
          ...previous,
          [assigned]: {
            exposures: previous[assigned].exposures + 1,
            conversions: previous[assigned].conversions + (converts ? 1 : 0),
          },
        }));

        if (index < 3) {
          setLedger((previous) =>
            [{ id, bucket: assigned, plan: converts ? "selected" : "bounced", converted: converts }, ...previous].slice(0, 8),
          );
        }

        if ((index + 1) % 10 === 0) await client.flushEvents();
        setSimProgress(index + 1);
      }

      await client.flushEvents();
      pushLog(`Flushed ${total} simulated identities · ${METRIC_NAME}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Simulation failed";
      pushLog(`Simulation failed · ${message}`);
    } finally {
      setSimulating(false);
    }
  }, [pushLog, simCount, simulating]);

  const resetTally = useCallback(() => {
    setStats(emptyStats());
    setLedger([]);
    setSimProgress(0);
    pushLog("Local tally reset (Flagsmith experiment unchanged)");
  }, [pushLog]);

  const runKillSwitch = useCallback(async () => {
    const action = official.status === "paused" ? "start" : "pause";
    const phrase = action === "pause" ? "PAUSE" : "START";
    if (killPhrase !== phrase) {
      setKillError(`Type ${phrase} to confirm.`);
      return;
    }

    setKillBusy(true);
    setKillError(null);
    try {
      const response = await fetch("/api/experiment/kill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-control-token": controlToken,
        },
        body: JSON.stringify({ action, confirm: killPhrase }),
      });
      const data = (await response.json()) as { status?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Experiment control failed");
      await loadOfficial();
      pushLog(`Human-approved kill switch · experiment ${action === "pause" ? "paused" : "resumed"}`);
      setKillOpen(false);
      setKillPhrase("");
      setControlToken("");
    } catch (error) {
      setKillError(error instanceof Error ? error.message : "Experiment control failed");
    } finally {
      setKillBusy(false);
    }
  }, [controlToken, killPhrase, loadOfficial, official.status, pushLog]);

  const monthly = stats["Monthly first"];
  const annual = stats["Annual first"];
  const monthlyRate = rate(monthly);
  const annualRate = rate(annual);
  const lift = monthlyRate > 0 ? ((annualRate - monthlyRate) / monthlyRate) * 100 : 0;
  const totalExposures = monthly.exposures + annual.exposures;
  const totalConversions = monthly.conversions + annual.conversions;
  const officialSummary = useMemo(() => summarizeResults(results), [results]);

  const plans = useMemo(() => {
    const monthlyPlan = {
      key: "monthly" as const,
      name: "Monthly",
      price: "$12",
      cadence: "/ month",
      note: "Flexible. Cancel anytime.",
      features: ["All core features", "Community support", "Cancel anytime"],
    };
    const annualPlan = {
      key: "annual" as const,
      name: "Annual",
      price: "$8",
      cadence: "/ month, billed yearly",
      note: "Save $48 every year.",
      features: ["All core features", "Priority support", "Two months free"],
    };
    return bucket === "Annual first" ? [annualPlan, monthlyPlan] : [monthlyPlan, annualPlan];
  }, [bucket]);

  const statusLabel = official.error
    ? "STATUS UNAVAILABLE"
    : (official.status ?? "loading").toUpperCase();
  const isPaused = official.status === "paused";

  return (
    <>
      <main className="min-h-screen overflow-hidden bg-ink text-cream">
        <div className="grid-lines pointer-events-none fixed inset-0 opacity-60" />
        <div className="relative mx-auto max-w-6xl px-6 md:px-10">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 py-6">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-coral font-bold text-ink">F</span>
              <div>
                <p className="micro leading-tight">Toggle Wars</p>
                <p className="text-[0.65rem] tracking-[0.2em] text-white/40">FLAGSMITH · EXPERIMENTATION</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="micro hidden text-white/35 sm:block">EXPERIMENT 1674</span>
              <span className="pill">
                <span className={`dot ${statusLabel === "RUNNING" ? "dot-live" : ""}`} />
                {statusLabel}
              </span>
            </div>
          </header>

          <section className="py-14 md:py-20">
            <p className="micro mb-6 text-coral">{"// Track 01 · A/B experiment"}</p>
            <h1 className="display text-5xl sm:text-6xl md:text-8xl">
              Pricing
              <br />
              <span className="serif-accent text-coral text-[1.05em]">Showdown.</span>
            </h1>
            <div className="mt-8 grid gap-8 md:grid-cols-[1.2fr_0.8fr] md:items-end">
              <p className="max-w-2xl text-base leading-relaxed text-cream/65">
                Hypothesis: showing the <span className="text-paper">annual plan first</span> increases{" "}
                <span className="font-mono text-amber">{METRIC_NAME}</span> by at least 10% versus
                monthly-first. Flagsmith decides the order; every exposure and conversion is
                recorded against a stable identity.
              </p>
              <div className="flex flex-wrap gap-3 md:justify-end">
                <button
                  className="btn-ghost"
                  onClick={() => void refreshFlagsmith()}
                  disabled={refreshing}
                >
                  {refreshing ? "↻ Refreshing…" : "↻ Refresh Flagsmith"}
                </button>
                <button
                  className="btn-danger"
                  onClick={() => setKillOpen(true)}
                  disabled={!ready || Boolean(official.error)}
                >
                  {isPaused ? "Resume experiment" : "Kill switch"}
                </button>
              </div>
            </div>
          </section>

          {initError && (
            <div className="mb-10 rounded-xl border border-coral/40 bg-coral/10 p-4 text-sm text-coral">
              Flagsmith connection error: {initError}
            </div>
          )}

          <section className="mb-14 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Local exposures" value={totalExposures.toLocaleString()} sub={`${shortId(visitorId)} assigned ${bucket}`} />
            <StatCard label="Local conversions" value={totalConversions.toLocaleString()} sub={`metric · ${METRIC_NAME}`} />
            <StatCard label="Observed lift" value={`${lift >= 0 ? "+" : ""}${lift.toFixed(1)}%`} sub="annual vs monthly-first" accent />
            <StatCard
              label="Flagsmith results"
              value={results === null ? "PENDING" : "READY"}
              sub={resultsError ? resultsError.slice(0, 42) : officialSummary.asOf ? `as of ${officialSummary.asOf.slice(11, 16)} UTC` : "click refresh to compute"}
            />
          </section>

          <section className="mb-16 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="panel p-6 md:p-8">
              <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="micro text-coral">01 / Your live assignment</p>
                  <h2 className="display mt-3 text-3xl">You are in the {bucket.toLowerCase()} arm.</h2>
                </div>
                <span className="tag">{rawVariant}</span>
              </div>

              <div className="mb-7 grid gap-3 sm:grid-cols-3 text-sm">
                <Meta label="Identity" value={shortId(visitorId)} />
                <Meta label="Flag" value={FEATURE_NAME} />
                <Meta label="In experiment" value={inExperiment ? "YES" : "NO"} />
              </div>

              <div className="space-y-4">
                {plans.map((plan, index) => {
                  const featured = bucket === "Annual first" ? plan.key === "annual" : plan.key === "monthly";
                  return (
                    <button
                      key={plan.key}
                      onClick={() => void selectPlan(plan.key)}
                      disabled={!ready}
                      className={`plan-row ${featured ? "plan-featured" : ""}`}
                    >
                      <div className="flex flex-1 items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="micro text-white/35">0{index + 1}</span>
                            <span className="display text-xl">{plan.name}</span>
                            {featured && <span className="tag tag-small">SHOWN FIRST</span>}
                          </div>
                          <p className="mt-2 text-xs text-cream/55">{plan.note}</p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            {plan.features.map((feature) => (
                              <span key={feature} className="mini-pill">{feature}</span>
                            ))}
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="serif-accent text-4xl text-coral">{plan.price}</p>
                          <p className="text-[0.65rem] text-white/40">{plan.cadence}</p>
                          <span className="mt-4 inline-block text-xs font-semibold text-paper">
                            Choose {plan.name} →
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-5 text-xs leading-relaxed text-white/35">
                Clicking a plan emits <span className="font-mono text-amber">{METRIC_NAME}</span> with
                the same identifier as the exposure, then flushes the event buffer.
              </p>
            </div>

            <div className="panel p-6 md:p-8">
              <p className="micro text-coral">02 / Experiment console</p>
              <h2 className="display mt-3 text-3xl">Simulate the crowd.</h2>
              <p className="mt-3 text-sm leading-relaxed text-cream/60">
                No real users required. Each simulated identity is identified, exposed through
                Flagsmith, and may convert using a fixed demo propensity (36% annual, 26% monthly).
              </p>

              <div className="mt-7 flex flex-wrap items-end gap-3">
                <label className="flex-1">
                  <span className="micro mb-2 block text-white/35">Identities</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={simCount}
                    onChange={(event) => setSimCount(Number(event.target.value))}
                    className="field"
                  />
                </label>
                <button className="btn-primary" onClick={() => void simulate()} disabled={simulating || !ready}>
                  {simulating ? `Running ${simProgress}/${simCount}` : "Run traffic"}
                </button>
                <button className="btn-ghost" onClick={resetTally}>Reset tally</button>
              </div>

              {simulating && (
                <div className="bar-track mt-5">
                  <div className="bar-fill" style={{ width: `${Math.min(100, (simProgress / simCount) * 100)}%` }} />
                </div>
              )}

              <div className="mt-8 space-y-5">
                <BucketBar label="Monthly first" stat={monthly} max={Math.max(1, totalExposures)} />
                <BucketBar label="Annual first" stat={annual} max={Math.max(1, totalExposures)} />
              </div>

              <div className="mt-8 rounded-xl border border-white/10 bg-black/30 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="micro text-white/35">Event stream</p>
                  <span className="text-[0.65rem] text-white/30">latest 8</span>
                </div>
                <div className="space-y-2 font-mono text-[0.7rem] leading-relaxed text-amber/85">
                  {logs.length === 0 ? (
                    <p className="text-white/25">Waiting for first event…</p>
                  ) : (
                    logs.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="mb-16 grid gap-6 lg:grid-cols-2">
            <div className="panel p-6 md:p-8">
              <p className="micro text-coral">03 / Flagsmith source of truth</p>
              <h2 className="display mt-3 text-3xl">Live configuration.</h2>
              <pre className="mt-6 overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-5 text-xs leading-relaxed text-amber/90">
{JSON.stringify({
  project: 56936,
  environment: "development",
  experiment: { id: 1674, name: official.name ?? EXPERIMENT_NAME, status: official.status ?? "unknown" },
  flag: { key: FEATURE_NAME, assigned: rawVariant },
  metric: { name: METRIC_NAME, aggregation: "occurrence", direction: "up" },
  startedAt: official.startedAt ?? null,
}, null, 2)}
              </pre>
              <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4 text-xs leading-relaxed text-cream/65">
                {officialSummary.controlN !== null ? (
                  <>
                    <p className="micro text-amber">Official Bayesian result</p>
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Meta label="Control" value={`${officialSummary.controlConversions ?? "—"}/${officialSummary.controlN}`} />
                      <Meta label="Annual first" value={`${officialSummary.annualConversions ?? "—"}/${officialSummary.annualN ?? "—"}`} />
                      <Meta label="Lift" value={officialSummary.lift === null ? "—" : pct(officialSummary.lift)} />
                      <Meta label="Chance to win" value={officialSummary.chance === null ? "—" : pct(officialSummary.chance)} />
                    </div>
                    <p className="mt-3 text-cream/50">
                      95% credible interval:{" "}
                      {officialSummary.ciLow === null || officialSummary.ciHigh === null
                        ? "not available yet"
                        : `${pct(officialSummary.ciLow)} to ${pct(officialSummary.ciHigh)}`}
                    </p>
                  </>
                ) : (
                  <p>Official Bayesian results: not available yet. Click Refresh Flagsmith to compute them.</p>
                )}
                {refreshNote && <p className="mt-3 text-amber/80">{refreshNote}</p>}
                {resultsError && <p className="mt-3 text-coral">{resultsError}</p>}
              </div>
            </div>

            <div className="panel p-6 md:p-8">
              <p className="micro text-coral">04 / Agent-ready workflow</p>
              <h2 className="display mt-3 text-3xl">Tool, not theatre.</h2>
              <p className="mt-3 text-sm leading-relaxed text-cream/60">
                The same experiment is operable by an AI agent through a narrow CLI tool and an
                installable Agent Skill. Every mutating command requires a typed human approval.
              </p>
              <div className="mt-6 space-y-3 font-mono text-xs">
                <CodeLine command="node agent/flagsmith-agent.mjs status" />
                <CodeLine command="node agent/flagsmith-agent.mjs evaluate" />
                <CodeLine command="node agent/flagsmith-agent.mjs propose --winner annual_first" />
                <CodeLine command="node agent/flagsmith-agent.mjs apply --approve I_APPROVE" />
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <Meta label="Track 02" value="AI agent tool" />
                <Meta label="Track 04" value="Agent Skill" />
              </div>
            </div>
          </section>

          <section className="mb-16">
            <p className="micro mb-4 text-white/35">05 / Recent identity ledger (local demo)</p>
            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.04] text-white/35">
                  <tr>
                    <th className="px-4 py-3 font-normal">Identity</th>
                    <th className="px-4 py-3 font-normal">Variant</th>
                    <th className="px-4 py-3 font-normal">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-5 text-white/25">No identities yet.</td></tr>
                  ) : (
                    ledger.map((row, index) => (
                      <tr key={`${row.id}-${index}`} className="border-t border-white/5">
                        <td className="px-4 py-3 font-mono text-amber/80">{shortId(row.id)}</td>
                        <td className="px-4 py-3">{row.bucket}</td>
                        <td className="px-4 py-3 text-cream/60">{row.plan}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 py-8 text-xs text-white/35">
            <p className="micro">Signup Showdown · built for the Flagsmith Experimentation Hackathon</p>
            <p className="font-mono">project 56936 · env development · experiment 1674</p>
          </footer>
        </div>
      </main>

      {killOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm experiment control">
          <div className="modal-card">
            <p className="micro text-coral">{"// Human approval gate"}</p>
            <h3 className="display mt-4 text-3xl">
              {isPaused ? "Resume" : "Pause"} experiment 1674?
            </h3>
            <p className="mt-4 text-sm leading-relaxed text-cream/60">
              This calls the Flagsmith Admin API through the server route. A person must type the
              exact phrase and enter the server control token; the token is never logged or stored.
            </p>
            <label className="mt-6 block">
              <span className="micro mb-2 block text-white/35">
                Type {isPaused ? "START" : "PAUSE"} to confirm
              </span>
              <input
                className="field"
                value={killPhrase}
                onChange={(event) => setKillPhrase(event.target.value)}
                placeholder={isPaused ? "START" : "PAUSE"}
                autoFocus
              />
            </label>
            <label className="mt-4 block">
              <span className="micro mb-2 block text-white/35">Admin control token</span>
              <input
                className="field"
                type="password"
                value={controlToken}
                onChange={(event) => setControlToken(event.target.value)}
                placeholder="From EXPERIMENT_CONTROL_TOKEN"
                autoComplete="off"
              />
            </label>
            {killError && <p className="mt-3 text-xs text-coral">{killError}</p>}
            <div className="mt-7 flex justify-end gap-3">
              <button className="btn-ghost" onClick={() => { setKillOpen(false); setKillPhrase(""); setControlToken(""); setKillError(null); }}>
                Cancel
              </button>
              <button className="btn-danger" onClick={() => void runKillSwitch()} disabled={killBusy}>
                {killBusy ? "Applying…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StatCard({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className="bg-ink p-6">
      <p className="micro text-white/35">{label}</p>
      <p className={`serif-accent mt-3 text-4xl ${accent ? "text-coral" : "text-paper"}`}>{value}</p>
      <p className="mt-2 truncate text-[0.7rem] text-white/35">{sub}</p>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
      <p className="micro text-[0.6rem] text-white/30">{label}</p>
      <p className="mt-2 truncate font-mono text-xs text-amber/85">{value}</p>
    </div>
  );
}

function BucketBar({ label, stat, max }: { label: string; stat: Stat; max: number }) {
  const conversionRate = rate(stat);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="text-cream/70">{label}</span>
        <span className="font-mono text-white/45">
          {stat.conversions}/{stat.exposures} · {pct(conversionRate)}
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${(stat.exposures / max) * 100}%` }} />
      </div>
    </div>
  );
}

function CodeLine({ command }: { command: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/30 px-4 py-3">
      <span className="text-coral">$</span>
      <code className="truncate text-cream/75">{command}</code>
    </div>
  );
}
