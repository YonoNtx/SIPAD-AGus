import * as XLSX from 'xlsx';
import { EXCEL_22_COLUMNS, type BudgetRowInput } from '../types/budget.ts';

export interface ParsedRowIssue {
  excelRowNumber: number;
  columnName: string;
  message: string;
}

export interface SheetParseResult {
  sheetName: string;
  headerRowIndex: number; // 0-based index
  detectedHeaders: string[];
  headerValid: boolean;
  missingHeaders: string[];
  columnMappingNote: string;
  totalRowsRead: number;
  validRows: BudgetRowInput[];
  invalidRowIndices: number[]; // Excel 1-based row numbers
  issues: ParsedRowIssue[];
  totalAmountValid: number;
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[()]/g, '')
    .trim();
}

const EXPECTED_NORMALIZED = EXCEL_22_COLUMNS.map((c) => normalizeHeader(c.label));

/**
 * Mengubah nilai sel Excel menjadi string teks tanpa menghilangkan nol di depan.
 */
function cellToText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  return String(cell).trim();
}

/**
 * Mengurai nilai angka Rupiah dari sel Excel secara aman (mendukung format Indonesia atau standar).
 */
export function parseCurrencyCell(raw: unknown): { ok: boolean; value: string; numeric: number } {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { ok: false, value: '0.00', numeric: 0 };
    return { ok: true, value: raw.toFixed(2), numeric: raw };
  }

  let str = String(raw ?? '').trim();
  if (!str) return { ok: false, value: '0.00', numeric: 0 };

  str = str.replace(/rp/gi, '').replace(/\s+/g, '');

  // Tangani format angka dengan titik ribuan dan koma desimal (misal: 1.250.000,50)
  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    // Jika setelah koma terdapat tepat 3 digit dan ada angka lain, bisa jadi pemisah ribuan, selain itu desimal
    const parts = str.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      str = str.replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (hasDot && !hasComma) {
    // Jika ada lebih dari satu titik, pastikan dianggap pemisah ribuan
    const dotCount = (str.match(/\./g) || []).length;
    if (dotCount > 1) {
      str = str.replace(/\./g, '');
    }
  }

  const parsed = Number(str);
  if (!Number.isFinite(parsed)) {
    return { ok: false, value: '0.00', numeric: 0 };
  }
  return { ok: true, value: parsed.toFixed(2), numeric: parsed };
}

export function readWorkbookInfo(buffer: ArrayBuffer): {
  workbook: XLSX.WorkBook;
  sheetNames: string[];
} {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    raw: false, // Pertahankan teks terformat agar angka nol di depan tidak hilang
    cellText: true,
    cellDates: false,
  });
  return {
    workbook,
    sheetNames: workbook.SheetNames,
  };
}

