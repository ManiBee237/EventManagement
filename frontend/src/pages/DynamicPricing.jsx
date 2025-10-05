// src/pages/DynamicPricing.jsx
import React, { useMemo, useState } from "react";
import Card from "../components/Card";
import Spinner from "../components/Spinner";
// If you have a central helper (recommended):
import { postJSON, API_URL } from "../lib/api"; // else swap to your local postJSON

// ---------- tiny utils ----------
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const num = (n) => Number(String(n).replace(/[^\d.]/g, "")) || 0;
const pct = (n) => clamp(n, 0, 100);
const toFixed = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "-");

function daysBetween(futureISO, todayISO) {
  try {
    const a = new Date(futureISO);
    const b = new Date(todayISO);
    return Math.max(0, Math.round((a - b) / (1000 * 60 * 60 * 24)));
  } catch {
    return null;
  }
}
function dow(dateISO) {
  if (!dateISO) return null; // 0..6
  return new Date(dateISO).getDay();
}
function month(dateISO) {
  if (!dateISO) return null; // 1..12
  return new Date(dateISO).getMonth() + 1;
}

function Progress({ value = 0 }) {
  const v = clamp(value, 0, 100);
  return (
    <div className="w-full h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-white/30 to-white/60" style={{ width: `${v}%` }} />
    </div>
  );
}

function Metric({ label, value, hint }) {
  return (
    <div className="card text-sm">
      <div className="text-[var(--color-subtle)]">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-[10px] text-[var(--color-subtle)]">{hint}</div>}
    </div>
  );
}

const defaultScenario = () => ({
  // Core inputs
  base_price: "999",
  price_floor: "699",
  price_ceiling: "1499",
  fees_pct: "3",         // platform/payment fees %
  tax_pct: "18",         // GST/VAT %
  demand_index: "0.70",  // 0..1
  elasticity_prior: "-1.2", // demand elasticity guess
  days_to_event: "21",   // convenience; date can override via leadDays
  date: "",              // optional; if set, lead derived from today
  city: "Chennai",
  event_type: "concert", // wedding / concert / conference / party / other
  time_window: "evening",// morning/afternoon/evening/night

  // Inventory & competitors
  total_inventory: "500",
  remaining_inventory: "220",
  competitor_avg_price: "1099",
  competitor_count: "3",

  // Promotions / guardrails
  promo_active: "no",
  promo_discount_pct: "0",
  min_margin_pct: "10", // required margin %
});

