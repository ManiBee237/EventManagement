// /src/pages/VenueVendor.jsx (pure JSX + improved UX)
// ------------------------------------------------------------------
import React, { useMemo, useState } from "react";
import { postJSON, API_URL, retry } from "../lib/api";
import Card from "../components/Card";
import Spinner from "../components/Spinner";

function Badge({ children }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-[11px] font-medium border border-white/10 bg-white/5 text-[var(--color-subtle)]">
      {children}
    </span>
  );
}

function Progress({ value }) {
  const v = Number(value);
  const normalized = v <= 1 ? v * 100 : v; // accept 0..1 or 0..100
  const clamped = Math.min(100, Math.max(0, normalized || 0));
  return (
    <div className="w-full h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-white/30 to-white/60" style={{ width: `${clamped}%` }} />
    </div>
  );
}

function Toolbar({ total, sort, setSort, density, setDensity, pageSize, setPageSize }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="text-sm text-[var(--color-subtle)]">{total} result{total === 1 ? '' : 's'}</div>
      <div className="flex items-center gap-3">
        <label className="text-xs text-[var(--color-subtle)]">Sort</label>
        <select
          className="input !w-auto"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="score-desc">Score ↓</option>
          <option value="price-asc">Price ↑</option>
          <option value="price-desc">Price ↓</option>
          <option value="capacity-desc">Capacity ↓</option>
        </select>
        <label className="text-xs text-[var(--color-subtle)]">Density</label>
        <div className="inline-flex rounded-xl border border-white/10 overflow-hidden">
          <button type="button" onClick={() => setDensity('comfortable')} className={`px-3 py-1 text-xs ${density==='comfortable' ? 'bg-white/10 text-[var(--color-ink)]' : 'text-[var(--color-subtle)]'}`}>Comfort</button>
          <button type="button" onClick={() => setDensity('compact')} className={`px-3 py-1 text-xs ${density==='compact' ? 'bg-white/10 text-[var(--color-ink)]' : 'text-[var(--color-subtle)]'}`}>Compact</button>
        </div>
        <label className="text-xs text-[var(--color-subtle)]">Per page</label>
        <select className="input !w-20" value={pageSize} onChange={(e)=>setPageSize(Number(e.target.value))}>
          <option>6</option>
          <option>12</option>
          <option>24</option>
        </select>
      </div>
    </div>
  );
}

