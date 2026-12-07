import * as XLSX from 'xlsx-js-style';

export interface ExportExcelOptions {
  data: Record<string, string | number | boolean | null | undefined>[];
  sheetName: string;
  fileName: string;
  title?: string;
  subtitle?: string;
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

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'D1D5DB' } },
  bottom: { style: 'thin', color: { rgb: 'D1D5DB' } },
  left: { style: 'thin', color: { rgb: 'D1D5DB' } },
  right: { style: 'thin', color: { rgb: 'D1D5DB' } },
};

const HEADER_BORDER = {
  top: { style: 'thin', color: { rgb: '1F2B1D' } },
  bottom: { style: 'medium', color: { rgb: '141D13' } },
  left: { style: 'thin', color: { rgb: '344732' } },
  right: { style: 'thin', color: { rgb: '344732' } },
};

const CENTER_HEADERS = new Set([
  'no',
  'kode zawiyah',
  'id jamaah',
  'id donatur',
  'id jamaah terhubung',
  'tipe',
  'jenis kelamin',
  'koperasi',
  'agnia care',
  'status',
]);

function isCenterColumn(header: string): boolean {
  return CENTER_HEADERS.has(header.trim().toLowerCase());
}

function buildStyledWorksheet(
  data: Record<string, string | number | boolean | null | undefined>[],
  title?: string,
  subtitle?: string
): XLSX.WorkSheet {
  if (!data || data.length === 0) {
    return XLSX.utils.aoa_to_sheet([
      [{ v: title || 'Data Kosong', t: 's', s: { font: { name: 'Calibri', sz: 12, bold: true } } }],
      [{ v: subtitle || 'Tidak ada data untuk ditampilkan.', t: 's', s: { font: { name: 'Calibri', sz: 10, italic: true } } }],
    ]);
  }

  const headers = Object.keys(data[0]);
  const aoa: XLSX.CellObject[][] = [];
  const merges: XLSX.Range[] = [];
  const rowsMeta: XLSX.RowInfo[] = [];

  let rowOffset = 0;

  if (title) {
    const titleRow: XLSX.CellObject[] = headers.map((_, idx) => ({
      v: idx === 0 ? title : '',
      t: 's',
      s: {
        fill: { fgColor: { rgb: 'E6F2EA' } },
        font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: '1F2B1D' } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: {
          top: { style: 'thin', color: { rgb: 'B7D7C2' } },
          left: idx === 0 ? { style: 'thin', color: { rgb: 'B7D7C2' } } : undefined,
          right: idx === headers.length - 1 ? { style: 'thin', color: { rgb: 'B7D7C2' } } : undefined,
        },
      },
    }));
    aoa.push(titleRow);
    rowsMeta.push({ hpt: 28 });
    if (headers.length > 1) {
      merges.push({ s: { r: rowOffset, c: 0 }, e: { r: rowOffset, c: headers.length - 1 } });
    }
    rowOffset++;
  }

  if (subtitle) {
    const subRow: XLSX.CellObject[] = headers.map((_, idx) => ({
      v: idx === 0 ? subtitle : '',
      t: 's',
      s: {
        fill: { fgColor: { rgb: 'F4F8F5' } },
        font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: '4A5D44' } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: {
          bottom: { style: 'thin', color: { rgb: 'B7D7C2' } },
          left: idx === 0 ? { style: 'thin', color: { rgb: 'B7D7C2' } } : undefined,
          right: idx === headers.length - 1 ? { style: 'thin', color: { rgb: 'B7D7C2' } } : undefined,
        },
      },
    }));
    aoa.push(subRow);
    rowsMeta.push({ hpt: 20 });
    if (headers.length > 1) {
      merges.push({ s: { r: rowOffset, c: 0 }, e: { r: rowOffset, c: headers.length - 1 } });
    }
    rowOffset++;
  }

  if (title || subtitle) {
    aoa.push([]);
    rowsMeta.push({ hpt: 10 });
    rowOffset++;
  }

  const headerRowIdx = rowOffset;

  // Table Header Row
  const headerCells: XLSX.CellObject[] = headers.map((h) => ({
    v: h,
    t: 's',
    s: {
      fill: { fgColor: { rgb: '1F2B1D' } },
      font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: 'FFFFFF' } },
      alignment: {
        horizontal: isCenterColumn(h) ? 'center' : 'left',
        vertical: 'center',
        wrapText: true,
      },
      border: HEADER_BORDER,
    },
  }));
  aoa.push(headerCells);
  rowsMeta.push({ hpt: 24 });

  // Data Rows
  data.forEach((row, rIdx) => {
    const isAlt = rIdx % 2 === 1;
    const rowBg = isAlt ? 'F5F8F5' : 'FFFFFF';

    const rowCells: XLSX.CellObject[] = headers.map((h) => {
      const rawVal = row[h];
      const isNum = typeof rawVal === 'number' && !Number.isNaN(rawVal);
      const isNoCol = h.trim().toLowerCase() === 'no';
      const center = isCenterColumn(h);

      let horizontal: 'left' | 'center' | 'right' = 'left';
      if (center) horizontal = 'center';
      else if (isNum) horizontal = 'right';

      const cell: XLSX.CellObject = {
        v: rawVal === null || rawVal === undefined || rawVal === '' ? '-' : rawVal,
        t: isNum ? 'n' : 's',
        s: {
          fill: { fgColor: { rgb: rowBg } },
          font: {
            name: 'Calibri',
            sz: 10,
            bold: isNoCol,
            color: { rgb: isNoCol ? '4B5563' : '1F2937' },
          },
          alignment: {
            horizontal,
            vertical: 'center',
            wrapText: true,
          },
          border: THIN_BORDER,
          ...(isNum ? { numFmt: isNoCol ? '0' : '#,##0' } : {}),
        },
      };

      return cell;
    });

    aoa.push(rowCells);
    rowsMeta.push({ hpt: 20 });
  });

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  if (merges.length > 0) {
    worksheet['!merges'] = merges;
  }
  worksheet['!rows'] = rowsMeta;

  // Auto-filter on table header
  const lastCol = XLSX.utils.encode_col(headers.length - 1);
  const lastRow = headerRowIdx + data.length + 1;
  worksheet['!autofilter'] = { ref: `A${headerRowIdx + 1}:${lastCol}${lastRow}` };

  // Auto-fit column widths
  worksheet['!cols'] = headers.map((key) => {
    if (key.trim().toLowerCase() === 'no') {
      return { wch: 6 };
    }
    const maxLen = data.reduce((max, row) => {
      const val = row[key] === null || row[key] === undefined ? '' : String(row[key]);
      return Math.max(max, val.length);
    }, key.length);
    return { wch: Math.min(Math.max(maxLen + 4, 13), 46) };
  });

  return worksheet;
}

/**
 * Export an array of flat row objects into a styled .xlsx Excel workbook
 * with auto-sized columns, borders, colors, and dated filename.
 */
export function exportToExcel({ data, sheetName, fileName, title, subtitle }: ExportExcelOptions) {
  if (!data || data.length === 0) return;

  const timestamp = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
  const worksheet = buildStyledWorksheet(
    data,
    title || `${sheetName.toUpperCase()} — PORTAL SAJADA`,
    subtitle || `Total: ${data.length.toLocaleString('id-ID')} data | Diekspor: ${timestamp}`
  );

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
 * Export multiple datasets into separate styled tabs inside a single .xlsx workbook.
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

    const ws = buildStyledWorksheet(sheet.data, sheet.title, sheet.subtitle);
    XLSX.utils.book_append_sheet(workbook, ws, safeName);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFileName = fileName.endsWith('.xlsx')
    ? fileName
    : `${fileName}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, safeFileName);
}
