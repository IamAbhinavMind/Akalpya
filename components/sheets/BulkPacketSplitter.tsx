"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CircleNotch,
  FilePdf,
  Scissors,
  UploadSimple,
} from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import { normalizeFiles, type NormalizedPage } from "@/lib/client/normalize";
import { uploadNormalizedPages } from "@/lib/client/upload";
import type { PacketGroup, PacketSplitResponse } from "@/lib/contracts";

async function pageToCompactBase64(page: NormalizedPage): Promise<{
  pageNo: number;
  mimeType: string;
  dataBase64: string;
}> {
  const bitmap = await createImageBitmap(page.blob);
  const maxDim = 900;
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > maxDim ? maxDim / longest : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
  return {
    pageNo: 1,
    mimeType: "image/jpeg",
    dataBase64: dataUrl.split(",")[1] ?? "",
  };
}

export function BulkPacketSplitter({ examId }: { examId: string }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [open, setOpen] = React.useState(false);
  const [pages, setPages] = React.useState<NormalizedPage[]>([]);
  const [hintPerStudent, setHintPerStudent] = React.useState(2);
  const [splitting, setSplitting] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [splitMode, setSplitMode] = React.useState<"gemini_live" | "heuristic_preview" | null>(null);
  const [groups, setGroups] = React.useState<PacketGroup[]>([]);

  async function handlePacketFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setSplitting(true);
    setOpen(true);
    try {
      const normalized = await normalizeFiles(Array.from(fileList), 0);
      setPages(normalized);

      // Process pages in compact chunks (5 pages per request) so even 100–1,000-page PDFs
      // stay safely under Vercel's 4.5 MB request body limit.
      const chunkSize = 5;
      const mergedGroups: PacketGroup[] = [];
      let latestMode: "gemini_live" | "heuristic_preview" = "heuristic_preview";

      for (let start = 0; start < normalized.length; start += chunkSize) {
        const slice = normalized.slice(start, start + chunkSize);
        const encoded = await Promise.all(
          slice.map(async (p, idx) => {
            const item = await pageToCompactBase64(p);
            return {
              page_no: start + idx + 1,
              mimeType: item.mimeType,
              dataBase64: item.dataBase64,
            };
          }),
        );

        const res = await fetch("/api/packets/split", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: encoded,
            pages_per_student_hint: hintPerStudent,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message ?? "Could not detect student boundaries.");
        }

        const parsed = body as PacketSplitResponse;
        latestMode = parsed.mode;
        for (const g of parsed.groups) {
          const idx = mergedGroups.length + 1;
          mergedGroups.push({
            ...g,
            group_id: `pkt-${idx}`,
            name: g.name === `Student 1` && start > 0 ? `Student ${idx}` : g.name,
            roll_no: g.roll_no.startsWith("PKT-") ? `PKT-${String(idx).padStart(2, "0")}` : g.roll_no,
          });
        }
      }

      setSplitMode(latestMode);
      setGroups(mergedGroups);
      toast.push(
        `Detected ${mergedGroups.length} student script${mergedGroups.length === 1 ? "" : "s"} across ${normalized.length} pages.`,
        "success",
      );
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Packet split failed.", "error");
    } finally {
      setSplitting(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function updateGroup(idx: number, field: "name" | "roll_no", value: string) {
    setGroups((prev) =>
      prev.map((g, i) => (i === idx ? { ...g, [field]: value } : g)),
    );
  }

  async function handleImportPackets() {
    if (groups.length === 0 || pages.length === 0) return;
    setImporting(true);
    try {
      let createdCount = 0;
      for (const group of groups) {
        const sRes = await fetch("/api/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            exam_id: examId,
            name: group.name.trim() || "Student",
            roll_no: group.roll_no.trim() || "AUTO",
          }),
        });
        if (!sRes.ok) {
          throw new Error(`Could not create student ${group.name}.`);
        }
        const student = (await sRes.json()) as { id: string };
        const assignedPages = group.page_nos
          .map((no) => pages[no - 1])
          .filter((p): p is NormalizedPage => Boolean(p));

        if (assignedPages.length > 0) {
          await uploadNormalizedPages(student.id, assignedPages);
        }
        createdCount += 1;
      }

      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPages([]);
      setGroups([]);
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["review", examId] });
      toast.push(
        `Imported ${createdCount} students with split pages attached. Click Process all to grade.`,
        "success",
      );
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Import failed.", "error");
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="mb-6 rounded-sm border border-ink/20 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Scissors size={18} className="mt-0.5 shrink-0 text-red-pen" />
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              Bulk Packet Auto-Splitter
              <span className="ml-2 rounded-[2px] border border-red-pen/30 bg-warn px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-red-pen">
                No one-by-one clicking
              </span>
            </h2>
            <p className="text-[12px] text-ink-muted">
              Drop one multi-student PDF from a college scanner or camera burst. Parakh detects Roll No / Name cover headers and splits scripts per student automatically.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="hidden items-center gap-1.5 text-[12px] text-ink-muted sm:inline-flex">
            <span>Pages/script</span>
            <input
              type="number"
              min={1}
              max={15}
              value={hintPerStudent}
              onChange={(e) => setHintPerStudent(Math.max(1, Number(e.target.value) || 2))}
              className="h-8 w-14 rounded-sm border border-hairline bg-paper px-2 text-center font-mono text-[12px] text-ink tabular-nums"
            />
          </label>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="application/pdf,image/*"
            className="sr-only"
            onChange={(e) => void handlePacketFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={splitting || importing}
            className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-ink px-3.5 text-[12px] font-medium text-surface transition-colors hover:bg-red-pen disabled:opacity-50"
          >
            {splitting ? (
              <>
                <CircleNotch size={13} className="animate-spin" /> Detecting scripts…
              </>
            ) : (
              <>
                <FilePdf size={14} /> Upload class PDF packet
              </>
            )}
          </button>
        </div>
      </div>

      {open && groups.length > 0 ? (
        <div className="mt-4 border-t border-hairline pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="text-ink-muted">
              Mode:{" "}
              <strong className={splitMode === "gemini_live" ? "text-approved" : "text-red-pen"}>
                {splitMode === "gemini_live"
                  ? "Gemini Vision boundary detection"
                  : "Preview split (add GEMINI_API_KEY for OCR cover-header detection)"}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                setPages([]);
                setGroups([]);
                setOpen(false);
              }}
              className="text-ink-muted hover:text-red-pen"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {groups.map((g, idx) => (
              <div
                key={g.group_id}
                className="flex flex-col gap-2 rounded-sm border border-hairline bg-paper p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-red-pen tabular-nums">
                    Pages {g.page_nos.join(", ")}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                    {Math.round(g.confidence * 100)}% conf
                  </span>
                </div>
                <input
                  value={g.name}
                  onChange={(e) => updateGroup(idx, "name", e.target.value)}
                  aria-label={`Name for packet ${idx + 1}`}
                  className="h-8 rounded-sm border border-hairline bg-surface px-2.5 text-[13px] text-ink"
                />
                <input
                  value={g.roll_no}
                  onChange={(e) => updateGroup(idx, "roll_no", e.target.value)}
                  aria-label={`Roll number for packet ${idx + 1}`}
                  className="h-8 rounded-sm border border-hairline bg-surface px-2.5 font-mono text-[12px] text-ink"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void handleImportPackets()}
              disabled={importing}
              className="inline-flex h-9 items-center gap-1.5 rounded-[2px] bg-ink px-4 text-[13px] font-medium text-surface hover:bg-approved disabled:opacity-50"
            >
              {importing ? (
                <>
                  <CircleNotch size={14} className="animate-spin" /> Importing…
                </>
              ) : (
                <>
                  <Check size={14} weight="bold" /> Import {groups.length} student
                  {groups.length === 1 ? "" : "s"} &amp; attach pages
                </>
              )}
            </button>
          </div>
        </div>
      ) : null}

      {open && !splitting && groups.length === 0 ? (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-ink-muted">
          <UploadSimple size={14} /> No pages detected yet.
        </div>
      ) : null}
    </section>
  );
}
