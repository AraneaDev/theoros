import { ref } from 'vue';

/** Tracks whether a PDF export is in progress (for loading state). */
export const exporting = ref(false);

/**
 * Trigger a file download from a Blob.
 */
export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Export a Chart.js instance as a PNG image download.
 * Uses the native Chart.js toBase64Image() method.
 */
export function exportChartAsPng(chartInstance: { toBase64Image?: (type: string) => string }, filename: string): void {
  if (!chartInstance?.toBase64Image) return;
  const dataUrl = chartInstance.toBase64Image('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}

/**
 * Export funnel step data as a CSV file download.
 */
export function exportFunnelAsCsv(
  steps: Array<{ name: string; count: number; rate: number; dropoff: number }>,
  filename: string,
): void {
  const header = 'Step,Count,Rate (%),Dropoff (%)';
  const rows = steps.map(s =>
    `"${s.name.replace(/"/g, '""')}",${s.count},${(s.rate * 100).toFixed(1)},${(s.dropoff * 100).toFixed(1)}`
  );
  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  downloadFile(blob, filename);
}

/**
 * Export a DOM element as a PDF using html2canvas-pro + jspdf (lazy loaded).
 * Captures at 2x scale with a dark background matching the dashboard theme.
 */
export async function exportElementAsPdf(element: HTMLElement, filename: string): Promise<void> {
  exporting.value = true;
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas-pro'),
      import('jspdf'),
    ]);

    // Temporarily expand the element so html2canvas captures the full
    // scrollable content, not just the visible viewport.
    const prev = {
      overflow: element.style.overflow,
      height: element.style.height,
      maxHeight: element.style.maxHeight,
    };
    element.style.overflow = 'visible';
    element.style.height = 'auto';
    element.style.maxHeight = 'none';

    const exportBg = getComputedStyle(document.documentElement).getPropertyValue('--color-export-bg').trim() || '#08090b'
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: exportBg,
      useCORS: true,
      logging: false,
      windowHeight: element.scrollHeight,
    });

    // Restore original styles
    element.style.overflow = prev.overflow;
    element.style.height = prev.height;
    element.style.maxHeight = prev.maxHeight;

    const imgWidth = canvas.width;
    const imgHeight = canvas.height;

    // Create PDF matching the canvas aspect ratio
    const pdfWidth = imgWidth * 0.75; // points (1pt = 1/72 inch)
    const pdfHeight = imgHeight * 0.75;
    const pdf = new jsPDF({
      orientation: pdfWidth > pdfHeight ? 'landscape' : 'portrait',
      unit: 'pt',
      format: [pdfWidth, pdfHeight],
    });

    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(filename);
  } finally {
    exporting.value = false;
  }
}
