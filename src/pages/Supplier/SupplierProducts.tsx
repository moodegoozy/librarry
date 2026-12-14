import React, { useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Plus,
  Package,
  Pencil,
  Trash2,
  Send,
  X,
  ImagePlus,
  Lock,
  FileSpreadsheet,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  addSupplierProduct,
  deleteSupplierProduct,
  submitSupplierProduct,
  subscribeToSupplierProducts,
  updateSupplierProduct,
} from "../../services/suppliers";
import { uploadImages } from "../../services/storage";
import type { Supplier, SupplierProduct } from "../../types";
import { PRODUCT_STATUS_META, formatSAR } from "./supplierStatus";
import { UNLIMITED_STOCK, formatStock } from "../../utils/stock";
import SupplierBulkImport from "./SupplierBulkImport";

type Filter = "all" | "draft" | "submitted" | "imported" | "rejected";

const emptyForm = {
  name: "",
  nameEn: "",
  description: "",
  supplierPrice: "",
  stock: "",
  sku: "",
  category: "",
  images: [] as string[],
};

const SupplierProducts: React.FC = () => {
  const { supplier } = useOutletContext<{ supplier: Supplier }>();
  const { user, categories } = useStore();
  const fileInput = useRef<HTMLInputElement>(null);

  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<SupplierProduct | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToSupplierProducts(user.id, setProducts);
    return () => unsubscribe();
  }, [user]);

  const visible = useMemo(
    () => (filter === "all" ? products : products.filter((p) => p.status === filter)),
    [products, filter],
  );

  const counts = useMemo(
    () => ({
      all: products.length,
      draft: products.filter((p) => p.status === "draft").length,
      submitted: products.filter((p) => p.status === "submitted").length,
      imported: products.filter((p) => p.status === "imported").length,
      rejected: products.filter((p) => p.status === "rejected").length,
    }),
    [products],
  );

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setError("");
    setModalOpen(true);
  };

  const openEdit = (product: SupplierProduct) => {
    setEditing(product);
    setForm({
      name: product.name,
      nameEn: product.nameEn || "",
      description: product.description || "",
      supplierPrice: String(product.supplierPrice ?? ""),
      stock: String(product.stock ?? ""),
      sku: product.sku || "",
      category: product.category || "",
      images: product.images || [],
    });
    setError("");
    setModalOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploading(true);
    setError("");

    try {
      const urls = await uploadImages(files, `supplierProducts/${user?.id}`);
      setForm((prev) => ({ ...prev, images: [...prev.images, ...urls] }));
    } catch {
      setError("تعذّر رفع الصور. تأكد من الاتصال وحاول مرة أخرى.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  /** المنتج المستورد مقفل: المخزون فقط هو ما تسمح به القواعد بعد العرض */
  const isLocked = editing?.status === "imported";

  const handleSave = async (submit: boolean) => {
    if (!user) return;

    const price = Number(form.supplierPrice);
    const stock = Number(form.stock);

    if (!isLocked) {
      if (!form.name.trim()) return setError("اسم المنتج مطلوب");
      if (!isFinite(price) || price <= 0) return setError("أدخل سعراً صحيحاً أكبر من صفر");
      if (!isFinite(stock) || stock < 0) return setError("أدخل كمية مخزون صحيحة");
      if (form.images.length === 0) return setError("أضف صورة واحدة على الأقل");
    }

    setSaving(true);
    setError("");

    try {
      if (isLocked && editing) {
        await updateSupplierProduct(editing.id, { stock });
        setNotice("حدّثنا المخزون. تعديل بقية البيانات يتم عبر إدارة المتجر.");
      } else if (editing) {
        await updateSupplierProduct(editing.id, {
          name: form.name.trim(),
          nameEn: form.nameEn.trim(),
          description: form.description.trim(),
          supplierPrice: price,
          stock,
          sku: form.sku.trim(),
          category: form.category,
          images: form.images,
          status: submit ? "submitted" : "draft",
          ...(submit ? { rejectionReason: "" } : {}),
        });
        setNotice(submit ? "أرسلنا المنتج للمراجعة." : "حفظنا التعديلات.");
      } else {
        await addSupplierProduct(user.id, supplier.companyName, {
          name: form.name.trim(),
          nameEn: form.nameEn.trim(),
          description: form.description.trim(),
          supplierPrice: price,
          stock,
          sku: form.sku.trim(),
          category: form.category,
          images: form.images,
          status: submit ? "submitted" : "draft",
        });
        setNotice(submit ? "أرسلنا المنتج للمراجعة." : "حفظنا المنتج كمسودة.");
      }

      setModalOpen(false);
    } catch (err) {
      setError(
        (err as { message?: string }).message || "تعذّر الحفظ. حاول مرة أخرى.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForReview = async (product: SupplierProduct) => {
    try {
      await submitSupplierProduct(product.id);
      setNotice("أرسلنا المنتج للمراجعة.");
    } catch {
      setError("تعذّر إرسال المنتج للمراجعة.");
    }
  };

  const handleDelete = async (product: SupplierProduct) => {
    if (!window.confirm(`حذف «${product.name}» نهائياً؟`)) return;
    try {
      await deleteSupplierProduct(product.id);
      setNotice("حذفنا المنتج.");
    } catch {
      setError("تعذّر حذف المنتج. المنتج المعروض في المتجر لا يُحذف من هنا.");
    }
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: `الكل (${counts.all})` },
    { key: "draft", label: `مسودات (${counts.draft})` },
    { key: "submitted", label: `تحت المراجعة (${counts.submitted})` },
    { key: "imported", label: `معروضة (${counts.imported})` },
    { key: "rejected", label: `مرفوضة (${counts.rejected})` },
  ];

  return (
    <>
      <div className="sp-page-head">
        <div>
          <h1>منتجاتي</h1>
          <p>
            أضف منتجك بسعرك أنت، وبعد مراجعة الإدارة يُعرض في المتجر بسعر البيع.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="sp-btn sp-btn-dark" onClick={() => setBulkOpen(true)}>
            <FileSpreadsheet size={18} /> رفع من Excel
          </button>
          <button className="sp-btn sp-btn-primary" onClick={openNew}>
            <Plus size={18} /> منتج جديد
          </button>
        </div>
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && !modalOpen && <div className="sp-alert sp-alert-error">{error}</div>}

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
            <Package size={44} />
            <p>لا توجد منتجات هنا بعد.</p>
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>سعرك</th>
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
                          <img
                            className="sp-thumb"
                            src={product.images?.[0]}
                            alt=""
                            loading="lazy"
                          />
                          <div>
                            <strong>{product.name}</strong>
                            {product.status === "rejected" &&
                              product.rejectionReason && (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: "#b91c1c",
                                    marginTop: 4,
                                  }}
                                >
                                  سبب الرفض: {product.rejectionReason}
                                </div>
                              )}
                          </div>
                        </div>
                      </td>
                      <td>{formatSAR(product.supplierPrice)}</td>
                      <td>
                        {product.storePrice ? formatSAR(product.storePrice) : "—"}
                      </td>
                      <td>{formatStock(product.stock)}</td>
                      <td>
                        <span className={`sp-badge ${meta.className}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            className="sp-btn sp-btn-ghost sp-btn-sm"
                            onClick={() => openEdit(product)}
                          >
                            <Pencil size={14} />
                            {product.status === "imported" ? "المخزون" : "تعديل"}
                          </button>
                          {(product.status === "draft" ||
                            product.status === "rejected") && (
                            <button
                              className="sp-btn sp-btn-dark sp-btn-sm"
                              onClick={() => handleSubmitForReview(product)}
                            >
                              <Send size={14} /> للمراجعة
                            </button>
                          )}
                          {product.status !== "imported" && (
                            <button
                              className="sp-btn sp-btn-danger sp-btn-sm"
                              onClick={() => handleDelete(product)}
                            >
                              <Trash2 size={14} />
                            </button>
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

      {bulkOpen && user && (
        <SupplierBulkImport
          supplierId={user.id}
          supplierName={supplier.companyName}
          onClose={() => setBulkOpen(false)}
          onDone={(message) => setNotice(message)}
        />
      )}

      {modalOpen && (
        <div className="sp-modal" onClick={() => !saving && setModalOpen(false)}>
          <div className="sp-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sp-modal-head">
              <h2>
                {editing
                  ? isLocked
                    ? "تحديث مخزون المنتج"
                    : "تعديل المنتج"
                  : "منتج جديد"}
              </h2>
              <button
                className="sp-menu-btn"
                style={{ display: "block" }}
                onClick={() => setModalOpen(false)}
                aria-label="إغلاق"
              >
                <X size={20} />
              </button>
            </div>

            {error && <div className="sp-alert sp-alert-error">{error}</div>}

            {isLocked && (
              <div className="sp-alert sp-alert-warn">
                <Lock size={15} /> هذا المنتج معروض في المتجر، فتعديل بياناته
                وسعره يتم عبر الإدارة. تقدر تحدّث المخزون فقط.
              </div>
            )}

            {!isLocked && (
              <>
                <div className="sp-field">
                  <label>اسم المنتج (عربي)</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>

                <div className="sp-grid-2">
                  <div className="sp-field">
                    <label>الاسم بالإنجليزي (اختياري)</label>
                    <input
                      value={form.nameEn}
                      onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                      dir="ltr"
                    />
                  </div>
                  <div className="sp-field">
                    <label>رمز المنتج SKU (اختياري)</label>
                    <input
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      dir="ltr"
                    />
                  </div>
                </div>

                <div className="sp-field">
                  <label>الوصف</label>
                  <textarea
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                    placeholder="المواصفات، المقاسات، الضمان..."
                  />
                </div>

                <div className="sp-field">
                  <label>التصنيف</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    <option value="">— اختر التصنيف —</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sp-field">
                  <label>صور المنتج</label>
                  <div className="sp-images">
                    {form.images.map((url) => (
                      <div className="sp-image-box" key={url}>
                        <img src={url} alt="" />
                        <button
                          type="button"
                          className="sp-image-remove"
                          onClick={() =>
                            setForm({
                              ...form,
                              images: form.images.filter((i) => i !== url),
                            })
                          }
                          aria-label="حذف الصورة"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="sp-upload"
                      onClick={() => fileInput.current?.click()}
                      disabled={uploading}
                    >
                      <ImagePlus size={22} />
                    </button>
                  </div>
                  <span className="sp-field-hint">
                    {uploading ? "جاري رفع الصور..." : "أول صورة هي الصورة الرئيسية"}
                  </span>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={handleUpload}
                  />
                </div>
              </>
            )}

            <div className="sp-grid-2">
              {!isLocked && (
                <div className="sp-field">
                  <label>سعرك (ر.س)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.supplierPrice}
                    onChange={(e) =>
                      setForm({ ...form, supplierPrice: e.target.value })
                    }
                    required
                  />
                  <span className="sp-field-hint">
                    هذا ما يستحقه لك المتجر عن كل قطعة
                  </span>
                </div>
              )}
              <div className="sp-field">
                <label>الكمية المتوفرة</label>
                <input
                  type="number"
                  min="0"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  required
                />
                <span className="sp-field-hint">
                  {UNLIMITED_STOCK} أو أكثر = كمية غير محدودة
                </span>
              </div>
            </div>

            <div className="sp-modal-actions">
              {!isLocked && (
                <button
                  className="sp-btn sp-btn-primary"
                  onClick={() => handleSave(true)}
                  disabled={saving || uploading}
                >
                  <Send size={17} /> حفظ وإرسال للمراجعة
                </button>
              )}
              <button
                className="sp-btn sp-btn-dark"
                onClick={() => handleSave(false)}
                disabled={saving || uploading}
              >
                {isLocked ? "تحديث المخزون" : "حفظ كمسودة"}
              </button>
              <button
                className="sp-btn sp-btn-ghost"
                onClick={() => setModalOpen(false)}
                disabled={saving}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SupplierProducts;
