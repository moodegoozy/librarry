import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Phone,
  Mail,
  MapPin,
  Landmark,
  CheckCircle2,
  XCircle,
  Ban,
  Truck,
  PackageCheck,
  Wallet,
  Undo2,
  Printer,
  FileSpreadsheet,
  AlertTriangle,
  Receipt,
  Send,
  Clock,
} from "lucide-react";
import {
  createSupplierPayout,
  decideSupplierOrderCancel,
  registerSupplierReturn,
  setSupplierShippingMode,
  setSupplierStatus,
  subscribeToSupplier,
  subscribeToSupplierOrders,
  subscribeToSupplierPayouts,
  subscribeToSupplierProducts,
  updateSupplierOrderStatus,
} from "../../services/suppliers";
import type {
  Supplier,
  SupplierOrder,
  SupplierPayout,
  SupplierProduct,
  SupplierStatus,
} from "../../types";
import {
  ORDER_STATUS_META,
  PRODUCT_STATUS_META,
  SETTLEMENT_META,
  formatSAR,
} from "../Supplier/supplierStatus";
import PackingSlip from "../Supplier/PackingSlip";
import {
  computePerformance,
  formatHours,
  orderNetDue,
  shortOrderNo,
  summarizeDues,
} from "../../utils/supplierStats";
import { downloadCsv, fileDateStamp } from "../../utils/exportCsv";
import "../../components/SupplierLayout/SupplierPortal.css";

const STATUS_META: Record<SupplierStatus, { label: string; className: string }> = {
  pending: { label: "بانتظار الموافقة", className: "sp-badge-wait" },
  approved: { label: "معتمد", className: "sp-badge-ok" },
  suspended: { label: "موقوف", className: "sp-badge-muted" },
  rejected: { label: "مرفوض", className: "sp-badge-danger" },
};

type Tab = "orders" | "products" | "money" | "profile";

const formatDate = (date?: Date) =>
  date ? new Date(date).toLocaleDateString("ar-SA") : "—";

/**
 * صفحة المورد الواحد في لوحة التحكم: كل ما تحتاجه عنه في مكان واحد —
 * طلباته وحالتها، منتجاته، مستحقاته وصرفها، وأداؤه. الأزرار هنا هي
 * نفسها قرارات التاجر: أعتمده، أوقفه، أكّد تسليماً، اقبل إلغاءً، اصرف.
 */
