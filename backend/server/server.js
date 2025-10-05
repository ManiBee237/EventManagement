// server/server.js
import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const PORT = process.env.PORT || 4000;

/* -------------------------------------------
   Mock Data (can be replaced with DB later)
--------------------------------------------*/
const VENUES = [
  {
    name: "Grand Palace Hall",
    type: "Venue",
    city: "Chennai",
    capacity: 500,
    style: "Modern",
    estimated_cost: 80000,
    rating: 4.6,
    rooms: 12,
    amenities: ["AC", "Stage", "Projector", "Valet", "Green Room"],
    highlights: ["Centrally located", "Great lighting", "Flexible decor"],
    lat: 13.0827, lon: 80.2707
  },
  {
    name: "Riverfront Vista",
    type: "Venue",
    city: "Chennai",
    capacity: 350,
    style: "Traditional",
    estimated_cost: 60000,
    rating: 4.4,
    rooms: 8,
    amenities: ["AC", "Stage", "Parking"],
    highlights: ["Scenic views", "Outdoor lawn"],
    lat: 13.05, lon: 80.25
  },
  {
    name: "Skyline Loft",
    type: "Venue",
    city: "Chennai",
    capacity: 250,
    style: "Modern",
    estimated_cost: 50000,
    rating: 4.2,
    rooms: 6,
    amenities: ["AC", "Lift", "Parking"],
    highlights: ["Rooftop ambience", "Compact & chic"],
    lat: 13.09, lon: 80.28
  },
  {
    name: "Flora Decor",
    type: "Vendor",
    city: "Chennai",
    capacity: 0,
    style: "Modern",
    estimated_cost: 20000,
    rating: 4.5,
    rooms: 0,
    amenities: ["Flowers", "Lighting"],
    highlights: ["Theme experts", "Fast setup"]
  },
  {
    name: "StagePro",
    type: "Vendor",
    city: "Chennai",
    capacity: 0,
    style: "Modern",
    estimated_cost: 30000,
    rating: 4.3,
    rooms: 0,
    amenities: ["Stage", "Sound", "LED"],
    highlights: ["Concert-grade AV"]
  }
];

/* -------------------------------------------
   Helpers
--------------------------------------------*/
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function norm01(x, lo, hi) {
  if (hi === lo) return 0;
  return clamp((x - lo) / (hi - lo), 0, 1);
}
function leadDaysFromISO(iso) {
  if (!iso) return null;
  const today = new Date();
  const dt = new Date(iso);
  return Math.max(0, Math.round((dt - today) / (1000*60*60*24)));
}
function weekendFromISO(iso) {
  if (!iso) return 0;
  const d = new Date(iso).getDay(); // 0 Sun .. 6 Sat
  return (d === 0 || d === 6) ? 1 : 0;
}

