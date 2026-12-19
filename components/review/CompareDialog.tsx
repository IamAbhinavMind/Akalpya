"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "@phosphor-icons/react";
import type { SimilarPeer } from "@/lib/contracts";

export function CompareDialog({
  open,
  onOpenChange,
  questionNumber,
  studentName,
  studentTranscript,
  peer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  questionNumber: number;
  studentName: string;
  studentTranscript: string;
  peer: SimilarPeer | null;
}) {
  if (!peer) return null;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(860px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-sm border border-hairline bg-surface p-6 shadow-dialog focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-hairline pb-3">
            <div>
              <Dialog.Title className="font-serif text-[22px] font-medium text-ink">
                Similar answers, review — Q{questionNumber}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[13px] text-ink-muted">
                Pair similarity is{" "}
                <span className="font-mono font-semibold text-red-pen tabular-nums">
                  {Math.round(peer.similarity * 100)}%
                </span>
                . Check similarity to the model answer before drawing conclusions — two correct answers can resemble each other.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Close comparison"
              className="rounded-sm p-1 text-ink-muted hover:text-ink"
            >
              <X size={18} />
            </Dialog.Close>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-sm border border-hairline bg-paper p-4">
              <div className="flex items-center justify-between border-b border-hairline pb-2">
                <span className="text-[14px] font-semibold text-ink">
                  {studentName}
                </span>
                <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                  vs model: {Math.round(peer.self_model_similarity * 100)}%
                </span>
              </div>
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                {studentTranscript}
              </p>
            </div>

            <div className="flex flex-col gap-2 rounded-sm border border-hairline bg-paper p-4">
              <div className="flex items-center justify-between border-b border-hairline pb-2">
                <span className="text-[14px] font-semibold text-ink">
                  {peer.student_name}{" "}
                  <span className="font-mono text-[12px] font-normal text-ink-muted">
                    ({peer.roll_no})
                  </span>
                </span>
                <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                  vs model: {Math.round(peer.peer_model_similarity * 100)}%
                </span>
              </div>
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                {peer.transcript}
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <Dialog.Close className="h-8 rounded-sm border border-hairline bg-paper px-4 text-[13px] font-medium text-ink hover:border-ink">
              Close
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
