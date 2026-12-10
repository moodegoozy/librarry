import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  CheckCircle2,
  XCircle,
  Ban,
  Truck,
  PackageCheck,
  Phone,
  Mail,
  Link as LinkIcon,
  Wallet,
  Clock,
  ArrowLeft,
} from "lucide-react";
import {
  setSupplierShippingMode,
  setSupplierStatus,
  subscribeToAllSupplierOrders,
  subscribeToSuppliers,
} from "../../services/suppliers";
import type { Supplier, SupplierOrder, SupplierStatus } from "../../types";
import { formatSAR } from "../Supplier/supplierStatus";
import { summarizeDues } from "../../utils/supplierStats";
import "../../components/SupplierLayout/SupplierPortal.css";

const STATUS_META: Record<SupplierStatus, { label: string; className: string }> = {
  pending: { label: "بانتظار الموافقة", className: "sp-badge-wait" },
  approved: { label: "معتمد", className: "sp-badge-ok" },
  suspended: { label: "موقوف", className: "sp-badge-muted" },
  rejected: { label: "مرفوض", className: "sp-badge-danger" },
};

const Suppliers: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [filter, setFilter] = useState<SupplierStatus | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [orders, setOrders] = useState<SupplierOrder[]>([]);

  useEffect(() => {
    const unsubSuppliers = subscribeToSuppliers(setSuppliers);
    const unsubOrders = subscribeToAllSupplierOrders(setOrders);
    return () => {
      unsubSuppliers();
      unsubOrders();
    };
  }, []);

  const visible = useMemo(
    () =>
      filter === "all"
        ? suppliers
        : suppliers.filter((supplier) => supplier.status === filter),
    [suppliers, filter],
  );

  const counts = useMemo(
    () => ({
      all: suppliers.length,
      pending: suppliers.filter((s) => s.status === "pending").length,
      approved: suppliers.filter((s) => s.status === "approved").length,
      suspended: suppliers.filter((s) => s.status === "suspended").length,
      rejected: suppliers.filter((s) => s.status === "rejected").length,
    }),
    [suppliers],
  );

  /** مستحقات كل مورد وطلباته المفتوحة — تظهر في بطاقته بلا دخول لملفه */
  const duesBySupplier = useMemo(() => {
    const grouped: Record<string, SupplierOrder[]> = {};

    orders.forEach((order) => {
      if (!grouped[order.supplierId]) grouped[order.supplierId] = [];
      grouped[order.supplierId].push(order);
    });

    const map: Record<
      string,
      { unpaidDue: number; pipelineDue: number; open: number; cancelRequests: number }
    > = {};

    Object.entries(grouped).forEach(([supplierId, list]) => {
      const totals = summarizeDues(list);
      map[supplierId] = {
        unpaidDue: totals.unpaidDue,
        pipelineDue: totals.pipelineDue,
        open: list.filter(
          (order) => order.status !== "delivered" && order.status !== "cancelled",
        ).length,
        cancelRequests: list.filter((order) => order.cancelRequest).length,
      };
    });

    return map;
  }, [orders]);

  const changeStatus = async (supplier: Supplier, status: SupplierStatus) => {
    let rejectionReason = "";

    if (status === "rejected") {
      rejectionReason = window.prompt("سبب الرفض (يظهر للمورد):") || "";
      if (!rejectionReason) return;
    }
    if (status === "suspended" && !window.confirm(`إيقاف «${supplier.companyName}»؟`)) {
      return;
    }

    setBusyId(supplier.id);
    setError("");
    setNotice("");

    try {
      await setSupplierStatus({ supplierId: supplier.id, status, rejectionReason });
      setNotice(
        status === "approved"
          ? `اعتمدنا «${supplier.companyName}». يقدر يدخل البوابة الآن.`
          : "حدّثنا حالة المورد.",
      );
    } catch (err) {
      setError((err as { message?: string }).message || "تعذّر تحديث الحالة");
    } finally {
      setBusyId(null);
    }
  };

  const toggleShipping = async (supplier: Supplier) => {
    const next = supplier.shippingMode === "direct" ? "prepare" : "direct";
    setBusyId(supplier.id);
    setError("");

    try {
      await setSupplierShippingMode(supplier.id, next);
      setNotice(
        next === "direct"
          ? `«${supplier.companyName}» صار يشحن للعميل مباشرة، وستظهر له بيانات الشحن في الطلبات الجديدة.`
          : `«${supplier.companyName}» صار يجهّز فقط، ولن تظهر له بيانات العملاء في الطلبات الجديدة.`,
      );
    } catch {
      setError("تعذّر تغيير طريقة الشحن");
    } finally {
      setBusyId(null);
    }
  };

  const filters: { key: SupplierStatus | "all"; label: string }[] = [
    { key: "all", label: `الكل (${counts.all})` },
    { key: "pending", label: `طلبات انضمام (${counts.pending})` },
    { key: "approved", label: `معتمدون (${counts.approved})` },
    { key: "suspended", label: `موقوفون (${counts.suspended})` },
    { key: "rejected", label: `مرفوضون (${counts.rejected})` },
  ];

  return (
    <div className="sp-shell" style={{ display: "block", background: "transparent" }}>
      <div className="sp-page-head">
        <div>
          <h1>الموردون</h1>
          <p>
            اعتمد الموردين وحدّد من يشحن للعميل مباشرة. رابط البوابة:{" "}
            <a href="/supplier" target="_blank" rel="noreferrer">
              <LinkIcon size={13} /> /supplier
            </a>
          </p>
        </div>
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
            <Users size={44} />
            <p>لا يوجد موردون في هذا القسم.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {visible.map((supplier) => {
            const meta = STATUS_META[supplier.status];
            const busy = busyId === supplier.id;
            const money = duesBySupplier[supplier.id];

            return (
              <div className="sp-card" key={supplier.id}>
                <div className="sp-page-head" style={{ marginBottom: 12 }}>
                  <div>
                    <h2 style={{ fontSize: 18, margin: "0 0 6px" }}>
                      {supplier.companyName}
                    </h2>
                    <p>
                      {supplier.ownerName}
                      {supplier.city ? ` — ${supplier.city}` : ""}
                      {supplier.commercialRegistration
                        ? ` — س.ت ${supplier.commercialRegistration}`
                        : ""}
                    </p>
                  </div>
                  <span className={`sp-badge ${meta.className}`}>{meta.label}</span>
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
                    <Phone size={14} /> <span dir="ltr">{supplier.phone}</span>
                  </span>
                  <span>
                    <Mail size={14} /> <span dir="ltr">{supplier.email}</span>
                  </span>
                  {supplier.iban ? (
                    <span>
                      آيبان: <span dir="ltr">{supplier.iban}</span>
                    </span>
                  ) : (
                    <span style={{ color: "#b91c1c" }}>آيبان غير مسجّل</span>
                  )}
                </div>

                {money && (
                  <div
                    style={{
                      display: "flex",
                      gap: 18,
                      flexWrap: "wrap",
                      fontSize: 14,
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: "1px solid rgba(12,35,64,0.08)",
                    }}
                  >
                    <span>
                      <Wallet size={14} /> جاهز للصرف:{" "}
                      <strong>{formatSAR(money.unpaidDue)}</strong>
                    </span>
                    <span>
                      <Clock size={14} /> قيد التنفيذ: {formatSAR(money.pipelineDue)}
                    </span>
                    <span>طلبات مفتوحة: {money.open}</span>
                    {money.cancelRequests > 0 && (
                      <span style={{ color: "#b45309", fontWeight: 700 }}>
                        {money.cancelRequests} طلب إلغاء ينتظر قرارك
                      </span>
                    )}
                  </div>
                )}

                <div className="sp-modal-actions">
                  <Link
                    to={`/dashboard/suppliers/${supplier.id}`}
                    className="sp-btn sp-btn-primary sp-btn-sm"
                  >
                    فتح الملف <ArrowLeft size={15} />
                  </Link>
                  {supplier.status !== "approved" && (
                    <button
                      className="sp-btn sp-btn-primary sp-btn-sm"
                      onClick={() => changeStatus(supplier, "approved")}
                      disabled={busy}
                    >
                      <CheckCircle2 size={15} /> اعتماد
                    </button>
                  )}
                  {supplier.status === "approved" && (
                    <>
                      <button
                        className="sp-btn sp-btn-dark sp-btn-sm"
                        onClick={() => toggleShipping(supplier)}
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
                        onClick={() => changeStatus(supplier, "suspended")}
                        disabled={busy}
                      >
                        <Ban size={15} /> إيقاف
                      </button>
                    </>
                  )}
                  {supplier.status === "pending" && (
                    <button
                      className="sp-btn sp-btn-danger sp-btn-sm"
                      onClick={() => changeStatus(supplier, "rejected")}
                      disabled={busy}
                    >
                      <XCircle size={15} /> رفض
                    </button>
                  )}
                </div>

                {supplier.rejectionReason && (
                  <div className="sp-alert sp-alert-error" style={{ marginTop: 12 }}>
                    سبب الرفض: {supplier.rejectionReason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Suppliers;
