import React from "react";
import "./TapApplePay.css";

/**
 * زر آبل باي — وسيلة دفع مستقلة تماماً، عبر REST API وليس SDK.
 *
 * الآلية: ننشئ عملية دفع (Charge) بمصدر `src_apple_pay` عبر واجهة تاب،
 * وتاب تتولى تدفّق آبل باي بالكامل بشهادتها الخاصة (لا نحتاج حساب Apple
 * Developer ولا شهادات من طرفنا).
 *
 * مرجع التوثيق لقيمة المصدر:
 *   src_apple_pay — "With Apple pay, you can pay with your apple device
 *   and by using safari browser easily"
 *
 * آبل باي متاح فقط على أجهزة/متصفحات آبل، لذا نُخفي الزر تماماً على غيرها.
 */

/** آبل باي مدعوم فقط حيث تتوفر ApplePaySession (Safari / أجهزة آبل) */
function isApplePayCapable(): boolean {
  return typeof (window as any).ApplePaySession !== "undefined";
}

interface TapApplePayProps {
  /** يُستدعى عند الضغط — ينشئ عملية الدفع بمصدر src_apple_pay */
  onPay: () => void;
  disabled?: boolean;
}

const TapApplePay: React.FC<TapApplePayProps> = ({ onPay, disabled }) => {
  if (!isApplePayCapable()) return null;

  return (
    <button
      type="button"
      className="tap-apple-pay-btn"
      onClick={onPay}
      disabled={disabled}
      aria-label="الدفع عبر آبل باي"
    >
      <span className="tap-apple-pay-mark"></span>
      <span>Pay</span>
    </button>
  );
};

export default TapApplePay;
