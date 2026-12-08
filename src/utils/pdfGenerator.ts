import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import {
  DEFAULT_COMPANY_NAME,
  MonthlyClosing,
  PADRONHARIA_LOGO_URL,
} from '../types/domain';
import {
  formatCentsBRL,
  formatClosingPeriodLabel,
  formatDateBR,
  getClosingDateRange,
  getTodaySaoPauloISO,
  isFullMonthRange,
} from './finance';
import {
  getCustomLogoDataUrl,
  isDefaultLogoKnownBroken,
} from '../components/BrandLogo';

interface LoadedLogo {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function measureImage(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 200, height: img.naturalHeight || 80 });
    img.onerror = () => reject(new Error('Falha ao medir logo'));
    img.src = dataUrl;
  });
}

async function loadLogoPreservingAspect(): Promise<LoadedLogo | null> {
  const custom = getCustomLogoDataUrl();
  if (custom) {
    try {
      const dims = await measureImage(custom);
      const format =
        custom.startsWith('data:image/jpeg') || custom.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      return { dataUrl: custom, format, width: dims.width, height: dims.height };
    } catch {
      return null;
    }
  }

  if (isDefaultLogoKnownBroken()) {
    return null;
  }

  try {
    const response = await fetch(PADRONHARIA_LOGO_URL, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Falha ao ler logo'));
      reader.readAsDataURL(blob);
    });
    const dims = await measureImage(dataUrl);
    return { dataUrl, format: 'PNG', width: dims.width, height: dims.height };
  } catch {
    return null;
  }
}

export interface GenerateClosingPdfParams {
  companyName: string;
  companyCnpj?: string;
  companyAddress?: string;
  companyPixKey?: string;
  closing: MonthlyClosing;
}

export interface GeneratedPdfResult {
  doc: jsPDF;
  blob: Blob;
  filename: string;
}

/**
 * Generates a compact, spreadsheet-style PDF closing sheet with minimal
 * vertical padding so large product lists fit cleanly across minimal pages.
 */
