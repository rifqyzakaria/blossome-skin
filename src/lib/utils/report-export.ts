export interface ReportExportKpi {
  label: string;
  value: string;
  hint?: string;
}

export interface ReportExportBar {
  label: string;
  value: number;
  formattedValue: string;
  secondaryValue?: number;
}

export interface ReportExportChartLegend {
  primary: string;
  secondary?: string;
}

export interface ReportExportPayload {
  title: string;
  subtitle: string;
  periodLabel: string;
  generatedAt: string;
  reportCode?: string;
  purpose?: string;
  periodDetail?: string;
  doctorLabel?: string;
  paymentMethodLabel?: string;
  scopeSummary?: string;
  preparedBy?: string;
  logoUrl?: string;
  executiveNotes?: string[];
  chartLegend?: ReportExportChartLegend;
  kpis: ReportExportKpi[];
  chartTitle?: string;
  chartBars?: ReportExportBar[];
  headers: string[];
  rows: string[][];
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): string {
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generates a UTF-8 BOM CSV with full executive context metadata rows preceding the data table.
 */
export function buildDetailedCsvString(payload: ReportExportPayload): string {
  const metaRows: Array<[string, string]> = [
    ['Instansi', 'Blossomé Clinic — Dermatology & Aesthetic Medical Center'],
    ['Judul Laporan', payload.title],
    ['Subjudul', payload.subtitle],
    ['No. Dokumen', payload.reportCode ?? '-'],
    ['Tujuan & Ruang Lingkup', payload.purpose ?? payload.subtitle],
    ['Rentang Tanggal', payload.periodLabel],
    ['Detail Periode', payload.periodDetail ?? payload.periodLabel],
    ['Dokter Terpilih', payload.doctorLabel ?? 'Semua Dokter Klinik'],
    ['Metode Pembayaran', payload.paymentMethodLabel ?? 'Semua Metode Pembayaran'],
    ['Cakupan Data', payload.scopeSummary ?? `${payload.rows.length} baris tercatat`],
    ['Disusun Oleh', payload.preparedBy ?? 'Blossomé Clinic System'],
    ['Dicetak Pada (WIB)', payload.generatedAt],
  ];

  payload.kpis.forEach((kpi) => {
    metaRows.push([
      `KPI - ${kpi.label}`,
      kpi.hint ? `${kpi.value} (${kpi.hint})` : kpi.value,
    ]);
  });

  if (payload.executiveNotes && payload.executiveNotes.length > 0) {
    payload.executiveNotes.forEach((note, idx) => {
      metaRows.push([`Ringkasan Eksekutif #${idx + 1}`, note]);
    });
  }

  const lines: string[] = [
    metaRows.map(([k, v]) => `${escapeCsvCell(k)},${escapeCsvCell(v)}`).join('\r\n'),
    '',
    payload.headers.map((h) => escapeCsvCell(h)).join(','),
    ...payload.rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
  filename: string,
): void {
  const csv = buildCsvString(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function downloadReportCsv(
  payload: ReportExportPayload,
  filename: string,
): void {
  const csv = buildDetailedCsvString(payload);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

const logoPromiseCache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadReportLogoImage(
  url = '/images/blossome-logo.jpg',
): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const existing = logoPromiseCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  logoPromiseCache.set(url, promise);
  return promise;
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0] ?? '';

  for (let i = 1; i < words.length; i++) {
    const nextWord = words[i] ?? '';
    const candidate = `${current} ${nextWord}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = nextWord;
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i + 1).join(' ');
        const combined = rest ? `${current} ${rest}` : current;
        lines.push(truncateCanvasText(ctx, combined, maxWidth));
        return lines;
      }
    }
  }

  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderReportCanvas(
  payload: ReportExportPayload,
  logoImg?: HTMLImageElement | null,
): HTMLCanvasElement {
  const width = 1600;
  const padX = 64;
  const contentW = width - padX * 2;
  const maxRows = 45;
  const displayRows = payload.rows.slice(0, maxRows);

  // Measure wrapped text height upfront on a tiny probe context
  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext('2d');
  const purposeText = payload.purpose ?? payload.subtitle;
  let purposeLines: string[] = [purposeText];
  let noteLineGroups: string[][] = [];

  if (probeCtx) {
    probeCtx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    purposeLines = wrapCanvasText(probeCtx, purposeText, contentW - 48, 3);
    const notes = (payload.executiveNotes ?? []).slice(0, 3);
    noteLineGroups = notes.map((n) => wrapCanvasText(probeCtx, n, contentW - 68, 2));
  } else {
    noteLineGroups = (payload.executiveNotes ?? []).slice(0, 3).map((n) => [n]);
  }

  const letterheadH = 166;
  const metaBoxH = 148;
  const noteLineCount = noteLineGroups.reduce((acc, g) => acc + g.length, 0);
  const purposeBoxH =
    48 + purposeLines.length * 22 + (noteLineCount > 0 ? 18 + noteLineCount * 22 : 0) + 18;
  const kpiSectionH = payload.kpis.length > 0 ? 142 : 0;
  const hasChart = Boolean(payload.chartBars && payload.chartBars.length > 0);
  const chartSectionH = hasChart ? 286 : 0;
  const tableHeaderH = 44;
  const rowH = 38;
  const tableSectionH = tableHeaderH + Math.max(1, displayRows.length) * rowH;

  const height = Math.max(
    1120,
    letterheadH +
      metaBoxH +
      20 +
      purposeBoxH +
      24 +
      kpiSectionH +
      chartSectionH +
      tableSectionH +
      104,
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }

  // Canvas background
  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(0, 0, width, height);

  // Top gold accent rule
  ctx.fillStyle = '#A6824B';
  ctx.fillRect(0, 0, width, 7);

  // Official Logo Frame on Letterhead
  const logoSize = 90;
  const logoX = padX;
  const logoY = 36;
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 14);
  ctx.fillStyle = '#F8F5EE';
  ctx.fill();
  ctx.strokeStyle = 'rgba(166, 130, 75, 0.45)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    ctx.save();
    drawRoundedRect(ctx, logoX + 2, logoY + 2, logoSize - 4, logoSize - 4, 12);
    ctx.clip();
    ctx.drawImage(logoImg, logoX + 2, logoY + 2, logoSize - 4, logoSize - 4);
    ctx.restore();
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#A6824B';
    ctx.font = '600 28px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('BC', logoX + logoSize / 2, logoY + 54);
    ctx.textAlign = 'left';
  }

  // Letterhead Title & Address
  const titleX = logoX + logoSize + 24;
  const titleMaxW = contentW - logoSize - 380;

  ctx.fillStyle = '#A6824B';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'BLOSSOMÉ CLINIC • DERMATOLOGY & AESTHETIC MEDICAL CENTER',
    titleX,
    52,
  );

  ctx.fillStyle = '#141517';
  ctx.font = '600 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(truncateCanvasText(ctx, payload.title, titleMaxW), titleX, 90);

  ctx.fillStyle = '#555860';
  ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateCanvasText(ctx, payload.subtitle, titleMaxW), titleX, 114);

  ctx.fillStyle = '#7B7E85';
  ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Jl. Dharmawangsa Raya No. 18, Jakarta Selatan • Sistem Manajemen Klinik Resmi',
    titleX,
    135,
  );

  // Right Letterhead Document Metadata
  ctx.textAlign = 'right';
  ctx.fillStyle = '#A6824B';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(payload.reportCode ?? 'LAPORAN KLINIK', width - padX, 54);

  ctx.fillStyle = '#141517';
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Periode: ${payload.periodLabel}`, width - padX, 82);

  ctx.fillStyle = '#555860';
  ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Dicetak: ${payload.generatedAt}`, width - padX, 106);

  if (payload.preparedBy) {
    ctx.fillStyle = '#7B7E85';
    ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Penyusun: ${payload.preparedBy}`, width - padX, 128);
  }
  ctx.textAlign = 'left';

  // Header divider
  ctx.strokeStyle = 'rgba(20, 21, 23, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 150);
  ctx.lineTo(width - padX, 150);
  ctx.stroke();

  let cursorY = letterheadH;

  // Structured 2x3 Filter & Parameter Context Box
  drawRoundedRect(ctx, padX, cursorY, contentW, metaBoxH, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 21, 23, 0.10)';
  ctx.stroke();

  const metaEntries: Array<[string, string]> = [
    ['RENTANG TANGGAL', payload.periodLabel],
    ['DETAIL PERIODE', payload.periodDetail ?? payload.periodLabel],
    ['DOKTER TERPILIH', payload.doctorLabel ?? 'Semua Dokter Klinik'],
    ['METODE PEMBAYARAN', payload.paymentMethodLabel ?? 'Semua Metode (Tunai, Transfer, QRIS)'],
    ['CAKUPAN DATA', payload.scopeSummary ?? `${payload.rows.length} baris tercatat`],
    ['DISUSUN OLEH', payload.preparedBy ?? 'Blossomé Clinic System'],
  ];

  const metaCols = 3;
  const cellW = contentW / metaCols;
  const cellH = metaBoxH / 2;

  // Vertical and horizontal inner dividers
  ctx.strokeStyle = 'rgba(20, 21, 23, 0.08)';
  ctx.beginPath();
  ctx.moveTo(padX + cellW, cursorY + 12);
  ctx.lineTo(padX + cellW, cursorY + metaBoxH - 12);
  ctx.moveTo(padX + cellW * 2, cursorY + 12);
  ctx.lineTo(padX + cellW * 2, cursorY + metaBoxH - 12);
  ctx.moveTo(padX + 16, cursorY + cellH);
  ctx.lineTo(width - padX - 16, cursorY + cellH);
  ctx.stroke();

  metaEntries.forEach(([label, val], idx) => {
    const col = idx % metaCols;
    const row = Math.floor(idx / metaCols);
    const cx = padX + col * cellW + 20;
    const cy = cursorY + row * cellH;

    ctx.fillStyle = '#7B7E85';
    ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(label, cx, cy + 26);

    ctx.fillStyle = '#141517';
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateCanvasText(ctx, val, cellW - 38), cx, cy + 50);
  });

  cursorY += metaBoxH + 20;

  // Purpose & Executive Summary Strip
  drawRoundedRect(ctx, padX, cursorY, contentW, purposeBoxH, 14);
  ctx.fillStyle = '#F5F0E6';
  ctx.fill();
  ctx.strokeStyle = 'rgba(166, 130, 75, 0.28)';
  ctx.stroke();

  ctx.fillStyle = '#8E6E3C';
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TUJUAN LAPORAN & RINGKASAN EKSEKUTIF', padX + 22, cursorY + 26);

  let py = cursorY + 50;
  ctx.fillStyle = '#141517';
  ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
  for (const line of purposeLines) {
    ctx.fillText(line, padX + 22, py);
    py += 22;
  }

  if (noteLineGroups.length > 0) {
    py += 6;
    ctx.fillStyle = '#555860';
    ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
    noteLineGroups.forEach((group) => {
      group.forEach((line, lIdx) => {
        ctx.fillText(lIdx === 0 ? `•  ${line}` : `   ${line}`, padX + 26, py);
        py += 22;
      });
    });
  }

  cursorY += purposeBoxH + 24;

  // KPI Cards
  if (payload.kpis.length > 0) {
    const gap = 20;
    const cols = Math.min(4, payload.kpis.length);
    const cardW = (contentW - gap * (cols - 1)) / cols;
    const cardH = 114;

    payload.kpis.slice(0, 4).forEach((kpi, idx) => {
      const x = padX + idx * (cardW + gap);
      drawRoundedRect(ctx, x, cursorY, cardW, cardH, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 21, 23, 0.10)';
      ctx.stroke();

      ctx.fillStyle = '#7B7E85';
      ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(truncateCanvasText(ctx, kpi.label.toUpperCase(), cardW - 40), x + 20, cursorY + 32);

      ctx.fillStyle = '#141517';
      ctx.font = '600 28px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(
        truncateCanvasText(ctx, kpi.value, cardW - 40),
        x + 20,
        cursorY + 70,
      );

      if (kpi.hint) {
        ctx.fillStyle = '#555860';
        ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(
          truncateCanvasText(ctx, kpi.hint, cardW - 40),
          x + 20,
          cursorY + 95,
        );
      }
    });
    cursorY += cardH + 28;
  }

  // Vector Bar Chart with Legend & Gridlines
  if (hasChart && payload.chartBars) {
    const boxH = 258;
    drawRoundedRect(ctx, padX, cursorY, contentW, boxH, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 21, 23, 0.10)';
    ctx.stroke();

    ctx.fillStyle = '#141517';
    ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(payload.chartTitle ?? 'Visualisasi Grafik', padX + 24, cursorY + 36);

    // Chart Legend on Top Right
    if (payload.chartLegend) {
      let lx = width - padX - 24;
      ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
      if (payload.chartLegend.secondary) {
        const secW = ctx.measureText(payload.chartLegend.secondary).width;
        lx -= secW;
        ctx.fillStyle = '#555860';
        ctx.fillText(payload.chartLegend.secondary, lx, cursorY + 35);
        lx -= 18;
        drawRoundedRect(ctx, lx, cursorY + 25, 11, 11, 3);
        ctx.fillStyle = '#2D6A54';
        ctx.fill();
        lx -= 20;
      }
      const priW = ctx.measureText(payload.chartLegend.primary).width;
      lx -= priW;
      ctx.fillStyle = '#555860';
      ctx.fillText(payload.chartLegend.primary, lx, cursorY + 35);
      lx -= 18;
      drawRoundedRect(ctx, lx, cursorY + 25, 11, 11, 3);
      ctx.fillStyle = '#A6824B';
      ctx.fill();
    }

    const bars = payload.chartBars.slice(0, 10);
    const maxVal = Math.max(
      1,
      ...bars.map((b) => Math.max(b.value, b.secondaryValue ?? 0)),
    );
    const plotX = padX + 28;
    const plotW = contentW - 56;
    const plotBottom = cursorY + boxH - 46;
    const plotTop = cursorY + 64;
    const plotH = plotBottom - plotTop;

    // Subtle horizontal gridlines
    ctx.strokeStyle = 'rgba(20, 21, 23, 0.06)';
    ctx.lineWidth = 1;
    for (let step = 0; step <= 3; step++) {
      const gy = plotTop + (plotH / 3) * step;
      ctx.beginPath();
      ctx.moveTo(plotX, gy);
      ctx.lineTo(plotX + plotW, gy);
      ctx.stroke();
    }

    const slotW = plotW / bars.length;
    const barW = Math.min(54, slotW * 0.56);

    bars.forEach((bar, i) => {
      const cx = plotX + i * slotW + slotW / 2;
      const barH = Math.max(4, (bar.value / maxVal) * plotH);
      const bx = cx - barW / 2;
      const by = plotBottom - barH;

      drawRoundedRect(ctx, bx, by, barW, barH, 6);
      ctx.fillStyle = '#A6824B';
      ctx.fill();

      if (bar.secondaryValue && bar.secondaryValue > 0) {
        const secH = Math.max(3, (bar.secondaryValue / maxVal) * plotH);
        drawRoundedRect(ctx, bx + barW * 0.58, plotBottom - secH, barW * 0.42, secH, 4);
        ctx.fillStyle = '#2D6A54';
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = '#555860';
      ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(truncateCanvasText(ctx, bar.label, slotW - 8), cx, plotBottom + 20);
      ctx.fillStyle = '#141517';
      ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        truncateCanvasText(ctx, bar.formattedValue, slotW - 6),
        cx,
        Math.max(plotTop + 10, by - 8),
      );
      ctx.textAlign = 'left';
    });

    cursorY += boxH + 28;
  }

  // Table Container
  const colCount = Math.max(1, payload.headers.length);
  const colW = contentW / colCount;
  const tblH = tableHeaderH + Math.max(1, displayRows.length) * rowH;

  drawRoundedRect(ctx, padX, cursorY, contentW, tblH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 21, 23, 0.10)';
  ctx.stroke();

  // Table Header
  ctx.fillStyle = '#F3EFE8';
  ctx.fillRect(padX + 1, cursorY + 1, contentW - 2, tableHeaderH);
  ctx.fillStyle = '#555860';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  payload.headers.forEach((h, i) => {
    ctx.fillText(
      truncateCanvasText(ctx, h.toUpperCase(), colW - 24),
      padX + i * colW + 16,
      cursorY + 27,
    );
  });

  if (displayRows.length === 0) {
    ctx.fillStyle = '#7B7E85';
    ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      'Tidak ada data pada rentang tanggal dan filter dokter yang dipilih.',
      padX + 16,
      cursorY + tableHeaderH + 25,
    );
  } else {
    displayRows.forEach((row, rIdx) => {
      const ry = cursorY + tableHeaderH + rIdx * rowH;
      if (rIdx % 2 === 1) {
        ctx.fillStyle = '#FAF8F5';
        ctx.fillRect(padX + 1, ry, contentW - 2, rowH);
      }
      ctx.fillStyle = '#141517';
      ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
      row.forEach((cell, cIdx) => {
        ctx.fillText(
          truncateCanvasText(ctx, String(cell ?? '-'), colW - 24),
          padX + cIdx * colW + 16,
          ry + 24,
        );
      });
    });
  }

  // Informative Footer
  const footerY = cursorY + tblH + 34;
  ctx.fillStyle = '#7B7E85';
  ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
  const docTag = payload.doctorLabel ?? 'Semua Dokter Klinik';
  const note =
    payload.rows.length > maxRows
      ? `Menampilkan ${maxRows} dari ${payload.rows.length} baris (${payload.periodLabel} • ${docTag}). Gunakan ekspor CSV untuk seluruh baris.`
      : `Total ${payload.rows.length} baris • Periode: ${payload.periodLabel} • Dokter: ${docTag} • Blossomé Clinic`;
  ctx.fillText(truncateCanvasText(ctx, note, contentW), padX, footerY);

  return canvas;
}

