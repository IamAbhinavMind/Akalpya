"use client";

export interface NormalizedPage {
  id: string;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  rotation: number;
  sourceName: string;
  preprocessed?: boolean;
}

const MAX_FILE_SIZE = 250 * 1024 * 1024; // 250 MB for large 100–1,000 page PDFs
const MAX_DIMENSION = 2000;
const JPEG_QUALITY = 0.85;
export const MAX_PAGES_PER_STUDENT = 1000;

function makePageId() {
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isHeic(file: File): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

export function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = JPEG_QUALITY): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Could not encode page as JPEG."));
        else resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

/**
 * IJSREM (Feb 2025, Section III.A) Pre-processing pipeline in-browser:
 * - Grayscale luminance conversion
 * - Mild noise suppression / contrast stretch
 * - Adaptive soft binarization preserving subtle pencil/pen strokes for OCR
 */
export function applyIjsremCanvasPreprocessing(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;

  // Estimate background luminance mean to handle uneven shadows
  let sum = 0;
  const stride = Math.max(1, Math.floor((width * height) / 4000));
  let samples = 0;
  for (let i = 0; i < data.length; i += 4 * stride) {
    const r = data[i] ?? 255;
    const g = data[i + 1] ?? 255;
    const b = data[i + 2] ?? 255;
    sum += 0.299 * r + 0.587 * g + 0.114 * b;
    samples += 1;
  }
  const meanLum = samples > 0 ? sum / samples : 210;
  const threshold = Math.min(220, Math.max(125, meanLum - 28));

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 255;
    const g = data[i + 1] ?? 255;
    const b = data[i + 2] ?? 255;
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;

    // Soft binarization: crush bright paper noise to white, sharpen ink strokes
    let out: number;
    if (gray > threshold + 18) {
      out = 255;
    } else if (gray < threshold - 38) {
      out = Math.max(0, Math.round(gray * 0.45));
    } else {
      const t = (gray - (threshold - 38)) / 56;
      out = Math.round(t * t * 255);
    }

    data[i] = out;
    data[i + 1] = out;
    data[i + 2] = out;
  }

  ctx.putImageData(img, 0, 0);
}

async function normalizeImageBlob(
  blob: Blob,
  sourceName: string,
  options?: { applyPreprocessing?: boolean },
): Promise<NormalizedPage> {
  const bitmap = await createImageBitmap(blob, {
    imageOrientation: "from-image",
  });

  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is not available.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  if (options?.applyPreprocessing) {
    applyIjsremCanvasPreprocessing(ctx, width, height);
  }

  const jpegBlob = await canvasToJpegBlob(canvas);
  return {
    id: makePageId(),
    blob: jpegBlob,
    previewUrl: URL.createObjectURL(jpegBlob),
    width,
    height,
    rotation: 0,
    sourceName,
    preprocessed: Boolean(options?.applyPreprocessing),
  };
}

/**
 * Opens a PDF document once and returns its page count + an on-demand batch
 * renderer so 100–1,000-page PDFs never exhaust browser memory.
 */
export async function openPdfStream(file: File): Promise<{
  numPages: number;
  renderRange: (
    startPage: number,
    endPage: number,
    options?: { maxDim?: number; quality?: number; applyPreprocessing?: boolean },
  ) => Promise<NormalizedPage[]>;
  destroy: () => Promise<void>;
}> {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`"${file.name}" exceeds 250 MB. Split it into smaller volumes before uploading.`);
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;

  return {
    numPages: pdf.numPages,
    async renderRange(startPage, endPage, options) {
      const maxDim = options?.maxDim ?? 1400;
      const quality = options?.quality ?? 0.78;
      const out: NormalizedPage[] = [];
      const clampedStart = Math.max(1, startPage);
      const clampedEnd = Math.min(pdf.numPages, endPage);

      for (let pageNo = clampedStart; pageNo <= clampedEnd; pageNo++) {
        const page = await pdf.getPage(pageNo);
        const baseViewport = page.getViewport({ scale: 1.5 });
        const longest = Math.max(baseViewport.width, baseViewport.height);
        const scale = longest > maxDim ? (maxDim / longest) * 1.5 : 1.5;
        const scaled = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(scaled.width));
        canvas.height = Math.max(1, Math.round(scaled.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable for PDF rendering.");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport: scaled }).promise;
        if (options?.applyPreprocessing) {
          applyIjsremCanvasPreprocessing(ctx, canvas.width, canvas.height);
        }

        const blob = await canvasToJpegBlob(canvas, quality);
        out.push({
          id: makePageId(),
          blob,
          previewUrl: URL.createObjectURL(blob),
          width: canvas.width,
          height: canvas.height,
          rotation: 0,
          sourceName: `${file.name} (p.${pageNo})`,
          preprocessed: Boolean(options?.applyPreprocessing),
        });
        page.cleanup();
      }
      return out;
    },
    async destroy() {
      await pdf.destroy();
    },
  };
}

