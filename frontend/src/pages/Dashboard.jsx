// src/pages/Dashboard.jsx
import React from "react";
import {
  Building2,
  CalendarCheck2,
  Users,
  MessageSquareText,
  IndianRupee,
  Boxes,
  BarChart3,
  ArrowRight
} from "lucide-react";
import { Link } from "react-router-dom";
import Card from "../components/Card";

// OPTIONAL: pull live KPIs if you’re using the shared store; falls back gracefully if not.
let useStore = null;
try {
  // if you don't have this store, the try/catch keeps it optional
  // eslint-disable-next-line import/no-unresolved
  ({ useAppState: useStore } = require("../store/appState.jsx"));
} catch {}

// ————— atoms —————
function Badge({ children, tone }) {
  const base =
    "inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-[11px] font-medium border";
  const tones = {
    slate: `${base} bg-white/5 text-[var(--color-subtle)] border-white/10`,
    good: `${base} bg-[var(--color-brand-good)]/12 text-[var(--color-brand-good)] border-[var(--color-brand-good)]/25`,
    moderate: `${base} bg-[var(--color-brand-moderate)]/12 text-[var(--color-brand-moderate)] border-[var(--color-brand-moderate)]/25`,
    bad: `${base} bg-[var(--color-brand-bad)]/12 text-[var(--color-brand-bad)] border-[var(--color-brand-bad)]/25`,
  };
  return <span className={tones[tone] || tones.slate}>{children}</span>;
}

