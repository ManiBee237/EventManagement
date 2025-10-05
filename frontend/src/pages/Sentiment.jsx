// src/pages/Sentiment.jsx
import React, { useMemo, useState } from "react";
import Card from "../components/Card";
import Spinner from "../components/Spinner";
import { postJSON, API_URL } from "../lib/api"; // shared helper if you added it; else keep your local postJSON

// -------- small helpers --------
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));

function Progress({ value = 0 }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="w-full h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-white/30 to-white/60" style={{ width: `${v}%` }} />
    </div>
  );
}
function Badge({ children }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-[11px] font-medium border border-white/10 bg-white/5 text-[var(--color-subtle)]">
      {children}
    </span>
  );
}
function parseCSV(text) {
  // accepts 1-3 columns: text[,channel][,date]
  // header optional; comma-separated
  return text
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split(",").map((c) => c.trim()))
    .filter((r) => r[0])
    .map(([text, channel, date]) => ({ text, channel, date }));
}

export default function Sentiment() {
  // ---------- MODE ----------
  const [mode, setMode] = useState("single"); // 'single' | 'batch'

  // ---------- SINGLE ----------
  const [text, setText] = useState("Loved the decor but parking was a mess!");
  const [channel, setChannel] = useState("social");
  const [language, setLanguage] = useState("auto"); // auto/en/ta/hi/etc
  const [city, setCity] = useState("Chennai");
  const [date, setDate] = useState(""); // optional ISO date
  const [aspects, setAspects] = useState("decor, parking, service");
  const [sarcasmAware, setSarcasmAware] = useState(true);
  const [profanityFilter, setProfanityFilter] = useState(true);

  // ---------- BATCH ----------
  const [batchText, setBatchText] = useState([
    "Stage looked stunning but food was cold.",
    "Parking nightmare; late start too.",
    "Great MC, smooth schedule. Loved it!",
  ].join("\n"));
  const [batchRows, setBatchRows] = useState([]); // parsed CSV (optional)

  // ---------- REQUEST/RESULT STATE ----------
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [singleResult, setSingleResult] = useState(null);
  const [batchResult, setBatchResult] = useState(null);

  // ---------- BUILD PAYLOADS ----------
  const aspectList = useMemo(
    () => (aspects || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 12),
    [aspects]
  );

  const singlePayload = useMemo(() => ({
    text: text.trim(),
    meta: {
      channel,
      city: city.trim(),
      language,   // 'auto' or specific
      date: date || null,
      sarcasm_aware: !!sarcasmAware,
      profanity_filter: !!profanityFilter,
    },
    aspects: aspectList,      // ask the model for per-aspect sentiment
    schema_version: 1,
  }), [text, channel, city, language, date, sarcasmAware, profanityFilter, aspectList]);

  const batchLines = useMemo(() => {
    const lines = (batchText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((t) => ({ text: t, channel: "social" }));
  }, [batchText]);

  const batchPayload = useMemo(() => ({
    items: (batchRows.length > 0 ? batchRows : batchLines).map((row) => ({
      text: row.text,
      channel: row.channel || "social",
      date: row.date || null,
      meta: {
        language,
        city: city.trim(),
        sarcasm_aware: !!sarcasmAware,
        profanity_filter: !!profanityFilter,
      },
      aspects: aspectList,
    })),
    schema_version: 1,
  }), [batchRows, batchLines, aspectList, language, city, sarcasmAware, profanityFilter]);

  // ---------- HANDLERS ----------
  async function analyzeSingle() {
    setErr("");
    setLoading(true);
    setSingleResult(null);
    try {
      const out = await postJSON("/api/sentiment/analyze", singlePayload);
      setSingleResult(out);
    } catch (e) {
      setErr(e.message || "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  async function analyzeBatch() {
    setErr("");
    setLoading(true);
    setBatchResult(null);
    try {
      const out = await postJSON("/api/sentiment/batch", batchPayload);
      setBatchResult(out);
    } catch (e) {
      setErr(e.message || "Batch analysis failed");
    } finally {
      setLoading(false);
    }
  }

  function onCSV(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCSV(String(reader.result || ""));
        setBatchRows(rows);
      } catch {
        setBatchRows([]);
      }
    };
    reader.readAsText(file);
  }

  // ---------- BATCH STATS ----------
  const batchStats = useMemo(() => {
    if (!batchResult?.items || batchResult.items.length === 0) return null;
    const xs = batchResult.items;
    const scores = xs.map((i) => Number(i.score ?? 0));
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const pos = xs.filter((i) => (i.label || "").toLowerCase().includes("pos")).length;
    const neg = xs.filter((i) => (i.label || "").toLowerCase().includes("neg")).length;
    const neu = xs.length - pos - neg;
    // top phrases (flatten + count)
    const kp = {};
    xs.forEach((i) => (i.key_phrases || []).forEach((p) => kp[p] = (kp[p] || 0) + 1));
    const top = Object.entries(kp).sort((a, b) => b[1] - a[1]).slice(0, 10);
    return { avg, pos, neg, neu, top, n: xs.length };
  }, [batchResult]);

  const canSingle = (singlePayload.text || "").length > 0;
  const canBatch = batchPayload.items?.length > 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      <Card
        title={
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span>Sentiment & Aspect Analysis</span>
              <div className="inline-flex rounded-xl border border-white/10 overflow-hidden">
                <button
                  type="button"
                  className={`px-3 py-1 text-xs ${mode === "single" ? "bg-white/10 text-[var(--color-ink)]" : "text-[var(--color-subtle)]"}`}
                  onClick={() => setMode("single")}
                >
                  Single
                </button>
                <button
                  type="button"
                  className={`px-3 py-1 text-xs ${mode === "batch" ? "bg-white/10 text-[var(--color-ink)]" : "text-[var(--color-subtle)]"}`}
                  onClick={() => setMode("batch")}
                >
                  Batch 
                </button>
              </div>
            </div>
            {/* <span className="text-xs text-[var(--color-subtle)]"> API: {API_URL || "(local)"}</span> */}
          </div>
        }
      >
        {/* METADATA & OPTIONS */}
        <details className="rounded-xl border border-white/10 bg-white/5 p-4" open>
          <summary className="cursor-pointer text-sm text-[var(--color-ink)]">Model hints & metadata</summary>
          <div className="grid md:grid-cols-6 gap-4 mt-3">
            <div>
              <label className="label">Channel</label>
              <select className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="social">Social</option>
                <option value="email">Email</option>
                <option value="survey">Survey</option>
                <option value="review">Review</option>
                <option value="support">Support</option>
              </select>
            </div>
            <div>
              <label className="label">City</label>
              <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Chennai" />
            </div>
            <div>
              <label className="label">Language</label>
              <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="auto">Auto-detect</option>
                <option value="en">English</option>
                <option value="ta">Tamil</option>
                <option value="hi">Hindi</option>
                <option value="te">Telugu</option>
                <option value="ml">Malayalam</option>
                <option value="bn">Bengali</option>
              </select>
            </div>
            <div>
              <label className="label">Event date (optional)</label>
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <label className="label">Aspects (comma separated)</label>
              <input
                className="input"
                value={aspects}
                onChange={(e) => setAspects(e.target.value)}
                placeholder="decor, service, parking, music"
              />
              <p className="mt-1 text-[10px] text-[var(--color-subtle)]">We’ll request per-aspect sentiment.</p>
            </div>

            <div className="flex items-end gap-6 md:col-span-2">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={sarcasmAware}
                  onChange={(e) => setSarcasmAware(e.target.checked)}
                />
                Sarcasm/negation aware
              </label>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={profanityFilter}
                  onChange={(e) => setProfanityFilter(e.target.checked)}
                />
                Profanity filter
              </label>
            </div>
          </div>
        </details>

        {/* MODE: SINGLE */}
        {mode === "single" && (
          <div className="mt-4 space-y-3">
            <label className="label">Feedback text</label>
            <textarea
              className="input h-32"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste any feedback..."
            />
            <div className="flex items-center justify-end">
              <button
                className="btn disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={analyzeSingle}
                disabled={!canSingle || loading}
                title={!canSingle ? "Enter some text" : "Analyze"}
                type="button"
              >
                {loading ? "Analyzing…" : "Analyze"}
              </button>
            </div>
          </div>
        )}

        {/* MODE: BATCH */}
        {mode === "batch" && (
          <div className="mt-4 space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="label">Paste multiple lines (one feedback per line)</label>
                <textarea
                  className="input h-40"
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                />
                <p className="mt-1 text-[10px] text-[var(--color-subtle)]">
                  Or upload a CSV (columns: <b>text[,channel][,date]</b>)
                </p>
              </div>
              <div>
                <label className="label">Upload CSV</label>
                <input type="file" accept=".csv" className="input" onChange={onCSV} />
                {batchRows.length > 0 && (
                  <p className="mt-1 text-[10px] text-[var(--color-subtle)]">Loaded {batchRows.length} rows.</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                className="btn disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={analyzeBatch}
                disabled={!canBatch || loading}
                title={!canBatch ? "Add some rows" : "Analyze"}
                type="button"
              >
                {loading ? "Analyzing…" : "Analyze batch"}
              </button>
            </div>
          </div>
        )}

        {loading && <div className="mt-4"><Spinner /></div>}
        {err && <p className="mt-3 text-sm text-[var(--color-brand-bad)]">{err}</p>}
      </Card>

      {/* RESULTS: SINGLE */}
      {singleResult && mode === "single" && (
        <Card title="Result">
          <div className="grid md:grid-cols-3 gap-4 text-sm">
            <div className="card">
              <div className="text-[var(--color-subtle)]">Label</div>
              <div className="mt-1 text-2xl font-semibold">{singleResult.label || "-"}</div>
            </div>
            <div className="card">
              <div className="text-[var(--color-subtle)]">Score</div>
              <div className="mt-1 text-2xl font-semibold">
                {Math.round(((singleResult.score ?? 0) + Number.EPSILON) * 100) / 100}
              </div>
              {typeof singleResult.score === "number" && (
                <div className="mt-2"><Progress value={clamp(((singleResult.score + 1) / 2) * 100, 0, 100)} /></div>
              )}
            </div>
            <div className="card">
              <div className="text-[var(--color-subtle)]">Key phrases</div>
              <div className="mt-1 text-xs">
                {(singleResult.key_phrases || []).length ? (
                  <div className="flex flex-wrap gap-2">
                    {singleResult.key_phrases.map((p, i) => <Badge key={i}>{p}</Badge>)}
                  </div>
                ) : "—"}
              </div>
            </div>
          </div>

          {/* Aspect-level sentiment, if returned */}
          {Array.isArray(singleResult.aspects) && singleResult.aspects.length > 0 && (
            <div className="mt-4 grid md:grid-cols-3 gap-3 text-sm">
              {singleResult.aspects.map((a, i) => (
                <div key={i} className="card">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">{a.name}</div>
                    <div className="text-xs text-[var(--color-subtle)]">{a.label || "-"}</div>
                  </div>
                  <div className="mt-1 text-xs text-[var(--color-subtle)]">{a.explanation || ""}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* RESULTS: BATCH */}
      {batchResult && mode === "batch" && (
        <>
          <Card title="Batch summary">
            {!batchStats ? (
              <p className="text-sm text-[var(--color-subtle)]">No results.</p>
            ) : (
              <div className="grid md:grid-cols-3 gap-4 text-sm">
                <div className="card">
                  <div className="text-[var(--color-subtle)]">Average score</div>
                  <div className="mt-1 text-2xl font-semibold">
                    {Math.round((batchStats.avg + Number.EPSILON) * 100) / 100}
                  </div>
                  <div className="mt-2">
                    <Progress value={clamp(((batchStats.avg + 1) / 2) * 100, 0, 100)} />
                  </div>
                </div>
                <div className="card">
                  <div className="text-[var(--color-subtle)]">Distribution</div>
                  <div className="mt-1 text-2xl font-semibold">
                    P:{batchStats.pos} • N:{batchStats.neg} • U:{batchStats.neu}
                  </div>
                  <p className="text-[10px] text-[var(--color-subtle)]">({batchStats.n} rows)</p>
                </div>
                <div className="card">
                  <div className="text-[var(--color-subtle)]">Top phrases</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {batchStats.top.map(([k, v]) => <Badge key={k}>{k} × {v}</Badge>)}
                  </div>
                </div>
              </div>
            )}
          </Card>

          <Card title="Batch details">
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 text-sm">
              {batchResult.items?.map?.((r, i) => (
                <div key={i} className="card">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-[var(--color-subtle)]">{r.channel || "-"}</div>
                    <div className="text-xs text-[var(--color-subtle)]">{r.date || "-"}</div>
                  </div>
                  <div className="mt-2 text-xs line-clamp-4">{r.text}</div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div><span className="text-[var(--color-subtle)]">Label:</span> {r.label || "-"}</div>
                    <div><span className="text-[var(--color-subtle)]">Score:</span> {Math.round(((r.score ?? 0) + Number.EPSILON) * 100) / 100}</div>
                    <div><span className="text-[var(--color-subtle)]">Conf:</span> {Math.round(((r.confidence ?? 0) * 100))}%</div>
                  </div>
                  {(r.key_phrases || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {r.key_phrases.slice(0, 6).map((p, pi) => <Badge key={pi}>{p}</Badge>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {/* RAW PAYLOAD PREVIEW */}
      <Card title={`Raw payload preview (${mode})`}>
        <pre className="text-xs whitespace-pre-wrap break-words">
{JSON.stringify(mode === "single" ? singlePayload : batchPayload, null, 2)}
        </pre>
      </Card>
    </div>
  );
}
