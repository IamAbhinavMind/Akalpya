"use client";

export interface NormalizedPage {
  id: string;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  rotation: number;
  sourceName: string;
}

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_DIMENSION = 2000;
const JPEG_QUALITY = 0.85;
export const MAX_PAGES_PER_STUDENT = 15;

function makePageId() {
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isHeic(file: File): boolean {
  return (
    /heic|heif/i.test(file.type) ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

async function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Could not encode page as JPEG."));
        else resolve(blob);
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

async function normalizeImageBlob(
  blob: Blob,
  sourceName: string,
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

  const jpegBlob = await canvasToJpegBlob(canvas);
  return {
    id: makePageId(),
    blob: jpegBlob,
    previewUrl: URL.createObjectURL(jpegBlob),
    width,
    height,
    rotation: 0,
    sourceName,
  };
}

async function rasterizePdf(
  file: File,
  remainingSlots: number,
  onProgress?: (label: string) => void,
): Promise<NormalizedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;

  if (pdf.numPages > remainingSlots) {
    throw new Error(
      `"${file.name}" has ${pdf.numPages} pages, which exceeds the limit of ${MAX_PAGES_PER_STUDENT} pages per student.`,
    );
  }

  const out: NormalizedPage[] = [];
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    onProgress?.(`Rendering ${file.name} — page ${pageNo} of ${pdf.numPages}…`);
    const page = await pdf.getPage(pageNo);
    const viewport = page.getViewport({ scale: 2.0 });
    const longest = Math.max(viewport.width, viewport.height);
    const scale = longest > MAX_DIMENSION ? (MAX_DIMENSION / longest) * 2.0 : 2.0;
    const scaled = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(scaled.width);
    canvas.height = Math.round(scaled.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable for PDF rendering.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: scaled }).promise;
    const blob = await canvasToJpegBlob(canvas);
    out.push({
      id: makePageId(),
      blob,
      previewUrl: URL.createObjectURL(blob),
      width: canvas.width,
      height: canvas.height,
      rotation: 0,
      sourceName: `${file.name} (p.${pageNo})`,
    });
  }
  return out;
}

export async function normalizeFiles(
  files: File[],
  existingCount: number,
  onProgress?: (label: string) => void,
): Promise<NormalizedPage[]> {
  const results: NormalizedPage[] = [];

  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(
        `"${file.name}" is larger than 25 MB. Compress it or take a lower-resolution photo.`,
      );
    }
    const remaining = MAX_PAGES_PER_STUDENT - existingCount - results.length;
    if (remaining <= 0) {
      throw new Error(
        `Maximum of ${MAX_PAGES_PER_STUDENT} pages per student reached. Remove a page before adding more.`,
      );
    }

    if (isPdf(file)) {
      const pdfPages = await rasterizePdf(file, remaining, onProgress);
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
      results.push(await normalizeImageBlob(blob, file.name));
    } else if (file.type.startsWith("image/")) {
      onProgress?.(`Preparing ${file.name}…`);
      results.push(await normalizeImageBlob(file, file.name));
    } else {
      throw new Error(
        `"${file.name}" is not a supported format. Upload photos (JPG, PNG, HEIC) or PDF files.`,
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