function Progress({ value }) {
  const clamped = Math.min(100, Math.max(0, Number(value) || 0));
  return (
    <div className="w-full h-2 rounded-full bg-white/5 border border-white/10 overflow-hidden">
      <div
        className="h-full rounded-full bg-gradient-to-r from-white/30 to-white/60 transition-[width] duration-700"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function StatItem({ icon: Icon, label, value, hint }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="size-9 rounded-lg bg-white/5 border border-white/10 grid place-items-center">
        <Icon className="size-4 text-[var(--color-subtle)]" />
      </div>
      <div className="min-w-0">
        <div className="text-xs text-[var(--color-subtle)]">{label}</div>
        <div className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">
          {value}
        </div>
        {hint ? (
          <div className="text-[10px] mt-0.5 text-[var(--color-subtle)]">
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FooterLink({ to, children }) {
  const Comp = to ? Link : "button";
  const props = to ? { to } : { type: "button" };
  return (
    <Comp
      {...props}
      className="inline-flex items-center gap-1.5 text-xs text-[var(--color-ink)]/90 hover:text-[var(--color-ink)] transition"
    >
      {children} <ArrowRight className="size-3.5" />
    </Comp>
  );
}

function Skeleton({ className = "" }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-white/5 border border-white/10 ${className}`}
    />
  );
}

// helpers
const inr = (n) =>
  Number.isFinite(Number(n))
    ? `₹${Number(n).toLocaleString("en-IN")}`
    : n ?? "-";

// ————— main —————
export default function Dashboard() {
  // Live state (safe optional)
  let store = null;
  try {
    store = useStore ? useStore() : null;
  } catch {
    store = null;
  }

  // Derive KPIs with fallbacks
  const expected = store?.state?.attendance?.lastForecast?.expected ?? 312;
  const expectedCap =
    store?.state?.constraints?.capacity ||
    store?.state?.attendance?.lastForecast?.capacity ||
    350;
  const attendancePct = Math.round(
    Math.min(100, (Number(expected) / Number(expectedCap || 1)) * 100)
  );

  const revenue7d = store?.state?.pricing?.last7dRevenue ?? 374000; // in ₹
  const tasksOptimizedPct =
    store?.state?.scheduling?.optimizedPct ?? 75;
  const criticalPathSaved =
    store?.state?.scheduling?.savedTime ?? "-1h20m";
  const stockReadinessPct =
    store?.state?.inventory?.readinessPct ?? 92;

  const venueTop =
    store?.state?.venues?.top?.[0]?.name ?? "Grand Palace Hall";
  const venueScore =
    Math.round(
      ((store?.state?.venues?.top?.[0]?.score ?? 0.92) * 100) * 1
    ) / 1;

  const pricingSuggested =
    store?.state?.pricing?.suggestion?.price ?? 1200;
  const elasticity =
    store?.state?.pricing?.suggestion?.elasticity ?? -1.3;
  const demandGauge =
    Math.round(
      100 *
        (store?.state?.pricing?.suggestion?.demand_index ?? 0.64)
    ) || 64;

  const sentimentPosPct =
    Math.round(
      100 * (store?.state?.sentiment?.last24h?.positive ?? 0.78)
    ) || 78;
  const vipCount = store?.state?.attendance?.lastForecast?.vip ?? 42;

  const inventoryDeltaLbl =
    store?.state?.inventory?.deltaLabel ?? "+15% Beverages";
  const inventoryBalanceNote =
    store?.state?.inventory?.balanceNote ??
    "Balanced for Day 2 • Wastage risk low";
  const inventoryGauge =
    Math.round(100 * (store?.state?.inventory?.balancePct ?? 0.67));

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            Event Intelligence
          </h1>
          <p className="text-sm text-[var(--color-subtle)]">
            Calm analytics across venues, scheduling, pricing, and ops.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full sm:w-auto">
          <StatItem
            icon={Users}
            label="Expected"
            value={
              Number.isFinite(expected) ? `${expected} / ${expectedCap}` : "-"
            }
            hint="window: 6–7 PM"
          />
          <StatItem
            icon={IndianRupee}
            label="Revenue"
            value={inr(revenue7d).replace("₹", "₹")}
            hint="last 7 days"
          />
          <StatItem
            icon={CalendarCheck2}
            label="Tasks optimized"
            value={`${tasksOptimizedPct}%`}
            hint={`critical path ${criticalPathSaved}`}
          />
          <StatItem
            icon={Boxes}
            label="Stock readiness"
            value={`${stockReadinessPct}%`}
            hint="wastage low"
          />
        </div>
      </div>

      {/* Cards */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
        {/* Venue & Vendor */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <Building2 className="size-5 text-[var(--color-subtle)]" />
              <span>Venue & Vendor Suggestions</span>
            </div>
          }
          footer={<FooterLink to="/venue-vendor">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-base sm:text-lg font-semibold text-[var(--color-ink)]">
                  {venueTop || <Skeleton className="h-5 w-40" />}
                </div>
                <div className="text-xs text-[var(--color-subtle)]">
                  Match score {Number.isFinite(venueScore) ? venueScore : "--"} / 100
                </div>
              </div>
              <Badge tone="slate">Premium</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Budget {inr(store?.state?.constraints?.budget ?? 80000)}</Badge>
              <Badge tone="good">Capacity {store?.state?.constraints?.capacity ?? 500}</Badge>
              <Badge tone="moderate">Style {store?.state?.event?.style ?? "Modern"}</Badge>
            </div>
            <Progress value={venueScore} />
            <div className="text-xs text-[var(--color-subtle)]">
              Top 3: {store?.state?.venues?.top?.map?.(v => v.name).slice(0,3).join(" • ") || "Grand Palace • Riverfront Vista • Skyline Loft"}
            </div>
          </div>
        </Card>

        {/* Task Scheduling */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <CalendarCheck2 className="size-5 text-[var(--color-subtle)]" />
              <span>Task Scheduling Optimizer</span>
            </div>
          }
          footer={<FooterLink to="/task-scheduling">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-base sm:text-lg font-semibold text-[var(--color-ink)]">
                  Next: {store?.state?.scheduling?.tasks?.[0]?.name ?? "Stage Setup"}
                </div>
                <div className="text-xs text-[var(--color-subtle)]">
                  {store?.state?.event?.date
                    ? `Auto • ${new Date(store.state.event.date).toLocaleDateString()}`
                    : "Auto • date pending"}
                </div>
              </div>
              <Badge tone="good">On track</Badge>
            </div>
            <Progress value={tasksOptimizedPct} />
            <div className="flex items-center justify-between text-xs text-[var(--color-subtle)]">
              <span>Critical path shortened</span>
              <span className="font-medium text-[var(--color-ink)]">
                {criticalPathSaved}
              </span>
            </div>
          </div>
        </Card>

        {/* Attendance */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <Users className="size-5 text-[var(--color-subtle)]" />
              <span>Attendance Prediction</span>
            </div>
          }
          footer={<FooterLink to="/attendance">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-end gap-2">
              <div className="text-2xl font-semibold text-[var(--color-ink)] leading-none">
                {expected}
              </div>
              <div className="text-[var(--color-subtle)]">/ {expectedCap} expected</div>
            </div>
            <Progress value={attendancePct} />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="moderate">
                No-shows ~{Math.max(0, 100 - attendancePct)}%
              </Badge>
              <Badge tone="slate">VIP RSVPs {vipCount}</Badge>
              <Badge tone="slate">
                Late window {store?.state?.attendance?.lastForecast?.lateWindow ?? "6–7 PM"}
              </Badge>
            </div>
          </div>
        </Card>

        {/* Sentiment */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <MessageSquareText className="size-5 text-[var(--color-subtle)]" />
              <span>Sentiment Analysis</span>
            </div>
          }
          footer={<FooterLink to="/sentiment">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-semibold text-[var(--color-ink)]">
                {sentimentPosPct}%
              </span>
              <span className="text-[var(--color-subtle)]">positive (24h)</span>
            </div>
            <div className="flex gap-2">
              <Badge tone="good">😊 Positive</Badge>
              <Badge tone="moderate">😐 Neutral</Badge>
              <Badge tone="bad">😡 Negative</Badge>
            </div>
            <Progress value={sentimentPosPct} />
            <div className="text-xs text-[var(--color-subtle)]">
              Theme: “{store?.state?.sentiment?.theme ?? "food & service"}” • Spike {store?.state?.sentiment?.spikeAt ?? "8:30 PM"}
            </div>
          </div>
        </Card>

        {/* Dynamic Pricing */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <IndianRupee className="size-5 text-[var(--color-subtle)]" />
              <span>Dynamic Pricing</span>
            </div>
          }
          footer={<FooterLink to="/dynamic-pricing">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-end gap-2">
              <div className="text-2xl font-semibold text-[var(--color-ink)] leading-none">
                {inr(pricingSuggested)}
              </div>
              <Badge tone="moderate">Demand</Badge>
            </div>
            <Progress value={demandGauge} />
            <div className="flex items-center gap-2 text-xs text-[var(--color-subtle)]">
              <BarChart3 className="size-3.5" />
              <span>
                Elasticity {elasticity} • sensitivity{" "}
                {Math.abs(Number(elasticity)) >= 1.2 ? "medium" : "low"}
              </span>
            </div>
          </div>
        </Card>

        {/* Inventory */}
        <Card
          title={
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <Boxes className="size-5 text-[var(--color-subtle)]" />
              <span>Inventory Prediction</span>
            </div>
          }
          footer={<FooterLink to="/inventory">Open</FooterLink>}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-base sm:text-lg font-semibold text-[var(--color-ink)]">
                {inventoryDeltaLbl}
              </div>
              <Badge tone="moderate">Adjust</Badge>
            </div>
            <Progress value={inventoryGauge} />
            <div className="text-xs text-[var(--color-subtle)]">
              {inventoryBalanceNote}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
