import React, { useEffect } from "react";
import { X } from "lucide-react";
import "./TapPaymentModal.css";

/**
 * نافذة الدفع المُضمّنة — تعرض صفحة تاب الآمنة داخل الموقع بدل التحويل
 * لصفحة خارجية كاملة. العميل يبقى في موقعك طوال العملية.
 *
 * تاب تسمح بالتضمين صراحةً (X-Frame-Options: ALLOWALL، وبدون قيد
 * frame-ancestors)، وعند انتهاء الدفع تعود لصفحة الجسر tap-return.html
 * التي تُرسل النتيجة للصفحة الأم عبر postMessage.
 */

interface TapPaymentModalProps {
  /** رابط صفحة الدفع من تاب */
  url: string;
  /** إغلاق النافذة (إلغاء من العميل) */
  onClose: () => void;
}

const TapPaymentModal: React.FC<TapPaymentModalProps> = ({ url, onClose }) => {
  // منع تمرير الصفحة خلف النافذة أثناء الدفع
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // إغلاق بمفتاح Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="tap-modal-overlay" role="dialog" aria-modal="true">
      <div className="tap-modal">
        <div className="tap-modal-header">
          <span>إتمام الدفع</span>
          <button
            type="button"
            className="tap-modal-close"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        </div>
        <iframe
          className="tap-modal-frame"
          src={url}
          title="صفحة الدفع الآمنة"
          allow="payment *"
        />
        <p className="tap-modal-note">
          الدفع مؤمّن بالكامل عبر تاب — لا تُغلق النافذة قبل اكتمال العملية.
        </p>
      </div>
    </div>
  );
};

export default TapPaymentModal;
