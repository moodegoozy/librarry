import React, { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Save, Truck, ShieldCheck } from "lucide-react";
import { useStore } from "../../store/useStore";
import { updateSupplierProfile } from "../../services/suppliers";
import type { Supplier } from "../../types";

const SupplierProfile: React.FC = () => {
  const { supplier } = useOutletContext<{ supplier: Supplier }>();
  const { user } = useStore();

  const [form, setForm] = useState({
    companyName: supplier.companyName || "",
    ownerName: supplier.ownerName || "",
    phone: supplier.phone || "",
    city: supplier.city || "",
    commercialRegistration: supplier.commercialRegistration || "",
    iban: supplier.iban || "",
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSaving(true);
    setNotice("");
    setError("");

    try {
      await updateSupplierProfile(user.id, form);
      setNotice("حفظنا بياناتك.");
    } catch {
      setError("تعذّر الحفظ. حاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="sp-page-head">
        <div>
          <h1>بيانات الحساب</h1>
          <p>بيانات التواصل والتحويل البنكي لمستحقاتك.</p>
        </div>
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && <div className="sp-alert sp-alert-error">{error}</div>}

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)" }}>
        <form className="sp-card" onSubmit={handleSave}>
          <div className="sp-field">
            <label>الاسم التجاري</label>
            <input
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              required
            />
          </div>

          <div className="sp-grid-2">
            <div className="sp-field">
              <label>اسم المسؤول</label>
              <input
                value={form.ownerName}
                onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                required
              />
            </div>
            <div className="sp-field">
              <label>رقم الجوال</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                inputMode="tel"
                required
              />
            </div>
            <div className="sp-field">
              <label>المدينة</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div className="sp-field">
              <label>السجل التجاري</label>
              <input
                value={form.commercialRegistration}
                onChange={(e) =>
                  setForm({ ...form, commercialRegistration: e.target.value })
                }
              />
            </div>
          </div>

          <div className="sp-field">
            <label>رقم الآيبان (لتحويل مستحقاتك)</label>
            <input
              value={form.iban}
              onChange={(e) => setForm({ ...form, iban: e.target.value })}
              dir="ltr"
              placeholder="SA0000000000000000000000"
            />
          </div>

          <button className="sp-btn sp-btn-primary" disabled={saving}>
            <Save size={17} /> {saving ? "جاري الحفظ..." : "حفظ البيانات"}
          </button>
        </form>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div className="sp-card">
            <span className="sp-stat-icon green" style={{ marginBottom: 12 }}>
              <ShieldCheck size={22} />
            </span>
            <strong style={{ display: "block", marginBottom: 6 }}>
              حالة الحساب
            </strong>
            <span className="sp-badge sp-badge-ok">معتمد</span>
            <p style={{ color: "#64748b", fontSize: 13, marginTop: 10 }}>
              البريد المسجّل: <span dir="ltr">{supplier.email || user?.email}</span>
            </p>
          </div>

          <div className="sp-card">
            <span className="sp-stat-icon blue" style={{ marginBottom: 12 }}>
              <Truck size={22} />
            </span>
            <strong style={{ display: "block", marginBottom: 6 }}>
              طريقة الشحن
            </strong>
            <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.9 }}>
              {supplier.shippingMode === "direct"
                ? "تشحن الطلبات للعميل مباشرة، وتدخل رقم التتبع عند الشحن."
                : "تجهّز الطلبات فقط، والشحن يتم من المتجر. لذلك لا تظهر لك بيانات العملاء."}
              <br />
              تغيير هذه الطريقة يتم من إدارة المتجر.
            </p>
          </div>
        </div>
      </div>
    </>
  );
};

export default SupplierProfile;
