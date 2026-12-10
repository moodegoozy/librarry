import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  MapPin,
  Phone,
  Truck,
  CheckCircle2,
  XCircle,
  PackageCheck,
  Printer,
  Undo2,
  Clock,
  FileSpreadsheet,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  requestSupplierOrderCancel,
  subscribeToSupplierOrders,
  updateSupplierOrderStatus,
} from "../../services/suppliers";
import type { SupplierOrder, SupplierOrderStatus } from "../../types";
import {
  ORDER_STATUS_META,
  SETTLEMENT_META,
  formatSAR,
  nextStatusForSupplier,
} from "./supplierStatus";
import { orderNetDue, shortOrderNo } from "../../utils/supplierStats";
import { downloadCsv, fileDateStamp } from "../../utils/exportCsv";
import PackingSlip from "./PackingSlip";

type Filter = "active" | "new" | "shipped" | "delivered" | "cancelled" | "all";

const SupplierOrders: React.FC = () => {
  const { user } = useStore();
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [filter, setFilter] = useState<Filter>("active");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [company, setCompany] = useState<Record<string, string>>({});
  const [slipOrder, setSlipOrder] = useState<SupplierOrder | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToSupplierOrders(user.id, setOrders);
    return () => unsubscribe();
  }, [user]);

  const visible = useMemo(() => {
    if (filter === "all") return orders;
    if (filter === "active")
      return orders.filter(
        (o) => !["delivered", "cancelled"].includes(o.status),
      );
    return orders.filter((o) => o.status === filter);
  }, [orders, filter]);

  const advance = async (
    order: SupplierOrder,
    next: SupplierOrderStatus,
  ) => {
    setError("");

    // الشحن المباشر بلا رقم تتبع يضيع على العميل، فنطلبه قبل الانتقال
    if (next === "shipped" && order.shippingMode === "direct") {
      const number = (tracking[order.id] || "").trim();
      if (!number) {
        setError("أدخل رقم التتبع قبل تحديد الطلب كمشحون.");
        return;
      }
    }

    setBusyId(order.id);

    try {
      await updateSupplierOrderStatus(order.id, next, {
        ...(next === "shipped"
          ? {
              trackingNumber: (tracking[order.id] || "").trim(),
              trackingCompany: (company[order.id] || "").trim(),
            }
          : {}),
      });
    } catch {
      setError("تعذّر تحديث حالة الطلب. حدّث الصفحة وحاول مرة أخرى.");
    } finally {
      setBusyId(null);
    }
  };

  /**
   * المورد لا يلغي الطلب بنفسه — يرفع طلب إلغاء بسببه والإدارة تقرّر،
   * لأن الطلب قد يكون مدفوعاً من العميل ويحتاج استرداداً أو مورداً بديلاً.
   */
  const requestCancel = async (order: SupplierOrder) => {
    const reason = window.prompt(
      "سبب طلب الإلغاء؟ (نفاد المخزون، خطأ في السعر...)",
    );
    if (!reason) return;

    setError("");
    setBusyId(order.id);

    try {
      await requestSupplierOrderCancel(order.id, reason);
      setNotice(
        "أرسلنا طلب الإلغاء لإدارة المتجر. تابع الطلب — قد يُرفض ويُطلب منك إكماله.",
      );
    } catch {
      setError("تعذّر إرسال طلب الإلغاء.");
    } finally {
      setBusyId(null);
    }
  };

  const exportOrders = () => {
    const rows: unknown[][] = [
      [
        "رقم الطلب",
        "التاريخ",
        "الحالة",
        "الأصناف",
        "المستحق",
        "مرتجعات",
        "الصافي",
        "السداد",
        "التتبع",
      ],
      ...visible.map((order) => [
        shortOrderNo(order.orderId),
        order.createdAt
          ? new Date(order.createdAt).toLocaleDateString("ar-SA")
          : "",
        ORDER_STATUS_META[order.status].label,
        order.items.length,
        order.supplierTotal || 0,
        order.returnedAmount || 0,
        orderNetDue(order),
        order.settlementStatus === "paid" ? "مصروف" : "غير مصروف",
        order.trackingNumber || "",
      ]),
    ];

    downloadCsv(`طلباتي-${fileDateStamp()}`, rows);
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "active", label: "الطلبات الجارية" },
    { key: "new", label: "جديدة" },
    { key: "shipped", label: "مشحونة" },
    { key: "delivered", label: "مسلّمة" },
    { key: "cancelled", label: "ملغية" },
    { key: "all", label: "الكل" },
  ];

  return (
    <>
      <div className="sp-page-head">
        <div>
          <h1>الطلبات</h1>
          <p>كل طلب يصلك هنا لحظة وصوله. حدّث حالته أولاً بأول.</p>
        </div>
        {visible.length > 0 && (
          <button className="sp-btn sp-btn-dark" onClick={exportOrders}>
            <FileSpreadsheet size={18} /> تصدير
          </button>
        )}
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && <div className="sp-alert sp-alert-error">{error}</div>}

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

      {visible.length === 0 ? (
        <div className="sp-card">
          <div className="sp-empty">
            <ClipboardList size={44} />
            <p>لا توجد طلبات في هذا القسم.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {visible.map((order) => {
            const meta = ORDER_STATUS_META[order.status];
            const next = nextStatusForSupplier(order);
            const busy = busyId === order.id;
            const settlement =
              SETTLEMENT_META[
                order.settlementStatus === "paid" ? "paid" : "unpaid"
              ];

            return (
              <div className="sp-card" key={order.id}>
                <div className="sp-page-head" style={{ marginBottom: 16 }}>
                  <div>
                    <h2 style={{ fontSize: 17, margin: "0 0 4px" }} dir="ltr">
                      {shortOrderNo(order.orderId)}
                    </h2>
                    <p>
                      {order.createdAt
                        ? new Date(order.createdAt).toLocaleString("ar-SA")
                        : ""}
                      {" · "}
                      {order.shippingMode === "direct"
                        ? "شحن مباشر منك للعميل"
                        : "تجهيز فقط — الشحن من المتجر"}
                    </p>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    {order.status === "delivered" && (
                      <span className={`sp-badge ${settlement.className}`}>
                        {settlement.label}
                      </span>
                    )}
                    <span className={`sp-badge ${meta.className}`}>
                      {meta.label}
                    </span>
                  </div>
                </div>

                <div className="sp-table-wrap">
                  <table className="sp-table">
                    <thead>
                      <tr>
                        <th>الصنف</th>
                        <th>الكمية</th>
                        <th>المستحق</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item, index) => (
                        <tr key={`${item.productId}-${index}`}>
                          <td>
                            <div className="sp-table-product">
                              {item.image && (
                                <img className="sp-thumb" src={item.image} alt="" />
                              )}
                              <div>
                                <strong>{item.name}</strong>
                                {item.selectedVariants && (
                                  <div
                                    style={{
                                      fontSize: 12,
                                      color: "#64748b",
                                      marginTop: 3,
                                    }}
                                  >
                                    {Object.entries(item.selectedVariants)
                                      .map(([key, value]) => `${key}: ${value}`)
                                      .join(" — ")}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>{item.quantity}</td>
                          <td>{formatSAR(item.lineTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: "1px solid rgba(12,35,64,0.08)",
                  }}
                >
                  <strong style={{ fontSize: 16 }}>
                    إجمالي مستحقك: {formatSAR(orderNetDue(order))}
                  </strong>
                  {!!order.returnedAmount && (
                    <span style={{ color: "#b91c1c", fontSize: 14 }}>
                      <Undo2 size={14} /> مرتجعات مخصومة:{" "}
                      {formatSAR(order.returnedAmount)} من{" "}
                      {formatSAR(order.supplierTotal)}
                    </span>
                  )}
                  <button
                    className="sp-btn sp-btn-ghost sp-btn-sm"
                    onClick={() => setSlipOrder(order)}
                  >
                    <Printer size={15} /> بوليصة تجهيز
                  </button>
                </div>

                {order.customer && (
                  <div
                    style={{
                      background: "#f8fafc",
                      borderRadius: 14,
                      padding: 16,
                      marginTop: 14,
                    }}
                  >
                    <strong style={{ display: "block", marginBottom: 8 }}>
                      بيانات الشحن
                    </strong>
                    <div style={{ display: "grid", gap: 6, fontSize: 14 }}>
                      <span>
                        <Phone size={14} /> {order.customer.name} —{" "}
                        <span dir="ltr">{order.customer.phone}</span>
                      </span>
                      <span>
                        <MapPin size={14} />{" "}
                        {[
                          order.customer.city,
                          order.customer.district,
                          order.customer.street,
                          order.customer.building,
                        ]
                          .filter(Boolean)
                          .join("، ")}
                      </span>
                      {order.customer.nationalAddress && (
                        <span style={{ color: "#64748b" }}>
                          العنوان الوطني: {order.customer.nationalAddress}
                        </span>
                      )}
                      {order.customer.notes && (
                        <span style={{ color: "#64748b" }}>
                          ملاحظات العميل: {order.customer.notes}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {order.status === "preparing" && order.shippingMode === "direct" && (
                  <div className="sp-grid-2" style={{ marginTop: 16 }}>
                    <div className="sp-field">
                      <label>رقم التتبع</label>
                      <input
                        dir="ltr"
                        value={tracking[order.id] || ""}
                        onChange={(e) =>
                          setTracking({ ...tracking, [order.id]: e.target.value })
                        }
                        placeholder="SA123456789"
                      />
                    </div>
                    <div className="sp-field">
                      <label>شركة الشحن</label>
                      <input
                        value={company[order.id] || ""}
                        onChange={(e) =>
                          setCompany({ ...company, [order.id]: e.target.value })
                        }
                        placeholder="سمسا، أرامكس..."
                      />
                    </div>
                  </div>
                )}

                {order.trackingNumber && (
                  <div className="sp-alert sp-alert-success" style={{ marginTop: 14 }}>
                    <Truck size={15} /> رقم التتبع:{" "}
                    <span dir="ltr">{order.trackingNumber}</span>
                    {order.trackingCompany ? ` — ${order.trackingCompany}` : ""}
                  </div>
                )}

                {order.cancelRequest && (
                  <div className="sp-alert sp-alert-warn" style={{ marginTop: 14 }}>
                    <Clock size={15} /> طلب الإلغاء بانتظار قرار الإدارة — السبب:{" "}
                    {order.cancelRequest.reason}
                  </div>
                )}

                {order.status === "shipped" &&
                  order.shippingMode !== "direct" && (
                    <div className="sp-alert sp-alert-success" style={{ marginTop: 14 }}>
                      <CheckCircle2 size={15} /> سلّمت الشحنة للمتجر — تأكيد
                      التسليم للعميل ومستحقك يُعتمدان من المتجر.
                    </div>
                  )}

                {order.status !== "delivered" && order.status !== "cancelled" && (
                  <div className="sp-modal-actions" style={{ marginTop: 16 }}>
                    {next && (
                      <button
                        className="sp-btn sp-btn-primary"
                        onClick={() => advance(order, next.next)}
                        disabled={busy}
                      >
                        {next.next === "shipped" ? (
                          <Truck size={17} />
                        ) : next.next === "delivered" ? (
                          <CheckCircle2 size={17} />
                        ) : (
                          <PackageCheck size={17} />
                        )}
                        {busy ? "جاري التحديث..." : next.label}
                      </button>
                    )}
                    {!order.cancelRequest && (
                      <button
                        className="sp-btn sp-btn-danger"
                        onClick={() => requestCancel(order)}
                        disabled={busy}
                      >
                        <XCircle size={17} /> طلب إلغاء
                      </button>
                    )}
                  </div>
                )}

                {order.cancelReason && (
                  <div className="sp-alert sp-alert-error" style={{ marginTop: 14 }}>
                    سبب الإلغاء: {order.cancelReason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {slipOrder && (
        <PackingSlip order={slipOrder} onClose={() => setSlipOrder(null)} />
      )}
    </>
  );
};

export default SupplierOrders;