export async function exportReportAsJpg(
  payload: ReportExportPayload,
  filename: string,
): Promise<void> {
  const logoImg = await loadReportLogoImage(payload.logoUrl ?? '/images/blossome-logo.jpg');
  const canvas = renderReportCanvas(payload, logoImg);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal membuat file JPG.'))),
      'image/jpeg',
      0.94,
    );
  });
  triggerBlobDownload(blob, filename.endsWith('.jpg') ? filename : `${filename}.jpg`);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Wraps a JPEG byte stream into a valid single-page PDF 1.4 document with exact xref offsets.
 */
export function buildPdfFromJpegBytes(
  jpegBytes: Uint8Array,
  widthPx: number,
  heightPx: number,
): Uint8Array {
  const enc = new TextEncoder();
  const pageW = 595.28; // A4 width in pt
  const pageH = Number(((heightPx / Math.max(1, widthPx)) * pageW).toFixed(2));

  const contentStream = `q\n${pageW.toFixed(2)} 0 0 ${pageH.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = enc.encode(contentStream);

  const header = enc.encode('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  const obj1 = enc.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const obj2 = enc.encode('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  const obj3 = enc.encode(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );
  const obj4Head = enc.encode(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  const obj4Tail = enc.encode('\nendstream\nendobj\n');
  const obj5 = enc.encode(
    `5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n${contentStream}endstream\nendobj\n`,
  );

  const parts: Uint8Array[] = [header];
  const offsets: number[] = [0];
  let cursor = header.length;

  const pushObj = (bytes: Uint8Array) => {
    offsets.push(cursor);
    parts.push(bytes);
    cursor += bytes.length;
  };

  pushObj(obj1);
  pushObj(obj2);
  pushObj(obj3);

  offsets.push(cursor);
  parts.push(obj4Head, jpegBytes, obj4Tail);
  cursor += obj4Head.length + jpegBytes.length + obj4Tail.length;

  pushObj(obj5);

  const xrefOffset = cursor;
  const xrefLines = [
    `xref\n0 ${offsets.length}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ];
  parts.push(enc.encode(xrefLines.join('')));

  return concatBytes(parts);
}

export async function exportReportAsPdf(
  payload: ReportExportPayload,
  filename: string,
): Promise<void> {
  const logoImg = await loadReportLogoImage(payload.logoUrl ?? '/images/blossome-logo.jpg');
  const canvas = renderReportCanvas(payload, logoImg);
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal membuat file PDF.'))),
      'image/jpeg',
      0.92,
    );
  });
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBytes = buildPdfFromJpegBytes(jpegBytes, canvas.width, canvas.height);
  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
  triggerBlobDownload(blob, filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
