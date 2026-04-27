/** Max decoded image size after compression (3 MiB) — stored payload limit. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Reject originals larger than this before decode (avoid browser OOM). */
export const MAX_INPUT_FILE_BYTES = 25 * 1024 * 1024;

const ALLOWED_DATA_URL = /^data:image\/(jpeg|png|gif|webp);base64,(.+)$/i;

/** Long edge cap for first resize pass (pixels). */
const INITIAL_MAX_SIDE = 1280;
const MIN_MAX_SIDE = 420;

export function approximateDataUrlBytes(dataUrl: string): number {
  const m = ALLOWED_DATA_URL.exec(dataUrl.trim());
  if (!m?.[2]) return Number.POSITIVE_INFINITY;
  const base64 = m[2].replace(/\s/g, "");
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export function assertValidImageDataUrl(dataUrl: string): void {
  const m = ALLOWED_DATA_URL.exec(dataUrl.trim());
  if (!m?.[2]) {
    throw new Error("Invalid image data");
  }
  const approx = approximateDataUrlBytes(dataUrl);
  if (approx > MAX_IMAGE_BYTES) {
    throw new Error(`Image must be ${MAX_IMAGE_BYTES / (1024 * 1024)} MB or smaller`);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = reader.result;
      if (typeof r === "string") resolve(r);
      else reject(new Error("Could not read blob"));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: "image/webp" | "image/jpeg",
  quality: number,
): Promise<string | null> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, quality),
  );
  if (!blob || blob.size === 0) return null;
  return blobToDataUrl(blob);
}

/**
 * Resize + re-encode as WebP or JPEG so stored/redis payload stays small (≤ MAX_IMAGE_BYTES).
 * Browser-only.
 */
export async function compressImageToDataUrl(file: File): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("compressImageToDataUrl requires a browser");
  }

  let maxSide = INITIAL_MAX_SIDE;

  for (let dimensionPass = 0; dimensionPass < 10; dimensionPass++) {
    let quality = 0.85;

    for (let qualityPass = 0; qualityPass < 12; qualityPass++) {
      const bitmap = await createImageBitmap(file);
      const iw = bitmap.width;
      const ih = bitmap.height;
      const scale = Math.min(1, maxSide / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * scale));
      const h = Math.max(1, Math.round(ih * scale));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        bitmap.close();
        throw new Error("Could not create canvas context");
      }
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();

      let dataUrl =
        (await encodeCanvas(canvas, "image/webp", quality)) ??
        (await encodeCanvas(canvas, "image/jpeg", quality));

      if (!dataUrl) {
        quality -= 0.06;
        continue;
      }

      if (approximateDataUrlBytes(dataUrl) <= MAX_IMAGE_BYTES) {
        return dataUrl;
      }

      quality -= 0.06;
      if (quality < 0.48) break;
    }

    maxSide = Math.max(MIN_MAX_SIDE, Math.round(maxSide * 0.82));
    if (maxSide <= MIN_MAX_SIDE && dimensionPass > 6) break;
  }

  throw new Error(
    `Could not compress image under ${MAX_IMAGE_BYTES / (1024 * 1024)} MB. Try a smaller picture.`,
  );
}

/** Legacy: raw file as data URL (no compression). Prefer compressImageToDataUrl. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = reader.result;
      if (typeof r === "string") resolve(r);
      else reject(new Error("Could not read file"));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
