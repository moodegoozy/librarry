import React, { useRef, useState } from "react";
import {
  X,
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Send,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { addSupplierProductsBulk } from "../../services/suppliers";
import {
  MAX_IMPORT_ROWS,
  TEMPLATE_HEADERS,
  buildTemplateCsv,
  normalizeSheetData,
  parseCsv,
  parseSupplierRows,
} from "../../utils/supplierImport";
import type { ParsedRow } from "../../utils/supplierImport";
import { formatStock, isUnlimitedStock } from "../../utils/stock";
import { formatSAR } from "./supplierStatus";

interface Props {
  supplierId: string;
  supplierName: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

const SupplierBulkImport: React.FC<Props> = ({
  supplierId,
  supplierName,
  onClose,
  onDone,
}) => {
  const { categories } = useStore();
  const fileInput = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [missingColumns, setMissingColumns] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [submitForReview, setSubmitForReview] = useState(true);
  const [error, setError] = useState("");

  const valid = rows.filter((row) => row.product);
  const invalid = rows.filter((row) => !row.product);
  // الكمية غير المحدودة (٩٩٩) ليست قطعاً في المخزن: ضربها في السعر أظهر
  // عشرات الملايين لملف زد حقيقي، فتُستبعد من المجموع ويُقال ذلك تحته
  const unlimitedRows = valid.filter((row) =>
    isUnlimitedStock(row.product?.stock || 0),
  ).length;
  const totalValue = valid.reduce((sum, row) => {
    const stock = row.product?.stock || 0;
    if (isUnlimitedStock(stock)) return sum;
    return sum + (row.product?.supplierPrice || 0) * stock;
  }, 0);
  const withoutImages = valid.filter(
    (row) => (row.product?.images.length || 0) === 0,
  ).length;

  const downloadTemplate = () => {
    const blob = new Blob([buildTemplateCsv()], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "نموذج-منتجات-المورد.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setReading(true);
    setError("");
    setRows([]);
    setMissingColumns([]);
    setFileName(file.name);

    try {
      let table: unknown[][];

      if (/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
        // تُحمَّل عند الحاجة فقط حتى لا تثقل بقية الصفحات
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        table = normalizeSheetData(await readXlsxFile(file));
      } else {
        const text = await file.text();
        table = parseCsv(text);
      }

      const result = parseSupplierRows(table, categories);
      setRows(result.rows);
      setMissingColumns(result.missingColumns);

      if (result.missingColumns.length === 0 && result.rows.length === 0) {
        setError("الملف لا يحتوي على أي منتجات.");
      }
    } catch {
      setError(
        "تعذّرت قراءة الملف. تأكد أنه Excel (.xlsx) أو CSV، وأنه غير محمي بكلمة مرور.",
      );
    } finally {
      setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const handleImport = async () => {
    if (valid.length === 0) return;

    setSaving(true);
    setError("");
    setProgress(0);

    try {
      // المنتج بلا صورة يبقى مسودة: لا يصلح للعرض في المتجر قبل إضافة صورته
      const readyForReview = submitForReview
        ? valid.filter((row) => (row.product?.images.length || 0) > 0)
        : [];
      const drafts = valid.filter((row) => !readyForReview.includes(row));

      let saved = 0;
      const total = valid.length;

      if (readyForReview.length > 0) {
        await addSupplierProductsBulk(
          supplierId,
          supplierName,
          readyForReview.map((row) => row.product!),
          {
            status: "submitted",
            onProgress: (count) => setProgress(Math.round(((saved + count) / total) * 100)),
          },
        );
        saved += readyForReview.length;
      }

      if (drafts.length > 0) {
        await addSupplierProductsBulk(
          supplierId,
          supplierName,
          drafts.map((row) => row.product!),
          {
            status: "draft",
            onProgress: (count) => setProgress(Math.round(((saved + count) / total) * 100)),
          },
        );
        saved += drafts.length;
      }

      const parts = [`أضفنا ${saved} منتج`];
      if (readyForReview.length > 0)
        parts.push(`${readyForReview.length} أُرسل للمراجعة`);
      if (drafts.length > 0)
        parts.push(`${drafts.length} حُفظ كمسودة (يحتاج صوراً)`);

      onDone(`${parts.join(" — ")}.`);
      onClose();
    } catch (err) {
      setError(
        (err as { message?: string }).message ||
          "تعذّر حفظ المنتجات. تحقق من الاتصال وحاول مرة أخرى.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sp-modal" onClick={() => !saving && onClose()}>
      <div
        className="sp-modal-card"
        style={{ maxWidth: 820 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sp-modal-head">
          <h2>
            <FileSpreadsheet size={20} /> رفع منتجات من ملف Excel
          </h2>
          <button
            className="sp-menu-btn"
            style={{ display: "block" }}
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        </div>

        {error && <div className="sp-alert sp-alert-error">{error}</div>}

        <div className="sp-alert sp-alert-warn">
          <strong>الخطوات:</strong> نزّل النموذج، عبّه في Excel، ثم ارفعه. الأعمدة
          المطلوبة: <strong>اسم المنتج</strong> و<strong>سعرك</strong>، والبقية
          اختيارية. الصور تُكتب كروابط مفصولة بفاصلة، أو ترفعها لاحقاً من صفحة
          المنتجات. الحد الأقصى {MAX_IMPORT_ROWS} منتج في الملف.
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
          <button className="sp-btn sp-btn-dark" onClick={downloadTemplate}>
            <Download size={17} /> تنزيل النموذج
          </button>
          <button
            className="sp-btn sp-btn-primary"
            onClick={() => fileInput.current?.click()}
            disabled={reading || saving}
          >
            <Upload size={17} />
            {reading ? "جاري القراءة..." : "اختيار ملف"}
          </button>
          {fileName && (
            <span className="sp-badge sp-badge-info" style={{ alignSelf: "center" }}>
              {fileName}
            </span>
          )}
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv,text/csv"
            hidden
            onChange={handleFile}
          />
        </div>

        {missingColumns.length > 0 && (
          <div className="sp-alert sp-alert-error">
            الملف ينقصه عمود: <strong>{missingColumns.join("، ")}</strong>. استخدم
            النموذج أو سمِّ الأعمدة بنفس الأسماء: {TEMPLATE_HEADERS.join("، ")}.
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="sp-stats" style={{ marginBottom: 16 }}>
              <div className="sp-card sp-stat">
                <span className="sp-stat-icon green">
                  <CheckCircle2 size={22} />
                </span>
                <div>
                  <div className="sp-stat-value">{valid.length}</div>
                  <div className="sp-stat-label">منتج جاهز للإضافة</div>
                </div>
              </div>
              <div className="sp-card sp-stat">
                <span className="sp-stat-icon orange">
                  <AlertTriangle size={22} />
                </span>
                <div>
                  <div className="sp-stat-value">{invalid.length}</div>
                  <div className="sp-stat-label">صف فيه خطأ (سيُتجاهل)</div>
                </div>
              </div>
              <div className="sp-card sp-stat">
                <span className="sp-stat-icon blue">
                  <FileSpreadsheet size={22} />
                </span>
                <div>
                  <div className="sp-stat-value">{formatSAR(totalValue)}</div>
                  <div className="sp-stat-label">قيمة المخزون بسعرك</div>
                  {unlimitedRows > 0 && (
                    <div className="sp-stat-label" style={{ fontSize: 12 }}>
                      لا تشمل {unlimitedRows} منتج كميته غير محدودة
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="sp-table-wrap" style={{ maxHeight: 320, overflowY: "auto" }}>
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>الصف</th>
                    <th>المنتج</th>
                    <th>سعرك</th>
                    <th>الكمية</th>
                    <th>الصور</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td>{row.rowNumber}</td>
                      <td>{row.product?.name || "—"}</td>
                      <td>
                        {row.product ? formatSAR(row.product.supplierPrice) : "—"}
                      </td>
                      <td>
                        {row.product ? formatStock(row.product.stock) : "—"}
                      </td>
                      <td>{row.product?.images.length ?? 0}</td>
                      <td>
                        {row.errors.length > 0 ? (
                          <span className="sp-badge sp-badge-danger">
                            {row.errors.join("، ")}
                          </span>
                        ) : row.warnings.length > 0 ? (
                          <span className="sp-badge sp-badge-wait">
                            {row.warnings.join("، ")}
                          </span>
                        ) : (
                          <span className="sp-badge sp-badge-ok">جاهز</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {withoutImages > 0 && (
              <div className="sp-alert sp-alert-warn" style={{ marginTop: 16 }}>
                {withoutImages} منتج بلا صور — سيُحفظ كمسودة، وتقدر ترفع صوره من
                صفحة المنتجات ثم ترسله للمراجعة.
              </div>
            )}

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
                marginTop: 14,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={submitForReview}
                onChange={(e) => setSubmitForReview(e.target.checked)}
              />
              إرسال المنتجات المكتملة للمراجعة مباشرة
            </label>
          </>
        )}

        <div className="sp-modal-actions">
          <button
            className="sp-btn sp-btn-primary"
            onClick={handleImport}
            disabled={saving || reading || valid.length === 0}
          >
            <Send size={17} />
            {saving
              ? `جاري الحفظ... ${progress}%`
              : `إضافة ${valid.length} منتج`}
          </button>
          <button className="sp-btn sp-btn-ghost" onClick={onClose} disabled={saving}>
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
};

export default SupplierBulkImport;
