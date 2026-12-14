import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import {
  MapPin,
  CreditCard,
  Truck,
  ShoppingBag,
  ArrowRight,
  Check,
  Loader,
  AlertCircle,
  Clock,

} from "lucide-react";
import { useStore } from "../../store/useStore";
import {
  addOrder,
  getSettings,
  getProductsByIds,
} from "../../services/firestore";
import { calculateShipping, cartNeedsShipping } from "../../utils/shipping";
import { isUnlimitedStock } from "../../utils/stock";
import type { CartItem } from "../../types";
import { createTamaraCheckout, authorizeTamaraOrder } from "../../services/tamara";
import { createTabbyCheckout, captureTabbyPayment } from "../../services/tabby";
import {
  createTapCharge,
  getTapChargeStatus,
  getTapPublicKey,
} from "../../services/tap";
import { createNeoleapPayment } from "../../services/neoleap";
import Header from "../../components/Header/Header";
import Footer from "../../components/Footer/Footer";
import PhoneAuth from "../../components/PhoneAuth/PhoneAuth";
import TapCardForm, {
  tokenizeTapCard,
} from "../../components/TapCardForm/TapCardForm";
import TapApplePay from "../../components/TapApplePay/TapApplePay";
import TapPaymentModal from "../../components/TapPaymentModal/TapPaymentModal";
import tabbyLogo from "../../assets/payments/tabby.svg";
import "./Checkout.css";

/**
 * التحقق من المخزون وقت الطلب. نقرأ مستندات منتجات السلة مباشرة بدل الاعتماد
 * على نسخة محمّلة في الذاكرة — أدق (المخزون قد يكون تغيّر) وأخف (عدد عناصر
 * السلة فقط). عند فشل القراءة نسمح بالمتابعة: المشغّل يخصم المخزون لاحقاً،
 * وحجب الطلب بسبب عطل شبكة أسوأ من تمريره.
 *
 * المنتج الواحد قد يشغل أكثر من سطر (خيارات مختلفة)، والمشغّل يخصم كل الأسطر
 * من مخزون المنتج الواحد — فنقارن مجموع أسطره لا كل سطر وحده، وإلا مرّ طلب
 * ٣ + ٣ على مخزون ٥. مخزون الخيار نفسه لا يُفحص: لا شيء يُنقصه عند البيع، وCJ
 * يسجّله صفراً حين لا يُستعلم عن مخزونه، ففحصه كان سيحجب بيعاً صحيحاً.
 * والكمية غير المحدودة (UNLIMITED_STOCK فأكثر) تمرّ دائماً.
 */
const findStockErrors = async (cart: CartItem[]): Promise<string[]> => {
  try {
    const wanted = new Map<string, { name: string; quantity: number }>();
    for (const item of cart) {
      const entry = wanted.get(item.product.id);
      if (entry) entry.quantity += item.quantity;
      else wanted.set(item.product.id, { name: item.product.name, quantity: item.quantity });
    }

    const fresh = await getProductsByIds([...wanted.keys()]);
    const byId = new Map(fresh.map((p) => [p.id, p]));

    return [...wanted].flatMap(([id, { name, quantity }]) => {
      const current = byId.get(id);
      if (!current) return [];
      const stock = Number(current.stock) || 0;
      if (isUnlimitedStock(stock) || stock >= quantity) return [];
      return [`${name}: متوفر ${Math.max(0, stock)} فقط (طلبت ${quantity})`];
    });
  } catch (error) {
    console.error("Stock check failed:", error);
    return [];
  }
};

interface ShippingSettings {
  freeShippingThreshold: number;
  defaultShippingCost: number;
  enableFreeShipping: boolean;
  estimatedDays: string;
}

interface PaymentMethod {
  id: string;
  name: string;
  enabled: boolean;
}

