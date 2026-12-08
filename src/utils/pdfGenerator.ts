import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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
 * Generates a clean, simplified PDF statement focused on quick reading
 * and sharing with the client, including configured company details and PIX key.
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
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  const range = getClosingDateRange(closing);
  const periodLabel = formatClosingPeriodLabel(range.startDate, range.endDate);
  const issuedDateStr = formatDateBR(getTodaySaoPauloISO());

  const brandDark: [number, number, number] = [10, 83, 48];
  const brandMid: [number, number, number] = [18, 126, 71];
  const brandSoftBg: [number, number, number] = [242, 249, 245];
  const slateText: [number, number, number] = [20, 34, 27];
  const mutedText: [number, number, number] = [96, 114, 104];
  const dangerText: [number, number, number] = [185, 28, 28];
  const dangerSoftBg: [number, number, number] = [254, 242, 242];
  const borderGray: [number, number, number] = [224, 232, 227];

  // =========================================================================
  // CABEÇALHO SIMPLIFICADO (com dados da empresa configurados)
  // =========================================================================
  const logo = await loadLogoPreservingAspect();
  const logoMaxW = 24;
  const logoMaxH = 18;
  let drawW = 15;
  let drawH = 15;
  if (logo) {
    const ratio = logo.width / logo.height;
    drawW = logoMaxW;
    drawH = drawW / ratio;
    if (drawH > logoMaxH) {
      drawH = logoMaxH;
      drawW = drawH * ratio;
    }
  }
  const textStartX = marginX + 5 + drawW + 5;
  const leftMaxWidth = Math.max(76, pageWidth - marginX - 5 - 40 - textStartX);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const addressLines = companyAddress
    ? (doc.splitTextToSize(companyAddress, leftMaxWidth) as string[]).slice(0, 2)
    : [];

  const headerTop = 14;
  let extraLinesMm = 0;
  if (companyCnpj) extraLinesMm += 4.2;
  if (addressLines.length > 0) extraLinesMm += addressLines.length * 3.8 + 0.6;
  const headerHeight = 27 + extraLinesMm;

  doc.setFillColor(...brandSoftBg);
  doc.roundedRect(marginX, headerTop, contentWidth, headerHeight, 2.5, 2.5, 'F');
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, headerTop, contentWidth, headerHeight, 2.5, 2.5, 'S');

  if (logo) {
    const logoY = headerTop + (headerHeight - drawH) / 2;
    try {
      doc.addImage(logo.dataUrl, logo.format, marginX + 5, logoY, drawW, drawH, undefined, 'FAST');
    } catch {
      // Fallback handled cleanly below if needed
    }
  } else {
    const badgeY = headerTop + (headerHeight - 15) / 2;
    doc.setFillColor(...brandDark);
    doc.roundedRect(marginX + 5, badgeY, 15, 15, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text('SR', marginX + 12.5, badgeY + 9, { align: 'center' });
  }

  let leftY = headerTop + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...brandDark);
  doc.text(companyName, textStartX, leftY, { maxWidth: leftMaxWidth });
  leftY += 4.6;

  if (companyCnpj) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...mutedText);
    doc.text(`CNPJ: ${companyCnpj}`, textStartX, leftY, { maxWidth: leftMaxWidth });
    leftY += 4.0;
  }

  if (addressLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...mutedText);
    for (const line of addressLines) {
      doc.text(line, textStartX, leftY);
      leftY += 3.8;
    }
    leftY += 0.6;
  }

  leftY += 1.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...slateText);
  doc.text(`Cliente: ${closing.clientNameSnapshot}`, textStartX, leftY, {
    maxWidth: leftMaxWidth,
  });
  leftY += 5.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(...mutedText);
  doc.text(`Período: ${periodLabel}`, textStartX, leftY, { maxWidth: leftMaxWidth + 8 });

  // Right metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...brandDark);
  doc.text('FECHAMENTO', pageWidth - marginX - 5, headerTop + 8.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(...mutedText);
  doc.text(`Emissão: ${issuedDateStr}`, pageWidth - marginX - 5, headerTop + 14.5, {
    align: 'right',
  });
  doc.text(
    closing.status === 'finalized' ? 'Finalizado' : 'Em conferência',
    pageWidth - marginX - 5,
    headerTop + 20.2,
    { align: 'right' },
  );

  let cursorY = headerTop + headerHeight + 9;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 20) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawLabel = (title: string, color: [number, number, number] = brandDark) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...color);
    doc.text(title, marginX, cursorY);
    cursorY += 3.5;
  };

  const getLastTableY = () => {
    const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
    return internal.lastAutoTable?.finalY ?? cursorY;
  };

  // =========================================================================
  // VENDAS
  // =========================================================================
  drawLabel('Vendas');

  if (closing.salesSummary.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text('Nenhuma venda registrada no período.', marginX, cursorY + 3.5);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 20 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: { top: 2.6, bottom: 2.6, left: 2.5, right: 2.5 },
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: {
        fillColor: brandSoftBg,
        textColor: brandDark,
        fontStyle: 'bold',
        lineWidth: { bottom: 0.4 },
        lineColor: brandMid,
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 26 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
      },
      head: [['Produto', 'Qtd.', 'Unitário', 'Total']],
      body: closing.salesSummary.map((row) => [
        row.productName,
        `${row.quantity} ${row.unit}`,
        formatCentsBRL(row.unitPriceCents),
        formatCentsBRL(row.totalCents),
      ]),
      foot: [
        [
          'Subtotal vendas',
          `${closing.totalSoldQuantity} un`,
          '',
          formatCentsBRL(closing.grossSalesCents),
        ],
      ],
      footStyles: {
        fillColor: [248, 250, 249],
        textColor: brandDark,
        fontStyle: 'bold',
        lineWidth: { top: 0.3, bottom: 0 },
      },
      didParseCell: (data) => {
        if (data.column.index >= 1) {
          data.cell.styles.halign = 'right';
        }
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // TROCAS (somente se houver)
  // =========================================================================
  if (closing.exchangesSummary.length > 0) {
    drawLabel('Trocas (desconto)', dangerText);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 20 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: { top: 2.4, bottom: 2.4, left: 2.5, right: 2.5 },
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: {
        fillColor: dangerSoftBg,
        textColor: dangerText,
        fontStyle: 'bold',
        lineWidth: { bottom: 0.4 },
        lineColor: dangerText,
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 26 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'right', cellWidth: 34, textColor: dangerText, fontStyle: 'bold' },
      },
      head: [['Produto', 'Qtd.', 'Unitário', 'Desconto']],
      body: closing.exchangesSummary.map((row) => [
        row.productName,
        `${row.quantity} ${row.unit}`,
        formatCentsBRL(row.unitPriceCents),
        `- ${formatCentsBRL(row.totalCents)}`,
      ]),
      foot: [
        [
          'Subtotal trocas',
          `${closing.totalExchangedQuantity} un`,
          '',
          `- ${formatCentsBRL(closing.exchangesCents)}`,
        ],
      ],
      footStyles: {
        fillColor: dangerSoftBg,
        textColor: dangerText,
        fontStyle: 'bold',
        lineWidth: { top: 0.3, bottom: 0 },
      },
      didParseCell: (data) => {
        if (data.column.index >= 1) {
          data.cell.styles.halign = 'right';
        }
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // ADIÇÕES (somente se houver)
  // =========================================================================
  if (closing.additionsSnapshot.length > 0) {
    drawLabel('Adições');

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 20 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: { top: 2.4, bottom: 2.4, left: 2.5, right: 2.5 },
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: {
        fillColor: brandSoftBg,
        textColor: brandDark,
        fontStyle: 'bold',
        lineWidth: { bottom: 0.4 },
        lineColor: brandMid,
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 22 },
        2: { halign: 'right', cellWidth: 34, fontStyle: 'bold', textColor: brandDark },
      },
      head: [['Descrição', 'Qtd.', 'Valor']],
      body: closing.additionsSnapshot.map((add) => [
        add.type === 'product_addition'
          ? `${add.productName} (${add.description})`
          : add.description,
        String(add.quantity),
        `+ ${formatCentsBRL(add.totalCents)}`,
      ]),
      foot: [['Subtotal adições', '', `+ ${formatCentsBRL(closing.additionsCents)}`]],
      footStyles: {
        fillColor: [248, 250, 249],
        textColor: brandDark,
        fontStyle: 'bold',
        lineWidth: { top: 0.3, bottom: 0 },
      },
      didParseCell: (data) => {
        if (data.column.index >= 1) {
          data.cell.styles.halign = 'right';
        }
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // RESUMO FINAL COMPACTO
  // =========================================================================
  ensureSpace(44);

  const summaryRows: { label: string; value: string; color: [number, number, number] }[] = [
    { label: 'Total de vendas', value: formatCentsBRL(closing.grossSalesCents), color: slateText },
  ];
  if (closing.additionsCents > 0) {
    summaryRows.push({
      label: 'Adições (+)',
      value: `+ ${formatCentsBRL(closing.additionsCents)}`,
      color: brandMid,
    });
  }
  if (closing.exchangesCents > 0) {
    summaryRows.push({
      label: 'Trocas (-)',
      value: `- ${formatCentsBRL(closing.exchangesCents)}`,
      color: dangerText,
    });
  }

  if (summaryRows.length > 1) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 20 },
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        cellPadding: { top: 2, bottom: 2, left: 2, right: 2 },
        textColor: slateText,
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', fontStyle: 'bold', cellWidth: 46 },
      },
      body: summaryRows.map((r) => [r.label, r.value]),
      didParseCell: (hookData) => {
        if (hookData.column.index === 1) {
          const row = summaryRows[hookData.row.index];
          if (row) hookData.cell.styles.textColor = row.color;
        }
      },
    });
    cursorY = getLastTableY() + 4;
  }

  ensureSpace(20);
  doc.setFillColor(...brandDark);
  doc.roundedRect(marginX, cursorY, contentWidth, 15, 2.5, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(220, 245, 232);
  doc.text('TOTAL A PAGAR', marginX + 6, cursorY + 9.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(formatCentsBRL(closing.netTotalCents), pageWidth - marginX - 6, cursorY + 10, {
    align: 'right',
  });

  cursorY += 20;

  // =========================================================================
  // CHAVE PIX PARA PAGAMENTO (somente se cadastrada)
  // =========================================================================
  if (companyPixKey) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    const pixLines = (doc.splitTextToSize(`Chave PIX: ${companyPixKey}`, contentWidth - 12) as string[]).slice(0, 2);
    const pixBoxHeight = 14 + pixLines.length * 4.6;
    ensureSpace(pixBoxHeight + 6);

    doc.setFillColor(...brandSoftBg);
    doc.roundedRect(marginX, cursorY, contentWidth, pixBoxHeight, 2.5, 2.5, 'F');
    doc.setDrawColor(...brandMid);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, cursorY, contentWidth, pixBoxHeight, 2.5, 2.5, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...brandDark);
    doc.text('PAGAMENTO VIA PIX', marginX + 6, cursorY + 6.2);

    let pixY = cursorY + 11.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(...slateText);
    for (const line of pixLines) {
      doc.text(line, marginX + 6, pixY);
      pixY += 4.6;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
    const holderText = companyCnpj ? `${companyName} · CNPJ: ${companyCnpj}` : companyName;
    doc.text(`Favorecido: ${holderText}`, marginX + 6, cursorY + pixBoxHeight - 2.6, {
      maxWidth: contentWidth - 12,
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
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 14, pageWidth - marginX, pageHeight - 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...mutedText);
    doc.text(footerLeft, marginX, pageHeight - 9.5, { maxWidth: contentWidth - 26 });
    doc.text(`Página ${page}/${totalPages}`, pageWidth - marginX, pageHeight - 9.5, {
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