export function detectHeaderRowIndex(rows: unknown[][]): number {
  const scanLimit = Math.min(rows.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i] ?? [];
    const normalizedRow = row.map(normalizeHeader);
    let score = 0;
    for (const expected of EXPECTED_NORMALIZED) {
      if (normalizedRow.includes(expected)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function parseSheetRows(
  workbook: XLSX.WorkBook,
  sheetName: string,
  manualHeaderRowIndex?: number,
): SheetParseResult {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) {
    return {
      sheetName,
      headerRowIndex: 0,
      detectedHeaders: [],
      headerValid: false,
      missingHeaders: EXCEL_22_COLUMNS.map((c) => c.label),
      columnMappingNote: 'Sheet tidak ditemukan di dalam berkas Excel.',
      totalRowsRead: 0,
      validRows: [],
      invalidRowIndices: [],
      issues: [],
      totalAmountValid: 0,
    };
  }

  // Ambil matriks sel mentah dengan defval: '' dan raw: false agar teks seperti "01" tetap "01"
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  });

  if (matrix.length === 0) {
    return {
      sheetName,
      headerRowIndex: 0,
      detectedHeaders: [],
      headerValid: false,
      missingHeaders: EXCEL_22_COLUMNS.map((c) => c.label),
      columnMappingNote: 'Sheet kosong dan tidak memiliki baris data.',
      totalRowsRead: 0,
      validRows: [],
      invalidRowIndices: [],
      issues: [],
      totalAmountValid: 0,
    };
  }

  const headerRowIndex =
    manualHeaderRowIndex !== undefined && manualHeaderRowIndex >= 0 && manualHeaderRowIndex < matrix.length
      ? manualHeaderRowIndex
      : detectHeaderRowIndex(matrix);

  const rawHeaderRow = matrix[headerRowIndex] ?? [];
  const detectedHeaders = rawHeaderRow.map((cell) => String(cell ?? '').trim());
  const normalizedDetected = rawHeaderRow.map(normalizeHeader);

  // Cocokkan posisi ke-22 kolom berdasarkan nama header (mendukung urutan persis atau pencarian kolom)
  const columnIndices: number[] = [];
  const missingHeaders: string[] = [];
  let exactOrderMatch = true;

  for (let i = 0; i < EXCEL_22_COLUMNS.length; i++) {
    const spec = EXCEL_22_COLUMNS[i];
    const normLabel = EXPECTED_NORMALIZED[i];
    if (normalizedDetected[i] === normLabel) {
      columnIndices.push(i);
    } else {
      exactOrderMatch = false;
      const foundIdx = normalizedDetected.findIndex((h) => h === normLabel);
      if (foundIdx >= 0) {
        columnIndices.push(foundIdx);
      } else {
        columnIndices.push(-1);
        missingHeaders.push(spec.label);
      }
    }
  }

  const headerValid = missingHeaders.length === 0;
  let columnMappingNote = 'Seluruh 22 kolom terdeteksi sesuai urutan standar.';
  if (headerValid && !exactOrderMatch) {
    columnMappingNote = 'Seluruh 22 kolom ditemukan dengan penyesuaian pemetaan urutan kolom.';
  } else if (!headerValid) {
    columnMappingNote = `${missingHeaders.length} kolom wajib tidak ditemukan pada baris header ke-${headerRowIndex + 1}.`;
  }

  const dataRows = matrix.slice(headerRowIndex + 1);
  const validRows: BudgetRowInput[] = [];
  const invalidRowSet = new Set<number>();
  const issues: ParsedRowIssue[] = [];
  let totalRowsRead = 0;
  let totalAmountValid = 0;

  if (!headerValid) {
    return {
      sheetName,
      headerRowIndex,
      detectedHeaders,
      headerValid,
      missingHeaders,
      columnMappingNote,
      totalRowsRead: dataRows.length,
      validRows: [],
      invalidRowIndices: [],
      issues: missingHeaders.map((col) => ({
        excelRowNumber: headerRowIndex + 1,
        columnName: col,
        message: `Header kolom "${col}" tidak ditemukan pada baris header.`,
      })),
      totalAmountValid: 0,
    };
  }

  for (let r = 0; r < dataRows.length; r++) {
    const row = dataRows[r] ?? [];
    // Lewati baris yang seluruh selnya kosong
    const hasAnyValue = columnIndices.some((colIdx) => cellToText(row[colIdx]).length > 0);
    if (!hasAnyValue) continue;

    // Abaikan baris total/footer Excel bila "No" & seluruh kode kosong tetapi tertulis "Jumlah"/"Total"
    const kodeOpdVal = cellToText(row[columnIndices[1]]);
    const kodeAkunVal = cellToText(row[columnIndices[17]]);
    const firstCellLower = cellToText(row[columnIndices[0]]).toLowerCase();
    if (
      !kodeOpdVal &&
      !kodeAkunVal &&
      (firstCellLower.includes('total') || firstCellLower.includes('jumlah'))
    ) {
      continue;
    }

    totalRowsRead += 1;
    const excelRowNumber = headerRowIndex + r + 2;
    let rowHasError = false;

    const record: Partial<BudgetRowInput> = {};

    for (let c = 0; c < EXCEL_22_COLUMNS.length; c++) {
      const spec = EXCEL_22_COLUMNS[c];
      const rawVal = row[columnIndices[c]];

      if (spec.key === 'noUrut') {
        const textVal = cellToText(rawVal);
        if (textVal.length === 0) {
          record.noUrut = null;
        } else {
          const parsedNo = Number(textVal.replace(/[.,]/g, ''));
          if (!Number.isFinite(parsedNo)) {
            rowHasError = true;
            issues.push({
              excelRowNumber,
              columnName: spec.label,
              message: `Nilai No "${textVal}" bukan bilangan bulat yang valid.`,
            });
            record.noUrut = null;
          } else {
            record.noUrut = Math.trunc(parsedNo);
          }
        }
      } else if (spec.key === 'jumlah') {
        const parsedCurr = parseCurrencyCell(rawVal);
        if (!parsedCurr.ok) {
          rowHasError = true;
          issues.push({
            excelRowNumber,
            columnName: spec.label,
            message: `Kolom "Jumlah (Rp)" bernilai "${cellToText(rawVal)}" bukan angka/desimal valid.`,
          });
          record.jumlah = '0.00';
        } else {
          record.jumlah = parsedCurr.value;
        }
      } else {
        const textVal = cellToText(rawVal);
        if (spec.required && textVal.length === 0) {
          rowHasError = true;
          issues.push({
            excelRowNumber,
            columnName: spec.label,
            message: `Kolom "${spec.label}" kosong dan wajib diisi.`,
          });
        }
        (record as Record<string, string | number | null>)[spec.key] = textVal;
      }
    }

    if (rowHasError) {
      invalidRowSet.add(excelRowNumber);
    } else {
      const validRecord = record as BudgetRowInput;
      validRows.push(validRecord);
      totalAmountValid += Number(validRecord.jumlah);
    }
  }

  return {
    sheetName,
    headerRowIndex,
    detectedHeaders,
    headerValid,
    missingHeaders,
    columnMappingNote,
    totalRowsRead,
    validRows,
    invalidRowIndices: Array.from(invalidRowSet),
    issues,
    totalAmountValid,
  };
}
