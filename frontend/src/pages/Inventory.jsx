// src/pages/Inventory.jsx
import React, { useMemo, useState } from "react";
import Card from "../components/Card";
import Spinner from "../components/Spinner";
// If you centralized API helpers, import them; else keep the local postJSON below.
import { postJSON, API_URL } from "../lib/api"; // fallback to your local if needed

// --- small utils ---
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const num = (n) => Number(String(n).replace(/[^\d.]/g, "")) || 0;
const pct = (n) => clamp(n, 0, 100);
const round0 = (x) => (Number.isFinite(x) ? Math.round(x) : 0);
const fx = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "-");

function parseCSV(text) {
  // very small CSV: date,item,qty  (header optional)
  return text
    .trim()
    .split(/\r?\n/)
    .map((r) => r.split(",").map((c) => c.trim()))
    .filter((r) => r.length >= 3)
    .map(([date, item, qty]) => ({ date, item, qty: Number(qty) || 0 }))
    .filter((r) => r.date && r.item);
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
function Badge({ children }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-[11px] font-medium border border-white/10 bg-white/5 text-[var(--color-subtle)]">
      {children}
    </span>
  );
}

const defaultScenario = () => ({
  // core headcount + style
  guests: "300",
  meal_type: "mixed",        // veg / non-veg / mixed
  service_style: "buffet",   // buffet / plated / family

  // dietary split (for mixed)
  veg_pct: "60",
  nonveg_pct: "40",

  // courses & portions (per guest)
  starters_per_guest: "1.5",
  mains_per_guest: "1.0",
  desserts_per_guest: "0.8",
  beverage_ml_per_guest: "350", // soft beverages avg per guest (ml)

  // waste / buffer
  waste_buffer_pct: "8",     // extra buffer for spillage, over-serve

  // vendor pack sizes (how suppliers sell)
  pack_sizes: [
    { name: "Paneer Tikka (pcs)", unit: "pcs", size: "10", unit_cost: "400" },
    { name: "Chicken Kebab (pcs)", unit: "pcs", size: "10", unit_cost: "550" },
    { name: "Rice (kg)", unit: "kg", size: "5", unit_cost: "350" },
    { name: "Biriyani (kg)", unit: "kg", size: "5", unit_cost: "320" },
    { name: "Gulab Jamun (pcs)", unit: "pcs", size: "25", unit_cost: "500" },
    { name: "Beverage (L)", unit: "L", size: "2", unit_cost: "120" },
  ],

  // menu intent (model can map these to items internally)
  menu_tags: "north indian, spicy, live counter, sweets",

  // constraints / allergies / seasonality
  allergies: "nuts",           // comma sep
  seasonal_exclusions: "strawberries", // comma sep

  // costs & budget
  budget_total: "150000",      // ₹
  target_margin_pct: "20",     // %
  gst_pct: "5",                // %
  service_charge_pct: "0",     // %

  // historical series (optional)
  hist_rows: [],               // [{date,item,qty}]
});

