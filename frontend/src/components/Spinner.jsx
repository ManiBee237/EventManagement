import React from "react";

export default function Spinner({ size = 18, className = "" }) {
  const s = Number(size);
  return (
    <div className={["inline-flex items-center gap-2", className].join(" ")}>
      <svg
        width={s}
        height={s}
        viewBox="0 0 24 24"
        className="animate-spin"
        aria-label="Loading"
      >
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <circle
            cx="12"
            cy="12"
            r="9"
            className="opacity-20"
            stroke="currentColor"
          />
          <path
            d="M21 12a9 9 0 0 0-9-9"
            className="opacity-90"
            stroke="currentColor"
          />
        </g>
      </svg>
      <span className="text-xs text-[var(--color-subtle)]">Loading…</span>
    </div>
  );
}
