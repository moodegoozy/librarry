import React, { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Package,
  ClipboardList,
  Wallet,
  Clock,
  ArrowLeft,
  Inbox,
  AlertTriangle,
  PackageX,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  subscribeToSupplierOrders,
  subscribeToSupplierProducts,
} from "../../services/suppliers";
import type { Supplier, SupplierOrder, SupplierProduct } from "../../types";
import { ORDER_STATUS_META } from "./supplierStatus";
import {
  computePerformance,
  formatHours,
  orderNetDue,
  shortOrderNo,
  summarizeDues,
} from "../../utils/supplierStats";

const formatPrice = (value: number) =>
  `${new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} ر.س`;

const SupplierHome: React.FC = () => {
  const { supplier } = useOutletContext<{ supplier: Supplier }>();
  const { user } = useStore();
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [orders, setOrders] = useState<SupplierOrder[]>([]);

  useEffect(() => {
    if (!user) return;
    const unsubProducts = subscribeToSupplierProducts(user.id, setProducts);
    const unsubOrders = subscribeToSupplierOrders(user.id, setOrders);
    return () => {
      unsubProducts();
      unsubOrders();
    };
  }, [user]);

  const stats = useMemo(() => {
    const live = products.filter((p) => p.status === "imported").length;
    const waiting = products.filter((p) => p.status === "submitted").length;
    const rejected = products.filter((p) => p.status === "rejected").length;
    const outOfStock = products.filter(
      (p) => p.status === "imported" && (p.stock || 0) <= 0,
    ).length;
    const newOrders = orders.filter((o) => o.status === "new").length;

    return { live, waiting, rejected, outOfStock, newOrders };
  }, [products, orders]);

  const dues = useMemo(() => summarizeDues(orders), [orders]);
  const performance = useMemo(() => computePerformance(orders), [orders]);

  const latest = orders.slice(0, 5);

  return (
    <>
      <div className="sp-page-head">
        <div>
          <h1>أهلاً {supplier.ownerName || supplier.companyName}</h1>
          <p>
            {supplier.shippingMode === "direct"
              ? "أنت تشحن الطلبات للعميل مباشرة — ستجد بيانات الشحن داخل كل طلب."
              : "أنت تجهّز الطلبات فقط، والشحن يتم من المتجر."}
          </p>
        </div>
        <Link to="/supplier/products" className="sp-btn sp-btn-primary">
          <Package size={18} /> إدارة المنتجات
        </Link>
      </div>

      <div className="sp-stats">
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon orange">
            <ClipboardList size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{stats.newOrders}</div>
            <div className="sp-stat-label">طلبات جديدة تنتظرك</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon blue">
            <Package size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{stats.live}</div>
            <div className="sp-stat-label">منتج معروض في المتجر</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon purple">
            <Clock size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{stats.waiting}</div>
            <div className="sp-stat-label">منتج تحت المراجعة</div>
          </div>
        </div>
        <Link to="/supplier/payouts" className="sp-card sp-stat">
          <span className="sp-stat-icon green">
            <Wallet size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatPrice(dues.unpaidDue)}</div>
            <div className="sp-stat-label">
              جاهز للصرف — و{formatPrice(dues.pipelineDue)} قيد التنفيذ
            </div>
          </div>
        </Link>
      </div>

      {(stats.rejected > 0 || stats.outOfStock > 0 || performance.lateCount > 0) && (
        <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
          {performance.lateCount > 0 && (
            <div className="sp-alert sp-alert-warn">
              <AlertTriangle size={16} /> عندك {performance.lateCount} طلب تجاوز
              مدة التجهيز المتوقّعة (٤٨ ساعة). جهّزها قبل أن يتأخر العميل.
            </div>
          )}
          {stats.outOfStock > 0 && (
            <div className="sp-alert sp-alert-warn">
              <PackageX size={16} /> {stats.outOfStock} منتج معروض في المتجر
              ومخزونه صفر — حدّث الكمية ليعود للبيع.{" "}
              <Link to="/supplier/products" style={{ textDecoration: "underline" }}>
                منتجاتي
              </Link>
            </div>
          )}
          {stats.rejected > 0 && (
            <div className="sp-alert sp-alert-error">
              {stats.rejected} منتج مرفوض يحتاج تعديلاً وإعادة إرسال.
            </div>
          )}
        </div>
      )}

      <div className="sp-card" style={{ marginBottom: 16 }}>
        <div className="sp-page-head" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>أداؤك عندنا</h2>
          <span style={{ color: "#64748b", fontSize: 13 }}>
            {performance.ordersCount} طلب منذ البداية
          </span>
        </div>
        <div className="sp-kpis">
          <div className="sp-kpi">
            <span>نسبة التنفيذ</span>
            <strong>{performance.fulfillmentRate}%</strong>
          </div>
          <div className="sp-kpi">
            <span>متوسط القبول</span>
            <strong>{formatHours(performance.avgAcceptHours)}</strong>
          </div>
          <div className="sp-kpi">
            <span>متوسط الشحن</span>
            <strong>{formatHours(performance.avgShipHours)}</strong>
          </div>
          <div className="sp-kpi">
            <span>طلبات متأخرة</span>
            <strong style={{ color: performance.lateCount ? "#b91c1c" : undefined }}>
              {performance.lateCount}
            </strong>
          </div>
          <div className="sp-kpi">
            <span>نسبة الإلغاء</span>
            <strong style={{ color: performance.cancelRate > 10 ? "#b91c1c" : undefined }}>
              {performance.cancelRate}%
            </strong>
          </div>
        </div>
      </div>

      <div className="sp-card">
        <div className="sp-page-head" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>أحدث الطلبات</h2>
          <Link
            to="/supplier/orders"
            className="sp-btn sp-btn-ghost sp-btn-sm"
          >
            عرض الكل <ArrowLeft size={16} />
          </Link>
        </div>

        {latest.length === 0 ? (
          <div className="sp-empty">
            <Inbox size={44} />
            <p>ما وصلك أي طلب بعد. أضف منتجاتك وسيبدأ المتجر ببيعها.</p>
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>الطلب</th>
                  <th>الأصناف</th>
                  <th>المستحق</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {latest.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  return (
                    <tr key={order.id}>
                      <td dir="ltr" style={{ fontWeight: 700 }}>
                        {shortOrderNo(order.orderId)}
                      </td>
                      <td>{order.items.length} صنف</td>
                      <td>{formatPrice(orderNetDue(order))}</td>
                      <td>
                        <span className={`sp-badge ${meta.className}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        {order.createdAt
                          ? new Date(order.createdAt).toLocaleDateString("ar-SA")
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

export default SupplierHome;