export default function Inventory() {
  const [active, setActive] = useState("A");
  const [A, setA] = useState(defaultScenario());
  const [B, setB] = useState(defaultScenario());

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [planA, setPlanA] = useState(null);
  const [planB, setPlanB] = useState(null);

  const current = active === "A" ? A : B;
  const setCurrent = active === "A" ? setA : setB;

  // Build ML-ready payload
  function buildPayload(s) {
    // normalize split to 100
    const veg = pct(s.veg_pct);
    const nonveg = pct(s.nonveg_pct);
    const sum = Math.max(1, veg + nonveg);
    const veg_n = Math.round((veg / sum) * 100);
    const nonveg_n = 100 - veg_n;

    const numeric = {
      guests: Math.max(0, Math.floor(num(s.guests))),
      veg_pct: veg_n,
      nonveg_pct: nonveg_n,
      starters_per_guest: Math.max(0, Number(s.starters_per_guest) || 0),
      mains_per_guest: Math.max(0, Number(s.mains_per_guest) || 0),
      desserts_per_guest: Math.max(0, Number(s.desserts_per_guest) || 0),
      beverage_ml_per_guest: Math.max(0, Number(s.beverage_ml_per_guest) || 0),
      waste_buffer_pct: pct(s.waste_buffer_pct),
      budget_total: num(s.budget_total),
      target_margin_pct: pct(s.target_margin_pct),
      gst_pct: pct(s.gst_pct),
      service_charge_pct: pct(s.service_charge_pct),
    };

    const categorical = {
      meal_type: s.meal_type,
      service_style: s.service_style,
      menu_tags: (s.menu_tags || "").trim(),
      allergies: (s.allergies || "").trim(),
      seasonal_exclusions: (s.seasonal_exclusions || "").trim(),
    };

    // pack sizes
    const packs = Array.isArray(s.pack_sizes) ? s.pack_sizes.map((p) => ({
      name: p.name || "",
      unit: p.unit || "",
      size: Number(p.size) || 1,
      unit_cost: Number(p.unit_cost) || 0,
    })) : [];

    // historical rows
    const historical = Array.isArray(s.hist_rows) ? s.hist_rows : [];

    return {
      ...numeric,
      ...categorical,
      pack_sizes: packs,
      historical, // [{date,item,qty}]
      schema_version: 1,
    };
  }

  const payloadA = useMemo(() => buildPayload(A), [A]);
  const payloadB = useMemo(() => buildPayload(B), [B]);

  // Client-side projection helper (based on server response)
  function projectCost(plan, payload) {
    if (!plan) return null;
    const items = Array.isArray(plan.items) ? plan.items : [];
    // Each item { name, quantity, unit, packs (optional), cost_total (optional) }
    const gross = items.reduce((sum, it) => sum + (Number(it.cost_total) || 0), 0);
    const gst = gross * (payload.gst_pct / 100);
    const service = gross * (payload.service_charge_pct / 100);
    const total = gross + gst + service;
    const perGuest = payload.guests > 0 ? total / payload.guests : 0;
    const marginTarget = payload.target_margin_pct;
    const budget = payload.budget_total;
    const variance = budget ? total - budget : 0;

    return {
      count: items.length,
      gross,
      gst,
      service,
      total,
      perGuest,
      marginTarget,
      budget,
      variance,
    };
  }

  const projA = useMemo(() => projectCost(planA, payloadA), [planA, payloadA]);
  const projB = useMemo(() => projectCost(planB, payloadB), [planB, payloadB]);

  // Actions
  function normalizeSplit() {
    const v = pct(current.veg_pct);
    const n = pct(current.nonveg_pct);
    const sum = v + n || 1;
    const nv = Math.round((v / sum) * 100);
    setCurrent({ ...current, veg_pct: String(nv), nonveg_pct: String(100 - nv) });
  }

  async function submit(which) {
    const s = which === "A" ? payloadA : payloadB;
    setErr("");
    which === "A" ? setPlanA(null) : setPlanB(null);
    setLoading(true);
    try {
      const out = await postJSON("/api/inventory/predict", s);
      which === "A" ? setPlanA(out) : setPlanB(out);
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
        setCurrent({ ...current, hist_rows: rows });
      } catch {
        // ignore parse errors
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
              <span>Inventory Prediction</span>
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
            <label className="label">Guests</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.guests}
              onChange={(e) => setCurrent({ ...current, guests: e.target.value.replace(/[^\d]/g, "") })}
              placeholder="300"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Meal type</label>
            <select
              className="input"
              value={current.meal_type}
              onChange={(e) => setCurrent({ ...current, meal_type: e.target.value })}
            >
              <option>veg</option>
              <option>non-veg</option>
              <option>mixed</option>
            </select>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Service style</label>
            <select
              className="input"
              value={current.service_style}
              onChange={(e) => setCurrent({ ...current, service_style: e.target.value })}
            >
              <option>buffet</option>
              <option>plated</option>
              <option>family</option>
            </select>
          </div>

          {/* Dietary split (only for mixed) */}
          {current.meal_type === "mixed" && (
            <div className="lg:col-span-3">
              <label className="label">Dietary split (veg / non-veg)</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  className="input"
                  inputMode="numeric"
                  value={current.veg_pct}
                  onChange={(e) => setCurrent({ ...current, veg_pct: e.target.value.replace(/[^\d]/g, "") })}
                  onBlur={normalizeSplit}
                  placeholder="60"
                />
                <input
                  className="input"
                  inputMode="numeric"
                  value={current.nonveg_pct}
                  onChange={(e) => setCurrent({ ...current, nonveg_pct: e.target.value.replace(/[^\d]/g, "") })}
                  onBlur={normalizeSplit}
                  placeholder="40"
                />
              </div>
              <p className="mt-1 text-[10px] text-[var(--color-subtle)]">We’ll normalize to 100% on blur.</p>
            </div>
          )}

          {/* Courses & portions */}
          <div className="lg:col-span-3">
            <label className="label">Starters per guest</label>
            <input
              className="input"
              inputMode="decimal"
              value={current.starters_per_guest}
              onChange={(e) => setCurrent({ ...current, starters_per_guest: e.target.value.replace(/[^\d.]/g, "") })}
              placeholder="1.5"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Mains per guest</label>
            <input
              className="input"
              inputMode="decimal"
              value={current.mains_per_guest}
              onChange={(e) => setCurrent({ ...current, mains_per_guest: e.target.value.replace(/[^\d.]/g, "") })}
              placeholder="1.0"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Desserts per guest</label>
            <input
              className="input"
              inputMode="decimal"
              value={current.desserts_per_guest}
              onChange={(e) => setCurrent({ ...current, desserts_per_guest: e.target.value.replace(/[^\d.]/g, "") })}
              placeholder="0.8"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Beverage per guest (ml)</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.beverage_ml_per_guest}
              onChange={(e) => setCurrent({ ...current, beverage_ml_per_guest: e.target.value.replace(/[^\d]/g, "") })}
              placeholder="350"
            />
          </div>

          {/* Waste / buffer */}
          <div className="lg:col-span-3">
            <label className="label">Waste buffer (%)</label>
            <input
              className="input"
              inputMode="numeric"
              value={current.waste_buffer_pct}
              onChange={(e) => setCurrent({ ...current, waste_buffer_pct: e.target.value.replace(/[^\d]/g, "") })}
              placeholder="8"
            />
            <p className="mt-1 text-[10px] text-[var(--color-subtle)]">Added on top of computed portions.</p>
          </div>

          {/* Packs editor (simple inline) */}
          <div className="lg:col-span-9">
            <label className="label">Vendor pack sizes</label>
            <div className="grid md:grid-cols-3 gap-2">
              {current.pack_sizes.map((p, i) => (
                <div key={i} className="card">
                  <div className="text-xs text-[var(--color-subtle)] truncate">{p.name}</div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <input
                      className="input"
                      value={p.unit}
                      onChange={(e) => {
                        const arr = [...current.pack_sizes];
                        arr[i] = { ...arr[i], unit: e.target.value };
                        setCurrent({ ...current, pack_sizes: arr });
                      }}
                      placeholder="kg/pcs/L"
                    />
                    <input
                      className="input"
                      inputMode="numeric"
                      value={p.size}
                      onChange={(e) => {
                        const arr = [...current.pack_sizes];
                        arr[i] = { ...arr[i], size: e.target.value.replace(/[^\d.]/g, "") };
                        setCurrent({ ...current, pack_sizes: arr });
                      }}
                      placeholder="5"
                    />
                    <input
                      className="input"
                      inputMode="numeric"
                      value={p.unit_cost}
                      onChange={(e) => {
                        const arr = [...current.pack_sizes];
                        arr[i] = { ...arr[i], unit_cost: e.target.value.replace(/[^\d.]/g, "") };
                        setCurrent({ ...current, pack_sizes: arr });
                      }}
                      placeholder="350"
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-[var(--color-subtle)]">Model can round up to whole packs and compute costs.</p>
          </div>

          {/* Constraints & budget */}
          <div className="lg:col-span-12">
            <details className="rounded-xl border border-white/10 bg-white/5 p-4">
              <summary className="cursor-pointer text-sm text-[var(--color-ink)]">Constraints, allergens & budget</summary>
              <div className="grid md:grid-cols-6 gap-4 mt-3">
                <div className="md:col-span-2">
                  <label className="label">Menu tags</label>
                  <input
                    className="input"
                    value={current.menu_tags}
                    onChange={(e) => setCurrent({ ...current, menu_tags: e.target.value })}
                    placeholder="north indian, live counter"
                  />
                </div>
                <div>
                  <label className="label">Allergies</label>
                  <input
                    className="input"
                    value={current.allergies}
                    onChange={(e) => setCurrent({ ...current, allergies: e.target.value })}
                    placeholder="nuts, dairy"
                  />
                </div>
                <div>
                  <label className="label">Seasonal exclusions</label>
                  <input
                    className="input"
                    value={current.seasonal_exclusions}
                    onChange={(e) => setCurrent({ ...current, seasonal_exclusions: e.target.value })}
                    placeholder="strawberries"
                  />
                </div>
                <div>
                  <label className="label">Budget total (₹)</label>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={current.budget_total}
                    onChange={(e) => setCurrent({ ...current, budget_total: e.target.value.replace(/[^\d]/g, "") })}
                    placeholder="150000"
                  />
                </div>
                <div>
                  <label className="label">Target margin (%)</label>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={current.target_margin_pct}
                    onChange={(e) => setCurrent({ ...current, target_margin_pct: e.target.value.replace(/[^\d]/g, "") })}
                    placeholder="20"
                  />
                </div>
                <div>
                  <label className="label">GST (%)</label>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={current.gst_pct}
                    onChange={(e) => setCurrent({ ...current, gst_pct: e.target.value.replace(/[^\d]/g, "") })}
                    placeholder="5"
                  />
                </div>
                <div>
                  <label className="label">Service charge (%)</label>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={current.service_charge_pct}
                    onChange={(e) =>
                      setCurrent({ ...current, service_charge_pct: e.target.value.replace(/[^\d]/g, "") })
                    }
                    placeholder="0"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="label">Upload historical CSV (date,item,qty)</label>
                  <input type="file" accept=".csv" className="input" onChange={onCSV} />
                  {current.hist_rows?.length > 0 && (
                    <p className="mt-1 text-[10px] text-[var(--color-subtle)]">
                      Loaded {current.hist_rows.length} rows.
                    </p>
                  )}
                </div>
              </div>
            </details>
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
              className="btn"
              type="button"
              onClick={() => submit(active)}
            >
              {loading ? "Predicting…" : `Predict ${active}`}
            </button>
          </div>
        </div>

        {loading && <div className="mt-4"><Spinner /></div>}
        {err && <p className="mt-3 text-sm text-[var(--color-brand-bad)]">{err}</p>}
      </Card>

      {/* RESULTS */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Scenario A — Quantities">
          {!planA ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <>
              <div className="space-y-3 text-sm">
                {(planA.items || []).map((it, i) => (
                  <div key={i} className="flex items-center justify-between bg-[#0c1428] p-3 rounded-xl border border-[#1f2a44]">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{it.name}</div>
                      <div className="text-[10px] text-[var(--color-subtle)]">
                        {it.packs ? `~${it.packs} packs` : ""} {it.notes ? `• ${it.notes}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[var(--color-subtle)]">{it.quantity} {it.unit}</div>
                      {Number.isFinite(it.cost_total) && <div className="text-xs">₹{fx(it.cost_total, 0)}</div>}
                    </div>
                  </div>
                ))}
              </div>

              {/* Projection */}
              {projA && (
                <div className="mt-4 grid md:grid-cols-4 gap-3">
                  <Metric label="Items" value={projA.count} />
                  <Metric label="Gross cost" value={`₹${fx(projA.gross, 0)}`} />
                  <Metric label="Tax/Serv." value={`₹${fx(projA.gst + projA.service, 0)}`} hint={`GST ${payloadA.gst_pct}%`} />
                  <Metric label="Total" value={`₹${fx(projA.total, 0)}`} />
                </div>
              )}
              {projA && (
                <div className="mt-3 grid md:grid-cols-3 gap-3">
                  <Metric label="Per guest" value={`₹${fx(projA.perGuest, 0)}`} />
                  <Metric label="Budget" value={`₹${fx(projA.budget, 0)}`} />
                  <Metric
                    label="Variance"
                    value={`${projA.variance >= 0 ? "▲" : "▼"} ₹${fx(Math.abs(projA.variance), 0)}`}
                    hint={projA.variance > 0 ? "Over budget" : "Under budget"}
                  />
                </div>
              )}
            </>
          )}
        </Card>

        <Card title="Scenario B — Quantities">
          {!planB ? (
            <p className="text-sm text-[var(--color-subtle)]">No result yet.</p>
          ) : (
            <>
              <div className="space-y-3 text-sm">
                {(planB.items || []).map((it, i) => (
                  <div key={i} className="flex items-center justify-between bg-[#0c1428] p-3 rounded-xl border border-[#1f2a44]">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{it.name}</div>
                      <div className="text-[10px] text-[var(--color-subtle)]">
                        {it.packs ? `~${it.packs} packs` : ""} {it.notes ? `• ${it.notes}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[var(--color-subtle)]">{it.quantity} {it.unit}</div>
                      {Number.isFinite(it.cost_total) && <div className="text-xs">₹{fx(it.cost_total, 0)}</div>}
                    </div>
                  </div>
                ))}
              </div>

              {/* Projection */}
              {projB && (
                <div className="mt-4 grid md:grid-cols-4 gap-3">
                  <Metric label="Items" value={projB.count} />
                  <Metric label="Gross cost" value={`₹${fx(projB.gross, 0)}`} />
                  <Metric label="Tax/Serv." value={`₹${fx(projB.gst + projB.service, 0)}`} hint={`GST ${payloadB.gst_pct}%`} />
                  <Metric label="Total" value={`₹${fx(projB.total, 0)}`} />
                </div>
              )}
              {projB && (
                <div className="mt-3 grid md:grid-cols-3 gap-3">
                  <Metric label="Per guest" value={`₹${fx(projB.perGuest, 0)}`} />
                  <Metric label="Budget" value={`₹${fx(projB.budget, 0)}`} />
                  <Metric
                    label="Variance"
                    value={`${projB.variance >= 0 ? "▲" : "▼"} ₹${fx(Math.abs(projB.variance), 0)}`}
                    hint={projB.variance > 0 ? "Over budget" : "Under budget"}
                  />
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      {/* QUICK COMPARE */}
      {planA && planB && (
        <Card title="A/B Comparison">
          <div className="grid md:grid-cols-3 gap-3 text-sm">
            <Metric label="Items A vs B" value={`${(planA.items || []).length} vs ${(planB.items || []).length}`} />
            <Metric label="Total cost A vs B" value={`₹${fx(projA?.total || 0, 0)} vs ₹${fx(projB?.total || 0, 0)}`} />
            <Metric label="Per guest A vs B" value={`₹${fx(projA?.perGuest || 0, 0)} vs ₹${fx(projB?.perGuest || 0, 0)}`} />
          </div>
        </Card>
      )}

      {/* RAW PAYLOAD PREVIEW */}
      <Card title={`Raw payload preview (${active})`}>
        <pre className="text-xs whitespace-pre-wrap break-words">
{JSON.stringify(active === "A" ? payloadA : payloadB, null, 2)}
        </pre>
      </Card>

      {/* NOTES */}
      <Card title="Notes">
        <div className="text-xs space-y-2 text-[var(--color-subtle)]">
          <p>
            The server can map <b>menu_tags</b> to canonical SKUs, scale portions by <b>service_style</b>, round to
            whole <b>pack_sizes</b>, add <b>waste_buffer_pct</b>, respect <b>allergies</b> & <b>seasonal_exclusions</b>,
            and compute costs with <b>gst/service_charge</b>.
          </p>
          <p>
            If your API returns feature importances or alternative menus, we can render them as a comparison block here.
          </p>
        </div>
      </Card>
    </div>
  );
}
