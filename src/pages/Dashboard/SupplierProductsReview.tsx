import React, { useEffect, useMemo, useState } from "react";
import {
  PackageSearch,
  CheckCircle2,
  XCircle,
  Store,
  TrendingUp,
  X,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  importSupplierProduct,
  rejectSupplierProduct,
  subscribeToAllSupplierProducts,
} from "../../services/suppliers";
import type { SupplierProduct } from "../../types";
import { PRODUCT_STATUS_META, formatSAR } from "../Supplier/supplierStatus";
import "../../components/SupplierLayout/SupplierPortal.css";

type Filter = "submitted" | "imported" | "rejected" | "all";

/** نسب ربح جاهزة تختصر الحساب اليدوي */
const QUICK_MARGINS = [20, 30, 40, 50, 75, 100];

const SupplierProductsReview: React.FC = () => {
  const { categories } = useStore();
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [filter, setFilter] = useState<Filter>("submitted");
  const [active, setActive] = useState<SupplierProduct | null>(null);
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [featured, setFeatured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const unsubscribe = subscribeToAllSupplierProducts(setProducts);
    return () => unsubscribe();
  }, []);

  const visible = useMemo(
    () => (filter === "all" ? products : products.filter((p) => p.status === filter)),
    [products, filter],
  );

  const counts = useMemo(
    () => ({
      submitted: products.filter((p) => p.status === "submitted").length,
      imported: products.filter((p) => p.status === "imported").length,
      rejected: products.filter((p) => p.status === "rejected").length,
      all: products.length,
    }),
    [products],
  );

  const openImport = (product: SupplierProduct) => {
    setActive(product);
    setPrice(String(Math.round(product.supplierPrice * 1.3)));
    setCategory(product.category || "");
    setFeatured(false);
    setError("");
  };

  const margin = useMemo(() => {
    if (!active) return 0;
    const store = Number(price);
    if (!isFinite(store) || active.supplierPrice <= 0) return 0;
    return Math.round(((store - active.supplierPrice) / active.supplierPrice) * 100);
  }, [price, active]);

  const profit = useMemo(() => {
    if (!active) return 0;
    const store = Number(price);
    return isFinite(store) ? store - active.supplierPrice : 0;
  }, [price, active]);

  const handleImport = async () => {
    if (!active) return;

    const storePrice = Number(price);
    if (!isFinite(storePrice) || storePrice <= 0) {
      setError("أدخل سعر بيع صحيحاً");
      return;
    }
    if (storePrice <= active.supplierPrice) {
      setError("سعر البيع أقل من سعر المورد أو يساويه — راجع السعر قبل النشر");
      return;
    }

    setBusy(true);
    setError("");

    try {
      await importSupplierProduct({
        supplierProductId: active.id,
        storePrice,
        category,
        featured,
      });
      setNotice(`نشرنا «${active.name}» في المتجر بسعر ${formatSAR(storePrice)}.`);
      setActive(null);
    } catch (err) {
      setError((err as { message?: string }).message || "تعذّر استيراد المنتج");
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (product: SupplierProduct) => {
    const reason = window.prompt("سبب الرفض (يظهر للمورد):");
    if (!reason) return;

    try {
      await rejectSupplierProduct(product.id, reason);
      setNotice("أبلغنا المورد بالرفض.");
    } catch {
      setError("تعذّر رفض المنتج");
    }
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "submitted", label: `بانتظار المراجعة (${counts.submitted})` },
    { key: "imported", label: `منشورة (${counts.imported})` },
    { key: "rejected", label: `مرفوضة (${counts.rejected})` },
    { key: "all", label: `الكل (${counts.all})` },
  ];

  return (
    <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
      <div className="sp-page-head">
        <div>
          <h1>منتجات الموردين</h1>
          <p>راجع المنتج، حدّد سعر بيعك، وانشره في المتجر بضغطة.</p>
        </div>
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && !active && <div className="sp-alert sp-alert-error">{error}</div>}

      <div className="sp-tabs">
        {filters.map((item) => (
          <button
            key={item.key}
            className={`sp-tab ${filter === item.key ? "is-active" : ""}`}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="sp-card">
        {visible.length === 0 ? (
          <div className="sp-empty">
            <PackageSearch size={44} />
            <p>لا توجد منتجات في هذا القسم.</p>
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>المورد</th>
                  <th>سعر المورد</th>
                  <th>سعر المتجر</th>
                  <th>المخزون</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((product) => {
                  const meta = PRODUCT_STATUS_META[product.status];
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="sp-table-product">
                          <img className="sp-thumb" src={product.images?.[0]} alt="" />
                          <div>
                            <strong>{product.name}</strong>
                            {product.sku && (
                              <div style={{ fontSize: 12, color: "#64748b" }} dir="ltr">
                                {product.sku}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>{product.supplierName || "—"}</td>
                      <td>{formatSAR(product.supplierPrice)}</td>
                      <td>
                        {product.storePrice ? formatSAR(product.storePrice) : "—"}
                      </td>
                      <td>{product.stock}</td>
                      <td>
                        <span className={`sp-badge ${meta.className}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {product.status !== "imported" && (
                            <>
                              <button
                                className="sp-btn sp-btn-primary sp-btn-sm"
                                onClick={() => openImport(product)}
                              >
                                <Store size={14} /> نشر في المتجر
                              </button>
                              <button
                                className="sp-btn sp-btn-danger sp-btn-sm"
                                onClick={() => handleReject(product)}
                              >
                                <XCircle size={14} />
                              </button>
                            </>
                          )}
                          {product.status === "imported" && (
                            <span className="sp-badge sp-badge-ok">
                              <CheckCircle2 size={13} /> منشور
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {active && (
        <div className="sp-modal" onClick={() => !busy && setActive(null)}>
          <div className="sp-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sp-modal-head">
              <h2>نشر المنتج في المتجر</h2>
              <button
                className="sp-menu-btn"
                style={{ display: "block" }}
                onClick={() => setActive(null)}
                aria-label="إغلاق"
              >
                <X size={20} />
              </button>
            </div>

            {error && <div className="sp-alert sp-alert-error">{error}</div>}

            <div className="sp-table-product" style={{ marginBottom: 18 }}>
              <img className="sp-thumb" src={active.images?.[0]} alt="" />
              <div>
                <strong>{active.name}</strong>
                <div style={{ fontSize: 13, color: "#64748b" }}>
                  {active.supplierName} — سعر المورد {formatSAR(active.supplierPrice)}
                </div>
              </div>
            </div>

            {active.description && (
              <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.9 }}>
                {active.description}
              </p>
            )}

            <div className="sp-field">
              <label>نسبة ربح سريعة</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {QUICK_MARGINS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="sp-tab"
                    onClick={() =>
                      setPrice(
                        String(Math.round(active.supplierPrice * (1 + value / 100))),
                      )
                    }
                  >
                    +{value}%
                  </button>
                ))}
              </div>
            </div>

            <div className="sp-grid-2">
              <div className="sp-field">
                <label>سعر البيع في المتجر (ر.س)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
                <span className="sp-field-hint">
                  <TrendingUp size={13} /> ربحك {formatSAR(profit)} للقطعة ({margin}%)
                </span>
              </div>
              <div className="sp-field">
                <label>التصنيف في المتجر</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">— بدون تصنيف —</option>
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
              />
              عرضه ضمن المنتجات المميزة في الصفحة الرئيسية
            </label>

            <div className="sp-modal-actions">
              <button
                className="sp-btn sp-btn-primary"
                onClick={handleImport}
                disabled={busy}
              >
                <Store size={17} /> {busy ? "جاري النشر..." : "نشر في المتجر"}
              </button>
              <button
                className="sp-btn sp-btn-ghost"
                onClick={() => setActive(null)}
                disabled={busy}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SupplierProductsReview;