const SupplierDetail: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [payouts, setPayouts] = useState<SupplierPayout[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<Tab>("orders");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [slipOrder, setSlipOrder] = useState<SupplierOrder | null>(null);

  // نموذج صرف التسوية
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState<"bank" | "cash" | "other">("bank");
  const [reference, setReference] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [payoutNote, setPayoutNote] = useState("");

  // نموذج المرتجع
  const [returnOrder, setReturnOrder] = useState<SupplierOrder | null>(null);
  const [returnProductId, setReturnProductId] = useState("");
  const [returnQty, setReturnQty] = useState("1");
  const [returnReason, setReturnReason] = useState("");

  useEffect(() => {
    if (!id) return;

    const unsubSupplier = subscribeToSupplier(id, (data) => {
      setSupplier(data);
      setLoading(false);
    });
    const unsubOrders = subscribeToSupplierOrders(id, setOrders);
    const unsubProducts = subscribeToSupplierProducts(id, setProducts);
    const unsubPayouts = subscribeToSupplierPayouts(id, setPayouts);

    return () => {
      unsubSupplier();
      unsubOrders();
      unsubProducts();
      unsubPayouts();
    };
  }, [id]);

  const dues = useMemo(() => summarizeDues(orders), [orders]);
  const performance = useMemo(() => computePerformance(orders), [orders]);
  const cancelRequests = useMemo(
    () => orders.filter((order) => order.cancelRequest),
    [orders],
  );

  const selectedOrders = useMemo(
    () => dues.payableOrders.filter((order) => selected[order.id]),
    [dues.payableOrders, selected],
  );

  const selectedGross = useMemo(
    () => selectedOrders.reduce((sum, order) => sum + orderNetDue(order), 0),
    [selectedOrders],
  );

  const carried = supplier?.carriedCredit || 0;
  const adjustmentValue = Number(adjustment) || 0;
  const payoutNet = Math.max(
    0,
    selectedGross + adjustmentValue - Math.min(carried, selectedGross + adjustmentValue),
  );

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await action();
      setNotice(success);
    } catch (err) {
      setError((err as { message?: string }).message || "تعذّر تنفيذ الطلب");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (status: SupplierStatus) => {
    let rejectionReason = "";

    if (status === "rejected") {
      rejectionReason = window.prompt("سبب الرفض (يظهر للمورد ويُرسل ببريده):") || "";
      if (!rejectionReason) return;
    }
    if (
      status === "suspended" &&
      !window.confirm(`إيقاف «${supplier?.companyName}»؟ لن يدخل البوابة بعدها.`)
    ) {
      return;
    }

    void run(
      () => setSupplierStatus({ supplierId: id, status, rejectionReason }),
      status === "approved" ? "اعتمدنا المورد وأبلغناه ببريده." : "حدّثنا حالة المورد.",
    );
  };

  const toggleShipping = () => {
    const next = supplier?.shippingMode === "direct" ? "prepare" : "direct";
    void run(
      () => setSupplierShippingMode(id, next),
      next === "direct"
        ? "صار يشحن للعميل مباشرة — ستظهر له بيانات الشحن في الطلبات الجديدة."
        : "صار يجهّز فقط — لن تظهر له بيانات العملاء في الطلبات الجديدة.",
    );
  };

  const confirmDelivery = (order: SupplierOrder) => {
    if (
      !window.confirm(
        `تأكيد تسليم ${shortOrderNo(order.orderId)}؟ مستحقه ${formatSAR(
          orderNetDue(order),
        )} يصبح جاهزاً للصرف.`,
      )
    ) {
      return;
    }

    void run(
      () => updateSupplierOrderStatus(order.id, "delivered"),
      "أكّدنا التسليم، والمستحق صار جاهزاً للصرف.",
    );
  };

  const decideCancel = (order: SupplierOrder, approve: boolean) => {
    const note = approve
      ? window.prompt("ملاحظة على الإلغاء (اختياري):") || ""
      : window.prompt("لماذا يُكمل المورد الطلب؟ (تظهر له)") || "";

    void run(
      async () => {
        await decideSupplierOrderCancel({
          supplierOrderId: order.id,
          approve,
          note,
        });
      },
      approve
        ? "أُلغي الطلب وأعدنا الكمية للمخزون."
        : "رفضنا طلب الإلغاء — على المورد إكمال التجهيز.",
    );
  };

  const openReturn = (order: SupplierOrder) => {
    setReturnOrder(order);
    setReturnProductId(order.items[0]?.productId || "");
    setReturnQty("1");
    setReturnReason("");
  };

  const submitReturn = () => {
    if (!returnOrder) return;

    void run(
      async () => {
        await registerSupplierReturn({
          supplierOrderId: returnOrder.id,
          productId: returnProductId,
          quantity: Number(returnQty) || 0,
          reason: returnReason,
        });
        setReturnOrder(null);
      },
      "سجّلنا المرتجع: خُصم من مستحق المورد وأُعيدت الكمية للمخزون.",
    );
  };

  const openPayout = () => {
    setSelected(
      dues.payableOrders.reduce<Record<string, boolean>>((acc, order) => {
        acc[order.id] = true;
        return acc;
      }, {}),
    );
    setMethod("bank");
    setReference("");
    setAdjustment("");
    setAdjustmentNote("");
    setPayoutNote("");
    setPayoutOpen(true);
  };

  const submitPayout = () => {
    if (selectedOrders.length === 0) {
      setError("اختر طلباً واحداً على الأقل.");
      return;
    }

    void run(
      async () => {
        const result = await createSupplierPayout({
          supplierId: id,
          orderIds: selectedOrders.map((order) => order.id),
          method,
          reference,
          note: payoutNote,
          adjustment: adjustmentValue,
          adjustmentNote,
        });
        setPayoutOpen(false);
        setNotice(
          `صرفنا ${formatSAR(result.netAmount)} عن ${selectedOrders.length} طلب وأبلغنا المورد ببريده.`,
        );
      },
      "تمت التسوية.",
    );
  };

  const exportStatement = () => {
    const rows: unknown[][] = [
      [`كشف حساب: ${supplier?.companyName || id}`],
      [],
      ["رقم الطلب", "التاريخ", "الحالة", "المستحق", "مرتجعات", "الصافي", "السداد"],
      ...orders.map((order) => [
        shortOrderNo(order.orderId),
        formatDate(order.createdAt),
        ORDER_STATUS_META[order.status].label,
        order.supplierTotal || 0,
        order.returnedAmount || 0,
        orderNetDue(order),
        order.settlementStatus === "paid" ? "مصروف" : "غير مصروف",
      ]),
      [],
      ["جاهز للصرف", dues.unpaidDue],
      ["قيد التنفيذ", dues.pipelineDue],
      ["صُرف سابقاً", dues.paidTotal],
      ["مرتجعات", dues.returnsTotal],
    ];

    downloadCsv(`كشف-${supplier?.companyName || id}-${fileDateStamp()}`, rows);
  };

  if (loading) {
    return (
      <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
        <div className="sp-card">
          <div className="sp-empty">
            <div className="sp-spinner" />
          </div>
        </div>
      </div>
    );
  }

  if (!supplier) {
    return (
      <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
        <div className="sp-card">
          <div className="sp-empty">
            <AlertTriangle size={44} />
            <p>لا يوجد مورد بهذا المعرّف.</p>
            <Link to="/dashboard/suppliers" className="sp-btn sp-btn-ghost">
              <ArrowRight size={16} /> رجوع للموردين
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const statusMeta = STATUS_META[supplier.status];

  const tabs: { key: Tab; label: string }[] = [
    { key: "orders", label: `الطلبات (${orders.length})` },
    { key: "products", label: `المنتجات (${products.length})` },
    { key: "money", label: "المستحقات والتسويات" },
    { key: "profile", label: "البيانات" },
  ];

  return (
    <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
      <Link
        to="/dashboard/suppliers"
        className="sp-btn sp-btn-ghost sp-btn-sm"
        style={{ marginBottom: 14 }}
      >
        <ArrowRight size={15} /> كل الموردين
      </Link>

      <div className="sp-page-head">
        <div>
          <h1>{supplier.companyName}</h1>
          <p>
            {supplier.ownerName}
            {supplier.city ? ` — ${supplier.city}` : ""}
            {supplier.commercialRegistration
              ? ` — س.ت ${supplier.commercialRegistration}`
              : ""}
            {supplier.approvedAt ? ` — معتمد من ${formatDate(supplier.approvedAt)}` : ""}
          </p>
        </div>
        <span className={`sp-badge ${statusMeta.className}`}>{statusMeta.label}</span>
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && <div className="sp-alert sp-alert-error">{error}</div>}

      {cancelRequests.length > 0 && (
        <div className="sp-alert sp-alert-warn">
          <Clock size={16} /> {cancelRequests.length} طلب إلغاء ينتظر قرارك —
          تجده في قائمة الطلبات أدناه.
        </div>
      )}

      {carried > 0 && (
        <div className="sp-alert sp-alert-warn">
          <Undo2 size={16} /> رصيد مرتجعات محمول {formatSAR(carried)} سيُخصم
          تلقائياً من التسوية القادمة.
        </div>
      )}

      {/* ===== أزرار القرار ===== */}
      <div className="sp-card" style={{ marginBottom: 16 }}>
        <div className="sp-modal-actions" style={{ marginTop: 0 }}>
          {supplier.status !== "approved" && (
            <button
              className="sp-btn sp-btn-primary sp-btn-sm"
              onClick={() => changeStatus("approved")}
              disabled={busy}
            >
              <CheckCircle2 size={15} /> اعتماد
            </button>
          )}
          {supplier.status === "approved" && (
            <>
              <button
                className="sp-btn sp-btn-dark sp-btn-sm"
                onClick={toggleShipping}
                disabled={busy}
              >
                {supplier.shippingMode === "direct" ? (
                  <>
                    <Truck size={15} /> يشحن مباشرة — تحويل لتجهيز فقط
                  </>
                ) : (
                  <>
                    <PackageCheck size={15} /> يجهّز فقط — تحويل لشحن مباشر
                  </>
                )}
              </button>
              <button
                className="sp-btn sp-btn-ghost sp-btn-sm"
                onClick={() => changeStatus("suspended")}
                disabled={busy}
              >
                <Ban size={15} /> إيقاف
              </button>
            </>
          )}
          {supplier.status === "pending" && (
            <button
              className="sp-btn sp-btn-danger sp-btn-sm"
              onClick={() => changeStatus("rejected")}
              disabled={busy}
            >
              <XCircle size={15} /> رفض
            </button>
          )}
          {dues.payableOrders.length > 0 && (
            <button
              className="sp-btn sp-btn-primary sp-btn-sm"
              onClick={openPayout}
              disabled={busy}
            >
              <Wallet size={15} /> صرف {formatSAR(dues.unpaidDue)}
            </button>
          )}
          <button
            className="sp-btn sp-btn-ghost sp-btn-sm"
            onClick={exportStatement}
          >
            <FileSpreadsheet size={15} /> تصدير كشف الحساب
          </button>
        </div>
      </div>

      {/* ===== الأرقام ===== */}
      <div className="sp-stats">
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon green">
            <Wallet size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.unpaidDue)}</div>
            <div className="sp-stat-label">
              جاهز للصرف ({dues.payableOrders.length} طلب)
            </div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon purple">
            <Clock size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.pipelineDue)}</div>
            <div className="sp-stat-label">قيد التنفيذ عنده</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon blue">
            <Receipt size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.paidTotal)}</div>
            <div className="sp-stat-label">صُرف له ({payouts.length} تسوية)</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon orange">
            <Undo2 size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(dues.returnsTotal)}</div>
            <div className="sp-stat-label">مرتجعات مخصومة</div>
          </div>
        </div>
      </div>

      <div className="sp-card" style={{ marginBottom: 16 }}>
        <div className="sp-page-head" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>الأداء</h2>
          <span style={{ color: "#64748b", fontSize: 13 }}>
            مدة التجهيز المتوقّعة ٤٨ ساعة
          </span>
        </div>
        <div className="sp-kpis">
          <div className="sp-kpi">
            <span>نسبة التنفيذ</span>
            <strong>{performance.fulfillmentRate}%</strong>
          </div>
          <div className="sp-kpi">
            <span>نسبة الإلغاء</span>
            <strong style={{ color: performance.cancelRate > 10 ? "#b91c1c" : undefined }}>
              {performance.cancelRate}%
            </strong>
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
            <span>منتجات معروضة</span>
            <strong>
              {products.filter((product) => product.status === "imported").length}
            </strong>
          </div>
        </div>
      </div>

      <div className="sp-tabs">
        {tabs.map((item) => (
          <button
            key={item.key}
            className={`sp-tab ${tab === item.key ? "is-active" : ""}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ===== الطلبات ===== */}
      {tab === "orders" && (
        <div style={{ display: "grid", gap: 14 }}>
          {orders.length === 0 && (
            <div className="sp-card">
              <div className="sp-empty">
                <PackageCheck size={44} />
                <p>ما وُجّه له أي طلب بعد.</p>
              </div>
            </div>
          )}

          {orders.map((order) => {
            const meta = ORDER_STATUS_META[order.status];
            const settlement =
              SETTLEMENT_META[order.settlementStatus === "paid" ? "paid" : "unpaid"];

            return (
              <div className="sp-card" key={order.id}>
                <div className="sp-page-head" style={{ marginBottom: 12 }}>
                  <div>
                    <h2 style={{ fontSize: 16, margin: "0 0 4px" }} dir="ltr">
                      {shortOrderNo(order.orderId)}
                    </h2>
                    <p>
                      {order.createdAt
                        ? new Date(order.createdAt).toLocaleString("ar-SA")
                        : ""}
                      {" · "}
                      {order.items.length} صنف ·{" "}
                      {order.shippingMode === "direct" ? "شحن مباشر" : "تجهيز فقط"}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {order.status === "delivered" && (
                      <span className={`sp-badge ${settlement.className}`}>
                        {settlement.label}
                      </span>
                    )}
                    <span className={`sp-badge ${meta.className}`}>{meta.label}</span>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: 18,
                    flexWrap: "wrap",
                    fontSize: 14,
                    color: "#475569",
                  }}
                >
                  <span>
                    مستحقه: <strong>{formatSAR(orderNetDue(order))}</strong>
                  </span>
                  {!!order.returnedAmount && (
                    <span style={{ color: "#b91c1c" }}>
                      مرتجعات: {formatSAR(order.returnedAmount)}
                    </span>
                  )}
                  {order.trackingNumber && (
                    <span>
                      <Truck size={14} /> <span dir="ltr">{order.trackingNumber}</span>
                      {order.trackingCompany ? ` — ${order.trackingCompany}` : ""}
                    </span>
                  )}
                  <Link to={`/dashboard/orders`} style={{ textDecoration: "underline" }}>
                    الطلب الأصلي
                  </Link>
                </div>

                {order.cancelRequest && (
                  <div className="sp-alert sp-alert-warn" style={{ marginTop: 12 }}>
                    <Clock size={15} /> طلب إلغاء من المورد:{" "}
                    {order.cancelRequest.reason}
                  </div>
                )}

                {order.cancelReason && (
                  <div className="sp-alert sp-alert-error" style={{ marginTop: 12 }}>
                    سبب الإلغاء: {order.cancelReason}
                  </div>
                )}

                <div className="sp-modal-actions">
                  {order.cancelRequest && (
                    <>
                      <button
                        className="sp-btn sp-btn-danger sp-btn-sm"
                        onClick={() => decideCancel(order, true)}
                        disabled={busy}
                      >
                        <XCircle size={15} /> موافقة على الإلغاء
                      </button>
                      <button
                        className="sp-btn sp-btn-dark sp-btn-sm"
                        onClick={() => decideCancel(order, false)}
                        disabled={busy}
                      >
                        <Send size={15} /> رفض — يكمل التجهيز
                      </button>
                    </>
                  )}
                  {order.status === "shipped" && (
                    <button
                      className="sp-btn sp-btn-primary sp-btn-sm"
                      onClick={() => confirmDelivery(order)}
                      disabled={busy}
                    >
                      <CheckCircle2 size={15} /> تأكيد التسليم
                    </button>
                  )}
                  {(order.status === "delivered" || order.status === "shipped") && (
                    <button
                      className="sp-btn sp-btn-ghost sp-btn-sm"
                      onClick={() => openReturn(order)}
                      disabled={busy}
                    >
                      <Undo2 size={15} /> تسجيل مرتجع
                    </button>
                  )}
                  <button
                    className="sp-btn sp-btn-ghost sp-btn-sm"
                    onClick={() => setSlipOrder(order)}
                  >
                    <Printer size={15} /> بوليصة
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===== المنتجات ===== */}
      {tab === "products" && (
        <div className="sp-card">
          {products.length === 0 ? (
            <div className="sp-empty">
              <PackageCheck size={44} />
              <p>ما أضاف منتجات بعد.</p>
            </div>
          ) : (
            <div className="sp-table-wrap">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>المنتج</th>
                    <th>سعر المورد</th>
                    <th>سعر البيع</th>
                    <th>الربح</th>
                    <th>المخزون</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const meta = PRODUCT_STATUS_META[product.status];
                    const margin =
                      product.storePrice && product.supplierPrice
                        ? product.storePrice - product.supplierPrice
                        : null;

                    return (
                      <tr key={product.id}>
                        <td>
                          <div className="sp-table-product">
                            {product.images?.[0] && (
                              <img
                                className="sp-thumb"
                                src={product.images[0]}
                                alt=""
                                loading="lazy"
                              />
                            )}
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
                        <td>{formatSAR(product.supplierPrice)}</td>
                        <td>
                          {product.storePrice ? formatSAR(product.storePrice) : "—"}
                        </td>
                        <td style={{ color: margin && margin > 0 ? "#15803d" : undefined }}>
                          {margin === null ? "—" : formatSAR(margin)}
                        </td>
                        <td
                          style={{
                            color:
                              product.status === "imported" && (product.stock || 0) <= 0
                                ? "#b91c1c"
                                : undefined,
                            fontWeight: 700,
                          }}
                        >
                          {product.stock}
                        </td>
                        <td>
                          <span className={`sp-badge ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ marginTop: 14 }}>
            <Link
              to="/dashboard/supplier-products"
              className="sp-btn sp-btn-ghost sp-btn-sm"
            >
              مراجعة المنتجات المرسلة
            </Link>
          </div>
        </div>
      )}

      {/* ===== المستحقات ===== */}
      {tab === "money" && (
        <>
          <div className="sp-card">
            <div className="sp-page-head" style={{ marginBottom: 14 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>طلبات تنتظر الصرف</h2>
              {dues.payableOrders.length > 0 && (
                <button className="sp-btn sp-btn-primary sp-btn-sm" onClick={openPayout}>
                  <Wallet size={15} /> صرف تسوية
                </button>
              )}
            </div>

            {dues.payableOrders.length === 0 ? (
              <div className="sp-empty">
                <Wallet size={44} />
                <p>ما في مستحق جاهز — المستحق يظهر بعد تأكيد تسليم الطلب.</p>
              </div>
            ) : (
              <div className="sp-table-wrap">
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>الطلب</th>
                      <th>تاريخ التسليم</th>
                      <th>المستحق</th>
                      <th>مرتجعات</th>
                      <th>الصافي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dues.payableOrders.map((order) => (
                      <tr key={order.id}>
                        <td dir="ltr" style={{ fontWeight: 700 }}>
                          {shortOrderNo(order.orderId)}
                        </td>
                        <td>{formatDate(order.deliveredAt || order.updatedAt)}</td>
                        <td>{formatSAR(order.supplierTotal || 0)}</td>
                        <td>
                          {order.returnedAmount
                            ? `− ${formatSAR(order.returnedAmount)}`
                            : "—"}
                        </td>
                        <td style={{ fontWeight: 800 }}>{formatSAR(orderNetDue(order))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4} style={{ fontWeight: 700 }}>
                        الإجمالي
                      </td>
                      <td style={{ fontWeight: 800, fontSize: 16 }}>
                        {formatSAR(dues.unpaidDue)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          <div className="sp-card" style={{ marginTop: 16 }}>
            <div className="sp-page-head" style={{ marginBottom: 14 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>سجل التسويات</h2>
            </div>

            {payouts.length === 0 ? (
              <div className="sp-empty">
                <Receipt size={44} />
                <p>ما صُرفت له تسوية بعد.</p>
              </div>
            ) : (
              <div className="sp-table-wrap">
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>الطلبات</th>
                      <th>الإجمالي</th>
                      <th>خصومات</th>
                      <th>المحوّل</th>
                      <th>المرجع</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payouts.map((payout) => (
                      <tr key={payout.id}>
                        <td>{formatDate(payout.createdAt)}</td>
                        <td>{payout.ordersCount}</td>
                        <td>{formatSAR(payout.grossAmount)}</td>
                        <td>
                          {payout.returnsAmount
                            ? `− ${formatSAR(payout.returnsAmount)}`
                            : "—"}
                        </td>
                        <td style={{ fontWeight: 800 }}>{formatSAR(payout.netAmount)}</td>
                        <td dir="ltr">{payout.reference || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ===== البيانات ===== */}
      {tab === "profile" && (
        <div className="sp-card">
          <div style={{ display: "grid", gap: 12, fontSize: 15 }}>
            <span>
              <Phone size={15} /> <span dir="ltr">{supplier.phone}</span>
            </span>
            <span>
              <Mail size={15} /> <span dir="ltr">{supplier.email}</span>
            </span>
            {supplier.city && (
              <span>
                <MapPin size={15} /> {supplier.city}
              </span>
            )}
            <span>
              <Landmark size={15} /> آيبان:{" "}
              {supplier.iban ? (
                <span dir="ltr">{supplier.iban}</span>
              ) : (
                <span style={{ color: "#b91c1c" }}>غير مسجّل — لا يمكن التحويل</span>
              )}
            </span>
            {supplier.commercialRegistration && (
              <span>سجل تجاري: {supplier.commercialRegistration}</span>
            )}
            <span>
              طريقة الشحن:{" "}
              {supplier.shippingMode === "direct"
                ? "يشحن للعميل مباشرة (يرى بيانات العميل)"
                : "يجهّز فقط (لا يرى بيانات العميل)"}
            </span>
            <span>تاريخ التسجيل: {formatDate(supplier.createdAt)}</span>
            {supplier.rejectionReason && (
              <span style={{ color: "#b91c1c" }}>
                سبب الرفض المسجّل: {supplier.rejectionReason}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ===== نموذج صرف التسوية ===== */}
      {payoutOpen && (
        <div className="sp-modal" onClick={() => !busy && setPayoutOpen(false)}>
          <div className="sp-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="sp-modal-head">
              <h2>صرف مستحقات {supplier.companyName}</h2>
              <button
                className="sp-menu-btn"
                style={{ display: "block" }}
                onClick={() => setPayoutOpen(false)}
                aria-label="إغلاق"
              >
                <XCircle size={20} />
              </button>
            </div>

            {error && <div className="sp-alert sp-alert-error">{error}</div>}

            <div className="sp-field">
              <label>الطلبات المشمولة</label>
              <div
                style={{
                  maxHeight: 220,
                  overflow: "auto",
                  border: "1px solid rgba(12,35,64,0.1)",
                  borderRadius: 12,
                  padding: 10,
                  display: "grid",
                  gap: 8,
                }}
              >
                {dues.payableOrders.map((order) => (
                  <label
                    key={order.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: 14,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!!selected[order.id]}
                      onChange={(event) =>
                        setSelected({ ...selected, [order.id]: event.target.checked })
                      }
                    />
                    <span dir="ltr" style={{ fontWeight: 700 }}>
                      {shortOrderNo(order.orderId)}
                    </span>
                    <span style={{ color: "#64748b" }}>
                      {formatDate(order.deliveredAt || order.updatedAt)}
                    </span>
                    <span style={{ marginInlineStart: "auto", fontWeight: 700 }}>
                      {formatSAR(orderNetDue(order))}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="sp-grid-2">
              <div className="sp-field">
                <label>طريقة التحويل</label>
                <select
                  value={method}
                  onChange={(event) =>
                    setMethod(event.target.value as "bank" | "cash" | "other")
                  }
                >
                  <option value="bank">تحويل بنكي</option>
                  <option value="cash">نقداً</option>
                  <option value="other">أخرى</option>
                </select>
              </div>
              <div className="sp-field">
                <label>رقم الحوالة / المرجع</label>
                <input
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  dir="ltr"
                  placeholder="FT24..."
                />
              </div>
              <div className="sp-field">
                <label>تسوية يدوية (سالب = خصم)</label>
                <input
                  type="number"
                  step="0.01"
                  value={adjustment}
                  onChange={(event) => setAdjustment(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="sp-field">
                <label>سبب التسوية</label>
                <input
                  value={adjustmentNote}
                  onChange={(event) => setAdjustmentNote(event.target.value)}
                  placeholder="غرامة تأخير، خصم تالف..."
                />
              </div>
            </div>

            <div className="sp-field">
              <label>ملاحظة (تُحفظ في سجل التسوية)</label>
              <input
                value={payoutNote}
                onChange={(event) => setPayoutNote(event.target.value)}
              />
            </div>

            <div
              style={{
                background: "#f8fafc",
                borderRadius: 14,
                padding: 16,
                display: "grid",
                gap: 8,
                fontSize: 14,
              }}
            >
              <span>
                مجموع {selectedOrders.length} طلب:{" "}
                <strong>{formatSAR(selectedGross)}</strong>
              </span>
              {adjustmentValue !== 0 && (
                <span>
                  تسوية يدوية:{" "}
                  <strong>
                    {adjustmentValue < 0 ? "−" : "+"} {formatSAR(Math.abs(adjustmentValue))}
                  </strong>
                </span>
              )}
              {carried > 0 && (
                <span style={{ color: "#b91c1c" }}>
                  رصيد مرتجعات محمول: − {formatSAR(Math.min(carried, selectedGross))}
                </span>
              )}
              <span style={{ fontSize: 17, fontWeight: 800 }}>
                المحوّل: {formatSAR(payoutNet)}
              </span>
              {supplier.iban && (
                <span dir="ltr" style={{ color: "#64748b" }}>
                  {supplier.iban}
                </span>
              )}
            </div>

            <div className="sp-modal-actions">
              <button
                className="sp-btn sp-btn-primary"
                onClick={submitPayout}
                disabled={busy || selectedOrders.length === 0}
              >
                <Wallet size={17} /> {busy ? "جاري الصرف..." : "تأكيد الصرف"}
              </button>
              <button
                className="sp-btn sp-btn-ghost"
                onClick={() => setPayoutOpen(false)}
                disabled={busy}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== نموذج المرتجع ===== */}
      {returnOrder && (
        <div className="sp-modal" onClick={() => !busy && setReturnOrder(null)}>
          <div className="sp-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="sp-modal-head">
              <h2>تسجيل مرتجع — {shortOrderNo(returnOrder.orderId)}</h2>
              <button
                className="sp-menu-btn"
                style={{ display: "block" }}
                onClick={() => setReturnOrder(null)}
                aria-label="إغلاق"
              >
                <XCircle size={20} />
              </button>
            </div>

            {error && <div className="sp-alert sp-alert-error">{error}</div>}

            <div className="sp-alert sp-alert-warn">
              <Undo2 size={15} /> المرتجع يُخصم من مستحق المورد وتُعاد الكمية
              للمخزون. لو كان الطلب مصروفاً، يُحمَّل الخصم على التسوية القادمة.
            </div>

            <div className="sp-field">
              <label>الصنف</label>
              <select
                value={returnProductId}
                onChange={(event) => setReturnProductId(event.target.value)}
              >
                {returnOrder.items.map((item) => (
                  <option key={item.productId} value={item.productId}>
                    {item.name} — الكمية {item.quantity} ×{" "}
                    {formatSAR(item.supplierPrice)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sp-grid-2">
              <div className="sp-field">
                <label>الكمية المرتجعة</label>
                <input
                  type="number"
                  min="1"
                  value={returnQty}
                  onChange={(event) => setReturnQty(event.target.value)}
                />
              </div>
              <div className="sp-field">
                <label>السبب</label>
                <input
                  value={returnReason}
                  onChange={(event) => setReturnReason(event.target.value)}
                  placeholder="تالف، مخالف للوصف، رفض العميل..."
                />
              </div>
            </div>

            <div className="sp-modal-actions">
              <button
                className="sp-btn sp-btn-danger"
                onClick={submitReturn}
                disabled={busy || !returnProductId}
              >
                <Undo2 size={17} /> {busy ? "جاري التسجيل..." : "تسجيل المرتجع"}
              </button>
              <button
                className="sp-btn sp-btn-ghost"
                onClick={() => setReturnOrder(null)}
                disabled={busy}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {slipOrder && (
        <PackingSlip
          order={slipOrder}
          onClose={() => setSlipOrder(null)}
        />
      )}
    </div>
  );
};

export default SupplierDetail;
