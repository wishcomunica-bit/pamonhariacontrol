import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_COMPANY_NAME,
  MonthlyClosing,
  PADRONHARIA_LOGO_URL,
} from '../types/domain';
import {
  formatCentsBRL,
  formatDateBR,
  formatDateTimeBR,
  formatMonthYearPT,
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
      const format = custom.startsWith('data:image/jpeg') || custom.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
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
  closing: MonthlyClosing;
}

export interface GeneratedPdfResult {
  doc: jsPDF;
  blob: Blob;
  filename: string;
}

export async function generateClosingPdf(
  params: GenerateClosingPdfParams,
): Promise<GeneratedPdfResult> {
  const { closing } = params;
  const companyName = params.companyName.trim() || DEFAULT_COMPANY_NAME;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const generatedAtStr = formatDateTimeBR(new Date());
  const periodLabel = formatMonthYearPT(closing.month, closing.year);

  const brandDark: [number, number, number] = [10, 83, 48];
  const brandMid: [number, number, number] = [18, 126, 71];
  const brandSoftBg: [number, number, number] = [240, 249, 244];
  const slateText: [number, number, number] = [15, 31, 23];
  const mutedText: [number, number, number] = [94, 113, 102];
  const dangerText: [number, number, number] = [185, 28, 28];
  const dangerSoftBg: [number, number, number] = [254, 242, 242];
  const borderGray: [number, number, number] = [220, 230, 224];

  // =========================================================================
  // CABEÇALHO
  // =========================================================================
  doc.setFillColor(...brandSoftBg);
  doc.roundedRect(marginX, 12, contentWidth, 34, 3, 3, 'F');
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, 12, contentWidth, 34, 3, 3, 'S');

  const logo = await loadLogoPreservingAspect();
  let textStartX = marginX + 6;
  if (logo) {
    const maxW = 32;
    const maxH = 22;
    const ratio = logo.width / logo.height;
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    const logoY = 12 + (34 - drawH) / 2;
    try {
      doc.addImage(logo.dataUrl, logo.format, marginX + 5, logoY, drawW, drawH, undefined, 'FAST');
      textStartX = marginX + 5 + drawW + 6;
    } catch {
      textStartX = marginX + 6;
    }
  } else {
    doc.setFillColor(...brandDark);
    doc.roundedRect(marginX + 5, 20, 18, 18, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text('FP', marginX + 14, 31.2, { align: 'center' });
    textStartX = marginX + 28;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...brandDark);
  doc.text(companyName, textStartX, 22, { maxWidth: 92 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...slateText);
  doc.text('FECHAMENTO MENSAL', textStartX, 28.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...mutedText);
  doc.text(`Cliente: ${closing.clientNameSnapshot}`, textStartX, 34.5, { maxWidth: 92 });
  doc.text(`Período: ${periodLabel}`, textStartX, 40);

  // Right side header metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...brandDark);
  doc.text(`Código: ${closing.closingCode}`, pageWidth - marginX - 5, 22, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedText);
  doc.text(`Status: ${closing.status === 'finalized' ? 'FINALIZADO' : 'EM CONFERÊNCIA'}`, pageWidth - marginX - 5, 28, { align: 'right' });
  doc.text(`Emitido em: ${generatedAtStr}`, pageWidth - marginX - 5, 34, { align: 'right' });
  if (closing.finalizedAt) {
    doc.text(`Fechado em: ${formatDateTimeBR(closing.finalizedAt)}`, pageWidth - marginX - 5, 40, { align: 'right' });
  }

  let cursorY = 54;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 24) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...brandDark);
    doc.text(title, marginX, cursorY);
    doc.setDrawColor(...brandMid);
    doc.setLineWidth(0.5);
    doc.line(marginX, cursorY + 1.8, pageWidth - marginX, cursorY + 1.8);
    cursorY += 5.5;
  };

  const getLastTableY = () => {
    const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
    return internal.lastAutoTable?.finalY ?? cursorY;
  };

  // =========================================================================
  // 1. RESUMO DAS VENDAS
  // =========================================================================
  drawSectionTitle('1. Resumo das vendas');

  if (closing.salesSummary.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text('Nenhuma venda registrada neste período.', marginX, cursorY + 3);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 22 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.8,
        cellPadding: 2.6,
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: brandDark,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 28 },
        2: { halign: 'right', cellWidth: 34 },
        3: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
      },
      head: [['Produto', 'Quantidade', 'Valor unitário', 'Valor total']],
      body: closing.salesSummary.map((row) => [
        row.productName,
        `${row.quantity} ${row.unit}`,
        formatCentsBRL(row.unitPriceCents),
        formatCentsBRL(row.totalCents),
      ]),
      foot: [
        [
          'Total bruto das vendas',
          `${closing.totalSoldQuantity} itens`,
          '',
          formatCentsBRL(closing.grossSalesCents),
        ],
      ],
      footStyles: {
        fillColor: brandSoftBg,
        textColor: brandDark,
        fontStyle: 'bold',
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // 2. MOVIMENTAÇÕES DIÁRIAS (VENDAS CRONOLÓGICAS)
  // =========================================================================
  drawSectionTitle('2. Movimentações diárias (Vendas)');

  const dailySales = closing.dailyTransactionsSnapshot.filter((t) => t.type === 'sale');
  if (dailySales.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text('Nenhuma movimentação diária de venda no período.', marginX, cursorY + 3);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 22 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 8.4,
        cellPadding: 2.3,
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [30, 64, 48],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'left', cellWidth: 24 },
        1: { halign: 'left' },
        2: { halign: 'right', cellWidth: 26 },
        3: { halign: 'right', cellWidth: 32 },
        4: { halign: 'right', cellWidth: 32, fontStyle: 'bold' },
      },
      head: [['Data', 'Produto', 'Quantidade', 'Valor unitário', 'Valor total']],
      body: dailySales.map((item) => [
        formatDateBR(item.date),
        item.notes ? `${item.productName} (${item.notes})` : item.productName,
        `${item.quantity} ${item.unit}`,
        formatCentsBRL(item.unitPriceCents),
        formatCentsBRL(item.totalCents),
      ]),
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // 3. TROCAS E DESCONTOS
  // =========================================================================
  drawSectionTitle('3. Trocas e descontos');

  const dailyExchanges = closing.dailyTransactionsSnapshot.filter((t) => t.type === 'exchange');
  if (dailyExchanges.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text('Nenhuma troca registrada neste período.', marginX, cursorY + 3);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 22 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [153, 27, 27],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'left', cellWidth: 24 },
        1: { halign: 'left' },
        2: { halign: 'right', cellWidth: 26 },
        3: { halign: 'right', cellWidth: 32 },
        4: { halign: 'right', cellWidth: 34, textColor: dangerText, fontStyle: 'bold' },
      },
      head: [['Data', 'Produto', 'Qtd. devolvida', 'Valor unitário', 'Valor descontado']],
      body: dailyExchanges.map((item) => [
        formatDateBR(item.date),
        item.notes ? `${item.productName} (${item.notes})` : item.productName,
        `${item.quantity} ${item.unit}`,
        formatCentsBRL(item.unitPriceCents),
        `- ${formatCentsBRL(item.totalCents)}`,
      ]),
      foot: [
        [
          'Total de trocas',
          '',
          `${closing.totalExchangedQuantity} itens`,
          '',
          `- ${formatCentsBRL(closing.exchangesCents)}`,
        ],
      ],
      footStyles: {
        fillColor: dangerSoftBg,
        textColor: dangerText,
        fontStyle: 'bold',
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // 4. ADIÇÕES AO FECHAMENTO
  // =========================================================================
  drawSectionTitle('4. Adições ao fechamento');

  if (closing.additionsSnapshot.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text('Nenhuma adição manual ou ajuste financeiro neste período.', marginX, cursorY + 3);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 22 },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        textColor: slateText,
        lineColor: borderGray,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [21, 128, 61],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 24 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
      },
      head: [['Produto / Descrição', 'Quantidade', 'Valor unitário', 'Valor adicionado']],
      body: closing.additionsSnapshot.map((add) => [
        add.type === 'product_addition'
          ? `${add.productName} — ${add.description}`
          : `[Ajuste financeiro] ${add.description}`,
        String(add.quantity),
        formatCentsBRL(add.unitPriceCents),
        `+ ${formatCentsBRL(add.totalCents)}`,
      ]),
      foot: [
        [
          'Total das adições',
          '',
          '',
          `+ ${formatCentsBRL(closing.additionsCents)}`,
        ],
      ],
      footStyles: {
        fillColor: brandSoftBg,
        textColor: brandDark,
        fontStyle: 'bold',
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // =========================================================================
  // 5. RESUMO FINANCEIRO FINAL
  // =========================================================================
  ensureSpace(64);
  drawSectionTitle('5. Resumo financeiro');

  const summaryRows: [string, string][] = [
    ['Total bruto das vendas', formatCentsBRL(closing.grossSalesCents)],
    ['Total das adições ao fechamento', `+ ${formatCentsBRL(closing.additionsCents)}`],
    ['Total de trocas (descontos)', `- ${formatCentsBRL(closing.exchangesCents)}`],
    ['Quantidade total de produtos vendidos', `${closing.totalSoldQuantity} unidades`],
    ['Quantidade total de produtos trocados', `${closing.totalExchangedQuantity} unidades`],
    ['Valor total descontado', formatCentsBRL(closing.exchangesCents)],
  ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 22 },
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 9.2,
      cellPadding: 2.4,
      textColor: slateText,
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'normal' },
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 48 },
    },
    body: summaryRows,
    didParseCell: (hookData) => {
      if (hookData.row.index === 2 && hookData.column.index === 1) {
        hookData.cell.styles.textColor = dangerText;
      }
      if (hookData.row.index === 1 && hookData.column.index === 1) {
        hookData.cell.styles.textColor = brandMid;
      }
    },
  });

  cursorY = getLastTableY() + 4;
  ensureSpace(22);

  // Destaque do Valor Líquido Final
  doc.setFillColor(...brandDark);
  doc.roundedRect(marginX, cursorY, contentWidth, 16, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(220, 245, 232);
  doc.text('VALOR LÍQUIDO FINAL A RECEBER', marginX + 6, cursorY + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(formatCentsBRL(closing.netTotalCents), pageWidth - marginX - 6, cursorY + 10.5, {
    align: 'right',
  });

  // =========================================================================
  // RODAPÉ EM TODAS AS PÁGINAS
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 16, pageWidth - marginX, pageHeight - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...mutedText);
    doc.text(
      `${companyName} · Fechamento Padronharia · Código ${closing.closingCode}`,
      marginX,
      pageHeight - 11,
    );
    doc.text(
      `Emissão: ${generatedAtStr} · Página ${page} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 11,
      { align: 'right' },
    );
  }

  const safeClient = closing.clientNameSnapshot
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .toLowerCase();
  const filename = `fechamento-${safeClient || 'cliente'}-${closing.year}-${String(closing.month).padStart(2, '0')}.pdf`;
  const blob = doc.output('blob');

  return { doc, blob, filename };
}
