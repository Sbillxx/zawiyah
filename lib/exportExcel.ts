import * as XLSX from 'xlsx';

export interface ExportExcelOptions {
  data: Record<string, string | number | boolean | null | undefined>[];
  sheetName: string;
  fileName: string;
}

/**
 * Export an array of flat row objects into a formatted .xlsx Excel workbook
 * with auto-sized columns and dated filename.
 */
export function exportToExcel({ data, sheetName, fileName }: ExportExcelOptions) {
  if (!data || data.length === 0) return;

  const worksheet = XLSX.utils.json_to_sheet(data);

  // Auto-fit column widths based on header & content lengths
  const headers = Object.keys(data[0]);
  worksheet['!cols'] = headers.map((key) => {
    const maxLen = data.reduce((max, row) => {
      const val = row[key] === null || row[key] === undefined ? '' : String(row[key]);
      return Math.max(max, val.length);
    }, key.length);
    return { wch: Math.min(Math.max(maxLen + 3, 12), 45) };
  });

  const workbook = XLSX.utils.book_new();
  // Excel sheet names max 31 chars
  const safeSheetName = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFileName = fileName.endsWith('.xlsx')
    ? fileName
    : `${fileName}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, safeFileName);
}
