/**
 * تصدير جدول إلى CSV يفتح في Excel العربي مباشرة.
 *
 * الحيلة المهمة: بادئة BOM (`\uFEFF`). بدونها يقرأ Excel على ويندوز
 * الملف بترميز النظام فتظهر العربية حروفاً مكسّرة.
 */

const escapeCell = (value: unknown): string => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: unknown[][]): string =>
  `\uFEFF${rows.map((row) => row.map(escapeCell).join(",")).join("\r\n")}`;

/** يبني الملف وينزّله في المتصفح — أول صف هو العناوين */
export const downloadCsv = (filename: string, rows: unknown[][]): void => {
  const blob = new Blob([toCsv(rows)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/** تاريخ قصير للملفات: 2026-12-09 */
export const fileDateStamp = (date: Date = new Date()): string =>
  date.toISOString().slice(0, 10);
