import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { EXCEL_22_COLUMNS, type AppSettingsRecord, type BudgetRowRecord } from '../types/budget.ts';
import { formatRupiah } from './format.ts';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Mengunduh template Excel 22 kolom dengan format kolom kode sebagai Teks (@)
 * agar angka nol di depan tidak hilang saat pengguna mengisi data di Excel.
 */
export async function downloadExcelTemplate22() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPAD-Anggaran';
  const sheet = workbook.addWorksheet('Anggaran Belanja');

  const headers = EXCEL_22_COLUMNS.map((c) => c.label);
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 28;

  EXCEL_22_COLUMNS.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    if (col.dataType === 'text') {
      column.numFmt = '@';
      column.width = col.key.startsWith('kode') ? 18 : 28;
    } else if (col.dataType === 'currency') {
      column.numFmt = '#,##0.00';
      column.width = 20;
    } else {
      column.width = 8;
    }
  });

  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'Template_Anggaran_Belanja_22_Kolom.xlsx',
  );
}

export async function exportDetailExcel(params: {
  rows: BudgetRowRecord[];
  title: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPAD-Anggaran';
  const sheet = workbook.addWorksheet('Rincian Anggaran');

  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  sheet.mergeCells('A1:V1');
  sheet.getCell('A1').value = `${pemda.toUpperCase()} — ${params.title.toUpperCase()}`;
  sheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  sheet.mergeCells('A2:V2');
  sheet.getCell('A2').value = `Filter Aktif: ${params.filterSummary} | Dicetak: ${new Date().toLocaleString('id-ID')}`;
  sheet.getCell('A2').font = { size: 9, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow(EXCEL_22_COLUMNS.map((c) => c.label));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 26;

  EXCEL_22_COLUMNS.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    if (col.dataType === 'text') {
      column.numFmt = '@';
      column.width = col.key.startsWith('kode') ? 18 : 26;
    } else if (col.dataType === 'currency') {
      column.numFmt = '#,##0.00';
      column.width = 20;
    } else {
      column.width = 8;
    }
  });

  let grandTotal = 0;
  params.rows.forEach((row, index) => {
    const amount = Number(row.jumlah) || 0;
    grandTotal += amount;
    const dataRow = sheet.addRow([
      row.noUrut ?? index + 1,
      row.kodePerangkatDaerah,
      row.perangkatDaerah,
      row.kodeUnit,
      row.unit,
      row.kodeUrusan,
      row.urusan,
      row.kodeBidangUrusan,
      row.bidangUrusan,
      row.kodeProgram,
      row.program,
      row.kodeKegiatan,
      row.kegiatan,
      row.kodeSubKegiatan,
      row.subKegiatan,
      row.kodeSumberDana,
      row.sumberDana,
      row.kodeAkun,
      row.akun,
      row.paketKelompok,
      row.namaPaketKelompok,
      amount,
    ]);
    dataRow.font = { size: 9 };
    dataRow.getCell(22).numFmt = '#,##0.00';
    dataRow.getCell(22).alignment = { horizontal: 'right' };
  });

  const totalRow = sheet.addRow([
    '',
    '',
    'TOTAL ANGGARAN',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    `${params.rows.length} baris rekening`,
    grandTotal,
  ]);
  totalRow.font = { bold: true, size: 10 };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  totalRow.getCell(22).numFmt = '#,##0.00';

  sheet.views = [{ state: 'frozen', ySplit: 4 }];

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    params.filename,
  );
}

export interface RecapExportItem {
  kode: string;
  nama: string;
  extra1?: string;
  extra2?: string;
  jumlahRekening: number;
  total: number;
  persentase: number;
}

