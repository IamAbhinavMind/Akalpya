"use client";

import type { UploadSignResponse } from "@/lib/contracts";
import type { NormalizedPage } from "./normalize";

/**
 * Uploads normalized JPEG pages straight to signed storage URLs (PRD §7.3),
 * three at a time, bypassing the Next.js API request body limit.
 */
export async function uploadNormalizedPages(
  studentId: string,
  pages: NormalizedPage[],
  onProgress?: (uploaded: number, total: number) => void,
): Promise<void> {
  const signRes = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      student_id: studentId,
      pages: pages.map((p, idx) => ({
        page_no: idx + 1,
        width: p.width,
        height: p.height,
      })),
    }),
  });

  if (!signRes.ok) {
    const body = await signRes.json().catch(() => null);
    throw new Error(body?.error?.message ?? "Could not prepare upload URLs.");
  }

  const { uploads } = (await signRes.json()) as UploadSignResponse;
  let completed = 0;

  // Upload 3 at a time
  const queue = uploads.map((u, idx) => ({ upload: u, page: pages[idx] }));
  const concurrency = 3;

  async function worker() {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next || !next.page) continue;
      const res = await fetch(next.upload.signed_url, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: next.page.blob,
      });
      if (!res.ok) {
        throw new Error(`Upload failed for page ${next.upload.page_no}. Check your connection and retry.`);
      }
      completed += 1;
      onProgress?.(completed, uploads.length);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, uploads.length) }, () => worker()),
  );
}