const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { cart, user, clearCart, getCartTotal, categories } = useStore();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [completedOrderId, setCompletedOrderId] = useState<string | null>(null);
  const [tamaraProcessing, setTamaraProcessing] = useState(false);
  const [paidWithTamara, setPaidWithTamara] = useState(false);
  const [tabbyProcessing, setTabbyProcessing] = useState(false);
  const [paidWithTabby, setPaidWithTabby] = useState(false);
  const [tapProcessing, setTapProcessing] = useState(false);
  const [paidWithTap, setPaidWithTap] = useState(false);
  const [tapError, setTapError] = useState<string | null>(null);
  // إعدادات تاب العامة (مفتاح عام + معرّف تاجر) لتحميل النموذج المُضمّن
  const [tapConfig, setTapConfig] = useState<{ publicKey: string; merchantId: string } | null>(null);
  // جاهزية نموذج البطاقة المُضمّن — إن فشل نستخدم صفحة تاب المستضافة كبديل
  const [tapCardReady, setTapCardReady] = useState(false);
  const [tapCardFailed, setTapCardFailed] = useState(false);
  // آبل باي متاح فقط على أجهزة/متصفحات آبل
  const isApplePayDevice =
    typeof window !== "undefined" &&
    typeof (window as any).ApplePaySession !== "undefined";
  // نافذة الدفع المُضمّنة (بدل التحويل لصفحة خارجية)
  const [tapModalUrl, setTapModalUrl] = useState<string | null>(null);
  const tapOrderRefRef = useRef<string | null>(null);
  // نيوليب تبقى مخفية حتى تُفعَّل من لوحة التحكم، فلا تظهر للعملاء قبل
  // التأكد من نجاح أول عملية حقيقية عليها.
  const [neoleapEnabled, setNeoleapEnabled] = useState(false);
  const [neoleapProcessing, setNeoleapProcessing] = useState(false);
  const [paidWithNeoleap, setPaidWithNeoleap] = useState(false);
  const isSubmitting =
    loading ||
    tamaraProcessing ||
    tabbyProcessing ||
    tapProcessing ||
    neoleapProcessing;
  const [shippingSettings, setShippingSettings] = useState<ShippingSettings>({
    freeShippingThreshold: 200,
    defaultShippingCost: 25,
    enableFreeShipping: true,
    estimatedDays: "3-5",
  });

  const paymentMethods = useMemo<PaymentMethod[]>(
    () => [
      { id: "cash", name: "الدفع عند الاستلام", enabled: true },
      { id: "bank", name: "التحويل البنكي", enabled: true },
      { id: "tamara", name: "تمارا - قسّمها على 3", enabled: true },
      { id: "tabby", name: "تابي - قسّمها على 4", enabled: true },
      { id: "tap", name: "مدى / بطاقة / محفظة (تاب)", enabled: true },
      {
        id: "neoleap",
        name: "مدى / بطاقة ائتمانية (نيوليب)",
        enabled: neoleapEnabled,
      },
    ],
    [neoleapEnabled],
  );
  const [bankSettings, setBankSettings] = useState({
    bankName: "",
    accountName: "",
    iban: "",
    note: "",
  });
  const [ibanCopied, setIbanCopied] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    city: "",
    district: "",
    street: "",
    building: "",
    nationalAddress: "",
    notes: "",
    paymentMethod: "cash",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // جلب الإعدادات من Firestore
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const settings = await getSettings();
        if (settings) {
          if (settings.shipping) {
            setShippingSettings(settings.shipping);
          }
          if (settings.bank) {
            setBankSettings(settings.bank);
          }
          // مفاتيح نيوليب محفوظة في مستند محمي؛ هنا نقرأ حالة التفعيل فقط
          const payments = (settings as { payments?: { neoleapEnabled?: boolean } })
            .payments;
          setNeoleapEnabled(payments?.neoleapEnabled === true);
          // نتجاهل إعدادات الدفع من Firestore ونستخدم الافتراضية مع البطاقة مفعّلة
          // لأن Firestore فيه بيانات قديمة
        }
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();
  }, []);

  // جلب المفتاح العام لتاب (لتحميل نموذج البطاقة المُضمّن وزر آبل باي)
  useEffect(() => {
    if (!user) return;
    getTapPublicKey()
      .then(setTapConfig)
      .catch((error) => {
        // بدون المفتاح العام نكتفي بصفحة تاب المستضافة
        console.error("Error fetching Tap public key:", error);
        setTapCardFailed(true);
      });
  }, [user]);

  // تعبئة بيانات المستخدم
  useEffect(() => {
    if (user) {
      // القصّ هنا لا في maxLength: السمة تقيّد ما يكتبه المستخدم بيده
      // ولا تمسّ قيمة تضعها React في value. والعنوان المحفوظ في الملف
      // الشخصي غير محدود الطول، وتمارا وتابي تسحبان المال قبل إنشاء
      // الطلب — فعنوان قديم طويل يعني عميلاً مخصوماً بلا طلب.
      const saved = user.addresses?.[0];

      setFormData((prev) => ({
        ...prev,
        fullName: (user.name || "").slice(0, 100),
        phone: (user.phone || "").slice(0, 20),
        city: (saved?.city || "").slice(0, 60),
        district: (saved?.district || "").slice(0, 60),
        street: (saved?.street || "").slice(0, 160),
        building: (saved?.building || "").slice(0, 40),
        nationalAddress: (saved?.nationalAddress || "").slice(0, 60),
      }));
    }
  }, [user]);

  /**
   * خطأ في تأكيد دفعة تمارا/تابي. الفرق بين الحالتين هو كل شيء:
   *  - رفض قبل السحب (failed-precondition / invalid-argument): لم يُخصم
   *    شيء، فنُعيده إلى صفحة الشراء بسلّته كما هي ليُعيد المحاولة.
   *  - أي خطأ آخر: المال قد يكون انتقل والطلب محفوظ على الخادم (يُكمله
   *    المسح الدوري). إرجاعه إلى زر الدفع هنا = خصم ثانٍ وطلب ثانٍ، فنُفرّغ
   *    السلّة ونُرسله إلى "طلباتي" ونعطيه رقم المرجع.
   */
  const handleBnplError = useCallback(
    (error: unknown, gateway: string, reference: string) => {
      const code = (error as { code?: string })?.code || "";
      console.error(`Error processing ${gateway} payment:`, error);

      if (
        code === "functions/failed-precondition" ||
        code === "functions/invalid-argument" ||
        code === "functions/permission-denied"
      ) {
        alert(
          `لم تُعتمد عملية الدفع عبر ${gateway}، ولم يُخصم أي مبلغ. يمكنك المحاولة مرة أخرى.`
        );
        navigate("/checkout", { replace: true });
        return;
      }

      // الخادم يؤكّد الدفعة الآن (المسح الدوري مثلاً). لا نُفرّغ السلّة:
      // قد لا يكون شيء قد انتقل، ولا نُعيده إلى زر الدفع: قد يكون انتقل.
      if (code === "functions/aborted") {
        alert(
          `جارٍ تأكيد دفعتك. سيظهر الطلب برقم ${reference} في "طلباتي" خلال دقائق — لا تدفع مرة أخرى.`
        );
        navigate("/account", { replace: true });
        return;
      }

      clearCart();
      alert(
        `تعذّر إكمال تأكيد الدفع. إن تم خصم المبلغ فطلبك محفوظ لدينا برقم ${reference} ` +
          `وسيظهر في "طلباتي" قريباً — لا تدفع مرة أخرى، وتواصل معنا بهذا الرقم إن لم يظهر.`
      );
      navigate("/account", { replace: true });
    },
    [clearCart, navigate]
  );

  // التعامل مع العودة من Tamara
  const tamaraProcessedRef = useRef<string | null>(null);
  useEffect(() => {
    const handleTamaraCallback = async () => {
      const tamaraOrderId = searchParams.get("tamara_order_id");
      const paymentStatus = searchParams.get("paymentStatus");
      const pendingOrder = searchParams.get("order_ref");

      if (tamaraOrderId && paymentStatus === "approved" && pendingOrder) {
        // نعالج كل عملية مرة واحدة فقط (نتجنّب طلبات مكررة أو رسائل خطأ زائفة)
        if (tamaraProcessedRef.current === tamaraOrderId) return;
        tamaraProcessedRef.current = tamaraOrderId;

        setTamaraProcessing(true);
        setStep(2);

        try {
          // النسخة المحفوظة تُقرأ قبل النداء وتُرفع معه: لدفعة بدأت قبل
          // نشر هذا المسار لا يوجد orderData على الخادم، والتحقّق منها
          // يجب أن يقع قبل سحب المال لا بعده.
          const savedOrderData = localStorage.getItem(`tamara_order_${pendingOrder}`);

          // الخادم هو من يُنشئ الطلب الآن، من المستند المعلّق المكتوب
          // قبل التحويل. فلا يبقى للمتصفح أن يُنشئ طلباً بعد سحب المال.
          const authorizeResult = await authorizeTamaraOrder(
            tamaraOrderId,
            pendingOrder,
            savedOrderData ? JSON.parse(savedOrderData) : undefined
          );
          console.log("Tamara authorize result:", authorizeResult);

          const orderId = authorizeResult.orderId || pendingOrder;

          // تنظيف البيانات المحفوظة
          localStorage.removeItem(`tamara_order_${pendingOrder}`);

          setCompletedOrderId(orderId);
          setOrderPlaced(true);
          setPaidWithTamara(true);
          clearCart();
          setStep(3);

          // إزالة معاملات URL
          navigate("/checkout", { replace: true });
        } catch (error) {
          handleBnplError(error, "تمارا", pendingOrder);
        } finally {
          setTamaraProcessing(false);
        }
      } else if (paymentStatus === "declined" || paymentStatus === "failed") {
        alert("تم رفض الدفع من تمارا. يرجى المحاولة مرة أخرى.");
        navigate("/checkout", { replace: true });
      }
    };

    handleTamaraCallback();
  }, [searchParams, clearCart, navigate, handleBnplError]);

  // التعامل مع العودة من Tabby
  const tabbyProcessedRef = useRef<string | null>(null);
  useEffect(() => {
    const handleTabbyCallback = async () => {
      const tabbyPaymentId = searchParams.get("payment_id");
      const tabbyStatus = searchParams.get("status");
      const pendingOrder = searchParams.get("order_ref");

      if (tabbyPaymentId && tabbyStatus === "AUTHORIZED" && pendingOrder) {
        // نعالج كل عملية مرة واحدة فقط (نتجنّب طلبات مكررة أو رسائل خطأ زائفة)
        if (tabbyProcessedRef.current === tabbyPaymentId) return;
        tabbyProcessedRef.current = tabbyPaymentId;

        setTabbyProcessing(true);
        setStep(2);

        try {
          // تُقرأ قبل النداء وتُرفع معه — انظر تعليق تمارا أعلاه
          const savedOrderData = localStorage.getItem(`tabby_order_${pendingOrder}`);

          const captureResult = await captureTabbyPayment(
            tabbyPaymentId,
            pendingOrder,
            savedOrderData ? JSON.parse(savedOrderData) : undefined
          );
          console.log("Tabby capture result:", captureResult);

          const orderId = captureResult.orderId || pendingOrder;

          // تنظيف البيانات المحفوظة
          localStorage.removeItem(`tabby_order_${pendingOrder}`);

          setCompletedOrderId(orderId);
          setOrderPlaced(true);
          setPaidWithTabby(true);
          clearCart();
          setStep(3);

          // إزالة معاملات URL
          navigate("/checkout", { replace: true });
        } catch (error) {
          handleBnplError(error, "تابي", pendingOrder);
        } finally {
          setTabbyProcessing(false);
        }
      } else if (tabbyStatus === "REJECTED" || tabbyStatus === "EXPIRED") {
        alert("تم رفض الدفع من تابي. يرجى المحاولة مرة أخرى.");
        navigate("/checkout", { replace: true });
      }
    };

    handleTabbyCallback();
  }, [searchParams, clearCart, navigate, handleBnplError]);

  // التعامل مع العودة من Tap
  const tapProcessedRef = useRef<string | null>(null);
  useEffect(() => {
    const handleTapCallback = async () => {
      const tapChargeId = searchParams.get("tap_id");
      const pendingOrder = searchParams.get("order_ref");

      // نتأكد أنها عودة من تاب (وليست من تابي التي تستخدم status/payment_id)
      // لا نشترط تحميل user لأن userId محفوظ ضمن بيانات الطلب — نتجنّب فقدان الطلب
      // عند عدم اكتمال إعادة تهيئة تسجيل الدخول بعد العودة من صفحة تاب.
      if (tapChargeId && pendingOrder && !searchParams.get("payment_id")) {
        // نعالج كل عملية دفع مرة واحدة فقط
        if (tapProcessedRef.current === tapChargeId) return;
        tapProcessedRef.current = tapChargeId;

        setTapProcessing(true);
        setStep(2);

        try {
          // الخادم يتحقق من الدفع فعلياً ويُنشئ/يُعلّم الطلب مدفوعاً عند النجاح
          // (لا نُنشئ الطلب من المتصفح — أكثر أماناً وموثوقية).
          const statusResult = await getTapChargeStatus(tapChargeId, pendingOrder);
          console.log("Tap status result:", statusResult);

          if (statusResult.status !== "CAPTURED") {
            alert("لم يكتمل الدفع عبر تاب. يرجى المحاولة مرة أخرى.");
            navigate("/checkout", { replace: true });
            setTapProcessing(false);
            return;
          }

          setOrderPlaced(true);
          setPaidWithTap(true);
          clearCart();

          // الطلب أصبح مدفوعاً — نرجّع العميل لصفحة "طلباتي"
          alert("تم الدفع بنجاح ✓");
          navigate("/account?tab=orders", { replace: true });
        } catch (error) {
          console.error("Error processing Tap payment:", error);
          // حتى لو فشل التحقق هنا، الـ webhook سيُسجّل الطلب مدفوعاً في الخادم
          alert(
            "إذا تم خصم المبلغ فطلبك مسجّل وسيظهر في طلباتي خلال لحظات."
          );
          navigate("/account?tab=orders", { replace: true });
        } finally {
          setTapProcessing(false);
        }
      }
    };

    handleTapCallback();
  }, [searchParams, clearCart, navigate]);

  // التعامل مع العودة من نيوليب — الخادم أنشأ الطلب مسبقاً بعد تأكيد الدفع،
  // فنكتفي هنا بإبلاغ العميل وتفريغ السلة.
  const neoleapProcessedRef = useRef<string | null>(null);
  useEffect(() => {
    const status = searchParams.get("neoleap");
    const reference = searchParams.get("ref") || "";
    if (!status) return;

    if (neoleapProcessedRef.current === `${status}:${reference}`) return;
    neoleapProcessedRef.current = `${status}:${reference}`;

    if (status === "success") {
      setOrderPlaced(true);
      setPaidWithNeoleap(true);
      setCompletedOrderId(reference || null);
      clearCart();
      alert("تم الدفع بنجاح ✓");
      navigate("/account?tab=orders", { replace: true });
      return;
    }

    alert("لم تكتمل عملية الدفع. لم يُخصم أي مبلغ، وتقدر تحاول مرة أخرى.");
    navigate("/checkout", { replace: true });
  }, [searchParams, clearCart, navigate]);

  // التحقق من تسجيل الدخول — لا نُحوّل إذا زائر، نعرض له OTP
  const [showGuestAuth, setShowGuestAuth] = useState(false);

  // التحقق من السلة
  useEffect(() => {
    if (cart.length === 0 && !orderPlaced && !tamaraProcessing && !tabbyProcessing && !tapProcessing && !loading) {
      navigate("/cart");
    }
  }, [cart, navigate, orderPlaced, tamaraProcessing, tabbyProcessing, tapProcessing, loading]);

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);
  };

  const subtotal = getCartTotal();
  const needsShipping = cartNeedsShipping(cart, categories);
  const shipping = calculateShipping(
    cart,
    categories,
    shippingSettings,
    subtotal,
  );
  const total = subtotal + shipping;

  const validateStep1 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) newErrors.fullName = "الاسم مطلوب";
    if (!formData.phone.trim()) newErrors.phone = "رقم الجوال مطلوب";
    else if (!/^05\d{8}$/.test(formData.phone))
      newErrors.phone = "رقم جوال غير صحيح";
    if (!formData.city.trim()) newErrors.city = "المدينة مطلوبة";
    if (!formData.district.trim()) newErrors.district = "الحي مطلوب";
    if (!formData.street.trim()) newErrors.street = "الشارع مطلوب";

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNextStep = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    }
  };

  // معالجة الدفع بتمارا
  const handleTamaraPayment = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (isSubmitting) return;
    setTamaraProcessing(true);

    try {
      // التحقق من توفر المخزون
      const stockErrors = await findStockErrors(cart);
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n")
        );
        setTamaraProcessing(false);
        return;
      }

      const orderReference = generateOrderId();

      // تجهيز بيانات الطلب للحفظ
      const orderDataToSave = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        shippingAddress: `${formData.city}، ${formData.district}، ${formData.street}${formData.building ? `، مبنى ${formData.building}` : ""}${formData.nationalAddress ? `، العنوان الوطني: ${formData.nationalAddress}` : ""}`,
        address: {
          fullName: formData.fullName,
          phone: formData.phone,
          city: formData.city,
          district: formData.district,
          street: formData.street,
          building: formData.building,
          nationalAddress: formData.nationalAddress,
        },
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // نسخة احتياطية في المتصفح. المصدر الموثوق صار المستند المعلّق
      // على الخادم (orderData أدناه) — وهذه تُستعمل فقط إن كانت الدفعة
      // قد بدأت قبل نشر المسار الجديد.
      localStorage.setItem(`tamara_order_${orderReference}`, JSON.stringify(orderDataToSave));

      // إنشاء عنوان العودة الحالي
      const baseUrl = window.location.origin;

      // تجهيز عناصر الطلب لتمارا
      const tamaraItems = cart.map((item) => ({
        reference_id: item.product.id,
        name: item.product.name,
        quantity: item.quantity,
        unit_price: item.product.price,
        image_url: item.product.images[0] || undefined,
      }));

      // تقسيم الاسم
      const nameParts = formData.fullName.trim().split(" ");
      const firstName = nameParts[0] || formData.fullName;
      const lastName = nameParts.slice(1).join(" ") || firstName;

      // إنشاء جلسة الدفع
      const checkoutResult = await createTamaraCheckout({
        orderReferenceId: orderReference,
        totalAmount: total,
        currency: "SAR",
        items: tamaraItems,
        consumer: {
          first_name: firstName,
          last_name: lastName,
          email: user.email,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shippingAddress: {
          first_name: firstName,
          last_name: lastName,
          line1: `${formData.district}، ${formData.street}`,
          city: formData.city,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shippingAmount: shipping,
        successUrl: `${baseUrl}/checkout?paymentStatus=approved&order_ref=${orderReference}`,
        failureUrl: `${baseUrl}/checkout?paymentStatus=failed&order_ref=${orderReference}`,
        cancelUrl: `${baseUrl}/checkout?paymentStatus=cancelled&order_ref=${orderReference}`,
        description: `طلب من جبوري للإلكترونيات #${orderReference}`,
        // الطلب يُحفظ على الخادم قبل أن يغادر العميل إلى تمارا، فيُنشأ
        // هناك بعد التأكيد: لا عميل مخصوم بلا طلب.
        orderData: orderDataToSave,
      });

      // توجيه المستخدم لصفحة تمارا
      window.location.href = checkoutResult.checkout_url;
    } catch (error: any) {
      console.error("Error creating Tamara checkout:", error);
      alert(`حدث خطأ أثناء إنشاء جلسة الدفع: ${error.message || "خطأ غير معروف"}`);
      setTamaraProcessing(false);
    }
  };

  // معالجة الدفع بتابي
  const handleTabbyPayment = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (isSubmitting) return;
    setTabbyProcessing(true);

    try {
      // التحقق من توفر المخزون
      const stockErrors = await findStockErrors(cart);
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n")
        );
        setTabbyProcessing(false);
        return;
      }

      const orderReference = generateOrderId();

      // تجهيز بيانات الطلب للحفظ
      const orderDataToSave = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        shippingAddress: `${formData.city}، ${formData.district}، ${formData.street}${formData.building ? `، مبنى ${formData.building}` : ""}${formData.nationalAddress ? `، العنوان الوطني: ${formData.nationalAddress}` : ""}`,
        address: {
          fullName: formData.fullName,
          phone: formData.phone,
          city: formData.city,
          district: formData.district,
          street: formData.street,
          building: formData.building,
          nationalAddress: formData.nationalAddress,
        },
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // نسخة احتياطية في المتصفح. المصدر الموثوق صار المستند المعلّق
      // على الخادم (orderData أدناه).
      localStorage.setItem(`tabby_order_${orderReference}`, JSON.stringify(orderDataToSave));

      // إنشاء عنوان العودة الحالي
      const baseUrl = window.location.origin;

      // تجهيز عناصر الطلب لتابي
      const tabbyItems = cart.map((item) => ({
        title: item.product.name,
        quantity: item.quantity,
        unit_price: item.product.price.toFixed(2),
        category: "Electronics",
        reference_id: item.product.id,
        image_url: item.product.images[0] || undefined,
      }));

      // إنشاء جلسة الدفع
      const checkoutResult = await createTabbyCheckout({
        order_reference_id: orderReference,
        amount: total.toFixed(2),
        currency: "SAR",
        items: tabbyItems,
        buyer: {
          name: formData.fullName,
          email: user.email,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shipping_address: {
          city: formData.city,
          address: `${formData.district}، ${formData.street}`,
          zip: formData.nationalAddress || "00000",
        },
        success_url: `${baseUrl}/checkout?status=AUTHORIZED&order_ref=${orderReference}`,
        cancel_url: `${baseUrl}/checkout?status=REJECTED&order_ref=${orderReference}`,
        failure_url: `${baseUrl}/checkout?status=REJECTED&order_ref=${orderReference}`,
        description: `طلب من جبوري للإلكترونيات #${orderReference}`,
        // الطلب يُحفظ على الخادم قبل أن يغادر العميل إلى تابي
        orderData: orderDataToSave,
      });

      console.log("Tabby checkout result:", JSON.stringify(checkoutResult, null, 2));

      // التحقق من حالة الجلسة
      if (checkoutResult.status === "rejected") {
        const rejectionReason = checkoutResult.rejection_reason || "غير مؤهل للدفع عبر تابي";
        console.error("Tabby checkout rejected:", rejectionReason);
        throw new Error(`تم رفض طلب الدفع من تابي: ${rejectionReason}`);
      }

      // توجيه المستخدم لصفحة تابي - محاولة عدة مسارات للحصول على الرابط
      const checkoutUrl = 
        checkoutResult.configuration?.available_products?.installments?.[0]?.web_url ||
        checkoutResult.configuration?.available_products?.pay_later?.[0]?.web_url ||
        checkoutResult.web_url ||
        checkoutResult.checkout_url;
      
      if (!checkoutUrl) {
        console.error("No checkout URL found in response:", checkoutResult);
        // محاولة عرض معلومات أكثر عن الاستجابة
        const availableProducts = checkoutResult.configuration?.available_products;
        if (availableProducts) {
          console.log("Available products:", JSON.stringify(availableProducts, null, 2));
        }
        throw new Error("لم يتم الحصول على رابط الدفع من تابي. قد يكون المبلغ أو بيانات العميل غير مؤهلة.");
      }
      
      window.location.href = checkoutUrl;
    } catch (error: any) {
      console.error("Error creating Tabby checkout:", error);
      alert(`حدث خطأ أثناء إنشاء جلسة الدفع بتابي: ${error.message || "خطأ غير معروف"}`);
      setTabbyProcessing(false);
    }
  };

  // التحقق من المخزون قبل بدء أي دفع بتاب (بطاقة أو آبل باي)
  const checkTapStock = async (): Promise<boolean> => {
    const stockErrors = await findStockErrors(cart);
    if (stockErrors.length > 0) {
      alert(
        "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n")
      );
      return false;
    }
    return true;
  };

  // زر الدفع بالبطاقة:
  // - إن كان النموذج المُضمّن جاهزاً → نُوكِّن البطاقة داخل الصفحة (بدون تحويل)
  // - إن تعذّر تحميله (نطاق غير مُسجَّل لدى تاب مثلاً) → نستخدم صفحة تاب المستضافة
  const handleTapPayClick = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (isSubmitting) return;
    if (!(await checkTapStock())) return;

    setTapError(null);

    if (tapCardReady && tokenizeTapCard()) {
      setTapProcessing(true);
      return;
    }

    // بديل آمن: صفحة تاب المستضافة للبطاقات فقط (آبل باي له زره المنفصل)
    void handleTapToken("src_card");
  };

  // آبل باي — مسار REST مستقل تماماً: تاب تتولّى التدفّق بشهادتها الخاصة
  const handleApplePayClick = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (isSubmitting) return;
    if (!(await checkTapStock())) return;

    setTapError(null);
    void handleTapToken("src_apple_pay");
  };

  // التحقق من نتيجة الدفع بعد عودة نافذة الدفع المُضمّنة
  const finalizeTapPayment = async (chargeId: string, orderRef: string) => {
    setTapModalUrl(null);
    setTapProcessing(true);

    try {
      const statusResult = await getTapChargeStatus(chargeId, orderRef);
      console.log("Tap status result:", statusResult);

      if (statusResult.status !== "CAPTURED") {
        setTapProcessing(false);
        setTapError("لم يكتمل الدفع. يرجى المحاولة مرة أخرى.");
        return;
      }

      setOrderPlaced(true);
      setPaidWithTap(true);
      clearCart();
      alert("تم الدفع بنجاح ✓");
      navigate("/account?tab=orders", { replace: true });
    } catch (error) {
      console.error("Error verifying Tap payment:", error);
      // الـ webhook يُسجّل الطلب مدفوعاً في الخادم حتى لو فشل التحقق هنا
      alert("إذا تم خصم المبلغ فطلبك مسجّل وسيظهر في طلباتي خلال لحظات.");
      navigate("/account?tab=orders", { replace: true });
    } finally {
      setTapProcessing(false);
    }
  };

  // استقبال نتيجة الدفع من صفحة الجسر داخل النافذة المُضمّنة
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // نقبل الرسائل من نطاقنا فقط
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.source !== "jabori-tap-return") return;

      const chargeId = data.tap_id || "";
      const orderRef = data.order_ref || tapOrderRefRef.current || "";
      if (!chargeId) {
        setTapModalUrl(null);
        setTapProcessing(false);
        setTapError("لم يكتمل الدفع. يرجى المحاولة مرة أخرى.");
        return;
      }

      void finalizeTapPayment(chargeId, orderRef);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  // إغلاق نافذة الدفع يدوياً (إلغاء من العميل)
  const handleTapModalClose = () => {
    setTapModalUrl(null);
    setTapProcessing(false);
    tapOrderRefRef.current = null;
  };

  // فشل نموذج البطاقة المُضمّن — لا يُعطّل الدفع، نتحوّل للبديل المستضاف
  const handleTapCardError = (message: string) => {
    console.error("Tap card form unavailable:", message);
    setTapCardFailed(true);
    setTapCardReady(false);
    setTapProcessing(false);
  };

  // يُنشئ عملية الدفع في الخادم: بتوكن بطاقة إن وُجد، وإلا يُرجع رابط صفحة تاب
  const handleTapToken = async (tokenId: string) => {
    if (!user) return;
    if (!(await checkTapStock())) {
      setTapProcessing(false);
      return;
    }

    setTapError(null);
    setTapProcessing(true);

    try {
      const orderReference = generateOrderId();

      // تجهيز بيانات الطلب للحفظ
      const orderDataToSave = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        shippingAddress: `${formData.city}، ${formData.district}، ${formData.street}${formData.building ? `، مبنى ${formData.building}` : ""}${formData.nationalAddress ? `، العنوان الوطني: ${formData.nationalAddress}` : ""}`,
        address: {
          fullName: formData.fullName,
          phone: formData.phone,
          city: formData.city,
          district: formData.district,
          street: formData.street,
          building: formData.building,
          nationalAddress: formData.nationalAddress,
        },
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const baseUrl = window.location.origin;

      // إنشاء عملية الدفع (Charge) بالتوكن الناتج عن نموذج البطاقة/آبل باي —
      // الخادم يُنشئ الطلب بأمان بعد تأكيد الدفع فعلياً (عبر الـ webhook أو التحقق أدناه)
      const chargeResult = await createTapCharge({
        order_reference_id: orderReference,
        amount: total.toFixed(2),
        currency: "SAR",
        customer: {
          name: formData.fullName,
          email: user.email,
          phone: formData.phone,
        },
        // صفحة جسر خفيفة: تُرسل النتيجة لنافذة الدفع المُضمّنة، أو تُحوّل
        // لصفحة الدفع إن فُتحت كصفحة كاملة (بديل احتياطي)
        redirect_url: `${baseUrl}/tap-return.html?order_ref=${orderReference}`,
        description: `طلب من جبوري للإلكترونيات #${orderReference}`,
        orderData: orderDataToSave,
        // توكن البطاقة إن وُجد، وإلا معرّف المصدر (src_card / src_apple_pay)
        source_id: tokenId || undefined,
      });

      console.log("Tap charge result:", JSON.stringify(chargeResult, null, 2));

      if (chargeResult.status === "CAPTURED") {
        // اكتمل الدفع فوراً بدون الحاجة لتحقق إضافي — نتحقق من الخادم لضمان
        // إنشاء الطلب فعلياً (نفس آلية العودة من التحقق الإضافي أدناه)
        const statusResult = await getTapChargeStatus(chargeResult.id || "", orderReference);
        console.log("Tap status result:", statusResult);

        if (statusResult.status !== "CAPTURED") {
          throw new Error("لم يكتمل الدفع عبر تاب. يرجى المحاولة مرة أخرى.");
        }

        setOrderPlaced(true);
        setPaidWithTap(true);
        clearCart();
        alert("تم الدفع بنجاح ✓");
        navigate("/account?tab=orders", { replace: true });
        setTapProcessing(false);
        return;
      }

      if (chargeResult.redirect_url) {
        // آبل باي لا يعمل داخل إطار مختلف النطاق: آبل تتحقق من نطاق الصفحة
        // الأعلى، فلو عُرضت صفحة تاب داخل نافذتنا يصبح النطاق الأعلى نطاق
        // متجرنا — غير المسجّل لدى آبل تحت شهادة تاب — فتُرفض الجلسة.
        //
        // نُحوّل تحويلاً كاملاً في حالتين:
        //   1. الدفع بآبل باي صراحةً (src_apple_pay)
        //   2. أي دفع على جهاز آبل — لأن صفحة تاب المستضافة تعرض زر آبل باي
        //      ضمن خياراتها، ولو ظهر داخل نافذتنا لفشل عند الضغط عليه.
        if (tokenId === "src_apple_pay" || isApplePayDevice) {
          window.location.href = chargeResult.redirect_url;
          return;
        }

        // باقي الوسائل (بطاقة/3D Secure) تُعرض داخل الموقع دون مغادرة المتجر
        tapOrderRefRef.current = orderReference;
        setTapModalUrl(chargeResult.redirect_url);
        return;
      }

      throw new Error(
        chargeResult.status
          ? `لم يكتمل الدفع (الحالة: ${chargeResult.status}). يرجى المحاولة مرة أخرى.`
          : "لم يكتمل الدفع. يرجى المحاولة مرة أخرى."
      );
    } catch (error: any) {
      console.error("Error creating Tap charge:", error);
      setTapError(error.message || "خطأ غير معروف");
      alert(`حدث خطأ أثناء إتمام الدفع بتاب: ${error.message || "خطأ غير معروف"}`);
      setTapProcessing(false);
    }
  };

  /**
   * الدفع عبر نيوليب: نحفظ بيانات الطلب في الخادم ثم نحوّل العميل لصفحة
   * البوابة. الطلب نفسه لا يُنشأ هنا — الخادم ينشئه بعد تأكيد الدفع.
   */
  const handleNeoleapPayment = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (isSubmitting) return;

    setNeoleapProcessing(true);

    try {
      const stockErrors = await findStockErrors(cart);
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n"),
        );
        setNeoleapProcessing(false);
        return;
      }

      const orderReference = generateOrderId();

      const orderDataToSave = {
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total,
        subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        shippingAddress: `${formData.city}، ${formData.district}، ${formData.street}${formData.building ? `، مبنى ${formData.building}` : ""}${formData.nationalAddress ? `، العنوان الوطني: ${formData.nationalAddress}` : ""}`,
        address: {
          fullName: formData.fullName,
          phone: formData.phone,
          city: formData.city,
          district: formData.district,
          street: formData.street,
          building: formData.building,
          nationalAddress: formData.nationalAddress,
        },
        notes: formData.notes,
      };

      const result = await createNeoleapPayment({
        amount: total,
        orderReference,
        orderData: orderDataToSave,
        customerName: formData.fullName,
        customerEmail: user.email,
        description: `طلب من جبوري للإلكترونيات #${orderReference}`,
      });

      // صفحة البوابة تفتح كصفحة كاملة (متطلب 3D Secure)
      window.location.href = result.redirectUrl;
    } catch (error) {
      console.error("Error creating Neoleap payment:", error);
      const message =
        (error as { message?: string }).message ||
        "تعذّر بدء الدفع. حاول مرة أخرى.";
      alert(message);
      setNeoleapProcessing(false);
    }
  };

  const handleSubmitOrder = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (formData.paymentMethod === "neoleap") {
      await handleNeoleapPayment();
      return;
    }

    if (isSubmitting) return;
    setLoading(true);

    try {
      // التحقق من توفر المخزون قبل إرسال الطلب
      const stockErrors = await findStockErrors(cart);
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" +
            stockErrors.join("\n"),
        );
        setLoading(false);
        return;
      }

      const orderData = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        paymentMethod: formData.paymentMethod,
        shippingAddress: `${formData.city}، ${formData.district}، ${formData.street}${formData.building ? `، مبنى ${formData.building}` : ""}${formData.nationalAddress ? `، العنوان الوطني: ${formData.nationalAddress}` : ""}`,

        address: {
          fullName: formData.fullName,
          phone: formData.phone,
          city: formData.city,
          district: formData.district,
          street: formData.street,
          building: formData.building,
          nationalAddress: formData.nationalAddress,
        },
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const orderId = await addOrder(orderData);

      setCompletedOrderId(orderId);
      setOrderPlaced(true);
      clearCart();
      setStep(3);
    } catch (error) {
      console.error("Error creating order:", error);
      alert("حدث خطأ أثناء إنشاء الطلب. يرجى المحاولة مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  // إنشاء معرف طلب فريد للدفع بالبطاقة
  const generateOrderId = () => {
    return `JAB-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  };

  // صفحة تسجيل الدخول إذا لم يكن هناك مستخدم
  if (!user) {
    return (
      <>
        <Header />
        <div className="checkout-page">
          <div className="container">
            <div className="login-required">
              <AlertCircle size={60} />
              <h2>يجب تسجيل الدخول أولاً</h2>
              <p>قم بتسجيل الدخول لإتمام عملية الشراء</p>
              <Link to="/login" className="btn btn-primary btn-lg">
                تسجيل الدخول
              </Link>
            </div>
          </div>
        </div>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <div className="checkout-page">
        <div className="container">
          {/* خطوات الطلب */}
          <div className="checkout-steps">
            <div
              className={`step ${step >= 1 ? "active" : ""} ${step > 1 ? "completed" : ""}`}
            >
              <span className="step-number">
                {step > 1 ? <Check size={16} /> : "1"}
              </span>
              <span className="step-label">العنوان</span>
            </div>
            <div className="step-line"></div>
            <div
              className={`step ${step >= 2 ? "active" : ""} ${step > 2 ? "completed" : ""}`}
            >
              <span className="step-number">
                {step > 2 ? <Check size={16} /> : "2"}
              </span>
              <span className="step-label">الدفع</span>
            </div>
            <div className="step-line"></div>
            <div className={`step ${step >= 3 ? "active" : ""}`}>
              <span className="step-number">3</span>
              <span className="step-label">التأكيد</span>
            </div>
          </div>

          {step < 3 && (
            <div className="checkout-content">
              {/* تسجيل سريع للزائر */}
              {!user && !showGuestAuth && (
                <div className="guest-login-prompt">
                  <p>📱 سجّل برقم جوالك لإتمام الطلب بسهولة</p>
                  <button onClick={() => setShowGuestAuth(true)}>
                    تسجيل سريع
                  </button>
                </div>
              )}

              {!user && showGuestAuth && (
                <div className="checkout-phone-auth">
                  <PhoneAuth
                    mode="checkout"
                    onSuccess={() => setShowGuestAuth(false)}
                  />
                </div>
              )}

              {/* الخطوة 1: العنوان */}
              {step === 1 && (
                <div className="checkout-form">
                  <div className="form-card">
                    <div className="card-header">
                      <MapPin size={22} />
                      <h2>عنوان التوصيل</h2>
                    </div>
                    <div className="form-body">
                      <div className="form-row">
                        <div className="form-group">
                          <label>الاسم الكامل *</label>
                          <input
                            type="text"
                            value={formData.fullName}
                            maxLength={100}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                fullName: e.target.value,
                              })
                            }
                            placeholder="الاسم الكامل"
                            className={errors.fullName ? "error" : ""}
                          />
                          {errors.fullName && (
                            <span className="error-text">
                              {errors.fullName}
                            </span>
                          )}
                        </div>
                        <div className="form-group">
                          <label>رقم الجوال *</label>
                          <input
                            type="tel"
                            value={formData.phone}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                phone: e.target.value,
                              })
                            }
                            placeholder="05xxxxxxxx"
                            className={errors.phone ? "error" : ""}
                          />
                          {errors.phone && (
                            <span className="error-text">{errors.phone}</span>
                          )}
                        </div>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label>المدينة *</label>
                          <input
                            type="text"
                            value={formData.city}
                            maxLength={60}
                            onChange={(e) =>
                              setFormData({ ...formData, city: e.target.value })
                            }
                            placeholder="مثال: الرياض"
                            className={errors.city ? "error" : ""}
                          />
                          {errors.city && (
                            <span className="error-text">{errors.city}</span>
                          )}
                        </div>
                        <div className="form-group">
                          <label>الحي *</label>
                          <input
                            type="text"
                            value={formData.district}
                            maxLength={60}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                district: e.target.value,
                              })
                            }
                            placeholder="مثال: حي النرجس"
                            className={errors.district ? "error" : ""}
                          />
                          {errors.district && (
                            <span className="error-text">
                              {errors.district}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label>الشارع *</label>
                          <input
                            type="text"
                            value={formData.street}
                            maxLength={160}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                street: e.target.value,
                              })
                            }
                            placeholder="اسم الشارع"
                            className={errors.street ? "error" : ""}
                          />
                          {errors.street && (
                            <span className="error-text">{errors.street}</span>
                          )}
                        </div>
                        <div className="form-group">
                          <label>رقم المبنى (اختياري)</label>
                          <input
                            type="text"
                            value={formData.building}
                            maxLength={40}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                building: e.target.value,
                              })
                            }
                            placeholder="رقم المبنى أو الشقة"
                          />
                        </div>
                      </div>
                      <div className="form-group">
                        <label>العنوان الوطني (اختياري)</label>
                        <input
                          type="text"
                          value={formData.nationalAddress}
                          maxLength={60}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              nationalAddress: e.target.value,
                            })
                          }
                          placeholder="مثال: RRRD2929"
                        />
                      </div>
                      <div className="form-group">
                        <label>ملاحظات إضافية (اختياري)</label>
                        <textarea
                          value={formData.notes}
                          onChange={(e) =>
                            setFormData({ ...formData, notes: e.target.value })
                          }
                          placeholder="أي تعليمات خاصة للتوصيل..."
                          rows={3}
                          maxLength={500}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="form-actions">
                    <Link to="/cart" className="btn btn-outline">
                      <ArrowRight size={18} />
                      العودة للسلة
                    </Link>
                    <button
                      className="btn btn-primary"
                      onClick={handleNextStep}
                    >
                      التالي: طريقة الدفع
                    </button>
                  </div>
                </div>
              )}

              {/* الخطوة 2: الدفع */}
              {step === 2 && (
                <div className="checkout-form">
                  <div className="form-card">
                    <div className="card-header">
                      <CreditCard size={22} />
                      <h2>طريقة الدفع</h2>
                    </div>
                    <div className="form-body">
                      <div className="payment-options">
                        {paymentMethods
                          .filter((m) => m.enabled)
                          .map((method) => (
                            <label key={method.id} className="payment-option">
                              <input
                                type="radio"
                                name="paymentMethod"
                                value={method.id}
                                checked={formData.paymentMethod === method.id}
                                onChange={(e) =>
                                  setFormData({
                                    ...formData,
                                    paymentMethod: e.target.value,
                                  })
                                }
                              />
                              <div className="option-content">
                                {method.id === "cash" && <Truck size={24} />}
                                {method.id === "bank" && (
                                  <CreditCard size={24} />
                                )}
                                {method.id === "tamara" && (
                                  <img 
                                    src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                                    alt="Tamara" 
                                    className="tamara-badge"
                                  />
                                )}
                                {method.id === "tabby" && (
                                  <img src={tabbyLogo} alt="Tabby" className="tabby-badge" />
                                )}
                                {method.id === "tap" && (
                                  <CreditCard size={24} />
                                )}
                                {method.id === "neoleap" && (
                                  <CreditCard size={24} />
                                )}
                                <div>
                                  <strong>{method.name}</strong>
                                  {method.id === "cash" && (
                                    <span>ادفع نقداً عند استلام طلبك</span>
                                  )}
                                  {method.id === "bank" && (
                                    <span>تحويل إلى الحساب البنكي</span>
                                  )}
                                  {method.id === "tamara" && (
                                    <span>اشترِ الآن وادفع لاحقاً على 3 دفعات بدون فوائد</span>
                                  )}
                                  {method.id === "tabby" && (
                                    <span>اشترِ الآن وادفع لاحقاً على 4 دفعات بدون فوائد</span>
                                  )}
                                  {method.id === "tap" && (
                                    <span>مدى، فيزا، ماستركارد، أمريكان إكسبريس، آبل باي والمزيد</span>
                                  )}
                                  {method.id === "neoleap" && (
                                    <span>مدى، فيزا، ماستركارد — تحويل آمن لصفحة البنك</span>
                                  )}
                                </div>
                              </div>
                            </label>
                          ))}
                      </div>

                      {formData.paymentMethod === "bank" && (
                        <div className="bank-details">
                          <h4>بيانات الحساب البنكي</h4>
                          {bankSettings.bankName && (
                            <p>
                              <strong>البنك:</strong> {bankSettings.bankName}
                            </p>
                          )}
                          {bankSettings.accountName && (
                            <p>
                              <strong>اسم الحساب:</strong>{" "}
                              {bankSettings.accountName}
                            </p>
                          )}
                          {bankSettings.iban ? (
                            <p className="iban-row">
                              <strong>رقم الآيبان:</strong>{" "}
                              <span className="iban-value" dir="ltr">
                                {bankSettings.iban}
                              </span>
                              <button
                                type="button"
                                className="copy-iban-btn"
                                onClick={() => {
                                  navigator.clipboard
                                    ?.writeText(bankSettings.iban)
                                    .then(() => {
                                      setIbanCopied(true);
                                      setTimeout(
                                        () => setIbanCopied(false),
                                        2000,
                                      );
                                    });
                                }}
                              >
                                {ibanCopied ? "تم النسخ ✓" : "نسخ"}
                              </button>
                            </p>
                          ) : (
                            <p className="note">
                              لم يتم إضافة رقم الآيبان بعد، يرجى التواصل مع المتجر
                              لإتمام التحويل.
                            </p>
                          )}
                          {bankSettings.note && (
                            <p className="note">{bankSettings.note}</p>
                          )}
                        </div>
                      )}

                      {formData.paymentMethod === "tamara" && (
                        <div className="tamara-details">
                          <div className="tamara-info">
                            <img 
                              src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                              alt="Tamara" 
                              className="tamara-logo"
                            />
                            <h4>قسّمها على 3 دفعات بدون فوائد</h4>
                            <div className="tamara-installments">
                              <div className="installment">
                                <span className="label">اليوم</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهر</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهرين</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                            </div>
                            <p className="tamara-note">
                              سيتم تحويلك لصفحة تمارا لإتمام الدفع
                            </p>
                          </div>
                          <button
                            className="btn btn-tamara"
                            onClick={handleTamaraPayment}
                            disabled={tamaraProcessing}
                          >
                            {tamaraProcessing ? (
                              <>
                                <Loader className="spinner" size={18} />
                                جاري التحويل لتمارا...
                              </>
                            ) : (
                              <>
                                <Clock size={18} />
                                الدفع عبر تمارا - {formatPrice(total)}
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {formData.paymentMethod === "tabby" && (
                        <div className="tabby-details">
                          <div className="tabby-info">
                            <img src={tabbyLogo} alt="Tabby" className="tabby-logo" />
                            <h4>قسّمها على 4 دفعات بدون فوائد</h4>
                            <div className="tabby-installments">
                              <div className="installment">
                                <span className="label">اليوم</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهر</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهرين</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد 3 شهور</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                            </div>
                            <p className="tabby-note">
                              سيتم تحويلك لصفحة تابي لإتمام الدفع
                            </p>
                          </div>
                          <button
                            className="btn btn-tabby"
                            onClick={handleTabbyPayment}
                            disabled={tabbyProcessing}
                          >
                            {tabbyProcessing ? (
                              <>
                                <Loader className="spinner" size={18} />
                                جاري التحويل لتابي...
                              </>
                            ) : (
                              <>
                                <Clock size={18} />
                                الدفع عبر تابي - {formatPrice(total)}
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {formData.paymentMethod === "tap" && (
                        <div className="tap-details">
                          <div className="tap-info">
                            <CreditCard size={28} />
                            <h4>ادفع بأمان عبر تاب</h4>
                            <p className="tap-methods-note">
                              {tapCardFailed
                                ? "يتم تحويلك لصفحة تاب الآمنة حيث تختار وسيلة الدفع: مدى، فيزا، ماستركارد، أمريكان إكسبريس وغيرها."
                                : "أدخل بيانات بطاقتك مباشرة هنا — مدى، فيزا، ماستركارد، أمريكان إكسبريس."}
                            </p>
                          </div>

                          {/* آبل باي — مسار REST مستقل (src_apple_pay)، يظهر على أجهزة آبل فقط */}
                          <TapApplePay
                            onPay={handleApplePayClick}
                            disabled={tapProcessing}
                          />

                          {isApplePayDevice && (
                            <div className="tap-divider">
                              <span>أو ادفع بالبطاقة</span>
                            </div>
                          )}

                          {/* نموذج البطاقة المُضمّن — مستقل عن آبل باي */}
                          {tapConfig?.publicKey && !tapCardFailed && (
                            <TapCardForm
                              publicKey={tapConfig.publicKey}
                              merchantId={tapConfig.merchantId}
                              amount={total}
                              currency="SAR"
                              customer={{
                                name: formData.fullName,
                                email: user.email,
                                phone: {
                                  countryCode: "966",
                                  number: formData.phone.replace(/^0/, ""),
                                },
                              }}
                              onReady={() => setTapCardReady(true)}
                              onToken={handleTapToken}
                              onError={handleTapCardError}
                            />
                          )}

                          {tapError && <p className="error-text">{tapError}</p>}

                          <button
                            className="btn btn-primary btn-tap"
                            onClick={handleTapPayClick}
                            disabled={tapProcessing}
                          >
                            {tapProcessing ? (
                              <>
                                <Loader className="spinner" size={18} />
                                جاري إتمام الدفع...
                              </>
                            ) : (
                              <>
                                <CreditCard size={18} />
                                {tapCardReady
                                  ? `الدفع بالبطاقة - ${formatPrice(total)}`
                                  : `الدفع عبر تاب - ${formatPrice(total)}`}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="form-actions">
                    <button
                      className="btn btn-outline"
                      onClick={() => setStep(1)}
                      disabled={isSubmitting}
                    >
                      <ArrowRight size={18} />
                      السابق
                    </button>
                    {formData.paymentMethod !== "tamara" && formData.paymentMethod !== "tabby" && formData.paymentMethod !== "tap" && (
                      <button
                        className="btn btn-primary"
                        onClick={handleSubmitOrder}
                        disabled={isSubmitting}
                      >
                        {loading ? (
                          <>
                          <Loader className="spinner" size={18} />
                          جاري إرسال الطلب...
                        </>
                      ) : (
                        `تأكيد الطلب - ${formatPrice(total)}`
                      )}
                    </button>
                    )}
                  </div>
                </div>
              )}

              {/* ملخص الطلب */}
              <div className="order-summary">
                <h3>ملخص الطلب</h3>
                <div className="summary-items">
                  {cart.map((item, index) => (
                    <div key={`${item.product.id}-${index}`} className="summary-item">
                      <img
                        src={
                          item.product.images?.[0] ||
                          "https://via.placeholder.com/80"
                        }
                        alt={item.product.name}
                      />
                      <div className="item-info">
                        <span className="item-name">{item.product.name}</span>
                        {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                          <span className="item-variants-text">
                            {Object.entries(item.selectedVariants).map(([k, v]) => `${k}: ${v}`).join(' | ')}
                          </span>
                        )}
                        <span className="item-qty">
                          الكمية: {item.quantity}
                        </span>
                      </div>
                      <span className="item-price">
                        {formatPrice(item.product.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="summary-totals">
                  <div className="summary-row">
                    <span>المجموع الفرعي</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="summary-row">
                    <span>الشحن</span>
                    <span className={shipping === 0 ? "free" : ""}>
                      {!needsShipping
                        ? "لا يتطلب شحن"
                        : shipping === 0
                          ? "مجاني"
                          : formatPrice(shipping)}
                    </span>
                  </div>
                  <div className="summary-row total">
                    <span>الإجمالي</span>
                    <span>{formatPrice(total)}</span>
                  </div>
                </div>
                <div className="shipping-info">
                  <Truck size={18} />
                  <span>
                    {needsShipping
                      ? `التوصيل خلال ${shippingSettings.estimatedDays} أيام عمل`
                      : "منتجات رقمية — تصلك فوراً بلا شحن"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* الخطوة 3: التأكيد */}
          {step === 3 && (
            <div className="order-success">
              <div className="success-icon">
                <Check size={60} />
              </div>
              <h1>تم استلام طلبك بنجاح!</h1>
              {completedOrderId && (
                <p className="order-id-display">رقم الطلب: <strong>{completedOrderId}</strong></p>
              )}
              {paidWithTamara && (
                <div className="payment-success-badge">
                  <img 
                    src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                    alt="Tamara" 
                  />
                  <span>تم الدفع بنجاح عبر تمارا ✓</span>
                </div>
              )}
              {paidWithTabby && (
                <div className="payment-success-badge tabby-success">
                  <img
                    src={tabbyLogo}
                    alt="Tabby"
                  />
                  <span>تم الدفع بنجاح عبر تابي ✓</span>
                </div>
              )}
              {paidWithNeoleap && (
                <div className="payment-success-badge tap-success">
                  <CreditCard size={20} />
                  <span>تم الدفع بنجاح عبر نيوليب ✓</span>
                </div>
              )}
              {paidWithTap && (
                <div className="payment-success-badge tap-success">
                  <CreditCard size={20} />
                  <span>تم الدفع بنجاح عبر تاب ✓</span>
                </div>
              )}
              <p>شكراً لك على طلبك. {(paidWithTamara || paidWithTabby || paidWithTap) ? 'تم استلام الدفع وسيتم شحن طلبك قريباً.' : 'سنتواصل معك قريباً لتأكيد الطلب.'}</p>

              <div className="order-actions">
                <Link to="/account" className="btn btn-primary">
                  <ShoppingBag size={18} />
                  تتبع طلباتي
                </Link>
                <Link to="/products" className="btn btn-outline">
                  متابعة التسوق
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
      <Footer />

      {/* نافذة الدفع المُضمّنة — تُبقي العميل داخل الموقع */}
      {tapModalUrl && (
        <TapPaymentModal url={tapModalUrl} onClose={handleTapModalClose} />
      )}
    </>
  );
};

export default Checkout;