async function rasterizePdf(
  file: File,
  remainingSlots: number,
  onProgress?: (label: string) => void,
  options?: { applyPreprocessing?: boolean },
): Promise<NormalizedPage[]> {
  const stream = await openPdfStream(file);
  try {
    if (stream.numPages > remainingSlots) {
      throw new Error(
        `"${file.name}" has ${stream.numPages} pages, which exceeds the ${MAX_PAGES_PER_STUDENT}-page limit per upload.`,
      );
    }

    const out: NormalizedPage[] = [];
    const batchSize = 5;
    for (let start = 1; start <= stream.numPages; start += batchSize) {
      const end = Math.min(stream.numPages, start + batchSize - 1);
      onProgress?.(`Rendering ${file.name} — pages ${start}–${end} of ${stream.numPages}…`);
      const batch = await stream.renderRange(start, end, {
        maxDim: stream.numPages > 25 ? 1280 : 1600,
        quality: stream.numPages > 25 ? 0.72 : 0.82,
        applyPreprocessing: options?.applyPreprocessing,
      });
      out.push(...batch);
    }
    return out;
  } finally {
    await stream.destroy();
  }
}

export async function normalizeFiles(
  files: File[],
  existingCount: number,
  onProgress?: (label: string) => void,
  options?: { applyPreprocessing?: boolean },
): Promise<NormalizedPage[]> {
  const results: NormalizedPage[] = [];

  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`"${file.name}" is larger than 250 MB. Split it into smaller volumes and retry.`);
    }
    const remaining = MAX_PAGES_PER_STUDENT - existingCount - results.length;
    if (remaining <= 0) {
      throw new Error(
        `Maximum of ${MAX_PAGES_PER_STUDENT} pages reached in this batch. Remove pages or start a new batch.`,
      );
    }

    if (isPdfFile(file)) {
      const pdfPages = await rasterizePdf(file, remaining, onProgress, options);
      results.push(...pdfPages);
    } else if (isHeic(file)) {
      onProgress?.(`Converting ${file.name} from HEIC to JPEG…`);
      const heic2anyModule = await import("heic2any");
      const heic2any = heic2anyModule.default;
      const converted = await heic2any({
        blob: file,
        toType: "image/jpeg",
        quality: JPEG_QUALITY,
      });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      if (!blob) throw new Error(`Could not convert "${file.name}".`);
      results.push(await normalizeImageBlob(blob, file.name, options));
    } else if (file.type.startsWith("image/")) {
      onProgress?.(`Preparing ${file.name}…`);
      results.push(await normalizeImageBlob(file, file.name, options));
    } else {
      throw new Error(
        `"${file.name}" is not a supported format. Upload photos (JPG, PNG, WebP, HEIC) or PDF files.`,
      );
    }
  }

  return results;
}

/**
 * Bakes a 90° clockwise rotation directly into the JPEG blob before upload.
 */
export async function rotatePage90(page: NormalizedPage): Promise<NormalizedPage> {
  const bitmap = await createImageBitmap(page.blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.height;
  canvas.height = bitmap.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable for rotation.");

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();

  const blob = await canvasToJpegBlob(canvas);
  URL.revokeObjectURL(page.previewUrl);

  return {
    ...page,
    blob,
    previewUrl: URL.createObjectURL(blob),
    width: canvas.width,
    height: canvas.height,
    rotation: (page.rotation + 90) % 360,
  };
}
