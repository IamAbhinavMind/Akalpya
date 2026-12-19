"use client";

import * as React from "react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import {
  ArrowsOutSimple,
  CaretLeft,
  CaretRight,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from "@phosphor-icons/react";
import type { SignedPage } from "@/lib/contracts";
import { Kbd } from "@/components/ui/primitives";

export function ScanViewer({
  pages,
  activePageNo,
  onPageChange,
  studentName,
}: {
  pages: SignedPage[];
  activePageNo: number;
  onPageChange: (pageNo: number) => void;
  studentName: string;
}) {
  const current = pages.find((p) => p.page_no === activePageNo) ?? pages[0];
  const currentIndex = pages.findIndex((p) => p.page_no === current?.page_no);

  if (!current) {
    return (
      <div className="scan-well-surface flex h-full items-center justify-center rounded-sm p-8 text-center">
        <p className="text-[14px] text-ink-muted">
          No scanned pages attached for {studentName}.
        </p>
      </div>
    );
  }

  return (
    <div className="scan-well-surface flex h-full flex-col overflow-hidden rounded-sm">
      <TransformWrapper
        key={current.id}
        initialScale={1}
        minScale={0.6}
        maxScale={3}
        wheel={{ step: 0.15 }}
        doubleClick={{ mode: "reset" }}
      >
        {({ zoomIn, zoomOut, resetTransform }) => (
          <>
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-hairline bg-surface px-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentIndex <= 0}
                  onClick={() => {
                    const prev = pages[currentIndex - 1];
                    if (prev) onPageChange(prev.page_no);
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink disabled:opacity-35"
                >
                  <CaretLeft size={14} />
                </button>
                <span className="min-w-[74px] text-center font-mono text-[12px] text-ink tabular-nums">
                  Page {current.page_no} / {pages.length}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentIndex >= pages.length - 1}
                  onClick={() => {
                    const next = pages[currentIndex + 1];
                    if (next) onPageChange(next.page_no);
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink disabled:opacity-35"
                >
                  <CaretRight size={14} />
                </button>
                <span className="ml-1 hidden items-center gap-1 text-[11px] text-ink-muted xl:inline-flex">
                  <Kbd>[</Kbd> <Kbd>]</Kbd>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => zoomOut()}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink"
                >
                  <MagnifyingGlassMinus size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => zoomIn()}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink"
                >
                  <MagnifyingGlassPlus size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Fit to width"
                  onClick={() => resetTransform()}
                  className="inline-flex h-7 items-center gap-1 rounded-[2px] border border-hairline px-2 text-[11px] font-medium text-ink hover:border-ink"
                >
                  <ArrowsOutSimple size={12} /> Fit
                </button>
              </div>
            </div>

            <div className="relative flex-1 overflow-hidden bg-well">
              <TransformComponent
                wrapperStyle={{ width: "100%", height: "100%" }}
                contentStyle={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "center",
                  padding: "16px",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={current.url}
                  alt={`Scanned page ${current.page_no} of ${studentName}'s answer sheet`}
                  className="max-h-full w-auto max-w-full border border-hairline bg-surface"
                  draggable={false}
                />
              </TransformComponent>
            </div>
          </>
        )}
      </TransformWrapper>
    </div>
  );
}
