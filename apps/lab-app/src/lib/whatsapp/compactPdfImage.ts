// PDFs sent on WhatsApp are page screenshots (html2canvas). The Print path keeps them as lossless PNG at
// 2-3x scale, which is several MB per document. For WhatsApp we use a high-quality JPEG at 2x instead:
// still sharp on a phone, a fraction of the size. Print output is unchanged.

export const WHATSAPP_CAPTURE_SCALE = 2;
const JPEG_QUALITY = 0.9;

/** JPEG data URL of the canvas, flattened onto white (JPEG has no transparency, it would turn black). */
export const canvasToCompactJpeg = (canvas: HTMLCanvasElement): string => {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const ctx = flat.getContext('2d');
    if (!ctx) return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    return flat.toDataURL('image/jpeg', JPEG_QUALITY);
};
