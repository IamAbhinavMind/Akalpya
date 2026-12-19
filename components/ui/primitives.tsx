"use client";

import * as React from "react";
import {
  CheckCircle,
  Copy,
  Warning,
  WarningCircle,
  CircleNotch,
  Clock,
} from "@phosphor-icons/react";
import type { Flag, StudentStatus } from "@/lib/contracts";
import { flagDisplayInfo } from "@/lib/logic/flags";

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[2px] border border-hairline bg-paper px-1 font-mono text-[10px] font-medium text-ink-muted tabular-nums">
      {children}
    </kbd>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-sm bg-well ${className}`}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-sm border border-hairline bg-surface p-8">
      <h2 className="font-serif text-[20px] font-medium leading-tight text-ink">
        {title}
      </h2>
      <p className="max-w-lg text-[14px] leading-relaxed text-ink-muted">
        {description}
      </p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  title,
  message,
  hint,
  onRetry,
}: {
  title?: string;
  message: string;
  hint?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-red-pen/40 bg-warn px-4 py-3"
    >
      <div className="flex items-start gap-2.5">
        <WarningCircle size={18} className="mt-0.5 shrink-0 text-red-pen" />
        <div className="text-[13px] leading-snug">
          {title ? <p className="font-semibold text-red-pen">{title}</p> : null}
          <p className="text-ink">{message}</p>
          {hint ? <p className="mt-0.5 text-ink-muted">{hint}</p> : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-sm border border-red-pen px-3 py-1.5 text-[13px] font-medium text-red-pen transition-colors hover:bg-red-pen hover:text-surface"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

/**
 * Signature Parakh component (PRD §7.7):
 * Hand-circled red teacher margin mark using Caveat.
 */
export function MarginMark({
  marks,
  maxMarks,
  size = "md",
}: {
  marks: number | null;
  maxMarks: number;
  size?: "sm" | "md" | "lg";
}) {
  const display = marks === null ? "—" : Number.isInteger(marks) ? String(marks) : marks.toFixed(1);
  const dims =
    size === "lg"
      ? "h-16 w-16 text-[26px]"
      : size === "sm"
        ? "h-10 w-10 text-[16px]"
        : "h-12 w-12 text-[21px]";

  return (
    <div
      aria-label={`Mark: ${display} out of ${maxMarks}`}
      className={`relative inline-flex flex-col items-center justify-center leading-none text-red-pen ${dims}`}
    >
      {/* Hand-drawn uneven double loop mimicking red pen */}
      <svg
        viewBox="0 0 80 80"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <path
          d="M42 7C21 6 7 22 8 42c1 19 16 32 34 31 19-1 32-16 31-35C72 20 58 8 38 10"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-mark font-bold leading-none tabular-nums">{display}</span>
      <span className="font-mark text-[0.58em] leading-none text-red-pen/80 tabular-nums">
        /{maxMarks}
      </span>
    </div>
  );
}

export function FlagBadge({
  flag,
  peerName,
  showReason = false,
}: {
  flag: Flag;
  peerName?: string;
  showReason?: boolean;
}) {
  const info = flagDisplayInfo(flag, peerName);
  const Icon =
    flag === "similar" ? Copy : flag === "hard_to_read" ? Warning : WarningCircle;

  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen"
      title={info.reason}
    >
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
        <Icon size={13} weight="regular" className="shrink-0" />
        <span>{info.label}</span>
      </span>
      {showReason ? (
        <span className="font-normal text-ink-muted">— {info.reason}</span>
      ) : null}
    </span>
  );
}

export function ConfidenceMeter({ confidence }: { confidence: number | null }) {
  if (confidence === null) {
    return <span className="font-mono text-[12px] text-ink-muted">No score</span>;
  }
  const pct = Math.round(confidence * 100);
  const low = confidence < 0.65;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-[1px] bg-well">
        <div
          className={`h-full transition-all duration-150 ${low ? "bg-red-pen" : "bg-ink"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={`font-mono text-[12px] tabular-nums ${low ? "font-medium text-red-pen" : "text-ink-muted"}`}
      >
        {pct}%
      </span>
    </div>
  );
}

export function StatusChip({
  status,
  flaggedCount = 0,
}: {
  status: StudentStatus;
  flaggedCount?: number;
}) {
  if (status === "draft") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-2 py-0.5 text-[12px] text-ink-muted">
        <Clock size={12} /> Waiting for scans
      </span>
    );
  }
  if (status === "uploaded") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-hairline bg-surface px-2 py-0.5 text-[12px] text-ink">
        Scans attached
      </span>
    );
  }
  if (status === "queued") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-hairline bg-surface px-2 py-0.5 text-[12px] text-ink-muted">
        <Clock size={12} /> Queued
      </span>
    );
  }
  if (status === "transcribing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-ink/30 bg-surface px-2 py-0.5 text-[12px] text-ink">
        <CircleNotch size={12} className="animate-spin" /> Reading handwriting…
      </span>
    );
  }
  if (status === "grading") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-ink/30 bg-surface px-2 py-0.5 text-[12px] text-ink">
        <CircleNotch size={12} className="animate-spin" /> Grading…
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-red-pen/40 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen">
        <WarningCircle size={12} /> Failed. Retry
      </span>
    );
  }
  if (flaggedCount > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen">
        <WarningCircle size={12} /> Needs attention ({flaggedCount})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-approved/30 bg-surface px-2 py-0.5 text-[12px] font-medium text-approved">
      <CheckCircle size={12} /> Ready
    </span>
  );
}
