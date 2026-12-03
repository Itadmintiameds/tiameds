import JsBarcode from 'jsbarcode';

export interface SampleLabelData {
  visitId: number | string;
  /** The one sample (tube) this label is for, e.g. "Blood". Each sample of a visit gets its own barcode. */
  sampleName: string;
  patientName?: string;
  visitCode?: string;
  visitDate?: string;
}

// "Serum (Fasting)" -> "SERUMFASTING": Code128-safe and stable for the same sample name.
const sampleCode = (sampleName: string) => sampleName.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Value printed in the barcode: "<visitId>-<SAMPLECODE>", e.g. "1042-BLOOD". Unique per sample of a visit. */
export const sampleBarcodeValue = (visitId: number | string, sampleName: string) => {
  const code = sampleCode(sampleName);
  const id = String(visitId).trim();
  return code ? `${id}-${code}` : id;
};

/** Reads what a scanner typed. Returns null when it is not a valid visit / sample barcode. */
export const parseSampleBarcode = (scanned: string): { visitId: number; sampleCode?: string } | null => {
  const match = /^(\d+)(?:-([A-Z0-9]+))?$/i.exec(scanned.trim());
  if (!match) return null;
  return { visitId: Number(match[1]), sampleCode: match[2]?.toUpperCase() };
};

export const matchesSampleCode = (sampleNames: string[] | undefined, code: string) =>
  (sampleNames ?? []).some((name) => sampleCode(name) === code.toUpperCase());

/** One label per sample of the visit. */
export const labelsForVisit = (base: Omit<SampleLabelData, 'sampleName'>, sampleNames: string[] | undefined): SampleLabelData[] => {
  const unique = Array.from(new Set((sampleNames ?? []).map((n) => n.trim()).filter(Boolean)));
  return unique.map((sampleName) => ({ ...base, sampleName }));
};

const LABEL_W = 600;
const LABEL_H = 300;

const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
};

/** Renders one sample-tube label (Code128 barcode + patient/sample text) to a PNG data URL. */
export const renderSampleLabel = (data: SampleLabelData): string => {
  const value = sampleBarcodeValue(data.visitId, data.sampleName);
  if (!String(data.visitId).trim()) throw new Error('Visit ID is missing, cannot create a barcode.');

  const bars = document.createElement('canvas');
  JsBarcode(bars, value, { format: 'CODE128', width: 3, height: 100, displayValue: true, fontSize: 22, margin: 0 });

  const canvas = document.createElement('canvas');
  canvas.width = LABEL_W;
  canvas.height = LABEL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, LABEL_W, LABEL_H);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';
  const pad = 20;
  const maxW = LABEL_W - pad * 2;
  let y = 14;

  // The sample name is already part of the barcode text printed under the bars, so it is not repeated here.
  ctx.font = 'bold 24px Arial';
  ctx.fillText(fitText(ctx, data.patientName || '-', maxW), pad, y);
  y += 34;
  ctx.font = '17px Arial';
  const meta = [data.visitCode ? `Visit: ${data.visitCode}` : '', data.visitDate ? `Date: ${data.visitDate}` : '']
    .filter(Boolean)
    .join('   ');
  if (meta) {
    ctx.fillText(fitText(ctx, meta, maxW), pad, y);
    y += 24;
  }

  // Scale the bars into the space that is left, keeping them scannable (never above 1.5x).
  const availH = LABEL_H - y - 8;
  const scale = Math.min(maxW / bars.width, availH / bars.height, 1.5);
  const w = bars.width * scale;
  const h = bars.height * scale;
  ctx.drawImage(bars, (LABEL_W - w) / 2, y + (availH - h) / 2, w, h);

  return canvas.toDataURL('image/png');
};

const requireLabels = (labels: SampleLabelData[]) => {
  if (!labels.length) throw new Error('No sample has been collected for this visit yet.');
};

/** Downloads one PNG per sample. */
export const downloadSampleLabels = (labels: SampleLabelData[]) => {
  requireLabels(labels);
  labels.forEach((label, i) => {
    const url = renderSampleLabel(label);
    // Stagger clicks: browsers drop back-to-back programmatic downloads.
    setTimeout(() => {
      const link = document.createElement('a');
      link.href = url;
      link.download = `barcode-${sampleBarcodeValue(label.visitId, label.sampleName)}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }, i * 300);
  });
};

/** Prints all labels of a visit, one 60x30 mm label per page (one tube each). */
export const printSampleLabels = (labels: SampleLabelData[]) => {
  requireLabels(labels);
  const images = labels.map((l) => renderSampleLabel(l));
  const win = window.open('', '_blank', 'width=480,height=320');
  if (!win) throw new Error('Pop-up blocked. Allow pop-ups to print the labels.');
  const pages = images.map((src) => `<div class="p"><img src="${src}"/></div>`).join('');
  win.document.write(
    `<!doctype html><html><head><title>Sample labels</title><style>@page{size:60mm 30mm;margin:0}` +
      `html,body{margin:0;padding:0}.p{width:60mm;height:30mm;page-break-after:always;overflow:hidden}` +
      `.p:last-child{page-break-after:auto}img{width:60mm;height:30mm;display:block}</style></head>` +
      `<body>${pages}<script>window.onload=function(){window.focus();window.print();};</script></body></html>`,
  );
  win.document.close();
};