/* -------------------------------------------
   1) Venue & Vendor Recommend
   POST /api/recommend/venues-vendors
--------------------------------------------*/
app.post("/api/recommend/venues-vendors", (req, res) => {
  const {
    city = "",
    budget = 0,
    capacity = 0,
    style = "",
    date,
    time_window,
    indoor_outdoor,
    catering_required,
    parking_required,
    ac_required,
    rooms = 0,
    distance_km,
    rating_min = 0,
    amenities = []
  } = req.body || {};

  const cityLC = String(city).toLowerCase();
  const styleLC = String(style).toLowerCase();

  // Simple scoring:
  // - City match
  // - Budget proximity
  // - Capacity fit
  // - Style match
  // - Rating
  // - Amenities hits
  const results = VENUES
    .filter(v => cityLC ? v.city.toLowerCase() === cityLC : true)
    .filter(v => rating_min ? (v.rating || 0) >= rating_min : true)
    .map(v => {
      let score = 0;

      // base
      score += 0.15 * (v.city.toLowerCase() === cityLC ? 1 : 0);
      score += 0.1 * norm01((v.rating || 0), 3.5, 5);

      // budget: better if close but not exceeding (for venues/vendors with price)
      if (v.estimated_cost && budget > 0) {
        const diff = Math.abs(budget - v.estimated_cost);
        const rel = diff / Math.max(1, budget);
        score += clamp(0.35 * (1 - rel), 0, 0.35);
      }

      // capacity: if venue, use capacity; if vendor, small neutral bump
      if (v.type === "Venue" && capacity > 0) {
        const fit = v.capacity >= capacity ? 1 : v.capacity / Math.max(1, capacity);
        score += 0.2 * clamp(fit, 0, 1);
      } else if (v.type === "Vendor") {
        score += 0.05;
      }

      // style
      if (styleLC) { score += 0.1 * (String(v.style).toLowerCase().includes(styleLC) ? 1 : 0); }

      // amenities
      if (Array.isArray(amenities) && amenities.length) {
        const have = new Set((v.amenities || []).map(a => a.toLowerCase()));
        const hits = amenities.filter(a => have.has(String(a).toLowerCase())).length;
        score += 0.1 * clamp(hits / amenities.length, 0, 1);
      }

      // air conditioning & parking (soft requirements)
      if (ac_required) score += (v.amenities || []).includes("AC") ? 0.05 : 0;
      if (parking_required) score += (v.amenities || []).includes("Parking") ? 0.05 : 0;

      // rooms (min)
      if (rooms > 0) {
        score += (v.rooms || 0) >= rooms ? 0.05 : 0;
      }

      return { ...v, score: clamp(score, 0, 1) * 100 };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  res.json({ results });
});

/* -------------------------------------------
   2) Attendance Predict
   POST /api/attendance/predict
--------------------------------------------*/
app.post("/api/attendance/predict", (req, res) => {
  const p = req.body || {};
  // Supports both simple form and the rich payload from upgraded page
  const invites = Number(p.invites ?? 0);

  // Channel mix defaults
  const chEmail = Number(p.channel_email_pct ?? 60)/100;
  const chSms   = Number(p.channel_sms_pct ?? 10)/100;
  const chSoc   = Number(p.channel_social_pct ?? 30)/100;

  // Email funnel defaults (if supplied)
  const open = Number(p.email_open_rate_pct ?? 30)/100;
  const click = Number(p.email_click_rate_pct ?? 5)/100;
  const rsvp = Number(p.email_rsvp_rate_pct ?? 3)/100;

  // Exogenous
  const weather = String(p.weather_hint || p.weather || "clear").toLowerCase();
  const isHoliday = Number(p.is_holiday === "yes" || p.is_holiday === 1 ? 1 : 0);

  // Lead time & seasonality
  const leadDays = Number(p.lead_days ?? leadDaysFromISO(p.date) ?? 21);
  const weekend = Number(p.is_weekend ?? weekendFromISO(p.date) ?? 0);

  // Base turnout rate by mix (very rough heuristic)
  let baseRate =
    0.30 * chEmail * (0.3 * open + 0.6 * click + 0.1 * rsvp) + // email performance
    0.15 * chSms +
    0.18 * chSoc +
    0.22; // baseline interest

  // Adjustments
  baseRate += weekend * 0.05;
  if (leadDays < 7) baseRate -= 0.05; else if (leadDays > 28) baseRate += 0.03;

  const weatherAdj = {
    clear: 0.03,
    rainy: -0.06,
    hot: -0.03,
    cold: -0.02,
    humid: -0.01,
    windy: -0.01,
    unknown: 0
  }[weather] ?? 0;

  baseRate += weatherAdj;
  baseRate -= isHoliday ? 0.03 : 0;

  baseRate = clamp(baseRate, 0.05, 0.95);

  const expected = Math.round(invites * baseRate);
  const spread = Math.max(10, Math.round(expected * 0.15));
  const low = Math.max(0, expected - spread);
  const high = expected + spread;

  const confidence =
    clamp(0.5 + (leadDays > 28 ? 0.1 : 0) + (weekend ? 0.05 : 0) - Math.abs(weatherAdj), 0.4, 0.9);

  res.json({
    expected,
    low,
    high,
    confidence,
    notes: { baseRate, weather, weekend, leadDays }
  });
});

/* -------------------------------------------
   3) Sentiment Analyze (single)
   POST /api/sentiment/analyze
--------------------------------------------*/
const POS = ["love", "loved", "great", "good", "amazing", "awesome", "tasty", "smooth", "nice"];
const NEG = ["bad", "cold", "late", "slow", "terrible", "mess", "worst", "nightmare", "noisy", "dirty"];

function analyzeText(t, aspects = []) {
  const s = String(t || "").toLowerCase();
  let score = 0;
  POS.forEach(w => { if (s.includes(w)) score += 1; });
  NEG.forEach(w => { if (s.includes(w)) score -= 1; });

  let label = "neutral";
  if (score >= 1) label = "positive";
  if (score <= -1) label = "negative";

  // key phrases = simple tokens that match lists
  const key_phrases = [...POS, ...NEG].filter(w => s.includes(w));

  // aspect mini-analysis (very naive)
  const aspectsOut = (aspects || []).map(a => {
    const name = String(a);
    const hitP = POS.some(w => s.includes(`${name} ${w}`)) || s.includes(name) && score > 0;
    const hitN = NEG.some(w => s.includes(`${name} ${w}`)) || s.includes(name) && score < 0;
    return {
      name,
      label: hitN ? "negative" : hitP ? "positive" : "neutral",
      explanation: hitN ? `Issues around ${name}` : hitP ? `Praise for ${name}` : ""
    };
  });

  return { label, score, key_phrases, aspects: aspectsOut };
}

app.post("/api/sentiment/analyze", (req, res) => {
  const { text, aspects = [] } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).send("text is required");
  const out = analyzeText(text, aspects);
  // pretend model confidence around number of matched tokens
  const conf = clamp(0.4 + Math.min(0.5, (out.key_phrases?.length || 0) * 0.1), 0, 0.95);
  res.json({ ...out, confidence: conf });
});

/* -------------------------------------------
   3b) Sentiment Batch
   POST /api/sentiment/batch
--------------------------------------------*/
app.post("/api/sentiment/batch", (req, res) => {
  const { items = [] } = req.body || {};
  const out = items.map((row) => {
    const r = analyzeText(row.text, row.aspects || []);
    const conf = clamp(0.4 + Math.min(0.5, (r.key_phrases?.length || 0) * 0.1), 0, 0.95);
    return {
      text: row.text,
      channel: row.channel || null,
      date: row.date || null,
      label: r.label,
      score: r.score,
      confidence: conf,
      key_phrases: r.key_phrases,
      aspects: r.aspects
    };
  });
  res.json({ items: out });
});

/* -------------------------------------------
   4) Dynamic Pricing
   POST /api/pricing/suggest
--------------------------------------------*/
app.post("/api/pricing/suggest", (req, res) => {
  const p = req.body || {};
  let price = Number(p.base_price || 0);

  // Adjustments
  const di = clamp(Number(p.demand_index ?? 0.5), 0, 1);      // 0..1
  const el = Number(p.elasticity_prior ?? -1.2);              // negative
  const lead = Number(p.lead_days ?? 21);
  const scarcity = Number(p.scarcity_index ?? 0);             // 0..1
  const compPremium = Number(p.competitor_premium ?? 0);      // (comp - base)/base
  const promoActive = Number(p.promo_active ?? 0);            // 0/1
  const promoPct = Number(p.promo_discount_pct ?? 0);

  // Start with demand & scarcity
  price *= (1 + 0.25 * (di - 0.5));          // ±12.5%
  price *= (1 + 0.15 * (scarcity));          // up to +15% when scarce
  price *= (1 + 0.1 * compPremium);          // chase competitor a bit

  // Lead days: short lead => small premium
  if (lead < 7) price *= 1.05;
  else if (lead > 28) price *= 0.98;

  // Promo: apply last (displayed price should reflect discount)
  if (promoActive && promoPct > 0) {
    price *= (1 - promoPct / 100);
  }

  // Guardrails: floor/ceiling
  const floor = Number(p.price_floor ?? 0);
  const ceil = Number(p.price_ceiling ?? price * 1.5);
  price = clamp(price, floor, ceil);

  // Uptake (toy curve using elasticity and relative to base)
  const relChange = (price - Number(p.base_price || 1)) / Math.max(1, Number(p.base_price || 1));
  let uptake = clamp(0.6 - (Math.abs(el) * relChange), 0.05, 0.95);
  // Demand nudges
  uptake += (di - 0.5) * 0.2;
  uptake = clamp(uptake, 0.05, 0.95);

  const confidence = clamp(0.55 + 0.15 * (1 - Math.abs(el + 0.5) / 3), 0.5, 0.9);

  res.json({
    price: Math.round(price),
    uptake: Number(uptake.toFixed(2)),
    confidence: Number(confidence.toFixed(2))
  });
});

/* -------------------------------------------
   5) Inventory Predict
   POST /api/inventory/predict
--------------------------------------------*/
app.post("/api/inventory/predict", (req, res) => {
  const p = req.body || {};
  const guests = Math.max(0, Math.floor(Number(p.guests || 0)));
  const mealType = String(p.meal_type || "mixed");
  const service = String(p.service_style || "buffet");

  const vegPct = Number(p.veg_pct ?? (mealType === "mixed" ? 60 : (mealType === "veg" ? 100 : 0))) / 100;
  const nonvegPct = 1 - vegPct;

  const startersPer = Number(p.starters_per_guest ?? 1.5);
  const mainsPer = Number(p.mains_per_guest ?? 1.0);
  const dessertsPer = Number(p.desserts_per_guest ?? 0.8);
  const beverageMl = Number(p.beverage_ml_per_guest ?? 350);
  const wastePct = Number(p.waste_buffer_pct ?? 8) / 100;

  // Service style multiplier
  const serviceMul = { buffet: 1.0, plated: 0.9, family: 1.05 }[service] ?? 1.0;

  // Compute base quantities
  const startersVeg = Math.ceil(guests * vegPct * startersPer * serviceMul * (1 + wastePct));
  const startersNV = Math.ceil(guests * nonvegPct * startersPer * serviceMul * (1 + wastePct));
  const mainsVeg = Math.ceil(guests * vegPct * mainsPer * serviceMul * (1 + wastePct));
  const mainsNV = Math.ceil(guests * nonvegPct * mainsPer * serviceMul * (1 + wastePct));
  const desserts = Math.ceil(guests * dessertsPer * serviceMul * (1 + wastePct));
  const beverageL = Math.ceil((guests * beverageMl * (1 + wastePct)) / 1000);

  // Pack snapping & costs (if pack_sizes present)
  const packs = Array.isArray(p.pack_sizes) ? p.pack_sizes : [];
  function costFor(name, unit, needQty) {
    const pack = packs.find(x => x.name.toLowerCase().includes(name.toLowerCase()));
    if (!pack) return { packs: null, cost: null };
    const size = Number(pack.size || 1);
    const unit_cost = Number(pack.unit_cost || 0);
    const npacks = Math.ceil(needQty / size);
    return { packs: npacks, cost: npacks * unit_cost };
  }

  const items = [
    { name: "Paneer Tikka", unit: "pcs", quantity: startersVeg },
    { name: "Chicken Kebab", unit: "pcs", quantity: startersNV },
    { name: "Veg Main (Rice/Dal)", unit: "plate", quantity: mainsVeg },
    { name: "Non-veg Main", unit: "plate", quantity: mainsNV },
    { name: "Dessert", unit: "pcs", quantity: desserts },
    { name: "Beverage", unit: "L", quantity: beverageL }
  ].map(it => {
    const snap = costFor(it.name, it.unit, it.quantity);
    return {
      ...it,
      packs: snap.packs ?? undefined,
      cost_total: snap.cost ?? undefined
    };
  });

  res.json({ items });
});

/* ------------------------------------------- */
app.get("/", (_req, res) => res.send("Event Intel API OK"));
app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
