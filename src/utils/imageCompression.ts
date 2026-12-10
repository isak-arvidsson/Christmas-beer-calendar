const MAX_RAW_FILE_BYTES = 25 * 1024 * 1024; // 25 MB input guard
const TARGET_MAX_DATA_URL_LENGTH = 380_000; // Well within 450k Firestore rule cap (~285 KB binary)
const INITIAL_MAX_DIMENSION = 1280;

function loadImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).then((bitmap) => ({
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    }));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Kunde inte läsa bilden. Prova en JPG- eller PNG-fil.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Compresses and resizes a user-selected raster image into a compact JPEG data URL
 * suitable for on-demand Firestore storage.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Välj en bildfil (t.ex. JPG, PNG eller WebP).');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('SVG-bilder stöds inte. Välj ett vanligt foto (JPG, PNG eller WebP).');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Bilden är för stor (max 25 MB).');
  }

  const source = await loadImageElement(file);
  try {
    const dimensionSteps = [INITIAL_MAX_DIMENSION, 1024, 800, 640];
    const qualitySteps = [0.82, 0.72, 0.6, 0.48];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Kunde inte bearbeta bilden i den här webbläsaren.');
    }

    let lastDataUrl = '';

    for (const maxDim of dimensionSteps) {
      const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
      const targetWidth = Math.max(1, Math.round(source.width * scale));
      const targetHeight = Math.max(1, Math.round(source.height * scale));

      canvas.width = targetWidth;
      canvas.height = targetHeight;
      ctx.fillStyle = '#0c1412';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      source.draw(ctx, targetWidth, targetHeight);

      for (const quality of qualitySteps) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        lastDataUrl = dataUrl;
        if (dataUrl.length <= TARGET_MAX_DATA_URL_LENGTH) {
          return dataUrl;
        }
      }
    }

    if (lastDataUrl.length <= 440_000 && lastDataUrl.startsWith('data:image/jpeg;base64,')) {
      return lastDataUrl;
    }

    throw new Error('Bilden kunde inte komprimeras tillräckligt. Prova en mindre bild.');
  } finally {
    source.cleanup();
  }
}
