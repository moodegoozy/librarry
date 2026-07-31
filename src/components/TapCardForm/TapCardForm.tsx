import React, { useEffect, useRef, useState } from "react";
import "./TapCardForm.css";

/**
 * نموذج بطاقة تاب المُضمّن (Card SDK V2) — مستقل تماماً عن أي وسيلة دفع أخرى.
 * يعرض حقول البطاقة داخل صفحة الدفع مباشرة (بدون تحويل)، وعند الضغط على
 * زر الدفع تُستدعى tokenize() فيُنتج توكن يُرسل للخادم لإنشاء عملية الدفع.
 *
 * يغطي: مدى، فيزا، ماستركارد، أمريكان إكسبريس.
 * آبل باي وسيلة منفصلة تماماً — انظر TapApplePay.
 *
 * متطلب مهم للوضع المباشر (pk_live): يجب تسجيل نطاق المتجر لدى تاب عبر
 * integrations@tap.company وإلا ترفض واجهتهم تهيئة النموذج (خطأ 400).
 */

const CARD_SDK_SRC = "https://tap-sdks.b-cdn.net/card/1.0.2/index.js";
const CARD_CONTAINER_ID = "jabori-tap-card-sdk";

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`
    );
    if (existing) {
      if (existing.dataset.loaded === "1") {
        resolve();
      } else {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () =>
          reject(new Error(`فشل تحميل ${src}`))
        );
      }
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = "1";
      resolve();
    };
    script.onerror = () => reject(new Error(`فشل تحميل ${src}`));
    document.head.appendChild(script);
  });
}

interface TapCardFormProps {
  publicKey: string;
  merchantId?: string;
  amount: number;
  currency?: string;
  customer: {
    name: string;
    email: string;
    phone: { countryCode: string; number: string };
  };
  /** يُستدعى بتوكن البطاقة بعد نجاح التوكنة */
  onToken: (tokenId: string) => void;
  /** يُستدعى عند أي خطأ في النموذج أو التوكنة */
  onError?: (message: string) => void;
  /** يُستدعى عندما يصبح النموذج جاهزاً لاستقبال البيانات */
  onReady?: () => void;
}

const TapCardForm: React.FC<TapCardFormProps> = ({
  publicKey,
  merchantId,
  amount,
  currency = "SAR",
  customer,
  onToken,
  onError,
  onReady,
}) => {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const unmountRef = useRef<(() => void) | null>(null);

  // نُبقي أحدث نسخة من الاستدعاءات عبر ref — النموذج يُهيَّأ مرة واحدة
  // بينما قد تتغيّر بيانات السلة/النموذج بعدها
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const { name: customerName, email: customerEmail } = customer;
  const { countryCode, number } = customer.phone;

  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;

    const fail = (msg: string) => {
      if (cancelled) return;
      setStatus("failed");
      onErrorRef.current?.(msg);
    };

    loadScriptOnce(CARD_SDK_SRC)
      .then(() => {
        if (cancelled) return;

        const CardSDK = (window as any).CardSDK;
        if (!CardSDK?.renderTapCard) {
          fail("تعذر تحميل نموذج الدفع بالبطاقة");
          return;
        }

        try {
          const { unmount } = CardSDK.renderTapCard(CARD_CONTAINER_ID, {
            publicKey,
            merchant: { id: merchantId || "" },
            transaction: { amount, currency },
            customer: {
              name: [{ lang: "ar", first: customerName || "عميل" }],
              contact: {
                email: customerEmail,
                phone: { countryCode, number },
              },
            },
            acceptance: {
              supportedBrands: ["VISA", "MASTERCARD", "MADA", "AMERICAN_EXPRESS"],
              supportedCards: "ALL",
            },
            fields: { cardHolder: true },
            addons: {
              displayPaymentBrands: true,
              loader: true,
              saveCard: false,
            },
            interface: { locale: "ar", theme: "light" },
            onReady: () => {
              if (cancelled) return;
              setStatus("ready");
              onReadyRef.current?.();
            },
            onSuccess: (data: { id?: string }) => {
              if (data?.id) onTokenRef.current(data.id);
            },
            onError: (data: { message?: string }) => {
              console.error("Tap Card SDK error:", data);
              fail(data?.message || "تعذر التحقق من بيانات البطاقة");
            },
          });

          unmountRef.current = typeof unmount === "function" ? unmount : null;
        } catch (err) {
          console.error("Tap Card SDK render error:", err);
          fail(
            err instanceof Error ? err.message : "تعذر تحميل نموذج الدفع بالبطاقة"
          );
        }
      })
      .catch(() => fail("تعذر تحميل نموذج الدفع بالبطاقة"));

    return () => {
      cancelled = true;
      try {
        unmountRef.current?.();
      } catch {
        /* تجاهل أخطاء التفكيك */
      }
      unmountRef.current = null;
    };
  }, [
    publicKey,
    merchantId,
    amount,
    currency,
    customerName,
    customerEmail,
    countryCode,
    number,
  ]);

  return (
    <div className="tap-card-form">
      <div id={CARD_CONTAINER_ID} className="tap-card-slot" />
      {status === "loading" && (
        <p className="tap-card-loading">جاري تحميل نموذج الدفع...</p>
      )}
    </div>
  );
};

/** يبدأ توكنة البطاقة — تُستدعى من زر الدفع في صفحة الدفع */
export function tokenizeTapCard(): boolean {
  const CardSDK = (window as any).CardSDK;
  if (typeof CardSDK?.tokenize !== "function") return false;
  CardSDK.tokenize();
  return true;
}

export default TapCardForm;
