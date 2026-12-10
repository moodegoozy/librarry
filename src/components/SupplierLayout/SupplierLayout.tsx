import React, { useEffect, useState } from "react";
import { Outlet, NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  ClipboardList,
  Wallet,
  UserCog,
  LogOut,
  Menu,
  X,
  Clock,
  Ban,
  ShieldAlert,
} from "lucide-react";
import { signOut } from "firebase/auth";
import { auth } from "../../config/firebase";
import { useStore } from "../../store/useStore";
import { subscribeToSupplier } from "../../services/suppliers";
import type { Supplier } from "../../types";
import "./SupplierPortal.css";

const menu = [
  { to: "/supplier", end: true, icon: LayoutDashboard, label: "نظرة عامة" },
  { to: "/supplier/products", icon: Package, label: "منتجاتي" },
  { to: "/supplier/orders", icon: ClipboardList, label: "الطلبات" },
  { to: "/supplier/payouts", icon: Wallet, label: "المستحقات" },
  { to: "/supplier/profile", icon: UserCog, label: "بيانات الحساب" },
];

/** شاشة حالة: المورد مسجّل لكن لا يملك وصولاً بعد */
const StatusScreen: React.FC<{
  icon: React.ReactNode;
  title: string;
  message: string;
  onSignOut: () => void;
}> = ({ icon, title, message, onSignOut }) => (
  <div className="sp-gate">
    <div className="sp-gate-card">
      <div className="sp-gate-icon">{icon}</div>
      <h1>{title}</h1>
      <p>{message}</p>
      <button className="sp-btn sp-btn-ghost" onClick={onSignOut}>
        <LogOut size={18} /> تسجيل الخروج
      </button>
    </div>
  </div>
);

const SupplierLayout: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser } = useStore();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate("/supplier/login", { replace: true });
      return;
    }

    const unsubscribe = subscribeToSupplier(user.id, (data) => {
      setSupplier(data);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user, navigate]);

  const handleSignOut = async () => {
    await signOut(auth);
    setUser(null);
    navigate("/supplier/login", { replace: true });
  };

  if (!user || loading) {
    return (
      <div className="sp-gate">
        <div className="sp-spinner" />
      </div>
    );
  }

  // لا يوجد ملف مورد إطلاقاً — حساب عميل عادي دخل على البوابة
  if (!supplier) {
    return (
      <StatusScreen
        icon={<ShieldAlert size={34} />}
        title="لا يوجد حساب مورد"
        message="هذا الحساب غير مسجّل كمورد. سجّل طلب انضمام من صفحة الدخول، أو تواصل مع إدارة المتجر."
        onSignOut={handleSignOut}
      />
    );
  }

  if (supplier.status === "pending") {
    return (
      <StatusScreen
        icon={<Clock size={34} />}
        title="طلبك قيد المراجعة"
        message="استلمنا طلب انضمامك. سيصلك إشعار فور اعتماد الحساب، وبعدها تقدر تضيف منتجاتك وتستقبل الطلبات."
        onSignOut={handleSignOut}
      />
    );
  }

  if (supplier.status === "rejected" || supplier.status === "suspended") {
    return (
      <StatusScreen
        icon={<Ban size={34} />}
        title={supplier.status === "rejected" ? "طلبك مرفوض" : "الحساب موقوف"}
        message={
          supplier.rejectionReason ||
          "تواصل مع إدارة المتجر لمعرفة التفاصيل وإعادة تفعيل الحساب."
        }
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className={`sp-shell ${sidebarOpen ? "is-open" : ""}`}>
      <aside className="sp-sidebar">
        <div className="sp-brand">
          <span className="sp-brand-mark">ج</span>
          <div>
            <strong>بوابة الموردين</strong>
            <span>جبوري للإلكترونيات</span>
          </div>
          <button
            className="sp-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="إغلاق القائمة"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sp-nav">
          {menu.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `sp-nav-link ${isActive ? "is-active" : ""}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sp-sidebar-footer">
          <div className="sp-supplier-chip">
            <span className="sp-avatar">
              {(supplier.companyName || "م").charAt(0)}
            </span>
            <div>
              <strong>{supplier.companyName}</strong>
              <span>
                {supplier.shippingMode === "direct"
                  ? "شحن مباشر للعميل"
                  : "تجهيز فقط"}
              </span>
            </div>
          </div>
          <button className="sp-btn sp-btn-ghost" onClick={handleSignOut}>
            <LogOut size={18} /> خروج
          </button>
        </div>
      </aside>

      <div
        className="sp-overlay"
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <div className="sp-main">
        <header className="sp-topbar">
          <button
            className="sp-menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="فتح القائمة"
          >
            <Menu size={22} />
          </button>
          <div className="sp-topbar-title">
            <strong>{supplier.companyName}</strong>
            <span>{user.email}</span>
          </div>
          <span className="sp-badge sp-badge-ok">حساب معتمد</span>
        </header>

        <main className="sp-content">
          <Outlet context={{ supplier }} />
        </main>
      </div>
    </div>
  );
};

export default SupplierLayout;