export async function exportRecapExcel(params: {
  items: RecapExportItem[];
  title: string;
  dimensionLabel: string;
  extra1Label: string;
  extra2Label: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPAD-Anggaran';
  const sheet = workbook.addWorksheet('Rekapitulasi');

  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  sheet.mergeCells('A1:H1');
  sheet.getCell('A1').value = `${pemda.toUpperCase()} — ${params.title.toUpperCase()}`;
  sheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  sheet.mergeCells('A2:H2');
  sheet.getCell('A2').value = `Filter: ${params.filterSummary} | Dicetak: ${new Date().toLocaleString('id-ID')}`;
  sheet.getCell('A2').font = { size: 9, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow([
    'No',
    'Kode',
    params.dimensionLabel,
    params.extra1Label,
    params.extra2Label,
    'Jml Rekening',
    'Anggaran (Rp)',
    'Porsi (%)',
  ]);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  headerRow.height = 24;

  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 20;
  sheet.getColumn(2).numFmt = '@';
  sheet.getColumn(3).width = 44;
  sheet.getColumn(4).width = 28;
  sheet.getColumn(5).width = 24;
  sheet.getColumn(6).width = 14;
  sheet.getColumn(7).width = 22;
  sheet.getColumn(7).numFmt = '#,##0.00';
  sheet.getColumn(8).width = 12;
  sheet.getColumn(8).numFmt = '0.00"%"';

  let grandTotal = 0;
  let totalRek = 0;
  params.items.forEach((item, idx) => {
    grandTotal += item.total;
    totalRek += item.jumlahRekening;
    const row = sheet.addRow([
      idx + 1,
      item.kode,
      item.nama,
      item.extra1 ?? '-',
      item.extra2 ?? '-',
      item.jumlahRekening,
      item.total,
      item.persentase,
    ]);
    row.font = { size: 9.5 };
    row.getCell(7).numFmt = '#,##0.00';
  });

  const totalRow = sheet.addRow([
    '',
    '',
    'TOTAL KESELURUHAN',
    '',
    '',
    totalRek,
    grandTotal,
    100,
  ]);
  totalRow.font = { bold: true, size: 10 };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  totalRow.getCell(7).numFmt = '#,##0.00';

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    params.filename,
  );
}

export function exportRecapPdf(params: {
  items: RecapExportItem[];
  title: string;
  dimensionLabel: string;
  extra1Label: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pemda.toUpperCase(), 14, 15);

  doc.setFontSize(11);
  doc.text(params.title, 14, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Filter: ${params.filterSummary}`, 14, 26);
  doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 14, 30.5);
  doc.setTextColor(15, 23, 42);

  const grandTotal = params.items.reduce((sum, i) => sum + i.total, 0);
  const totalRek = params.items.reduce((sum, i) => sum + i.jumlahRekening, 0);

  autoTable(doc, {
    startY: 35,
    head: [['No', 'Kode', params.dimensionLabel, params.extra1Label, 'Rekening', 'Anggaran (Rp)', 'Porsi']],
    body: [
      ...params.items.map((item, idx) => [
        String(idx + 1),
        item.kode || '-',
        item.nama || '-',
        item.extra1 || '-',
        String(item.jumlahRekening),
        formatRupiah(item.total, true),
        `${item.persentase.toFixed(2)}%`,
      ]),
      [
        '',
        '',
        'TOTAL KESELURUHAN',
        '',
        String(totalRek),
        formatRupiah(grandTotal, true),
        '100.00%',
      ],
    ],
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 32 },
      4: { halign: 'right', cellWidth: 18 },
      5: { halign: 'right', cellWidth: 42 },
      6: { halign: 'right', cellWidth: 18 },
    },
    didParseCell(data) {
      if (data.row.index === params.items.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  if (params.settings?.kepalaBpkad && finalY < 175) {
    const signX = 215;
    const lokasi = params.settings.lokasiPenandatangan || 'Daerah';
    const tanggal = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    doc.setFontSize(9);
    doc.text(`${lokasi}, ${tanggal}`, signX, finalY + 12);
    doc.text('Mengetahui,', signX, finalY + 17);
    doc.setFont('helvetica', 'bold');
    doc.text(params.settings.kepalaBpkad, signX, finalY + 34);
    doc.setFont('helvetica', 'normal');
    if (params.settings.nipKepala) {
      doc.text(`NIP. ${params.settings.nipKepala}`, signX, finalY + 39);
    }
  }

  doc.save(params.filename);
}

export function exportDetailPdf(params: {
  rows: BudgetRowRecord[];
  title: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`${pemda.toUpperCase()} — ${params.title}`, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Filter: ${params.filterSummary} | Total baris: ${params.rows.length}`, 14, 19.5);

  const limited = params.rows.slice(0, 1500);
  const totalSum = limited.reduce((acc, r) => acc + (Number(r.jumlah) || 0), 0);

  autoTable(doc, {
    startY: 23,
    head: [
      [
        'No',
        'Perangkat Daerah',
        'Sub Kegiatan',
        'Sumber Dana',
        'Kode Akun / Akun',
        'Paket / Kelompok',
        'Jumlah (Rp)',
      ],
    ],
    body: [
      ...limited.map((r, i) => [
        String(r.noUrut ?? i + 1),
        `${r.kodePerangkatDaerah} ${r.perangkatDaerah}`,
        `${r.kodeSubKegiatan} ${r.subKegiatan}`,
        r.sumberDana,
        `${r.kodeAkun} - ${r.akun}`,
        `${r.paketKelompok}: ${r.namaPaketKelompok}`,
        formatRupiah(r.jumlah, true),
      ]),
      ['', '', '', '', '', 'TOTAL', formatRupiah(totalSum, true)],
    ],
    styles: { fontSize: 7, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      6: { halign: 'right', cellWidth: 34 },
    },
    didParseCell(data) {
      if (data.row.index === limited.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  doc.save(params.filename);
}

export interface ComparisonExportItem {
  kode: string;
  nama: string;
  totalTahun1: number;
  totalTahun2: number;
  selisih: number;
  pertumbuhanPersen: number | null;
  estimasiTahunBerikut: number;
}

export async function exportComparisonExcel(params: {
  items: ComparisonExportItem[];
  tahun1: number | null;
  tahun2: number;
  tahunEstimasi: number;
  dimensionLabel: string;
  metodeLabel: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPAD-Anggaran';
  const sheet = workbook.addWorksheet('Perbandingan & Estimasi');

  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  sheet.mergeCells('A1:H1');
  sheet.getCell('A1').value = `${pemda.toUpperCase()} — ANALISIS PERBANDINGAN & ESTIMASI ANGGARAN TA ${params.tahunEstimasi}`;
  sheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  sheet.mergeCells('A2:H2');
  sheet.getCell('A2').value = `Dimensi: ${params.dimensionLabel} | Metode Proyeksi: ${params.metodeLabel} | Dicetak: ${new Date().toLocaleString('id-ID')}`;
  sheet.getCell('A2').font = { size: 9, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow([
    'No',
    'Kode',
    params.dimensionLabel,
    params.tahun1 ? `Anggaran TA ${params.tahun1} (Rp)` : 'Tahun Pembanding Sebelumnya',
    `Anggaran TA ${params.tahun2} (Rp)`,
    'Selisih YoY (Rp)',
    'Pertumbuhan (%)',
    `Estimasi TA ${params.tahunEstimasi} (Rp)`,
  ]);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  headerRow.height = 26;

  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 20;
  sheet.getColumn(2).numFmt = '@';
  sheet.getColumn(3).width = 42;
  sheet.getColumn(4).width = 22;
  sheet.getColumn(4).numFmt = '#,##0.00';
  sheet.getColumn(5).width = 22;
  sheet.getColumn(5).numFmt = '#,##0.00';
  sheet.getColumn(6).width = 22;
  sheet.getColumn(6).numFmt = '#,##0.00';
  sheet.getColumn(7).width = 14;
  sheet.getColumn(8).width = 24;
  sheet.getColumn(8).numFmt = '#,##0.00';

  let sumT1 = 0;
  let sumT2 = 0;
  let sumEst = 0;

  params.items.forEach((it, idx) => {
    sumT1 += it.totalTahun1;
    sumT2 += it.totalTahun2;
    sumEst += it.estimasiTahunBerikut;
    const row = sheet.addRow([
      idx + 1,
      it.kode || '-',
      it.nama,
      it.totalTahun1,
      it.totalTahun2,
      it.selisih,
      it.pertumbuhanPersen !== null ? `${it.pertumbuhanPersen.toFixed(2)}%` : '-',
      it.estimasiTahunBerikut,
    ]);
    row.font = { size: 9.5 };
    [4, 5, 6, 8].forEach((colIdx) => {
      row.getCell(colIdx).numFmt = '#,##0.00';
    });
  });

  const totalGrowth = sumT1 > 0 ? `${(((sumT2 - sumT1) / sumT1) * 100).toFixed(2)}%` : '-';
  const totalRow = sheet.addRow([
    '',
    '',
    'TOTAL KESELURUHAN',
    sumT1,
    sumT2,
    sumT2 - sumT1,
    totalGrowth,
    sumEst,
  ]);
  totalRow.font = { bold: true, size: 10 };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  [4, 5, 6, 8].forEach((colIdx) => {
    totalRow.getCell(colIdx).numFmt = '#,##0.00';
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    params.filename,
  );
}

export function exportComparisonPdf(params: {
  items: ComparisonExportItem[];
  tahun1: number | null;
  tahun2: number;
  tahunEstimasi: number;
  dimensionLabel: string;
  metodeLabel: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    `${pemda.toUpperCase()} — PERBANDINGAN ANGGARAN & ESTIMASI TA ${params.tahunEstimasi}`,
    14,
    14,
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Dimensi: ${params.dimensionLabel} | Metode Estimasi: ${params.metodeLabel}`, 14, 19.5);
  doc.setTextColor(15, 23, 42);

  const sumT1 = params.items.reduce((s, r) => s + r.totalTahun1, 0);
  const sumT2 = params.items.reduce((s, r) => s + r.totalTahun2, 0);
  const sumEst = params.items.reduce((s, r) => s + r.estimasiTahunBerikut, 0);
  const totalGrowth = sumT1 > 0 ? `${(((sumT2 - sumT1) / sumT1) * 100).toFixed(2)}%` : '-';

  autoTable(doc, {
    startY: 24,
    head: [
      [
        'No',
        'Kode',
        params.dimensionLabel,
        params.tahun1 ? `TA ${params.tahun1}` : 'TA Sebelumnya',
        `TA ${params.tahun2}`,
        'Selisih YoY',
        'YoY %',
        `Estimasi TA ${params.tahunEstimasi}`,
      ],
    ],
    body: [
      ...params.items.map((it, idx) => [
        String(idx + 1),
        it.kode || '-',
        it.nama,
        formatRupiah(it.totalTahun1),
        formatRupiah(it.totalTahun2),
        formatRupiah(it.selisih),
        it.pertumbuhanPersen !== null ? `${it.pertumbuhanPersen.toFixed(1)}%` : '-',
        formatRupiah(it.estimasiTahunBerikut),
      ]),
      [
        '',
        '',
        'TOTAL KESELURUHAN',
        formatRupiah(sumT1),
        formatRupiah(sumT2),
        formatRupiah(sumT2 - sumT1),
        totalGrowth,
        formatRupiah(sumEst),
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 26 },
      3: { halign: 'right', cellWidth: 34 },
      4: { halign: 'right', cellWidth: 34 },
      5: { halign: 'right', cellWidth: 32 },
      6: { halign: 'right', cellWidth: 16 },
      7: { halign: 'right', cellWidth: 36 },
    },
    didParseCell(data) {
      if (data.row.index === params.items.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  doc.save(params.filename);
}

export interface RealisasiExportItem {
  kode: string;
  nama: string;
  pagu: number;
  realisasi: number;
  sisa: number;
  persenSerapan: number;
  catatan: string;
}

export async function exportRealisasiExcel(params: {
  items: RealisasiExportItem[];
  tahunAnggaran: number;
  dimensionLabel: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SIPAD-Anggaran';
  const sheet = workbook.addWorksheet('Realisasi Anggaran');

  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  sheet.mergeCells('A1:H1');
  sheet.getCell('A1').value = `${pemda.toUpperCase()} — LAPORAN REALISASI ANGGARAN TA ${params.tahunAnggaran}`;
  sheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };

  sheet.mergeCells('A2:H2');
  sheet.getCell('A2').value = `Dimensi: ${params.dimensionLabel} | Filter: ${params.filterSummary} | Dicetak: ${new Date().toLocaleString('id-ID')}`;
  sheet.getCell('A2').font = { size: 9, color: { argb: 'FF475569' } };

  sheet.addRow([]);

  const headerRow = sheet.addRow([
    'No',
    'Kode',
    params.dimensionLabel,
    'Pagu Anggaran (Rp)',
    'Realisasi (Rp)',
    'Sisa Anggaran (Rp)',
    'Serapan (%)',
    'Catatan / Keterangan',
  ]);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  headerRow.height = 26;

  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 20;
  sheet.getColumn(2).numFmt = '@';
  sheet.getColumn(3).width = 44;
  sheet.getColumn(4).width = 22;
  sheet.getColumn(4).numFmt = '#,##0.00';
  sheet.getColumn(5).width = 22;
  sheet.getColumn(5).numFmt = '#,##0.00';
  sheet.getColumn(6).width = 22;
  sheet.getColumn(6).numFmt = '#,##0.00';
  sheet.getColumn(7).width = 14;
  sheet.getColumn(7).numFmt = '0.00"%"';
  sheet.getColumn(8).width = 28;

  let totalPagu = 0;
  let totalRealisasi = 0;

  params.items.forEach((it, idx) => {
    totalPagu += it.pagu;
    totalRealisasi += it.realisasi;
    const row = sheet.addRow([
      idx + 1,
      it.kode || '-',
      it.nama,
      it.pagu,
      it.realisasi,
      it.sisa,
      it.persenSerapan,
      it.catatan || '-',
    ]);
    row.font = { size: 9.5 };
    [4, 5, 6].forEach((c) => {
      row.getCell(c).numFmt = '#,##0.00';
    });
  });

  const totalSisa = totalPagu - totalRealisasi;
  const totalPersen = totalPagu > 0 ? (totalRealisasi / totalPagu) * 100 : 0;

  const totalRow = sheet.addRow([
    '',
    '',
    'TOTAL KESELURUHAN',
    totalPagu,
    totalRealisasi,
    totalSisa,
    totalPersen,
    '',
  ]);
  totalRow.font = { bold: true, size: 10 };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };
  [4, 5, 6].forEach((c) => {
    totalRow.getCell(c).numFmt = '#,##0.00';
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    params.filename,
  );
}

export function exportRealisasiPdf(params: {
  items: RealisasiExportItem[];
  tahunAnggaran: number;
  dimensionLabel: string;
  filterSummary: string;
  settings: AppSettingsRecord | null;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pemda = params.settings?.namaPemda || 'Pemerintah Daerah';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pemda.toUpperCase(), 14, 15);

  doc.setFontSize(11);
  doc.text(`LAPORAN REALISASI ANGGARAN TA ${params.tahunAnggaran}`, 14, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Dimensi: ${params.dimensionLabel} · Filter: ${params.filterSummary}`, 14, 26);
  doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 14, 30.5);
  doc.setTextColor(15, 23, 42);

  const totalPagu = params.items.reduce((s, r) => s + r.pagu, 0);
  const totalRealisasi = params.items.reduce((s, r) => s + r.realisasi, 0);
  const totalSisa = totalPagu - totalRealisasi;
  const totalPersen = totalPagu > 0 ? (totalRealisasi / totalPagu) * 100 : 0;

  autoTable(doc, {
    startY: 35,
    head: [
      [
        'No',
        'Kode',
        params.dimensionLabel,
        'Pagu Anggaran (Rp)',
        'Realisasi (Rp)',
        'Sisa Anggaran (Rp)',
        'Serapan',
        'Catatan',
      ],
    ],
    body: [
      ...params.items.map((it, idx) => [
        String(idx + 1),
        it.kode || '-',
        it.nama,
        formatRupiah(it.pagu, true),
        formatRupiah(it.realisasi, true),
        formatRupiah(it.sisa, true),
        `${it.persenSerapan.toFixed(2)}%`,
        it.catatan || '-',
      ]),
      [
        '',
        '',
        'TOTAL KESELURUHAN',
        formatRupiah(totalPagu, true),
        formatRupiah(totalRealisasi, true),
        formatRupiah(totalSisa, true),
        `${totalPersen.toFixed(2)}%`,
        '',
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 26 },
      3: { halign: 'right', cellWidth: 34 },
      4: { halign: 'right', cellWidth: 34 },
      5: { halign: 'right', cellWidth: 34 },
      6: { halign: 'right', cellWidth: 16 },
    },
    didParseCell(data) {
      if (data.row.index === params.items.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  if (params.settings?.kepalaBpkad && finalY < 175) {
    const signX = 215;
    const lokasi = params.settings.lokasiPenandatangan || 'Daerah';
    const tanggal = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    doc.setFontSize(9);
    doc.text(`${lokasi}, ${tanggal}`, signX, finalY + 12);
    doc.text('Mengetahui,', signX, finalY + 17);
    doc.setFont('helvetica', 'bold');
    doc.text(params.settings.kepalaBpkad, signX, finalY + 34);
    doc.setFont('helvetica', 'normal');
    if (params.settings.nipKepala) {
      doc.text(`NIP. ${params.settings.nipKepala}`, signX, finalY + 39);
    }
  }

  doc.save(params.filename);
}