export default function VenueVendor() {
  const [form, setForm] = useState({
    city: "",
    budget: "",
    capacity: "",
    style: "",
    date: "",
    timeWindow: "",
    indoorOutdoor: "",
    catering: false,
    parking: false,
    ac: false,
    rooms: "",
    distanceKm: "",
    ratingMin: "",
    amenities: "", // comma separated
  });
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState([]);
  const [err, setErr] = useState("");

  // View state
  const [sort, setSort] = useState("score-desc");
  const [density, setDensity] = useState("compact");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const canSubmit = useMemo(() => (form.city || "").trim().length > 0, [form.city]);

  async function submit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setErr("");
    setLoading(true);
    setPage(1);
    try {
      const payload = {
        city: (form.city || "").trim(),
        budget: Number(form.budget) || 0,
        capacity: Number(form.capacity) || 0,
        style: (form.style || "").trim(),
        date: form.date || undefined,
        time_window: form.timeWindow || undefined,
        indoor_outdoor: form.indoorOutdoor || undefined,
        catering_required: !!form.catering,
        parking_required: !!form.parking,
        ac_required: !!form.ac,
        rooms: Number(form.rooms) || 0,
        distance_km: Number(form.distanceKm) || undefined,
        rating_min: Number(form.ratingMin) || undefined,
        amenities: (form.amenities || "").split(',').map(a=>a.trim()).filter(Boolean),
      };

      const out = await retry(() => postJSON("/api/recommend/venues-vendors", payload, { timeout: 20000 }), { retries: 1, delayMs: 500 });
      setData(Array.isArray(out?.results) ? out.results : []);
    } catch (e) {
      setErr(e?.message || "Request failed");
    } finally {
      setLoading(false);
    }
  }

  // Derived + sorting + pagination
  const sorted = useMemo(() => {
    const arr = [...(data || [])];
    const getPrice = (x) => Number(x?.estimated_cost ?? Infinity);
    const getCap = (x) => Number(x?.capacity ?? 0);
    const getScore = (x) => {
      const sc = Number(x?.score ?? 0);
      return sc <= 1 ? sc * 100 : sc;
    };
    switch (sort) {
      case 'price-asc':
        arr.sort((a,b)=> getPrice(a) - getPrice(b));
        break;
      case 'price-desc':
        arr.sort((a,b)=> getPrice(b) - getPrice(a));
        break;
      case 'capacity-desc':
        arr.sort((a,b)=> getCap(b) - getCap(a));
        break;
      default:
        arr.sort((a,b)=> getScore(b) - getScore(a));
    }
    return arr;
  }, [data, sort]);

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageSafe = Math.min(totalPages, Math.max(1, page));
  const paged = useMemo(() => sorted.slice((pageSafe-1)*pageSize, pageSafe*pageSize), [sorted, pageSafe, pageSize]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      <Card title={
        <div className="flex items-center justify-between">
          <span>Find venues & vendors</span>
          <span className="text-xs text-[var(--color-subtle)]">API: {API_URL || "(local)"}</span>
        </div>
      }>
        <form className="grid lg:grid-cols-12 gap-4" onSubmit={submit}>
          {/* Basic filters */}
          <div className="lg:col-span-3">
            <label className="label">City</label>
            <input className="input" value={form.city} onChange={(e)=>setForm(f=>({...f, city: e.target.value}))} placeholder="Chennai" autoComplete="address-level2" />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Budget (₹)</label>
            <input className="input" inputMode="numeric" pattern="[0-9]*" value={form.budget} onChange={(e)=>setForm(f=>({...f, budget: e.target.value.replace(/[^0-9]/g,'')}))} placeholder="200000" />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Capacity</label>
            <input className="input" inputMode="numeric" pattern="[0-9]*" value={form.capacity} onChange={(e)=>setForm(f=>({...f, capacity: e.target.value.replace(/[^0-9]/g,'')}))} placeholder="300" />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Style / Theme</label>
            <input className="input" value={form.style} onChange={(e)=>setForm(f=>({...f, style: e.target.value}))} placeholder="Traditional / Modern" />
          </div>

          {/* Advanced filters */}
          <div className="lg:col-span-12">
            <details className="rounded-xl border border-white/10 bg-white/5 p-4" open>
              <summary className="cursor-pointer text-sm text-[var(--color-ink)]">More filters</summary>
              <div className="grid md:grid-cols-3 xl:grid-cols-6 gap-4 mt-3">
                <div>
                  <label className="label">Event date</label>
                  <input type="date" className="input" value={form.date} onChange={(e)=>setForm(f=>({...f, date: e.target.value}))} />
                </div>
                <div>
                  <label className="label">Time window</label>
                  <select className="input" value={form.timeWindow} onChange={(e)=>setForm(f=>({...f, timeWindow: e.target.value}))}>
                    <option value="">Any</option>
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                    <option value="night">Night</option>
                  </select>
                </div>
                <div>
                  <label className="label">Indoor / Outdoor</label>
                  <select className="input" value={form.indoorOutdoor} onChange={(e)=>setForm(f=>({...f, indoorOutdoor: e.target.value}))}>
                    <option value="">Any</option>
                    <option value="indoor">Indoor</option>
                    <option value="outdoor">Outdoor</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label className="label">Rooms (min)</label>
                  <input className="input" inputMode="numeric" pattern="[0-9]*" value={form.rooms} onChange={(e)=>setForm(f=>({...f, rooms: e.target.value.replace(/[^0-9]/g,'')}))} placeholder="10" />
                </div>
                <div>
                  <label className="label">Distance from center (km)</label>
                  <input className="input" inputMode="numeric" value={form.distanceKm} onChange={(e)=>setForm(f=>({...f, distanceKm: e.target.value.replace(/[^0-9.]/g,'')}))} placeholder="<= 15" />
                </div>
                <div>
                  <label className="label">Minimum rating</label>
                  <select className="input" value={form.ratingMin} onChange={(e)=>setForm(f=>({...f, ratingMin: e.target.value}))}>
                    <option value="">Any</option>
                    <option value="3">3★</option>
                    <option value="4">4★</option>
                    <option value="4.5">4.5★</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 mt-6">
                  <input id="catering" type="checkbox" className="size-4" checked={form.catering} onChange={(e)=>setForm(f=>({...f, catering: e.target.checked}))} />
                  <label htmlFor="catering" className="text-sm text-[var(--color-ink)]">Catering</label>
                </div>
                <div className="flex items-center gap-2 mt-6">
                  <input id="parking" type="checkbox" className="size-4" checked={form.parking} onChange={(e)=>setForm(f=>({...f, parking: e.target.checked}))} />
                  <label htmlFor="parking" className="text-sm text-[var(--color-ink)]">Parking</label>
                </div>
                <div className="flex items-center gap-2 mt-6">
                  <input id="ac" type="checkbox" className="size-4" checked={form.ac} onChange={(e)=>setForm(f=>({...f, ac: e.target.checked}))} />
                  <label htmlFor="ac" className="text-sm text-[var(--color-ink)]">Air conditioning</label>
                </div>
                <div className="xl:col-span-3">
                  <label className="label">Amenities (comma separated)</label>
                  <input className="input" value={form.amenities} onChange={(e)=>setForm(f=>({...f, amenities: e.target.value}))} placeholder="stage, projector, valet" />
                </div>
              </div>
            </details>
          </div>

          <div className="lg:col-span-12 flex items-center justify-end gap-3">
            <button type="button" className="btn bg-white/10 text-[var(--color-ink)] hover:opacity-90" onClick={()=>setForm({ city:"", budget:"", capacity:"", style:"", date:"", timeWindow:"", indoorOutdoor:"", catering:false, parking:false, ac:false, rooms:"", distanceKm:"", ratingMin:"", amenities:"" })}>
              Clear
            </button>
            <button className="btn disabled:opacity-50 disabled:cursor-not-allowed" type="submit" disabled={!canSubmit || loading}>
              {loading ? "Suggesting…" : "Suggest"}
            </button>
          </div>
        </form>
        {loading && <div className="mt-4"><Spinner /></div>}
        {err && <p className="mt-3 text-sm text-[var(--color-brand-bad)]">{err}</p>}
      </Card>

      {/* Results */}
      <Card title={<Toolbar total={total} sort={sort} setSort={setSort} density={density} setDensity={setDensity} pageSize={pageSize} setPageSize={setPageSize} /> }>
        {total === 0 && !loading && !err ? (
          <p className="text-sm text-[var(--color-subtle)]">No results yet. Fill the form and click <b>Suggest</b>.</p>
        ) : null}

        <div className={`grid gap-3 ${density==='compact' ? 'md:grid-cols-3 xl:grid-cols-4' : 'md:grid-cols-2 xl:grid-cols-3'}`}>
          {paged.map((x, i) => {
            const scoreRaw = Number(x?.score ?? 0);
            const score = scoreRaw <= 1 ? Math.round(scoreRaw * 100) : Math.round(scoreRaw);
            const price = x?.estimated_cost?.toLocaleString?.('en-IN') || '-';
            const cap = x?.capacity ?? '—';
            const rating = x?.rating ?? '—';
            return (
              <div key={i} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--color-ink)] truncate">{x?.name || "Unnamed"}</div>
                    <div className="text-xs text-[var(--color-subtle)] truncate">{x?.type || "—"} • {x?.city || form.city || "—"}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm text-[var(--color-ink)]">Score <b>{isFinite(score) ? score : 0}</b></div>
                    <div className="text-xs text-[var(--color-subtle)]">₹{price}</div>
                  </div>
                </div>

                <div className="mt-2"><Progress value={score} /></div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="truncate"><span className="text-[var(--color-subtle)]">Cap:</span> {cap}</div>
                  <div className="truncate"><span className="text-[var(--color-subtle)]">Rating:</span> {rating}★</div>
                  <div className="truncate"><span className="text-[var(--color-subtle)]">Rooms:</span> {x?.rooms ?? '—'}</div>
                </div>

                {Array.isArray(x?.highlights) && x.highlights.length > 0 && (
                  <ul className="mt-2 text-xs list-disc list-inside text-[var(--color-subtle)] space-y-1 line-clamp-3">
                    {x.highlights.map((h, hi) => <li key={hi}>{h}</li>)}
                  </ul>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {x?.amenities?.slice?.(0, 6)?.map?.((a, ai) => (<Badge key={ai}>{a}</Badge>))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <button className="btn bg-white/10 text-[var(--color-ink)]" disabled={pageSafe<=1} onClick={()=>setPage(p=>Math.max(1, p-1))}>Prev</button>
            <div className="text-[var(--color-subtle)]">Page {pageSafe} / {totalPages}</div>
            <button className="btn" disabled={pageSafe>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages, p+1))}>Next</button>
          </div>
        )}
      </Card>
    </div>
  );
}
