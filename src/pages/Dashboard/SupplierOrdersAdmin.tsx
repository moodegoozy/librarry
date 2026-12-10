import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ClipboardList,
  Truck,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  Printer,
  FileSpreadsheet,
  Search,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import {
  decideSupplierOrderCancel,
  routeOrderToSuppliers,
  subscribeToAllSupplierOrders,
  updateSupplierOrderStatus,
} from "../../services/suppliers";
import type { SupplierOrder, SupplierOrderStatus } from "../../types";
import {
  ORDER_STATUS_META,
  SETTLEMENT_META,
  formatSAR,
} from "../Supplier/supplierStatus";
import PackingSlip from "../Supplier/PackingSlip";
import {
  isPayable,
  isPipeline,
  orderNetDue,
  shortOrderNo,
  summarizeDues,
} from "../../utils/supplierStats";
import { downloadCsv, fileDateStamp } from "../../utils/exportCsv";
import "../../components/SupplierLayout/SupplierPortal.css";

type Filter = SupplierOrderStatus | "all" | "attention";

/**
 * قائمة عمل لطلبات الموردين كلها: ما ينتظر قراراً أولاً، ثم الباقي.
 * التفاصيل المالية لكل مورد في صفحته (/dashboard/suppliers/:id).
 */
const SupplierOrdersAdmin: React.FC = () => {
  const [orders, setOrders] = useState<SupplierOrder[]>([]);
  const [filter, setFilter] = useState<Filter>("attention");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [slipOrder, setSlipOrder] = useState<SupplierOrder | null>(null);
  const [routeId, setRouteId] = useState("");

  useEffect(() => {
    const unsubscribe = subscribeToAllSupplierOrders(setOrders);
    return () => unsubscribe();
  }, []);

  const attention = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.cancelRequest ||
          (order.status === "shipped" && order.shippingMode !== "direct"),
      ),
    [orders],
  );

  const visible = useMemo(() => {
    const base =
      filter === "all"
        ? orders
        : filter === "attention"
          ? attention
          : orders.filter((order) => order.status === filter);

    const term = search.trim().toLowerCase();
    if (!term) return base;

    return base.filter(
      (order) =>
        order.orderId.toLowerCase().includes(term) ||
        (order.supplierName || "").toLowerCase().includes(term) ||
        order.items.some((item) => item.name.toLowerCase().includes(term)),
    );
  }, [orders, attention, filter, search]);

  const totals = useMemo(() => {
    const dues = summarizeDues(orders);
    return {
      open: orders.filter(isPipeline).length,
      unpaid: dues.unpaidDue,
      pipeline: dues.pipelineDue,
      payableCount: orders.filter(isPayable).length,
    };
  }, [orders]);

  const run = async (action: () => Promise<void>, success: string, id: string) => {
    setBusyId(id);
    setError("");
    setNotice("");

    try {
      await action();
      setNotice(success);
    } catch (err) {
      setError((err as { message?: string }).message || "تعذّر تنفيذ الطلب");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelivery = (order: SupplierOrder) => {
    if (
      !window.confirm(
        `تأكيد تسليم ${shortOrderNo(order.orderId)}؟ مستحق المورد ${formatSAR(
          orderNetDue(order),
        )} يصبح جاهزاً للصرف.`,
      )
    ) {
      return;
    }

    void run(
      () => updateSupplierOrderStatus(order.id, "delivered"),
      "أكّدنا التسليم، والمستحق صار جاهزاً للصرف.",
      order.id,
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
      order.id,
    );
  };

  const routeManually = () => {
    const id = routeId.trim();
    if (!id) return;

    void run(
      async () => {
        const result = await routeOrderToSuppliers(id);
        setRouteId("");
        setNotice(
          result.supplierOrderIds.length
            ? `وجّهنا الطلب إلى ${result.supplierOrderIds.length} مورد.`
            : "ما في أصناف موردين في هذا الطلب.",
        );
      },
      "تم التوجيه.",
      "route",
    );
  };

  const exportOrders = () => {
    const rows: unknown[][] = [
      [
        "رقم الطلب",
        "المورد",
        "التاريخ",
        "الحالة",
        "الأصناف",
        "مستحق المورد",
        "مرتجعات",
        "الصافي",
        "السداد",
        "الشحن",
        "التتبع",
      ],
      ...visible.map((order) => [
        shortOrderNo(order.orderId),
        order.supplierName || order.supplierId,
        order.createdAt ? new Date(order.createdAt).toLocaleDateString("ar-SA") : "",
        ORDER_STATUS_META[order.status].label,
        order.items.length,
        order.supplierTotal || 0,
        order.returnedAmount || 0,
        orderNetDue(order),
        order.settlementStatus === "paid" ? "مصروف" : "غير مصروف",
        order.shippingMode === "direct" ? "مباشر للعميل" : "تجهيز فقط",
        order.trackingNumber || "",
      ]),
    ];

    downloadCsv(`طلبات-الموردين-${fileDateStamp()}`, rows);
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "attention", label: `يحتاج قراراً (${attention.length})` },
    { key: "all", label: `الكل (${orders.length})` },
    { key: "new", label: "جديدة" },
    { key: "accepted", label: "مقبولة" },
    { key: "preparing", label: "قيد التجهيز" },
    { key: "shipped", label: "مشحونة" },
    { key: "delivered", label: "مسلّمة" },
    { key: "cancelled", label: "ملغية" },
  ];

  return (
    <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
      <div className="sp-page-head">
        <div>
          <h1>طلبات الموردين</h1>
          <p>كل طلب وُجّه لمورد، وحالته عنده، ومستحقه.</p>
        </div>
        {visible.length > 0 && (
          <button className="sp-btn sp-btn-dark" onClick={exportOrders}>
            <FileSpreadsheet size={18} /> تصدير
          </button>
        )}
      </div>

      {notice && <div className="sp-alert sp-alert-success">{notice}</div>}
      {error && <div className="sp-alert sp-alert-error">{error}</div>}

      <div className="sp-stats">
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon orange">
            <ClipboardList size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{totals.open}</div>
            <div className="sp-stat-label">قيد التنفيذ عند الموردين</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon green">
            <Wallet size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(totals.unpaid)}</div>
            <div className="sp-stat-label">
              مستحقات جاهزة للصرف ({totals.payableCount} طلب)
            </div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon purple">
            <Clock size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{formatSAR(totals.pipeline)}</div>
            <div className="sp-stat-label">تستحق بعد التسليم</div>
          </div>
        </div>
        <div className="sp-card sp-stat">
          <span className="sp-stat-icon orange">
            <AlertTriangle size={24} />
          </span>
          <div>
            <div className="sp-stat-value">{attention.length}</div>
            <div className="sp-stat-label">ينتظر قراراً منك</div>
          </div>
        </div>
      </div>

      <div className="sp-card" style={{ marginBottom: 16 }}>
        <div className="sp-grid-2">
          <div className="sp-field" style={{ marginBottom: 0 }}>
            <label>بحث</label>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="رقم طلب، مورد، أو اسم صنف"
            />
          </div>
          <div className="sp-field" style={{ marginBottom: 0 }}>
            <label>توجيه طلب يدوياً لمورديه</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={routeId}
                onChange={(event) => setRouteId(event.target.value)}
                placeholder="معرّف الطلب في قاعدة البيانات"
                dir="ltr"
              />
              <button
                className="sp-btn sp-btn-dark"
                onClick={routeManually}
                disabled={busyId === "route" || !routeId.trim()}
              >
                <Send size={16} /> توجيه
              </button>
            </div>
          </div>
        </div>
      </div>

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
            {filter === "attention" ? (
              <>
                <CheckCircle2 size={44} />
                <p>ما في شي ينتظر قرارك — كل طلبات الموردين ماشية.</p>
              </>
            ) : (
              <>
                <Search size={44} />
                <p>لا توجد طلبات مطابقة.</p>
              </>
            )}
          </div>
        ) : (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>الطلب</th>
                  <th>المورد</th>
                  <th>الأصناف</th>
                  <th>مستحقه</th>
                  <th>الشحن</th>
                  <th>التتبع</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  const settlement =
                    SETTLEMENT_META[
                      order.settlementStatus === "paid" ? "paid" : "unpaid"
                    ];
                  const busy = busyId === order.id;

                  return (
                    <tr key={order.id}>
                      <td dir="ltr" style={{ fontWeight: 700 }}>
                        {shortOrderNo(order.orderId)}
                      </td>
                      <td>
                        <Link to={`/dashboard/suppliers/${order.supplierId}`}>
                          {order.supplierName || order.supplierId}{" "}
                          <ExternalLink size={12} />
                        </Link>
                      </td>
                      <td>{order.items.length}</td>
                      <td>
                        <strong>{formatSAR(orderNetDue(order))}</strong>
                        {!!order.returnedAmount && (
                          <div style={{ fontSize: 12, color: "#b91c1c" }}>
                            مرتجع {formatSAR(order.returnedAmount)}
                          </div>
                        )}
                      </td>
                      <td>
                        {order.shippingMode === "direct" ? "مباشر للعميل" : "تجهيز فقط"}
                      </td>
                      <td dir="ltr">
                        {order.trackingNumber ? (
                          <span>
                            <Truck size={13} /> {order.trackingNumber}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <span className={`sp-badge ${meta.className}`}>
                          {meta.label}
                        </span>
                        {order.status === "delivered" && (
                          <div style={{ marginTop: 6 }}>
                            <span className={`sp-badge ${settlement.className}`}>
                              {settlement.label}
                            </span>
                          </div>
                        )}
                        {order.cancelRequest && (
                          <div
                            style={{ marginTop: 6, fontSize: 12, color: "#b45309" }}
                          >
                            إلغاء مطلوب: {order.cancelRequest.reason}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {order.cancelRequest && (
                            <>
                              <button
                                className="sp-btn sp-btn-danger sp-btn-sm"
                                onClick={() => decideCancel(order, true)}
                                disabled={busy}
                              >
                                <XCircle size={14} /> إلغاء
                              </button>
                              <button
                                className="sp-btn sp-btn-dark sp-btn-sm"
                                onClick={() => decideCancel(order, false)}
                                disabled={busy}
                              >
                                رفض الطلب
                              </button>
                            </>
                          )}
                          {order.status === "shipped" && (
                            <button
                              className="sp-btn sp-btn-primary sp-btn-sm"
                              onClick={() => confirmDelivery(order)}
                              disabled={busy}
                            >
                              <CheckCircle2 size={14} /> تأكيد التسليم
                            </button>
                          )}
                          <button
                            className="sp-btn sp-btn-ghost sp-btn-sm"
                            onClick={() => setSlipOrder(order)}
                          >
                            <Printer size={14} /> بوليصة
                          </button>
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

      {slipOrder && (
        <PackingSlip order={slipOrder} onClose={() => setSlipOrder(null)} />
      )}
    </div>
  );
};

export default SupplierOrdersAdmin;
