// src/pages/Attendance.jsx
import React, { useEffect, useMemo, useState } from "react";
import Card from "../components/Card";
import Spinner from "../components/Spinner";
import { useAppState } from "../store/appState.jsx"; // optional but nice
import { postJSON, API_URL } from "../lib/api";       // shared helper

// ---------- tiny utils ----------
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const pct  = (n) => clamp(n, 0, 100);
const num  = (n) => (Number(String(n).replace(/[^\d.]/g, "")) || 0);
function parseCSV(text) {
  // very small CSV parser for 2 columns: date,attendance
  // header optional; separator comma; trims spaces
  return text
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split(",").map((c) => c.trim()))
    .filter((r) => r.length >= 2)
    .map(([date, val]) => ({ date, attendance: Number(val) || 0 }))
    .filter((r) => r.date && r.attendance >= 0);
}
function daysBetween(d1ISO, d2ISO) {
  try {
    const a = new Date(d1ISO);
    const b = new Date(d2ISO);
    return Math.round((a - b) / (1000 * 60 * 60 * 24));
  } catch {
    return null;
  }
}
function dow(dateISO) {
  if (!dateISO) return null;
  return new Date(dateISO).getDay(); // 0=Sun..6=Sat
}
function month(dateISO) {
  if (!dateISO) return null;
  return new Date(dateISO).getMonth() + 1; // 1..12
}

function Progress({ value = 0 }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="w-full h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-white/30 to-white/60" style={{ width: `${v}%` }} />
    </div>
  );
}

// ---------- default scenario template ----------
const defaultScenario = (prefill = {}) => ({
  // core
  invites: "300",
  city: prefill.city || "Chennai",
  date: "", // YYYY-MM-DD
  event_type: "conference", // wedding / concert / conference / party / other
  time_window: "evening",   // morning/afternoon/evening/night
  venue_capacity: String(prefill.capacity || ""),

  // pricing & promos
  is_paid: "yes",             // yes/no
  ticket_price: "499",        // ₹
  promo_discount_pct: "0",    // %
  early_bird: "no",

  // marketing mix
  channel_email_pct: "60",
  channel_sms_pct: "10",
  channel_social_pct: "30",
  marketing_spend: "10000",   // ₹

  // email funnel (if using email)
  email_open_rate_pct: "30",
  email_click_rate_pct: "5",
  email_rsvp_rate_pct: "3",

  // socials
  social_followers: "15000",
  social_engagement_pct: "2.5",

  // historical signal
  hist_avg_attendance: "250",
  hist_csv_rows: [],

  // exogenous
  weather_hint: "clear",  // clear/rainy/hot/cold/humid/windy/unknown
  is_holiday: "no",       // holiday nearby?
});

