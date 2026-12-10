import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { Store, LogIn, UserPlus, ArrowRight } from "lucide-react";
import { auth } from "../../config/firebase";
import { useStore } from "../../store/useStore";
import { createOrUpdateUser, getUserById } from "../../services/firestore";
import { applyAsSupplier, getSupplier } from "../../services/suppliers";
import "../../components/SupplierLayout/SupplierPortal.css";

type Mode = "login" | "apply";

const errorMessage = (code: string): string => {
  const map: Record<string, string> = {
    "auth/invalid-credential": "البريد أو كلمة المرور غير صحيحة",
    "auth/wrong-password": "البريد أو كلمة المرور غير صحيحة",
    "auth/user-not-found": "لا يوجد حساب بهذا البريد",
    "auth/email-already-in-use": "هذا البريد مسجّل مسبقاً — سجّل الدخول بدل إنشاء حساب",
    "auth/weak-password": "كلمة المرور قصيرة (6 أحرف على الأقل)",
    "auth/invalid-email": "صيغة البريد غير صحيحة",
    "auth/too-many-requests": "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة",
  };
  return map[code] || "تعذّر إكمال العملية. حاول مرة أخرى";
};

const SupplierLogin: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser } = useStore();
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const [form, setForm] = useState({
    email: "",
    password: "",
    companyName: "",
    ownerName: "",
    phone: "",
    city: "",
    commercialRegistration: "",
  });

  // مورد مسجّل دخوله أصلاً: ندخله البوابة مباشرة
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    getSupplier(user.id).then((supplier) => {
      if (!cancelled && supplier) navigate("/supplier", { replace: true });
    });

    return () => {
      cancelled = true;
    };
  }, [user, navigate]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        form.email.trim(),
        form.password,
      );
      const userData = await getUserById(credential.user.uid);
      if (userData) setUser(userData);
      navigate("/supplier", { replace: true });
    } catch (err) {
      setError(errorMessage((err as { code?: string }).code || ""));
    } finally {
      setLoading(false);
    }
  };

  /**
   * التقديم: ننشئ حساب الدخول (أو نستخدم الحالي) ثم نرسل طلب الانضمام.
   * الدور يبقى عميلاً حتى توافق الإدارة — الترقية تتم في الخادم.
   */
  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!form.companyName.trim() || !form.ownerName.trim() || !form.phone.trim()) {
      setError("الاسم التجاري واسم المسؤول ورقم الجوال مطلوبة");
      return;
    }

    setLoading(true);

    try {
      if (!user) {
        const credential = await createUserWithEmailAndPassword(
          auth,
          form.email.trim(),
          form.password,
        );
        await updateProfile(credential.user, { displayName: form.companyName });

        const userData = {
          id: credential.user.uid,
          email: credential.user.email || "",
          name: form.companyName,
          phone: form.phone,
          role: "customer" as const,
          addresses: [],
          createdAt: new Date(),
        };
        await createOrUpdateUser(userData);
        setUser(userData);
      }

      await applyAsSupplier({
        companyName: form.companyName.trim(),
        ownerName: form.ownerName.trim(),
        phone: form.phone.trim(),
        city: form.city.trim(),
        commercialRegistration: form.commercialRegistration.trim(),
      });

      setDone(true);
    } catch (err) {
      const code = (err as { code?: string }).code || "";
      const message = (err as { message?: string }).message || "";
      setError(code ? errorMessage(code) : message || "تعذّر إرسال الطلب");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="sp-gate">
        <div className="sp-gate-card">
          <div className="sp-gate-icon">
            <Store size={34} />
          </div>
          <h1>وصلنا طلبك</h1>
          <p>
            طلب انضمامك قيد المراجعة من إدارة المتجر. فور الاعتماد تقدر تدخل
            البوابة، وتضيف منتجاتك، وتستقبل الطلبات مباشرة.
          </p>
          <button
            className="sp-btn sp-btn-primary"
            onClick={() => navigate("/supplier", { replace: true })}
          >
            متابعة حالة الطلب <ArrowRight size={18} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sp-gate">
      <div className="sp-gate-card">
        <div className="sp-gate-icon">
          <Store size={34} />
        </div>
        <h1>بوابة الموردين</h1>
        <p>
          {mode === "login"
            ? "سجّل دخولك لإدارة منتجاتك ومتابعة طلباتك."
            : "سجّل بيانات جهتك، وبعد اعتماد الإدارة تبدأ بإضافة منتجاتك."}
        </p>

        <div className="sp-tabs" style={{ justifyContent: "center" }}>
          <button
            type="button"
            className={`sp-tab ${mode === "login" ? "is-active" : ""}`}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            <LogIn size={15} /> تسجيل الدخول
          </button>
          <button
            type="button"
            className={`sp-tab ${mode === "apply" ? "is-active" : ""}`}
            onClick={() => {
              setMode("apply");
              setError("");
            }}
          >
            <UserPlus size={15} /> طلب انضمام
          </button>
        </div>

        {error && <div className="sp-alert sp-alert-error">{error}</div>}

        <form
          onSubmit={mode === "login" ? handleLogin : handleApply}
          style={{ textAlign: "right" }}
        >
          {mode === "apply" && (
            <>
              <div className="sp-field">
                <label htmlFor="companyName">الاسم التجاري</label>
                <input
                  id="companyName"
                  value={form.companyName}
                  onChange={set("companyName")}
                  placeholder="مؤسسة النور للإلكترونيات"
                  required
                />
              </div>
              <div className="sp-grid-2">
                <div className="sp-field">
                  <label htmlFor="ownerName">اسم المسؤول</label>
                  <input
                    id="ownerName"
                    value={form.ownerName}
                    onChange={set("ownerName")}
                    required
                  />
                </div>
                <div className="sp-field">
                  <label htmlFor="phone">رقم الجوال</label>
                  <input
                    id="phone"
                    value={form.phone}
                    onChange={set("phone")}
                    placeholder="05xxxxxxxx"
                    inputMode="tel"
                    required
                  />
                </div>
                <div className="sp-field">
                  <label htmlFor="city">المدينة</label>
                  <input id="city" value={form.city} onChange={set("city")} />
                </div>
                <div className="sp-field">
                  <label htmlFor="cr">السجل التجاري (اختياري)</label>
                  <input
                    id="cr"
                    value={form.commercialRegistration}
                    onChange={set("commercialRegistration")}
                  />
                </div>
              </div>
            </>
          )}

          {(mode === "login" || !user) && (
            <div className="sp-grid-2">
              <div className="sp-field">
                <label htmlFor="email">البريد الإلكتروني</label>
                <input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={set("email")}
                  dir="ltr"
                  required
                />
              </div>
              <div className="sp-field">
                <label htmlFor="password">كلمة المرور</label>
                <input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={set("password")}
                  dir="ltr"
                  required
                  minLength={6}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="sp-btn sp-btn-primary"
            style={{ width: "100%", marginTop: 6 }}
            disabled={loading}
          >
            {loading
              ? "جاري المعالجة..."
              : mode === "login"
                ? "دخول البوابة"
                : "إرسال طلب الانضمام"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default SupplierLogin;
