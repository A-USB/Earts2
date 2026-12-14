// Watermarking for artwork images, done in the browser right before upload (the server has no image tools).
// The watermark becomes part of the stored picture, so artists should keep their original files.
//  - "corner": the text sits in the bottom-right corner
//  - "tiled": the text repeats diagonally across the whole image, which is much harder to crop out
// Animated GIFs are skipped, because redrawing them would flatten the animation.

export const MAX_STORED_BYTES = 2.8 * 1024 * 1024;   // same limit the upload step uses (the server accepts up to 3 MB)
export const MAX_TEXT_LENGTH = 40;
export const STYLES = [
  { id: 'corner', label: 'Corner' },
  { id: 'tiled', label: 'Across the image' },
];
export const DEFAULT_WATERMARK = { enabled: false, text: '', style: 'corner', opacity: 0.55 };

const STORAGE_KEY = 'earts_watermark';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const isAnimated = (dataUrl) => typeof dataUrl === 'string' && dataUrl.startsWith('data:image/gif');
export const defaultWatermarkText = (user) => `© ${user?.username || 'Earts'}`;

// ---- remembered choices (per device) ----
export function loadWatermarkSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return { ...DEFAULT_WATERMARK };
    return {
      enabled: saved.enabled === true,
      text: typeof saved.text === 'string' ? saved.text.slice(0, MAX_TEXT_LENGTH) : '',
      style: STYLES.some(item => item.id === saved.style) ? saved.style : DEFAULT_WATERMARK.style,
      opacity: clamp(Number(saved.opacity) || DEFAULT_WATERMARK.opacity, 0.2, 0.9),
    };
  } catch {
    return { ...DEFAULT_WATERMARK };
  }
}

export function saveWatermarkSettings(settings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* storage unavailable: the choice just isn't remembered */ }
}

// ---- drawing (works on any 2D context, which also makes it testable) ----
function paintText(ctx, text, x, y, size, alpha) {
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size * 0.14);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';   // dark outline keeps it readable on light areas
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffffff';                 // white fill keeps it readable on dark areas
  ctx.fillText(text, x, y);
}

export function drawWatermark(ctx, width, height, settings) {
  const text = String(settings?.text || '').trim().slice(0, MAX_TEXT_LENGTH);
  if (!text) return;
  const opacity = clamp(Number(settings.opacity) || DEFAULT_WATERMARK.opacity, 0.2, 0.9);
  const shortSide = Math.min(width, height);

  ctx.save();
  ctx.textBaseline = 'middle';
  if (settings.style === 'tiled') {
    const size = Math.max(14, Math.round(shortSide * 0.045));
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    const gapX = ctx.measureText(text).width + size * 3.2;
    const gapY = size * 4.2;
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 6);
    const reach = Math.hypot(width, height) / 2 + gapX;
    let row = 0;
    for (let y = -reach; y <= reach; y += gapY, row += 1) {
      for (let x = -reach + (row % 2 ? gapX / 2 : 0); x <= reach; x += gapX) {
        paintText(ctx, text, x, y, size, opacity * 0.65);
      }
    }
  } else {
    const size = Math.max(13, Math.round(shortSide * 0.035));
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textAlign = 'right';
    const padding = Math.round(size * 0.9);
    paintText(ctx, text, width - padding, height - padding - size * 0.1, size, opacity);
  }
  ctx.restore();
}

// ---- image plumbing ----
const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onerror = () => reject(new Error('This image could not be read.'));
  image.onload = () => resolve(image);
  image.src = src;
});

const toBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Unable to prepare the watermarked image.'));
  reader.onload = () => resolve(reader.result);
  reader.readAsDataURL(blob);
});

function paintedCanvas(image, scale, settings) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not available in this browser.');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  drawWatermark(ctx, canvas.width, canvas.height, settings);
  return canvas;
}

async function encode(canvas, quality) {
  let blob = await toBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') {
    // Older browsers cannot encode WebP: use JPEG on a white background (JPEG has no transparency)
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const flatCtx = flat.getContext('2d');
    flatCtx.fillStyle = '#fff';
    flatCtx.fillRect(0, 0, flat.width, flat.height);
    flatCtx.drawImage(canvas, 0, 0);
    blob = await toBlob(flat, 'image/jpeg', quality);
  }
  return blob;
}

/** Final image for upload: the picture with the watermark drawn in, kept under the size limit. */
export async function applyWatermark(dataUrl, settings) {
  if (isAnimated(dataUrl)) return dataUrl;
  const image = await loadImage(dataUrl);
  for (const scale of [1, 0.85, 0.7]) {
    const canvas = paintedCanvas(image, scale, settings);
    for (const quality of [0.92, 0.85, 0.75, 0.65]) {
      const blob = await encode(canvas, quality);
      if (blob && blob.size <= MAX_STORED_BYTES) return blobToDataUrl(blob);
    }
  }
  throw new Error('This image is too large to watermark. Try a smaller export.');
}

/** Small picture for the live preview in the form (not what gets uploaded). */
export async function previewWatermark(dataUrl, settings, maxEdge = 560) {
  const image = await loadImage(dataUrl);
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = paintedCanvas(image, scale, settings);
  return canvas.toDataURL('image/jpeg', 0.82);
}
