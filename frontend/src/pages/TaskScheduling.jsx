// src/pages/TaskScheduling.jsx
import React, { useMemo, useState } from "react";
import { useAppState } from "../store/appState.jsx";
import Card from "../components/Card.jsx";

// ---------- helpers ----------
const DAY_MIN = 24 * 60;

function toMinutes(hhmm) {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
function fromMinutes(mins) {
  const m = Math.max(0, mins | 0);
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return `${String(h).padStart(2, "0")}:${mm}`;
}

// 12h <-> 24h
function to24h(h12, m, ap) {
  let h = Number(h12) % 12;
  if (ap === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${String(Number(m) % 60).padStart(2, "0")}`;
}
function from24h(hhmm) {
  if (!hhmm) return { h: "12", m: "00", ap: "AM" };
  let [h, m] = hhmm.split(":").map((n) => Number(n));
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return { h: String(h), m: String(m).padStart(2, "0"), ap };
}

// ---------- tiny AM/PM picker ----------
function TimeAMPM({ label, value, onChange }) {
  const { h, m, ap } = from24h(value);
  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const minutes = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")); // 5-min steps

  function set({ hh = h, mm = m, mer = ap }) {
    onChange?.(to24h(hh, mm, mer));
  }

  return (
    <div>
      <label className="label">{label}</label>
      <div className="grid grid-cols-3 gap-2">
        <select className="input" value={h} onChange={(e) => set({ hh: e.target.value })}>
          {hours.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <select className="input" value={m} onChange={(e) => set({ mm: e.target.value })}>
          {minutes.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <select className="input" value={ap} onChange={(e) => set({ mer: e.target.value })}>
          <option>AM</option>
          <option>PM</option>
        </select>
      </div>
    </div>
  );
}

export default function TaskScheduling() {
  const { state, actions } = useAppState();
  const { event, constraints, scheduling } = state;

  const overnight = !!scheduling.overnight;

  // derive numeric times
  const startM = toMinutes(scheduling.startTime);
  const rawEndM = toMinutes(scheduling.endTime);
  const endM =
    overnight && Number.isInteger(startM) && Number.isInteger(rawEndM) && rawEndM <= startM
      ? rawEndM + DAY_MIN
      : rawEndM;

  // validation
  const isTimesValid = Number.isInteger(startM) && Number.isInteger(endM) && endM > startM;

  // clamp extremes
  const setupMins = Math.max(0, Math.min(600, Number(scheduling.setupMins) || 0));   // 0..600
  const bufferMins = Math.max(0, Math.min(120, Number(scheduling.bufferMins) || 0)); // 0..120

  // compute preview draft
  const draft = useMemo(() => {
    if (!isTimesValid) return [];
    const start = startM;
    const end = endM;
    const slots = [];
    if (setupMins > 0) slots.push({ name: "Setup", start, end: start + setupMins, critical: true });

    const mainStart = (slots.at(-1)?.end ?? start) + bufferMins;
    const mainEnd = end - bufferMins;
    if (mainEnd > mainStart)
      slots.push({ name: "Main Event", start: mainStart, end: mainEnd, critical: true });

    const teardown = Math.min(60, Math.round((setupMins || 30) / 2));
    const tearStart = Math.min(end - 1, mainEnd + bufferMins);
    slots.push({
      name: "Teardown",
      start: tearStart,
      end: Math.min(end, tearStart + teardown),
      critical: false,
    });
    return slots;
  }, [isTimesValid, startM, endM, setupMins, bufferMins]);

  // change helper
  function onChange(path, key, value) {
    const map = {
      event: actions.updateEvent,
      constraints: actions.updateConstraints,
      scheduling: actions.updateScheduling,
    };
    (map[path] || (() => {}))({ [key]: value });
  }

  // save feedback
  const [saved, setSaved] = useState(false);
  function saveDraft() {
    if (!isTimesValid) return;
    actions.setTasks(draft);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  }

  const invalidMsg = !isTimesValid
    ? overnight
      ? "With 'Ends next day' on, End must still be later than Start (after rolling to next day)."
      : "End must be after Start. Turn on 'Ends next day' for overnight events."
    : "";

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4">
      <Card title="Task Scheduling">
        <div className="grid lg:grid-cols-12 gap-4">
          {/* Event basics */}
          <div className="lg:col-span-3">
            <label className="label">City</label>
            <input
              className="input"
              value={event.city}
              onChange={(e) => onChange("event", "city", e.target.value)}
              placeholder="Chennai"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Date</label>
            <input
              type="date"
              className="input"
              value={event.date}
              onChange={(e) => onChange("event", "date", e.target.value)}
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Time window</label>
            <select
              className="input"
              value={event.timeWindow}
              onChange={(e) => onChange("event", "timeWindow", e.target.value)}
            >
              <option value="">Any</option>
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
              <option value="night">Night</option>
            </select>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Style / Theme</label>
            <input
              className="input"
              value={event.style}
              onChange={(e) => onChange("event", "style", e.target.value)}
              placeholder="Traditional / Modern"
            />
          </div>

          {/* Constraints */}
          <div className="lg:col-span-3">
            <label className="label">Budget (₹)</label>
            <input
              className="input"
              inputMode="numeric"
              value={constraints.budget}
              onChange={(e) => onChange("constraints", "budget", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="200000"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Capacity</label>
            <input
              className="input"
              inputMode="numeric"
              value={constraints.capacity}
              onChange={(e) => onChange("constraints", "capacity", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="300"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Indoor / Outdoor</label>
            <select
              className="input"
              value={constraints.indoorOutdoor}
              onChange={(e) => onChange("constraints", "indoorOutdoor", e.target.value)}
            >
              <option value="">Any</option>
              <option value="indoor">Indoor</option>
              <option value="outdoor">Outdoor</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>
          <div className="lg:col-span-3">
            <label className="label">Rooms (min)</label>
            <input
              className="input"
              inputMode="numeric"
              value={constraints.rooms}
              onChange={(e) => onChange("constraints", "rooms", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="10"
            />
          </div>

          {/* Scheduling specifics with AM/PM */}
          <div className="lg:col-span-3">
            <TimeAMPM
              label="Start time"
              value={scheduling.startTime}
              onChange={(val) => onChange("scheduling", "startTime", val)}
            />
          </div>
          <div className="lg:col-span-3">
            <TimeAMPM
              label="End time"
              value={scheduling.endTime}
              onChange={(val) => onChange("scheduling", "endTime", val)}
            />
          </div>
          <div className="lg:col-span-3">
            <label className="label">Setup (mins)</label>
            <input
              className="input"
              inputMode="numeric"
              value={scheduling.setupMins}
              onChange={(e) => onChange("scheduling", "setupMins", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="60"
            />
          </div>
            <div className="lg:col-span-3">
            <label className="label">Buffer (mins)</label>
            <input
              className="input"
              inputMode="numeric"
              value={scheduling.bufferMins}
              onChange={(e) => onChange("scheduling", "bufferMins", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="15"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="label">Staff count</label>
            <input
              className="input"
              inputMode="numeric"
              value={scheduling.staffCount}
              onChange={(e) => onChange("scheduling", "staffCount", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="8"
            />
          </div>
          <div className="lg:col-span-6">
            <label className="label">Locked vendors (comma separated)</label>
            <input
              className="input"
              value={scheduling.lockedVendors.join(", ")}
              onChange={(e) =>
                onChange(
                  "scheduling",
                  "lockedVendors",
                  e.target.value.split(",").map((x) => x.trim()).filter(Boolean)
                )
              }
              placeholder="DJ Max, Flora Decor, StagePro"
            />
          </div>
          <div className="lg:col-span-3 flex items-end">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={overnight}
                onChange={(e) => onChange("scheduling", "overnight", e.target.checked)}
              />
              Ends next day
            </label>
          </div>

          {/* Inline hint if invalid */}
          <div className="lg:col-span-12">
            {!isTimesValid && (
              <p className="text-xs text-[var(--color-subtle)]">
                {invalidMsg}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-3">
          <button
            className="btn bg-white/10 text-[var(--color-ink)]"
            type="button"
            onClick={() =>
              actions.updateScheduling({
                startTime: "12:00",
                endTime: "01:00",
                overnight: false,
                setupMins: 60,
                bufferMins: 15,
                staffCount: 8,
                lockedVendors: [],
              })
            }
          >
            Reset
          </button>

          <button
            className="btn disabled:opacity-50 disabled:cursor-not-allowed"
            type="button"
            disabled={!isTimesValid}
            onClick={saveDraft}
            title={!isTimesValid ? "Set valid start/end (use 'Ends next day' if needed)" : "Save to shared state"}
          >
            {saved ? "Saved ✔" : "Save Draft Timeline"}
          </button>
        </div>
      </Card>

      {/* Preview (computed) */}
      <Card title="Draft timeline (preview)">
        {draft.length === 0 ? (
          <p className="text-sm text-[var(--color-subtle)]">Set valid start/end times to preview.</p>
        ) : (
          <div className="grid md:grid-cols-3 gap-3">
            {draft.map((t, i) => (
              <div key={`draft-${i}`} className="card">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-[var(--color-ink)]">{t.name}</div>
                  <span className="text-xs text-[var(--color-subtle)]">
                    {t.critical ? "critical" : "flex"}
                  </span>
                </div>
                <div className="mt-1 text-sm">
                  {fromMinutes(t.start)} → {fromMinutes(t.end)}
                </div>
                <div className="text-xs text-[var(--color-subtle)]">{t.end - t.start} mins</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Saved (from global state) */}
      <Card title="Saved timeline (shared)">
        {Array.isArray(scheduling.tasks) && scheduling.tasks.length > 0 ? (
          <div className="grid md:grid-cols-3 gap-3">
            {scheduling.tasks.map((t, i) => (
              <div key={`saved-${i}`} className="card">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-[var(--color-ink)]">{t.name}</div>
                  <span className="text-xs text-[var(--color-subtle)]">
                    {t.critical ? "critical" : "flex"}
                  </span>
                </div>
                <div className="mt-1 text-sm">
                  {fromMinutes(t.start)} → {fromMinutes(t.end)}
                </div>
                <div className="text-xs text-[var(--color-subtle)]">{t.end - t.start} mins</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--color-subtle)]">
            Nothing saved yet. Click <b>Save Draft Timeline</b> to persist and share across pages.
          </p>
        )}
      </Card>
    </div>
  );
}
