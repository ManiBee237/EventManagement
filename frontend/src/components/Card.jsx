import React from "react";

export default function Card({ title, actions, children, className = "" }) {
  return (
    <section
      className={[
        "card", // uses your global .card utility
        "rounded-2xl bg-[#0f1a33] border border-[#1f2a44] shadow-[var(--shadow-soft)]",
        "overflow-hidden",
        className,
      ].join(" ")}
    >
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-white/5">
          <div className="text-[15px] font-semibold text-[var(--color-ink)]">
            {typeof title === "string" ? <span>{title}</span> : title}
          </div>
          {actions ? <div className="shrink-0">{actions}</div> : null}
        </header>
      )}
      <div className="min-w-0">{children}</div>
    </section>
  );
}