export default function Attendance() {
  // read shared state (optional)
  let sharedCity = "";
  let sharedCapacity = "";
  try {
    const ctx = useAppState?.();
    if (ctx) {
      sharedCity = ctx.state?.event?.city || "";
      sharedCapacity = ctx.state?.constraints?.capacity || "";
    }
  } catch {}

  // two scenarios (A/B)
  const [A, setA] = useState(defaultScenario({ city: sharedCity, capacity: sharedCapacity }));
  const [B, setB] = useState(defaultScenario({ city: sharedCity, capacity: sharedCapacity }));
  const [active, setActive] = useState("A");

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [resultA, setResultA] = useState(null);
  const [resultB, setResultB] = useState(null);

  useEffect(() => {
    if (sharedCity) {
      setA((f) => ({ ...f, city: sharedCity }));
      setB((f) => ({ ...f, city: sharedCity }));
    }
    if (sharedCapacity) {
      setA((f) => ({ ...f, venue_capacity: String(sharedCapacity) }));
      setB((f) => ({ ...f, venue_capacity: String(sharedCapacity) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep channel mix sum at 100 by softly normalizing on blur
  function normalizeMix(s, setS) {
    const e = pct(s.channel_email_pct);
    const m = pct(s.channel_sms_pct);
    const so = pct(s.channel_social_pct);
    const sum = e + m + so || 1;
    const norm = (x) => Math.round((x / sum) * 100);
    const nE = norm(e);
    const nM = norm(m);
    const nS = Math.max(0, 100 - nE - nM); // last bucket corrects rounding
    setS({ ...s, channel_email_pct: String(nE), channel_sms_pct: String(nM), channel_social_pct: String(nS) });
  }

  // build ML-ready payload
  function buildPayload(s) {
    const todayISO = new Date().toISOString().slice(0, 10);
    const lead_days = s.date ? Math.max(0, daysBetween(s.date, todayISO)) : null;

    // engineered features
    const engineered = {
      lead_days,
      day_of_week: dow(s.date),        // 0..6
      month: month(s.date),            // 1..12
      is_weekend: [0, 6].includes(dow(s.date) ?? -1) ? 1 : 0,
      is_paid: s.is_paid === "yes" ? 1 : 0,
      early_bird: s.early_bird === "yes" ? 1 : 0,
      is_holiday: s.is_holiday === "yes" ? 1 : 0,
    };

    // numeric fields
    const numeric = {
      invites: num(s.invites),
      venue_capacity: num(s.venue_capacity),
      ticket_price: num(s.ticket_price),
      promo_discount_pct: pct(s.promo_discount_pct),
      marketing_spend: num(s.marketing_spend),
      email_open_rate_pct: pct(s.email_open_rate_pct),
      email_click_rate_pct: pct(s.email_click_rate_pct),
      email_rsvp_rate_pct: pct(s.email_rsvp_rate_pct),
      social_followers: num(s.social_followers),
      social_engagement_pct: pct(s.social_engagement_pct),
      hist_avg_attendance: num(s.hist_avg_attendance),
      channel_email_pct: pct(s.channel_email_pct),
      channel_sms_pct: pct(s.channel_sms_pct),
      channel_social_pct: pct(s.channel_social_pct),
    };

    // categorical
    const categorical = {
      city: (s.city || "").trim(),
      event_type: s.event_type,
      time_window: s.time_window,
      weather_hint: s.weather_hint || "unknown",
    };

    // optional historical series
    const historical = Array.isArray(s.hist_csv_rows) ? s.hist_csv_rows : [];

    return {
      ...categorical,
      ...numeric,
      ...engineered,
      date: s.date || null,
      historical, // [{date, attendance}]
      // You can add an explicit schema version for the model:
      schema_version: 1,
    };
  }

  const current = active === "A" ? A : B;
  const setCurrent = active === "A" ? setA : setB;
  const canSubmit =
    num(current.invites) > 0 &&
    !!current.city &&
    !!current.date &&
    (current.channel_email_pct || current.channel_sms_pct || current.channel_social_pct);

  async function submit(which) {
    const s = which === "A" ? A : B;
    const payload = buildPayload(s);
    setErr("");
    which === "A" ? setResultA(null) : setResultB(null);
    setLoading(true);
    try {
      const out = await postJSON("/api/attendance/predict", payload);
      which === "A" ? setResultA(out) : setResultB(out);
    } catch (e) {
      setErr(e.message || "Prediction failed");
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
        setCurrent({ ...current, hist_csv_rows: rows });
      } catch {
        // ignore parse errors silently
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      <Card
        title={
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span>Predict attendance</span>
              <div className="inline-flex rounded-xl border border-white/10 overflow-hidden">
                <button
                  type="button"
                  className={`px-3 py-1 text-xs ${active === "A" ? "bg-white/10 text-[var(--color-ink)]" : "text-[var(--color-subtle)]"}`}
                  onClick={() => setActive("A")}
                >
                  Scenario A
                </button>
                <button
                  type="button"
                  className={`px-3 py-1 text-xs ${active === "B" ? "bg-white/10 text-[var(--color-ink)]" : "text-[var(--color-subtle)]"}`}
                  onClick={() => setActive("B")}
                >
                  Scenario B
                </button>
              </div>
            </div>
            <span className="text-xs text-[var(--color-subtle)]">API: {API_URL || "(local)"}</span>
          </div>
        }
      >
        {/* BASIC FEATURES */}
        <div className="grid md:grid-cols-6 gap-4">
          <div className="md:col-span-2">
            <label className="label">Invites</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.invites}
              onChange={(e) => setCurrent({ ...current, invites: e.target.value.replace(/[^0-9]/g, "") })}
              placeholder="300"
            />
          </div>
          <div className="md:col-span-2">
            <label className="label">City</label>
            <input
              className="input"
              value={current.city}
              onChange={(e) => setCurrent({ ...current, city: e.target.value })}
              placeholder="Chennai"
            />
          </div>
          <div>
            <label className="label">Event date</label>
            <input
              type="date"
              className="input"
              value={current.date}
              onChange={(e) => setCurrent({ ...current, date: e.target.value })}
            />
            <p className="mt-1 text-[10px] text-[var(--color-subtle)]">
              Model gets <b>lead time</b>, <b>day-of-week</b>, <b>month</b>, <b>weekend</b>.
            </p>
          </div>
          <div>
            <label className="label">Event type</label>
            <select
              className="input"
              value={current.event_type}
              onChange={(e) => setCurrent({ ...current, event_type: e.target.value })}
            >
              <option>conference</option>
              <option>wedding</option>
              <option>concert</option>
              <option>party</option>
              <option>other</option>
            </select>
          </div>

          <div>
            <label className="label">Time window</label>
            <select
              className="input"
              value={current.time_window}
              onChange={(e) => setCurrent({ ...current, time_window: e.target.value })}
            >
              <option>morning</option>
              <option>afternoon</option>
              <option>evening</option>
              <option>night</option>
            </select>
          </div>
          <div>
            <label className="label">Venue capacity</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.venue_capacity}
              onChange={(e) => setCurrent({ ...current, venue_capacity: e.target.value.replace(/[^0-9]/g, "") })}
              placeholder="300"
            />
          </div>
          <div>
            <label className="label">Weather</label>
            <select
              className="input"
              value={current.weather_hint}
              onChange={(e) => setCurrent({ ...current, weather_hint: e.target.value })}
            >
              <option value="unknown">(ignore)</option>
              <option value="clear">Clear</option>
              <option value="rainy">Rainy</option>
              <option value="hot">Hot</option>
              <option value="cold">Cold</option>
              <option value="humid">Humid</option>
              <option value="windy">Windy</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={current.is_holiday === "yes"}
                onChange={(e) => setCurrent({ ...current, is_holiday: e.target.checked ? "yes" : "no" })}
              />
              Holiday nearby
            </label>
          </div>
        </div>

        {/* PRICING & PROMOS */}
        <details className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4" open>
          <summary className="cursor-pointer text-sm text-[var(--color-ink)]">Pricing & Promos</summary>
          <div className="grid md:grid-cols-6 gap-4 mt-3">
            <div>
              <label className="label">Paid event?</label>
              <select
                className="input"
                value={current.is_paid}
                onChange={(e) => setCurrent({ ...current, is_paid: e.target.value })}
              >
                <option>yes</option>
                <option>no</option>
              </select>
            </div>
            <div>
              <label className="label">Ticket price (₹)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.ticket_price}
                onChange={(e) => setCurrent({ ...current, ticket_price: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </div>
            <div>
              <label className="label">Promo discount (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.promo_discount_pct}
                onChange={(e) => setCurrent({ ...current, promo_discount_pct: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </div>
            <div>
              <label className="label">Early-bird?</label>
              <select
                className="input"
                value={current.early_bird}
                onChange={(e) => setCurrent({ ...current, early_bird: e.target.value })}
              >
                <option>no</option>
                <option>yes</option>
              </select>
            </div>
          </div>
        </details>

        {/* MARKETING MIX & FUNNEL */}
        <details className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4" open>
          <summary className="cursor-pointer text-sm text-[var(--color-ink)]">Marketing & Funnel</summary>
          <div className="grid md:grid-cols-6 gap-4 mt-3">
            <div>
              <label className="label">Email (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.channel_email_pct}
                onChange={(e) => setCurrent({ ...current, channel_email_pct: e.target.value.replace(/[^0-9]/g, "") })}
                onBlur={() => normalizeMix(current, setCurrent)}
              />
            </div>
            <div>
              <label className="label">SMS (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.channel_sms_pct}
                onChange={(e) => setCurrent({ ...current, channel_sms_pct: e.target.value.replace(/[^0-9]/g, "") })}
                onBlur={() => normalizeMix(current, setCurrent)}
              />
            </div>
            <div>
              <label className="label">Social (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.channel_social_pct}
                onChange={(e) => setCurrent({ ...current, channel_social_pct: e.target.value.replace(/[^0-9]/g, "") })}
                onBlur={() => normalizeMix(current, setCurrent)}
              />
            </div>
            <div>
              <label className="label">Marketing spend (₹)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.marketing_spend}
                onChange={(e) => setCurrent({ ...current, marketing_spend: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </div>

            <div>
              <label className="label">Email open rate (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.email_open_rate_pct}
                onChange={(e) => setCurrent({ ...current, email_open_rate_pct: e.target.value.replace(/[^0-9.]/g, "") })}
              />
            </div>
            <div>
              <label className="label">Email click rate (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.email_click_rate_pct}
                onChange={(e) => setCurrent({ ...current, email_click_rate_pct: e.target.value.replace(/[^0-9.]/g, "") })}
              />
            </div>
            <div>
              <label className="label">Email RSVP rate (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.email_rsvp_rate_pct}
                onChange={(e) => setCurrent({ ...current, email_rsvp_rate_pct: e.target.value.replace(/[^0-9.]/g, "") })}
              />
            </div>

            <div>
              <label className="label">Social followers</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.social_followers}
                onChange={(e) => setCurrent({ ...current, social_followers: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </div>
            <div>
              <label className="label">Social engagement (%)</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.social_engagement_pct}
                onChange={(e) => setCurrent({ ...current, social_engagement_pct: e.target.value.replace(/[^0-9.]/g, "") })}
              />
            </div>
          </div>
        </details>

        {/* HISTORICAL SIGNALS */}
        <details className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm text-[var(--color-ink)]">Historical attendance (optional)</summary>
          <div className="grid md:grid-cols-3 gap-4 mt-3">
            <div>
              <label className="label">Historical avg attendance</label>
              <input
                className="input"
                inputMode="numeric"
                value={current.hist_avg_attendance}
                onChange={(e) => setCurrent({ ...current, hist_avg_attendance: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="label">Upload CSV (date,attendance)</label>
              <input type="file" accept=".csv" className="input" onChange={onCSV} />
              <p className="mt-1 text-[10px] text-[var(--color-subtle)]">Example rows: 2025-04-12,250</p>
              {current.hist_csv_rows?.length > 0 && (
                <p className="mt-1 text-[10px] text-[var(--color-subtle)]">
                  Loaded {current.hist_csv_rows.length} rows.
                </p>
              )}
            </div>
          </div>
        </details>

        {/* ACTIONS */}
        <div className="mt-4 flex items-center justify-end gap-3">
          <button
            className="btn bg-white/10 text-[var(--color-ink)]"
            type="button"
            onClick={() => setCurrent(defaultScenario({ city: sharedCity, capacity: sharedCapacity }))}
          >
            Reset {active}
          </button>
          <button
            className="btn disabled:opacity-50 disabled:cursor-not-allowed"
            type="button"
            disabled={!canSubmit || loading}
            onClick={() => submit(active)}
            title={!canSubmit ? "Fill invites, city, date, and channel mix" : "Predict"}
          >
            {loading ? "Predicting…" : `Predict ${active}`}
          </button>
        </div>
      </Card>

      {/* RESULTS */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Scenario A — Forecast">
          {!resultA ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <div className="grid md:grid-cols-3 gap-4 text-sm">
              <div className="card">
                <div className="text-[var(--color-subtle)]">Expected</div>
                <div className="mt-1 text-2xl font-semibold">
                  {resultA.expected?.toLocaleString?.("en-IN") ?? resultA.expected ?? "-"}
                </div>
              </div>
              <div className="card">
                <div className="text-[var(--color-subtle)]">Low / High</div>
                <div className="mt-1 text-2xl font-semibold">
                  {(resultA.low ?? "-")} – {(resultA.high ?? "-")}
                </div>
              </div>
              <div className="card">
                <div className="text-[var(--color-subtle)]">Confidence</div>
                <div className="mt-1 text-2xl font-semibold">
                  {Math.round(((resultA.confidence ?? 0) * 100))}%
                </div>
                <div className="mt-2"><Progress value={Math.round(((resultA.confidence ?? 0) * 100))} /></div>
              </div>
            </div>
          )}
        </Card>

        <Card title="Scenario B — Forecast">
          {!resultB ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <div className="grid md:grid-cols-3 gap-4 text-sm">
              <div className="card">
                <div className="text-[var(--color-subtle)]">Expected</div>
                <div className="mt-1 text-2xl font-semibold">
                  {resultB.expected?.toLocaleString?.("en-IN") ?? resultB.expected ?? "-"}
                </div>
              </div>
              <div className="card">
                <div className="text-[var(--color-subtle)]">Low / High</div>
                <div className="mt-1 text-2xl font-semibold">
                  {(resultB.low ?? "-")} – {(resultB.high ?? "-")}
                </div>
              </div>
              <div className="card">
                <div className="text-[var(--color-subtle)]">Confidence</div>
                <div className="mt-1 text-2xl font-semibold">
                  {Math.round(((resultB.confidence ?? 0) * 100))}%
                </div>
                <div className="mt-2"><Progress value={Math.round(((resultB.confidence ?? 0) * 100))} /></div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* RAW PAYLOAD PREVIEW — great for debugging ML */}
      <Card title={`Raw payload preview (${active})`}>
        <pre className="text-xs whitespace-pre-wrap break-words">
{JSON.stringify(buildPayload(current), null, 2)}
        </pre>
        {err && <p className="mt-3 text-sm text-[var(--color-brand-bad)]">{err}</p>}
        {loading && <div className="mt-4"><Spinner /></div>}
      </Card>
    </div>
  );
}