export async function generateClosingPdf(
  params: GenerateClosingPdfParams,
): Promise<GeneratedPdfResult> {
  const { closing } = params;
  const companyName = params.companyName.trim() || DEFAULT_COMPANY_NAME;
  const companyCnpj = (params.companyCnpj ?? '').trim();
  const companyAddress = (params.companyAddress ?? '').trim();
  const companyPixKey = (params.companyPixKey ?? '').trim();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const range = getClosingDateRange(closing);
  const periodLabel = formatClosingPeriodLabel(range.startDate, range.endDate);
  const issuedDateStr = formatDateBR(getTodaySaoPauloISO());

  const brandDark: [number, number, number] = [10, 83, 48];
  const slateText: [number, number, number] = [24, 34, 29];
  const mutedText: [number, number, number] = [92, 106, 98];
  const dangerText: [number, number, number] = [185, 28, 28];
  const gridLine: [number, number, number] = [212, 220, 215];
  const headBg: [number, number, number] = [238, 246, 241];
  const sectionBg: [number, number, number] = [247, 249, 248];
  const totalBg: [number, number, number] = [232, 245, 237];

  // =========================================================================
  // CABEÇALHO COMPACTO EM LINHAS (SEM QUADRANTES LARGOS)
  // =========================================================================
  const topY = 11;
  const logo = await loadLogoPreservingAspect();
  let textStartX = marginX;

  if (logo) {
    const maxW = 14;
    const maxH = 11;
    const ratio = logo.width / logo.height;
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    try {
      doc.addImage(logo.dataUrl, logo.format, marginX, topY - 1, drawW, drawH, undefined, 'FAST');
      textStartX = marginX + drawW + 3.5;
    } catch {
      textStartX = marginX;
    }
  }

  let cursorY = topY + 2.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...brandDark);
  doc.text(companyName, textStartX, cursorY, { maxWidth: contentWidth - 48 });

  // Right side: simple title + emission date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...brandDark);
  doc.text('FECHAMENTO', pageWidth - marginX, cursorY, { align: 'right' });

  cursorY += 4.2;

  const companyDetails = [
    companyCnpj ? `CNPJ: ${companyCnpj}` : '',
    companyAddress,
  ]
    .filter(Boolean)
    .join(' · ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  if (companyDetails) {
    doc.text(companyDetails, textStartX, cursorY, { maxWidth: contentWidth - 52 });
  }
  doc.text(`Emissão: ${issuedDateStr}`, pageWidth - marginX, cursorY, { align: 'right' });

  cursorY = Math.max(cursorY + 3.6, topY + 11.5);

  // Thin divider line
  doc.setDrawColor(...gridLine);
  doc.setLineWidth(0.3);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 4.4;

  // Compact client & period line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...slateText);
  doc.text(`Cliente: ${closing.clientNameSnapshot}`, marginX, cursorY, {
    maxWidth: contentWidth * 0.56,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedText);
  doc.text(`Período: ${periodLabel}`, pageWidth - marginX, cursorY, { align: 'right' });

  cursorY += 3.5;

  // =========================================================================
  // PLANILHA SIMPLIFICADA UNIFICADA
  // =========================================================================
  const hasExchanges = closing.exchangesSummary.length > 0;
  const hasAdditions = closing.additionsSnapshot.length > 0;
  const hasMultipleSections = hasExchanges || hasAdditions;

  const bodyRows: RowInput[] = [];

  if (closing.salesSummary.length === 0 && !hasExchanges && !hasAdditions) {
    bodyRows.push([
      {
        content: 'Nenhuma movimentação registrada neste período.',
        colSpan: 4,
        styles: { fontStyle: 'italic', textColor: mutedText, halign: 'center' },
      },
    ]);
  } else {
    // Sales rows
    for (const row of closing.salesSummary) {
      bodyRows.push([
        row.productName,
        `${row.quantity} ${row.unit}`,
        formatCentsBRL(row.unitPriceCents),
        formatCentsBRL(row.totalCents),
      ]);
    }

    if (hasMultipleSections && closing.salesSummary.length > 0) {
      bodyRows.push([
        {
          content: 'Subtotal vendas',
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: slateText },
        },
        {
          content: `${closing.totalSoldQuantity} un`,
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: slateText },
        },
        { content: '', styles: { fillColor: sectionBg } },
        {
          content: formatCentsBRL(closing.grossSalesCents),
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: brandDark },
        },
      ]);
    }

    // Exchanges rows (only if present)
    if (hasExchanges) {
      bodyRows.push([
        {
          content: 'Trocas (desconto)',
          colSpan: 4,
          styles: { fontStyle: 'bold', fillColor: [254, 245, 245], textColor: dangerText },
        },
      ]);
      for (const row of closing.exchangesSummary) {
        bodyRows.push([
          row.productName,
          `${row.quantity} ${row.unit}`,
          formatCentsBRL(row.unitPriceCents),
          {
            content: `- ${formatCentsBRL(row.totalCents)}`,
            styles: { textColor: dangerText, fontStyle: 'bold' },
          },
        ]);
      }
      bodyRows.push([
        {
          content: 'Subtotal trocas',
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: dangerText },
        },
        {
          content: `${closing.totalExchangedQuantity} un`,
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: dangerText },
        },
        { content: '', styles: { fillColor: sectionBg } },
        {
          content: `- ${formatCentsBRL(closing.exchangesCents)}`,
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: dangerText },
        },
      ]);
    }

    // Additions rows (only if present)
    if (hasAdditions) {
      bodyRows.push([
        {
          content: 'Adições',
          colSpan: 4,
          styles: { fontStyle: 'bold', fillColor: headBg, textColor: brandDark },
        },
      ]);
      for (const add of closing.additionsSnapshot) {
        bodyRows.push([
          add.type === 'product_addition'
            ? `${add.productName} (${add.description})`
            : add.description,
          String(add.quantity),
          formatCentsBRL(add.unitPriceCents),
          {
            content: `+ ${formatCentsBRL(add.totalCents)}`,
            styles: { textColor: brandDark, fontStyle: 'bold' },
          },
        ]);
      }
      bodyRows.push([
        {
          content: 'Subtotal adições',
          colSpan: 3,
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: brandDark },
        },
        {
          content: `+ ${formatCentsBRL(closing.additionsCents)}`,
          styles: { fontStyle: 'bold', fillColor: sectionBg, textColor: brandDark },
        },
      ]);
    }
  }

  // Final total line inside the spreadsheet (never "Total a pagar", only the total value)
  bodyRows.push([
    {
      content: '',
      colSpan: 3,
      styles: { fillColor: totalBg, lineWidth: { top: 0.35, bottom: 0.35, left: 0.15, right: 0 } },
    },
    {
      content: formatCentsBRL(closing.netTotalCents),
      styles: {
        fontStyle: 'bold',
        fontSize: 9.5,
        fillColor: totalBg,
        textColor: brandDark,
        halign: 'right',
        lineWidth: { top: 0.35, bottom: 0.35, left: 0, right: 0.15 },
      },
    },
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, top: 12, bottom: 15 },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 1.5, bottom: 1.5, left: 2.2, right: 2.2 },
      textColor: slateText,
      lineColor: gridLine,
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fillColor: headBg,
      textColor: brandDark,
      fontStyle: 'bold',
      fontSize: 8.2,
      lineColor: gridLine,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right', cellWidth: 24 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 32, fontStyle: 'bold' },
    },
    head: [['Produto / Item', 'Qtd.', 'Unitário', 'Total']],
    body: bodyRows,
    didParseCell: (data) => {
      if (data.column.index >= 1 && data.cell.colSpan === 1) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
  cursorY = (internal.lastAutoTable?.finalY ?? cursorY) + 4.5;

  // =========================================================================
  // CHAVE PIX EM LINHA SIMPLES (SEM QUADRANTE LARGO)
  // =========================================================================
  if (companyPixKey) {
    if (cursorY > pageHeight - 16) {
      doc.addPage();
      cursorY = 14;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...brandDark);
    doc.text(`Chave PIX: `, marginX, cursorY);
    const labelWidth = doc.getTextWidth('Chave PIX: ');

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...slateText);
    doc.text(companyPixKey, marginX + labelWidth, cursorY, {
      maxWidth: contentWidth - labelWidth,
    });
  }

  // =========================================================================
  // RODAPÉ MINIMALISTA
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const footerLeft = companyCnpj
    ? `${companyName} · CNPJ ${companyCnpj} · ${periodLabel}`
    : `${companyName} · ${periodLabel}`;

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...gridLine);
    doc.setLineWidth(0.15);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...mutedText);
    doc.text(footerLeft, marginX, pageHeight - 7.5, { maxWidth: contentWidth - 24 });
    doc.text(`Página ${page}/${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const safeClient = closing.clientNameSnapshot
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .toLowerCase();

  const filename = isFullMonthRange(range.startDate, range.endDate)
    ? `fechamento-${safeClient || 'cliente'}-${closing.year}-${String(closing.month).padStart(2, '0')}.pdf`
    : `fechamento-${safeClient || 'cliente'}-${range.startDate}-a-${range.endDate}.pdf`;

  const blob = doc.output('blob');
  return { doc, blob, filename };
}