export default function DynamicPricing() {
  const [active, setActive] = useState("A");
  const [A, setA] = useState(defaultScenario());
  const [B, setB] = useState(defaultScenario());

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [resA, setResA] = useState(null);
  const [resB, setResB] = useState(null);

  const current = active === "A" ? A : B;
  const setCurrent = active === "A" ? setA : setB;

  // ---- Derived features + payload builder ----
  function buildPayload(s) {
    const todayISO = new Date().toISOString().slice(0, 10);
    const lead_days = s.date ? daysBetween(s.date, todayISO) : num(s.days_to_event);

    const numeric = {
      base_price: num(s.base_price),
      price_floor: num(s.price_floor),
      price_ceiling: num(s.price_ceiling),
      fees_pct: pct(s.fees_pct),
      tax_pct: pct(s.tax_pct),
      demand_index: clamp(Number(s.demand_index), 0, 1),
      elasticity_prior: Number(s.elasticity_prior) || 0,
      total_inventory: Math.max(0, Math.floor(num(s.total_inventory))),
      remaining_inventory: Math.max(0, Math.floor(num(s.remaining_inventory))),
      competitor_avg_price: num(s.competitor_avg_price),
      competitor_count: Math.max(0, Math.floor(num(s.competitor_count))),
      promo_discount_pct: pct(s.promo_discount_pct),
      min_margin_pct: pct(s.min_margin_pct),
    };

    const engineered = {
      lead_days: Math.max(0, Number.isFinite(lead_days) ? lead_days : 0),
      day_of_week: dow(s.date),          // 0..6 or null
      month: month(s.date),              // 1..12 or null
      is_weekend: [0, 6].includes(dow(s.date) ?? -1) ? 1 : 0,
      occupancy_ratio:
        numeric.total_inventory > 0 ? clamp(numeric.remaining_inventory / numeric.total_inventory, 0, 1) : 0,
      scarcity_index:
        numeric.remaining_inventory > 0 ? clamp(1 - (numeric.remaining_inventory / (numeric.total_inventory || 1)), 0, 1) : 1,
      competitor_premium:
        numeric.base_price > 0 ? (numeric.competitor_avg_price - numeric.base_price) / numeric.base_price : 0,
      promo_active: s.promo_active === "yes" ? 1 : 0,
    };

    const categorical = {
      city: (s.city || "").trim(),
      event_type: s.event_type,
      time_window: s.time_window,
    };

    return {
      ...numeric,
      ...engineered,
      ...categorical,
      // server can also enforce floor/ceiling + margin; we pass for transparency
      schema_version: 1,
    };
  }

  const payloadA = useMemo(() => buildPayload(A), [A]);
  const payloadB = useMemo(() => buildPayload(B), [B]);

  // ---- Validation ----
  function validPayload(p) {
    return (
      p.base_price > 0 &&
      p.price_floor >= 0 &&
      p.price_ceiling >= p.price_floor &&
      p.total_inventory >= p.remaining_inventory &&
      p.demand_index >= 0 &&
      p.demand_index <= 1
    );
  }
  const canSubmit = validPayload(active === "A" ? payloadA : payloadB) && !loading;

  // ---- Submit ----
  async function submit(which) {
    const p = which === "A" ? payloadA : payloadB;
    if (!validPayload(p)) return;
    setErr("");
    which === "A" ? setResA(null) : setResB(null);
    setLoading(true);
    try {
      const out = await postJSON("/api/pricing/suggest", p);
      which === "A" ? setResA(out) : setResB(out);
    } catch (e) {
      setErr(e.message || "Pricing failed");
    } finally {
      setLoading(false);
    }
  }

  // ---- Revenue projections (client-side; server may return its own) ----
  function project(reco) {
    if (!reco) return null;
    const price = Number(reco.price ?? 0);
    const uptake = clamp(Number(reco.uptake ?? 0), 0, 1);
    const conf = clamp(Number(reco.confidence ?? 0), 0, 1);
    const units = Math.round((active === "A" ? payloadA : payloadB).remaining_inventory * uptake);
    const gross = price * units;
    const fees = gross * ((active === "A" ? payloadA : payloadB).fees_pct / 100);
    const tax = gross * ((active === "A" ? payloadA : payloadB).tax_pct / 100);
    const net = gross - fees; // tax typically added to customer price; adjust if net-of-tax needed
    return { price, uptake, conf, units, gross, fees, tax, net };
  }

  const projA = project(resA);
  const projB = project(resB);

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      <Card
        title={
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span>Dynamic Pricing</span>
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
            {/* <span className="text-xs text-[var(--color-subtle)]">API: {API_URL || "(local)"}</span> */}
          </div>
        }
      >
        {/* INPUTS */}
        <div className="grid lg:grid-cols-12 gap-4">
          {/* Core */}
          <div className="lg:col-span-3">
            <label className="label">Base price (₹)</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.base_price}
              onChange={(e) => setCurrent({ ...current, base_price: e.target.value.replace(/[^\d.]/g, "") })}
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Floor / Ceiling (₹)</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                inputMode="numeric"
                value={current.price_floor}
                onChange={(e) => setCurrent({ ...current, price_floor: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="min"
              />
              <input
                className="input"
                inputMode="numeric"
                value={current.price_ceiling}
                onChange={(e) => setCurrent({ ...current, price_ceiling: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="max"
              />
            </div>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Fees % / Tax %</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                inputMode="numeric"
                value={current.fees_pct}
                onChange={(e) => setCurrent({ ...current, fees_pct: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="3"
              />
              <input
                className="input"
                inputMode="numeric"
                value={current.tax_pct}
                onChange={(e) => setCurrent({ ...current, tax_pct: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="18"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label className="label">Demand index: {toFixed(clamp(Number(current.demand_index), 0, 1), 2)}</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={clamp(Number(current.demand_index), 0, 1)}
              onChange={(e) => setCurrent({ ...current, demand_index: e.target.value })}
              className="w-full"
            />
          </div>

          {/* Event meta */}
          <div className="lg:col-span-3">
            <label className="label">Event date (optional)</label>
            <input
              type="date"
              className="input"
              value={current.date}
              onChange={(e) => setCurrent({ ...current, date: e.target.value })}
            />
            <p className="mt-1 text-[10px] text-[var(--color-subtle)]">
              If set, we derive <b>lead days</b>. Otherwise we use “Days to event”.
            </p>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Days to event</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.days_to_event}
              onChange={(e) => setCurrent({ ...current, days_to_event: e.target.value.replace(/[^\d]/g, "") })}
              placeholder="21"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">City</label>
            <input
              className="input"
              value={current.city}
              onChange={(e) => setCurrent({ ...current, city: e.target.value })}
              placeholder="Chennai"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Event type / Time window</label>
            <div className="grid grid-cols-2 gap-2">
              <select
                className="input"
                value={current.event_type}
                onChange={(e) => setCurrent({ ...current, event_type: e.target.value })}
              >
                <option>concert</option>
                <option>wedding</option>
                <option>conference</option>
                <option>party</option>
                <option>other</option>
              </select>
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
          </div>

          {/* Inventory & competition */}
          <div className="lg:col-span-3">
            <label className="label">Inventory (total / remaining)</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                inputMode="numeric"
                value={current.total_inventory}
                onChange={(e) => setCurrent({ ...current, total_inventory: e.target.value.replace(/[^\d]/g, "") })}
                placeholder="500"
              />
              <input
                className="input"
                inputMode="numeric"
                value={current.remaining_inventory}
                onChange={(e) => setCurrent({ ...current, remaining_inventory: e.target.value.replace(/[^\d]/g, "") })}
                placeholder="220"
              />
            </div>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Competitor avg (₹) / #</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                inputMode="numeric"
                value={current.competitor_avg_price}
                onChange={(e) =>
                  setCurrent({ ...current, competitor_avg_price: e.target.value.replace(/[^\d.]/g, "") })
                }
                placeholder="1099"
              />
              <input
                className="input"
                inputMode="numeric"
                value={current.competitor_count}
                onChange={(e) => setCurrent({ ...current, competitor_count: e.target.value.replace(/[^\d]/g, "") })}
                placeholder="3"
              />
            </div>
          </div>

          {/* Promos / guardrails */}
          <div className="lg:col-span-3">
            <label className="label">Promo active</label>
            <select
              className="input"
              value={current.promo_active}
              onChange={(e) => setCurrent({ ...current, promo_active: e.target.value })}
            >
              <option>no</option>
              <option>yes</option>
            </select>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Promo discount (%) / Min margin (%)</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                inputMode="numeric"
                value={current.promo_discount_pct}
                onChange={(e) =>
                  setCurrent({ ...current, promo_discount_pct: e.target.value.replace(/[^\d.]/g, "") })
                }
                placeholder="0"
              />
              <input
                className="input"
                inputMode="numeric"
                value={current.min_margin_pct}
                onChange={(e) =>
                  setCurrent({ ...current, min_margin_pct: e.target.value.replace(/[^\d.]/g, "") })
                }
                placeholder="10"
              />
            </div>
          </div>

          {/* Elasticity */}
          <div className="lg:col-span-6">
            <label className="label">
              Elasticity prior: {toFixed(Number(current.elasticity_prior) || 0, 2)}
              <span className="ml-2 text-[10px] text-[var(--color-subtle)]">(negative = demand drops as price rises)</span>
            </label>
            <input
              type="range"
              min="-3"
              max="1"
              step="0.05"
              value={Number(current.elasticity_prior) || 0}
              onChange={(e) => setCurrent({ ...current, elasticity_prior: e.target.value })}
              className="w-full"
            />
          </div>

          {/* Actions */}
          <div className="lg:col-span-12 flex items-center justify-end gap-3">
            <button
              className="btn bg-white/10 text-[var(--color-ink)]"
              type="button"
              onClick={() => setCurrent(defaultScenario())}
            >
              Reset {active}
            </button>
            <button
              className="btn disabled:opacity-50 disabled:cursor-not-allowed"
              type="button"
              disabled={!canSubmit}
              onClick={() => submit(active)}
              title={!canSubmit ? "Fix invalid inputs first" : "Get Suggestion"}
            >
              {loading ? "Calculating…" : `Get Suggestion ${active}`}
            </button>
          </div>
        </div>

        {loading && <div className="mt-4"><Spinner /></div>}
        {err && <p className="mt-3 text-sm text-[var(--color-brand-bad)]">{err}</p>}
      </Card>

      {/* RESULTS */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Scenario A — Recommended Pricing">
          {!resA ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <>
              <div className="grid md:grid-cols-3 gap-4 text-sm">
                <Metric label="Suggested Price" value={`₹${resA.price ?? "-"}`} hint={`Floor ₹${payloadA.price_floor} • Ceiling ₹${payloadA.price_ceiling}`} />
                <Metric label="Expected Uptake" value={`${Math.round((resA.uptake ?? 0) * 100)}%`} />
                <Metric label="Confidence" value={`${Math.round((resA.confidence ?? 0) * 100)}%`} />
              </div>
              {projA && (
                <div className="mt-4 grid md:grid-cols-4 gap-3 text-sm">
                  <Metric label="Projected units" value={projA.units} hint={`of ${payloadA.remaining_inventory} remaining`} />
                  <Metric label="Gross revenue" value={`₹${toFixed(projA.gross, 0)}`} />
                  <Metric label="Fees" value={`₹${toFixed(projA.fees, 0)}`} hint={`${payloadA.fees_pct}%`} />
                  <Metric label="Net revenue" value={`₹${toFixed(projA.net, 0)}`} />
                </div>
              )}
              <div className="mt-3">
                <div className="text-xs text-[var(--color-subtle)] mb-1">Uptake</div>
                <Progress value={Math.round((resA.uptake ?? 0) * 100)} />
              </div>
            </>
          )}
        </Card>

        <Card title="Scenario B — Recommended Pricing">
          {!resB ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <>
              <div className="grid md:grid-cols-3 gap-4 text-sm">
                <Metric label="Suggested Price" value={`₹${resB.price ?? "-"}`} hint={`Floor ₹${payloadB.price_floor} • Ceiling ₹${payloadB.price_ceiling}`} />
                <Metric label="Expected Uptake" value={`${Math.round((resB.uptake ?? 0) * 100)}%`} />
                <Metric label="Confidence" value={`${Math.round((resB.confidence ?? 0) * 100)}%`} />
              </div>
              {projB && (
                <div className="mt-4 grid md:grid-cols-4 gap-3 text-sm">
                  <Metric label="Projected units" value={projB.units} hint={`of ${payloadB.remaining_inventory} remaining`} />
                  <Metric label="Gross revenue" value={`₹${toFixed(projB.gross, 0)}`} />
                  <Metric label="Fees" value={`₹${toFixed(projB.fees, 0)}`} hint={`${payloadB.fees_pct}%`} />
                  <Metric label="Net revenue" value={`₹${toFixed(projB.net, 0)}`} />
                </div>
              )}
              <div className="mt-3">
                <div className="text-xs text-[var(--color-subtle)] mb-1">Uptake</div>
                <Progress value={Math.round((resB.uptake ?? 0) * 100)} />
              </div>
            </>
          )}
        </Card>
      </div>

      {/* QUICK COMPARE */}
      {resA && resB && (
        <Card title="A/B Comparison">
          <div className="grid md:grid-cols-3 gap-3 text-sm">
            <Metric label="Price A vs B" value={`₹${resA.price ?? "-"}  vs  ₹${resB.price ?? "-"}`} />
            <Metric label="Uptake A vs B" value={`${Math.round((resA.uptake ?? 0) * 100)}%  vs  ${Math.round((resB.uptake ?? 0) * 100)}%`} />
            <Metric label="Confidence A vs B" value={`${Math.round((resA.confidence ?? 0) * 100)}%  vs  ${Math.round((resB.confidence ?? 0) * 100)}%`} />
          </div>
        </Card>
      )}

      {/* RAW PAYLOAD PREVIEW */}
      <Card title={`Raw payload preview (${active})`}>
        <pre className="text-xs whitespace-pre-wrap break-words">
{JSON.stringify(active === "A" ? payloadA : payloadB, null, 2)}
        </pre>
      </Card>
    </div>
  );
}
