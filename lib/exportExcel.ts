import * as XLSX from 'xlsx';

export interface ExportExcelOptions {
  data: Record<string, string | number | boolean | null | undefined>[];
  sheetName: string;
  fileName: string;
}

export interface MultiSheetTab {
  sheetName: string;
  title?: string;
  subtitle?: string;
  data: Record<string, string | number | boolean | null | undefined>[];
}

export interface ExportMultiSheetOptions {
  sheets: MultiSheetTab[];
  fileName: string;
}

function buildFormattedWorksheet(
  data: Record<string, string | number | boolean | null | undefined>[],
  title?: string,
  subtitle?: string
): XLSX.WorkSheet {
  if (!data || data.length === 0) {
    return XLSX.utils.aoa_to_sheet([
      [title || 'Data Kosong'],
      [subtitle || 'Tidak ada data untuk ditampilkan.'],
    ]);
  }

  const headers = Object.keys(data[0]);
  const aoa: (string | number | boolean | null | undefined)[][] = [];
  const merges: XLSX.Range[] = [];

  let rowOffset = 0;
  if (title) {
    aoa.push([title]);
    if (headers.length > 1) {
      merges.push({ s: { r: rowOffset, c: 0 }, e: { r: rowOffset, c: headers.length - 1 } });
    }
    rowOffset++;
  }
  if (subtitle) {
    aoa.push([subtitle]);
    if (headers.length > 1) {
      merges.push({ s: { r: rowOffset, c: 0 }, e: { r: rowOffset, c: headers.length - 1 } });
    }
    rowOffset++;
  }
  if (title || subtitle) {
    aoa.push([]); // Blank spacer row
    rowOffset++;
  }

  aoa.push(headers);
  for (const row of data) {
    aoa.push(headers.map((h) => row[h] ?? '-'));
  }

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  if (merges.length > 0) {
    worksheet['!merges'] = merges;
  }

  // Auto-fit column widths based on header & content lengths
  worksheet['!cols'] = headers.map((key) => {
    const maxLen = data.reduce((max, row) => {
      const val = row[key] === null || row[key] === undefined ? '' : String(row[key]);
      return Math.max(max, val.length);
    }, key.length);
    return { wch: Math.min(Math.max(maxLen + 3, 12), 45) };
  });

  return worksheet;
}

/**
 * Export an array of flat row objects into a formatted .xlsx Excel workbook
 * with auto-sized columns and dated filename.
 */
export function exportToExcel({ data, sheetName, fileName }: ExportExcelOptions) {
  if (!data || data.length === 0) return;

  const worksheet = buildFormattedWorksheet(data);
  const workbook = XLSX.utils.book_new();
  const safeSheetName = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFileName = fileName.endsWith('.xlsx')
    ? fileName
    : `${fileName}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, safeFileName);
}

/**
 * Export multiple datasets into separate tabs inside a single .xlsx workbook,
 * each with an executive title banner, timestamp subtitle, and auto-fit columns.
 */
export function exportMultiSheetExcel({ sheets, fileName }: ExportMultiSheetOptions) {
  if (!sheets || sheets.length === 0) return;

  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    let safeName = sheet.sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet';
    let counter = 2;
    while (usedNames.has(safeName)) {
      safeName = `${sheet.sheetName.slice(0, 27)}_${counter++}`;
    }
    usedNames.add(safeName);

    const ws = buildFormattedWorksheet(sheet.data, sheet.title, sheet.subtitle);
    XLSX.utils.book_append_sheet(workbook, ws, safeName);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFileName = fileName.endsWith('.xlsx')
    ? fileName
    : `${fileName}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, safeFileName);
}
