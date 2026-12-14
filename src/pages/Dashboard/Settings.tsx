import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Store,
  Bell,
  CreditCard,
  Truck,
  Shield,
  Save,
  Loader,
  Clock,
  Mail,
  Languages,
  Sparkles,
  ImageIcon,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { getSettings, updateSettings } from "../../services/firestore";
import {
  saveTamaraSettings,
  testTamaraConnection,
  getTamaraSettings,
} from "../../services/tamara";
import {
  saveTabbySettings,
  testTabbyConnection,
  getTabbySettings,
} from "../../services/tabby";
import {
  saveTapSettings,
  testTapConnection,
  getTapSettings,
} from "../../services/tap";
import {
  getNeoleapSettings,
  saveNeoleapSettings,
  testNeoleapConnection,
} from "../../services/neoleap";
import {
  translateProducts,
  getTranslateSettings,
  saveTranslateSettings,
  testTranslateConnection,
} from "../../services/translate";
import {
  EFFORT_LABELS,
  getAssistantSettings,
  manageImageKey,
  MODEL_LABELS,
  saveAssistantSettings,
} from "../../services/assistant";
import type { AssistantSettings } from "../../services/assistant";
import {
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from "firebase/auth";
import { auth } from "../../config/firebase";
import type { StoreSettings } from "../../services/firestore";
import "./Settings.css";

// التبويب يُقرأ من الرابط (?tab=ai): زرّ «أضف المفتاح» في المساعد يفتحه مباشرة
const SETTINGS_TABS = [
  { id: "store", label: "المتجر", icon: Store },
  { id: "shipping", label: "الشحن", icon: Truck },
  { id: "notifications", label: "الإشعارات", icon: Bell },
  { id: "payment", label: "الدفع", icon: CreditCard },
  { id: "ai", label: "الذكاء الاصطناعي", icon: Sparkles },
  { id: "email", label: "البريد الإلكتروني", icon: Mail },
  { id: "security", label: "الأمان", icon: Shield },
];

const Settings: React.FC = () => {
  const { user } = useStore();
  const [loading, setLoading] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") || "";
  const activeTab = SETTINGS_TABS.some((t) => t.id === tabParam)
    ? tabParam
    : "store";
  const setActiveTab = (id: string) =>
    setSearchParams(id === "store" ? {} : { tab: id }, { replace: true });

  const [storeSettings, setStoreSettings] = useState({
    storeName: "جبوري للإلكترونيات",
    storeEmail: "jaboor1994@gmail.com",
    storePhone: "0556122411",
    storeAddress: "المملكة العربية السعودية",
    currency: "SAR",
    language: "ar",
  });

  const [shippingSettings, setShippingSettings] = useState({
    freeShippingThreshold: 200,
    defaultShippingCost: 25,
    enableFreeShipping: true,
    estimatedDays: "3-5",
  });

  const [notificationSettings, setNotificationSettings] = useState({
    orderNotifications: true,
    lowStockAlert: true,
    customerMessages: true,
    marketingEmails: false,
    lowStockThreshold: 5,
  });

  const [paymentMethods, setPaymentMethods] = useState([
    { id: "cash", name: "الدفع عند الاستلام", enabled: true },
    { id: "bank", name: "التحويل البنكي", enabled: true },
    { id: "tamara", name: "تمارا - قسّمها على 3", enabled: true },
    { id: "tabby", name: "تابي - قسّمها على 4", enabled: true },
    { id: "tap", name: "تاب - مدى وبطاقات ومحافظ", enabled: true },
  ]);

  const [bankSettings, setBankSettings] = useState({
    bankName: "",
    accountName: "",
    iban: "",
    note: "يرجى إرسال إيصال التحويل عبر الواتساب",
  });

  const [tamaraSettings, setTamaraSettings] = useState({
    apiToken: "",
    isConnected: false,
  });
  const [tamaraLoading, setTamaraLoading] = useState(false);
  // المفتاح المحفوظ (مُقنّع — لا يُعاد إرساله للمتصفح)
  const [tamaraSaved, setTamaraSaved] = useState({
    hasApiToken: false,
    apiTokenMasked: "",
  });

  const [tabbySettings, setTabbySettings] = useState({
    publicKey: "",
    secretKey: "",
    isConnected: false,
  });
  const [tabbyLoading, setTabbyLoading] = useState(false);
  const [tabbySaved, setTabbySaved] = useState({
    hasSecretKey: false,
    secretKeyMasked: "",
  });

  const [tapSettings, setTapSettings] = useState({
    publicKey: "",
    secretKey: "",
    merchantId: "",
    isConnected: false,
  });
  const [tapLoading, setTapLoading] = useState(false);
  // معلومات المفتاح السري المحفوظ (مُقنّع — لا يُعاد إرساله للمتصفح)
  const [tapSaved, setTapSaved] = useState({
    hasSecretKey: false,
    secretKeyMasked: "",
    isLive: false,
  });

  // نيوليب — المفاتيح تُحفظ في settings/neoleap ولا تعود للمتصفح إلا مُقنّعة
  const [neoleapSettings, setNeoleapSettings] = useState({
    tranportalId: "",
    tranportalPassword: "",
    resourceKey: "",
    terminalId: "",
    hostedUrl: "https://securepayments.neoleap.com.sa/pg/payment/hosted.htm",
    cipherMode: "aes-256-raw",
    enabled: false,
  });
  const [neoleapSaved, setNeoleapSaved] = useState({
    configured: false,
    callbackUrl: "",
  });
  const [neoleapLoading, setNeoleapLoading] = useState(false);
  const [neoleapStatus, setNeoleapStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // الترجمة الذكية
  const [aiSettings, setAiSettings] = useState({ apiKey: "" });
  const [aiSaved, setAiSaved] = useState({
    hasApiKey: false,
    apiKeyMasked: "",
    pendingCount: 0,
  });
  const [aiLoading, setAiLoading] = useState(false);
  const [translating, setTranslating] = useState(false);

  // مساعد لوحة التحكم: نفس مفتاح Anthropic، ونموذجه وسقفه من هنا أيضاً
  const [assistantCfg, setAssistantCfg] = useState<AssistantSettings | null>(
    null
  );
  const [assistantMsg, setAssistantMsg] = useState("");
  // قفل الموديل: كلمة السر تُكتب هنا وتذهب للخادم وحده، ولا تُحفظ في المتصفح
  const [lockPw, setLockPw] = useState("");
  const [newLockPw, setNewLockPw] = useState("");
  const [newLockPw2, setNewLockPw2] = useState("");
  const [lockBusy, setLockBusy] = useState(false);
  const [lockMsg, setLockMsg] = useState("");
  const [assistantLoadError, setAssistantLoadError] = useState("");
  // مسوّدة السقف: تُحفظ عند الخروج من الحقل أو Enter، لا مع كل ضغطة
  const [capDraft, setCapDraft] = useState<string | null>(null);
  // خدمة تحسين الصور: المفتاح يُكتب ولا يُقرأ، والسقف بالصور لا بالرموز.
  // الخدمة المختارة تُحفظ مع مفتاحها، فقبل الحفظ هي مسوّدة فقط.
  const [imageProviderDraft, setImageProviderDraft] = useState<string | null>(
    null
  );
  const [imageKeyDraft, setImageKeyDraft] = useState("");
  const [pixianIdDraft, setPixianIdDraft] = useState("");
  const [pixianSecretDraft, setPixianSecretDraft] = useState("");
  const [imageKeyBusy, setImageKeyBusy] = useState(false);
  const [imageKeyMsg, setImageKeyMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [imageCapDraft, setImageCapDraft] = useState<string | null>(null);
  // رسالة السقف بجانب حقله: رسالة بطاقة المساعد أعلى الصفحة لا تُرى من هنا
  const [imageCapMsg, setImageCapMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  // الحفظ متسلسل: طلبان متوازيان قد يصلان الخادم بغير ترتيبهما فيُخزَّن
  // غير المعروض. وkeySeq يعرف آخر من غيّر كل مفتاح، فلا يُرجع فشلٌ قديم
  // قيمةً كتبها حفظٌ لاحق نجح.
  const assistantSaveChain = useRef<Promise<unknown>>(Promise.resolve());
  const assistantSaveSeq = useRef(0);
  const assistantKeySeq = useRef<Record<string, number>>({});
  // آخر قيمة أكّدها الخادم لكل مفتاح: إليها يُرجَع عند الفشل، لا إلى لقطة
  // العرض — فهذه قد تحمل قيمةً متفائلة لحفظٍ سابق لم يصل بعد.
  const assistantConfirmed = useRef<Record<string, unknown>>({});
  // فشلٌ داخل دفعة حفظٍ متتابعة لا يمحوه «تم الحفظ» لحفظٍ جاء بعده
  const assistantInFlight = useRef(0);
  const assistantBurstFailed = useRef(false);

  const [emailSettings, setEmailSettings] = useState({
    smtpHost: "",
    smtpPort: 587,
    smtpUser: "",
    smtpPassword: "",
    fromEmail: "",
    fromName: "متجر جبوري",
  });
  const [emailLoading, setEmailLoading] = useState(false);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    newPass: "",
    confirm: "",
  });
  const [passwordLoading, setPasswordLoading] = useState(false);

  // جلب الإعدادات من Firestore
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const settings = await getSettings();
        if (settings) {
          if (settings.store) setStoreSettings(settings.store);
          if (settings.shipping) setShippingSettings(settings.shipping);
          if (settings.notifications)
            setNotificationSettings(settings.notifications);
          if (settings.payment?.methods)
            setPaymentMethods(settings.payment.methods);
          if (settings.bank) setBankSettings(settings.bank);
          if (settings.email) setEmailSettings(settings.email);
        }
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();

    // مفاتيح بوابات الدفع مخزّنة في مستندات منفصلة (settings/tap|tabby|tamara)
    // — نجلبها لتعبئة النماذج حتى لا تبدو كأنها تُمسح عند كل زيارة.
    const fetchGateways = async () => {
      try {
        const tap = await getTapSettings();
        setTapSettings((prev) => ({
          ...prev,
          publicKey: tap.publicKey || "",
          merchantId: tap.merchantId || "",
        }));
        setTapSaved({
          hasSecretKey: tap.hasSecretKey,
          secretKeyMasked: tap.secretKeyMasked || "",
          isLive: !!tap.isLive,
        });
      } catch (error) {
        console.error("Error fetching Tap settings:", error);
      }

      try {
        const neoleap = await getNeoleapSettings();
        setNeoleapSettings((prev) => ({
          ...prev,
          tranportalId: neoleap.tranportalId || "",
          terminalId: neoleap.terminalId || "",
          hostedUrl: neoleap.hostedUrl || prev.hostedUrl,
          cipherMode: neoleap.cipherMode || prev.cipherMode,
          enabled: !!neoleap.enabled,
        }));
        setNeoleapSaved({
          configured: !!neoleap.configured,
          callbackUrl: neoleap.callbackUrl || "",
        });
      } catch (error) {
        console.error("Error fetching NeoLeap settings:", error);
      }

      try {
        const tabby = await getTabbySettings();
        setTabbySettings((prev) => ({
          ...prev,
          publicKey: tabby.publicKey || "",
        }));
        setTabbySaved({
          hasSecretKey: tabby.hasSecretKey,
          secretKeyMasked: tabby.secretKeyMasked || "",
        });
      } catch (error) {
        console.error("Error fetching Tabby settings:", error);
      }

      try {
        const tamara = await getTamaraSettings();
        setTamaraSaved({
          hasApiToken: tamara.hasApiToken,
          apiTokenMasked: tamara.apiTokenMasked || "",
        });
      } catch (error) {
        console.error("Error fetching Tamara settings:", error);
      }

      try {
        const ai = await getTranslateSettings();
        setAiSaved(ai);
      } catch (error) {
        console.error("Error fetching AI settings:", error);
      }

      try {
        applyAssistantCfg(await getAssistantSettings());
      } catch (error) {
        console.error("Error fetching assistant settings:", error);
        setAssistantLoadError(
          error instanceof Error ? error.message : "خطأ غير معروف"
        );
      }
    };
    fetchGateways();
  }, []);

  const applyAssistantCfg = (cfg: AssistantSettings) => {
    assistantConfirmed.current = {
      model: cfg.model,
      effort: cfg.effort,
      enabled: cfg.enabled,
      dailyTokenCap: cfg.dailyTokenCap,
      imageDailyCap: cfg.imageDailyCap,
    };
    setAssistantCfg(cfg);
  };

  // ما قاله الخادم بعد الحفظ: الموديل وهل هو مقفول
  const applyLockState = (res: { model?: string; modelLocked?: boolean }) => {
    if (typeof res.model === "string") assistantConfirmed.current.model = res.model;
    setAssistantCfg((cur) =>
      cur
        ? {
          ...cur,
          ...(typeof res.model === "string" ? { model: res.model } : {}),
          ...(typeof res.modelLocked === "boolean" ? { modelLocked: res.modelLocked } : {}),
        }
        : cur
    );
  };

  // الموديل المقفول يُرسل مع كلمة السر، ولا يتغيّر في الشاشة إلا بعد قبول الخادم.
  // وكلمة السر تُمسح بعده: بقاؤها في الحقل يُبقي القفل مفتوحاً لمن يجلس بعده
  const changeLockedModel = async (model: string) => {
    if (!assistantCfg || lockBusy) return;
    setLockBusy(true);
    setLockMsg("");
    try {
      await assistantSaveChain.current;
      const res = await saveAssistantSettings({ model, modelPassword: lockPw });
      applyLockState({ model, ...res });
      setLockPw("");
      setLockMsg("تم تغيير الموديل ✓");
    } catch (error) {
      setLockMsg(error instanceof Error ? error.message : "تعذّر تغيير الموديل");
    } finally {
      setLockBusy(false);
    }
  };

  const saveModelLock = async (action: "set" | "clear") => {
    if (!assistantCfg || lockBusy) return;
    if (action === "set" && newLockPw !== newLockPw2) {
      setLockMsg("كلمتا السر غير متطابقتين");
      return;
    }
    setLockBusy(true);
    setLockMsg("");
    try {
      // حفظٌ سابق للموديل يصل أولاً، ثم يُقفل الموديل الظاهر في الشاشة نفسه — بلا
      // model كان الخادم يقفل ما في الإعدادات ساعتها، ولو غيّره مشرفٌ آخر للتوّ
      await assistantSaveChain.current;
      // بعد انتظار السلسلة: الموديل الذي أكّده الخادم، لا ما كان على الشاشة ساعة النقر
      // (حفظٌ فشل قبله يُرجع الشاشة، والقفل كان يقع على الموديل الذي فشل)
      const lockModel =
        typeof assistantConfirmed.current.model === "string"
          ? assistantConfirmed.current.model
          : assistantCfg.model;
      const res = await saveAssistantSettings(
        action === "set"
          ? {
            model: lockModel,
            modelLock: { action, password: newLockPw },
          }
          : { modelLock: { action, current: lockPw } }
      );
      applyLockState({ modelLocked: action === "set", ...res });
      setNewLockPw("");
      setNewLockPw2("");
      setLockPw("");
      setLockMsg(res.message);
    } catch (error) {
      setLockMsg(error instanceof Error ? error.message : "تعذّر حفظ القفل");
      // قفلٌ وُضع أو أُزيل من مكانٍ آخر: تُقرأ الحال فيظهر الحقل الصحيح
      if ((error as { code?: string } | null)?.code === "functions/permission-denied") {
        void reloadAssistant();
      }
    } finally {
      setLockBusy(false);
    }
  };

  const reloadAssistant = async () => {
    setAssistantLoadError("");
    try {
      applyAssistantCfg(await getAssistantSettings());
    } catch (error) {
      setAssistantLoadError(
        error instanceof Error ? error.message : "خطأ غير معروف"
      );
    }
  };

  // يُحفظ الحقل فور تغييره، ويُعاد للقيمة السابقة إن رفضه الخادم
  // quiet: النتيجة تُعرض بجانب الحقل الذي استدعى الحفظ، لا في بطاقة المساعد
  const patchAssistant = async (
    patch: {
      model?: string;
      effort?: string;
      enabled?: boolean;
      dailyTokenCap?: number;
      imageDailyCap?: number;
    },
    opts: { quiet?: boolean } = {}
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!assistantCfg) return { ok: false, message: "الإعدادات لم تُحمَّل بعد" };
    const seq = ++assistantSaveSeq.current;
    const keys = Object.keys(patch);
    for (const key of keys) assistantKeySeq.current[key] = seq;

    // أول حفظ في دفعة جديدة يمسح الرسالة؛ داخل الدفعة يبقى الفشل ظاهراً
    if (assistantInFlight.current === 0) {
      assistantBurstFailed.current = false;
      setAssistantMsg("");
    }
    assistantInFlight.current++;

    setAssistantCfg((cur) => (cur ? { ...cur, ...patch } : cur));

    const run = assistantSaveChain.current.then(() =>
      saveAssistantSettings(patch)
    );
    assistantSaveChain.current = run.catch(() => undefined);

    try {
      await run;
      Object.assign(assistantConfirmed.current, patch);
      if (
        !opts.quiet &&
        seq === assistantSaveSeq.current &&
        !assistantBurstFailed.current
      ) {
        setAssistantMsg("تم الحفظ ✓");
      }
      return { ok: true };
    } catch (error) {
      assistantBurstFailed.current = true;
      // المفاتيح التي لم يغيّرها حفظٌ بعده وحدها، ومن الحالة الحاضرة:
      // إرجاع اللقطة كاملة كان يمحو تغييراً لاحقاً نجح.
      const stale = keys.filter(
        (key) => assistantKeySeq.current[key] === seq
      );
      setAssistantCfg((cur) => {
        if (!cur) return cur;
        const reverted = { ...cur } as unknown as Record<string, unknown>;
        for (const key of stale) {
          if (key in assistantConfirmed.current) {
            reverted[key] = assistantConfirmed.current[key];
          }
        }
        return reverted as unknown as AssistantSettings;
      });
      const message =
        error instanceof Error ? error.message : "تعذّر حفظ إعدادات المساعد";
      if (!opts.quiet) setAssistantMsg(message);
      // قُفل الموديل من مكانٍ آخر بعد تحميل الصفحة: يُعاد التحميل فيظهر حقل كلمة السر
      // وحده دون حفظٍ آخر في الطريق: التحميل يستبدل الإعدادات كلها فيمحو ما ينتظر
      if (
        (error as { code?: string } | null)?.code === "functions/permission-denied" &&
        assistantInFlight.current <= 1
      ) {
        void reloadAssistant();
      }
      return { ok: false, message };
    } finally {
      assistantInFlight.current--;
    }
  };

  // نفس حدود الخادم (assistantSaveSettings): ٢٠ ألفاً إلى ٢٠ مليون رمز
  const commitCap = () => {
    if (capDraft === null || !assistantCfg) return;
    const k = Number(capDraft);
    if (!Number.isInteger(k) || k < 20 || k > 20000) {
      setAssistantMsg("السقف اليومي عدد صحيح بين 20 و20000 ألف رمز");
      return;
    }
    setCapDraft(null);
    if (k * 1000 !== assistantCfg.dailyTokenCap) {
      patchAssistant({ dailyTokenCap: k * 1000 });
    }
  };

  // نفس حدود الخادم: ٠ (موقوف) إلى ٥٠٠ صورة في اليوم
  const commitImageCap = async () => {
    if (imageCapDraft === null || !assistantCfg) return;
    // حقلٌ أُفرغ ثم تُرك: لا تغيير — Number("") صفرٌ كان يوقف التحسين بصمت
    if (imageCapDraft.trim() === "") {
      setImageCapDraft(null);
      return;
    }
    const n = Number(imageCapDraft);
    if (!Number.isInteger(n) || n < 0 || n > 500) {
      setImageCapMsg({
        ok: false,
        text: "سقف تحسين الصور عدد صحيح بين 0 و500 صورة — لم يُحفظ",
      });
      return;
    }
    setImageCapDraft(null);
    if (n === assistantCfg.imageDailyCap) {
      setImageCapMsg(null);
      return;
    }
    setImageCapMsg(null);
    const res = await patchAssistant({ imageDailyCap: n }, { quiet: true });
    setImageCapMsg(
      res.ok
        ? {
            ok: true,
            text:
              n === 0
                ? "حُفظ — التحسين موقوف (السقف صفر)"
                : `حُفظ — ${n} صورة في اليوم للمتجر كله`,
          }
        : { ok: false, text: res.message || "تعذّر حفظ السقف" }
    );
  };

  const imageProvider =
    imageProviderDraft ?? assistantCfg?.imageProvider ?? "pixian";
  const imageDraftFilled =
    imageProvider === "pixian"
      ? Boolean(pixianIdDraft && pixianSecretDraft)
      : Boolean(imageKeyDraft);
  const imageDraftPartial =
    imageProvider === "pixian" && Boolean(pixianIdDraft) !== Boolean(pixianSecretDraft);
  const savedKeyIsThisProvider = Boolean(
    assistantCfg?.hasImageKey && assistantCfg.imageProvider === imageProvider
  );

  const runImageKey = async (action: "save" | "test" | "clear") => {
    if (action !== "clear" && imageDraftPartial) {
      setImageKeyMsg({ ok: false, text: "أدخل المعرّف (API Id) والسرّ (API Secret) معاً" });
      return;
    }
    if (action === "save" && !imageDraftFilled) {
      setImageKeyMsg({ ok: false, text: "الصق المفتاح أولاً" });
      return;
    }
    if (
      action === "clear" &&
      !window.confirm("إزالة مفتاح خدمة الصور توقف إزالة الخلفيات المدفوعة (التأطير المجاني يبقى). متأكد؟")
    ) {
      return;
    }
    setImageKeyBusy(true);
    setImageKeyMsg(null);
    try {
      const res = await manageImageKey(
        action,
        action === "clear" || !imageDraftFilled
          ? { provider: imageProvider }
          : imageProvider === "pixian"
            ? { provider: "pixian", apiId: pixianIdDraft, apiSecret: pixianSecretDraft }
            : { provider: "photoroom", apiKey: imageKeyDraft },
      );
      setImageKeyMsg({ ok: res.ok && !res.warn, text: res.message });
      if (action !== "test" && res.ok) {
        setImageKeyDraft("");
        setPixianIdDraft("");
        setPixianSecretDraft("");
        setImageProviderDraft(null);
        await reloadAssistant();
      }
    } catch (error) {
      setImageKeyMsg({
        ok: false,
        text: error instanceof Error ? error.message : "تعذّر الاتصال بالخادم",
      });
    } finally {
      setImageKeyBusy(false);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const settingsData: StoreSettings = {
        store: storeSettings,
        shipping: shippingSettings,
        notifications: notificationSettings,
        payment: { methods: paymentMethods },
        bank: bankSettings,
      };
      await updateSettings(settingsData);
      alert("تم حفظ الإعدادات بنجاح");
    } catch (error) {
      console.error("Error saving settings:", error);
      alert("حدث خطأ أثناء حفظ الإعدادات");
    } finally {
      setLoading(false);
    }
  };

  // ==================== الترجمة الذكية ====================
  const refreshAiSettings = async () => {
    try {
      setAiSaved(await getTranslateSettings());
    } catch (error) {
      console.error("Error refreshing AI settings:", error);
    }
  };

  const handleTestAi = async () => {
    if (!aiSettings.apiKey && !aiSaved.hasApiKey) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setAiLoading(true);
    try {
      const result = await testTranslateConnection(
        aiSettings.apiKey || undefined,
      );
      alert(result.success ? `✓ ${result.message}` : `فشل: ${result.message}`);
    } catch (error: any) {
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAi = async () => {
    if (!aiSettings.apiKey && !aiSaved.hasApiKey) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setAiLoading(true);
    try {
      await saveTranslateSettings(aiSettings.apiKey);
      setAiSettings({ apiKey: "" });
      await refreshAiSettings();
      // قسم المساعد يقرأ «هل المفتاح موجود» من نداء آخر — يُحدَّث معه
      await reloadAssistant();
      alert("تم حفظ مفتاح Anthropic — تعمل به الترجمة والمساعد");
    } catch (error: any) {
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleTranslateNow = async () => {
    setTranslating(true);
    try {
      const res = await translateProducts({ limit: 50 });
      const parts = [`تمت ترجمة ${res.translated} منتج`];
      if (res.failed) parts.push(`فشل ${res.failed}`);
      alert(parts.join(" • "));
      await refreshAiSettings();
    } catch (error: any) {
      alert(`فشل الترجمة: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTranslating(false);
    }
  };

  const togglePaymentMethod = (id: string) => {
    setPaymentMethods((prev) =>
      prev.map((method) =>
        method.id === id ? { ...method, enabled: !method.enabled } : method,
      ),
    );
  };

  // اختبار وحفظ إعدادات تمارا
  const handleTestTamara = async () => {
    // إن كان هناك مفتاح محفوظ، نختبره دون الحاجة لإعادة كتابته
    if (!tamaraSettings.apiToken && !tamaraSaved.hasApiToken) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setTamaraLoading(true);
    try {
      const result = await testTamaraConnection(tamaraSettings.apiToken);
      if (result.success) {
        setTamaraSettings((prev) => ({ ...prev, isConnected: true }));
        alert("تم الاتصال بتمارا بنجاح!");
      }
    } catch (error: any) {
      console.error("Tamara test error:", error);
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
      setTamaraSettings((prev) => ({ ...prev, isConnected: false }));
    } finally {
      setTamaraLoading(false);
    }
  };

  const handleSaveTamara = async () => {
    if (!tamaraSettings.apiToken && !tamaraSaved.hasApiToken) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setTamaraLoading(true);
    try {
      await saveTamaraSettings(tamaraSettings.apiToken);
      // نعيد الجلب ليعكس النموذج ما هو محفوظ فعلاً
      const tamara = await getTamaraSettings();
      setTamaraSaved({
        hasApiToken: tamara.hasApiToken,
        apiTokenMasked: tamara.apiTokenMasked || "",
      });
      setTamaraSettings((prev) => ({ ...prev, apiToken: "" }));
      alert("تم حفظ إعدادات تمارا بنجاح");
    } catch (error: any) {
      console.error("Tamara save error:", error);
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTamaraLoading(false);
    }
  };

  // اختبار وحفظ إعدادات تابي
  const handleTestTabby = async () => {
    // إن كانت هناك مفاتيح محفوظة، نختبرها دون الحاجة لإعادة كتابتها
    const hasSaved = !!tabbySettings.publicKey && tabbySaved.hasSecretKey;
    if ((!tabbySettings.publicKey || !tabbySettings.secretKey) && !hasSaved) {
      alert("يرجى إدخال مفاتيح API");
      return;
    }
    setTabbyLoading(true);
    try {
      const result = await testTabbyConnection(tabbySettings.publicKey, tabbySettings.secretKey);
      if (result.success) {
        setTabbySettings((prev) => ({ ...prev, isConnected: true }));
        alert("تم الاتصال بتابي بنجاح!");
      }
    } catch (error: any) {
      console.error("Tabby test error:", error);
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
      setTabbySettings((prev) => ({ ...prev, isConnected: false }));
    } finally {
      setTabbyLoading(false);
    }
  };

  const handleSaveTabby = async () => {
    const hasSaved = !!tabbySettings.publicKey && tabbySaved.hasSecretKey;
    if ((!tabbySettings.publicKey || !tabbySettings.secretKey) && !hasSaved) {
      alert("يرجى إدخال مفاتيح API");
      return;
    }
    setTabbyLoading(true);
    try {
      await saveTabbySettings(tabbySettings.publicKey, tabbySettings.secretKey);
      // نعيد الجلب ليعكس النموذج ما هو محفوظ فعلاً
      const tabby = await getTabbySettings();
      setTabbySaved({
        hasSecretKey: tabby.hasSecretKey,
        secretKeyMasked: tabby.secretKeyMasked || "",
      });
      setTabbySettings((prev) => ({ ...prev, secretKey: "" }));
      alert("تم حفظ إعدادات تابي بنجاح");
    } catch (error: any) {
      console.error("Tabby save error:", error);
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTabbyLoading(false);
    }
  };

  // اختبار وحفظ إعدادات تاب
  const handleSaveNeoleap = async () => {
    setNeoleapLoading(true);
    setNeoleapStatus(null);

    try {
      // الحقول الفارغة لا تُرسل: الخادم يُبقي المحفوظ كما هو
      await saveNeoleapSettings({
        ...(neoleapSettings.tranportalId
          ? { tranportalId: neoleapSettings.tranportalId }
          : {}),
        ...(neoleapSettings.tranportalPassword
          ? { tranportalPassword: neoleapSettings.tranportalPassword }
          : {}),
        ...(neoleapSettings.resourceKey
          ? { resourceKey: neoleapSettings.resourceKey }
          : {}),
        ...(neoleapSettings.terminalId
          ? { terminalId: neoleapSettings.terminalId }
          : {}),
        ...(neoleapSettings.hostedUrl
          ? { hostedUrl: neoleapSettings.hostedUrl }
          : {}),
        cipherMode: neoleapSettings.cipherMode,
        enabled: neoleapSettings.enabled,
      });

      // لا نحتفظ بالقيم الحساسة في الذاكرة بعد الحفظ
      setNeoleapSettings((prev) => ({
        ...prev,
        tranportalPassword: "",
        resourceKey: "",
      }));
      setNeoleapSaved((prev) => ({ ...prev, configured: true }));
      setNeoleapStatus({ ok: true, message: "✓ حفظنا إعدادات نيوليب" });
    } catch (error) {
      setNeoleapStatus({
        ok: false,
        message:
          (error as { message?: string }).message || "تعذّر حفظ الإعدادات",
      });
    } finally {
      setNeoleapLoading(false);
    }
  };

  const handleTestNeoleap = async () => {
    setNeoleapLoading(true);
    setNeoleapStatus(null);

    try {
      const result = await testNeoleapConnection();
      setNeoleapStatus({ ok: result.ok, message: result.message });
    } catch (error) {
      setNeoleapStatus({
        ok: false,
        message:
          (error as { message?: string }).message || "فشل اختبار الاتصال",
      });
    } finally {
      setNeoleapLoading(false);
    }
  };

  const handleTestTap = async () => {
    // إن كان هناك مفتاح محفوظ، نختبره دون الحاجة لإعادة كتابته
    if (!tapSettings.secretKey && !tapSaved.hasSecretKey) {
      alert("يرجى إدخال المفتاح السري");
      return;
    }
    setTapLoading(true);
    try {
      const result = await testTapConnection(
        tapSettings.secretKey,
        tapSettings.publicKey,
      );
      if (result.success) {
        setTapSettings((prev) => ({ ...prev, isConnected: true }));
        alert("تم الاتصال بتاب بنجاح!");
      }
    } catch (error: any) {
      console.error("Tap test error:", error);
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
      setTapSettings((prev) => ({ ...prev, isConnected: false }));
    } finally {
      setTapLoading(false);
    }
  };

  const handleSaveTap = async () => {
    // يكفي وجود مفتاح محفوظ مسبقاً — لا نُجبر على إعادة كتابته
    if (!tapSettings.secretKey && !tapSaved.hasSecretKey) {
      alert("يرجى إدخال المفتاح السري");
      return;
    }
    setTapLoading(true);
    try {
      await saveTapSettings(tapSettings.secretKey, tapSettings.publicKey, tapSettings.merchantId);
      // نعيد الجلب ليعكس النموذج ما هو محفوظ فعلاً
      const tap = await getTapSettings();
      setTapSaved({
        hasSecretKey: tap.hasSecretKey,
        secretKeyMasked: tap.secretKeyMasked || "",
        isLive: !!tap.isLive,
      });
      setTapSettings((prev) => ({ ...prev, secretKey: "", merchantId: tap.merchantId || "" }));
      alert("تم حفظ إعدادات تاب بنجاح");
    } catch (error: any) {
      console.error("Tap save error:", error);
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTapLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPass !== passwordForm.confirm) {
      alert("كلمتا المرور غير متطابقتين");
      return;
    }
    if (passwordForm.newPass.length < 6) {
      alert("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
      return;
    }
    setPasswordLoading(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email)
        throw new Error("لم يتم العثور على المستخدم");
      const credential = EmailAuthProvider.credential(
        currentUser.email,
        passwordForm.current,
      );
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, passwordForm.newPass);
      alert("تم تغيير كلمة المرور بنجاح");
      setShowPasswordModal(false);
      setPasswordForm({ current: "", newPass: "", confirm: "" });
    } catch (error: unknown) {
      console.error("Password change error:", error);
      const msg =
        (error as { code?: string })?.code === "auth/wrong-password"
          ? "كلمة المرور الحالية غير صحيحة"
          : "حدث خطأ أثناء تغيير كلمة المرور";
      alert(msg);
    } finally {
      setPasswordLoading(false);
    }
  };

  const lastLogin = auth.currentUser?.metadata?.lastSignInTime
    ? new Date(auth.currentUser.metadata.lastSignInTime).toLocaleString("ar-SA")
    : "غير متوفر";

  return (
    <div className="settings-page">
      {/* Page Header */}
      <div className="page-header">
        <h1>الإعدادات</h1>
        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={loading}
        >
          {loading ? (
            <Loader className="spinner" size={18} />
          ) : (
            <Save size={18} />
          )}
          حفظ التغييرات
        </button>
      </div>

      <div className="settings-layout">
        {/* Tabs */}
        <div className="settings-tabs">
          {SETTINGS_TABS.map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon size={20} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="settings-content">
          {/* Store Settings */}
          {activeTab === "store" && (
            <div className="settings-card">
              <div className="card-header">
                <Store size={22} />
                <h2>إعدادات المتجر</h2>
              </div>
              <div className="settings-form">
                <div className="form-row">
                  <div className="form-group">
                    <label>اسم المتجر</label>
                    <input
                      type="text"
                      value={storeSettings.storeName}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeName: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>البريد الإلكتروني</label>
                    <input
                      type="email"
                      value={storeSettings.storeEmail}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeEmail: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>رقم الهاتف</label>
                    <input
                      type="tel"
                      value={storeSettings.storePhone}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storePhone: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>العنوان</label>
                    <input
                      type="text"
                      value={storeSettings.storeAddress}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeAddress: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>العملة</label>
                    <select
                      value={storeSettings.currency}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          currency: e.target.value,
                        })
                      }
                    >
                      <option value="SAR">ريال سعودي (SAR)</option>
                      <option value="AED">درهم إماراتي (AED)</option>
                      <option value="KWD">دينار كويتي (KWD)</option>
                      <option value="USD">دولار أمريكي (USD)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>اللغة</label>
                    <select
                      value={storeSettings.language}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          language: e.target.value,
                        })
                      }
                    >
                      <option value="ar">العربية</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Shipping Settings */}
          {activeTab === "shipping" && (
            <div className="settings-card">
              <div className="card-header">
                <Truck size={22} />
                <h2>إعدادات الشحن</h2>
              </div>
              <div className="settings-form">
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={shippingSettings.enableFreeShipping}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          enableFreeShipping: e.target.checked,
                        })
                      }
                    />
                    <span>تفعيل الشحن المجاني</span>
                  </label>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>الحد الأدنى للشحن المجاني (ر.س)</label>
                    <input
                      type="number"
                      value={shippingSettings.freeShippingThreshold}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          freeShippingThreshold: Number(e.target.value),
                        })
                      }
                      disabled={!shippingSettings.enableFreeShipping}
                    />
                  </div>
                  <div className="form-group">
                    <label>تكلفة الشحن الافتراضية (ر.س)</label>
                    <input
                      type="number"
                      value={shippingSettings.defaultShippingCost}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          defaultShippingCost: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>مدة التوصيل المتوقعة</label>
                  <input
                    type="text"
                    value={shippingSettings.estimatedDays}
                    onChange={(e) =>
                      setShippingSettings({
                        ...shippingSettings,
                        estimatedDays: e.target.value,
                      })
                    }
                    placeholder="مثال: 3-5 أيام"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notification Settings */}
          {activeTab === "notifications" && (
            <div className="settings-card">
              <div className="card-header">
                <Bell size={22} />
                <h2>إعدادات الإشعارات</h2>
              </div>
              <div className="settings-form">
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.orderNotifications}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          orderNotifications: e.target.checked,
                        })
                      }
                    />
                    <span>إشعارات الطلبات الجديدة</span>
                  </label>
                </div>
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.lowStockAlert}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          lowStockAlert: e.target.checked,
                        })
                      }
                    />
                    <span>تنبيه انخفاض المخزون</span>
                  </label>
                </div>
                {notificationSettings.lowStockAlert && (
                  <div className="form-group sub-setting">
                    <label>الحد الأدنى للتنبيه</label>
                    <input
                      type="number"
                      value={notificationSettings.lowStockThreshold}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          lowStockThreshold: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                )}
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.customerMessages}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          customerMessages: e.target.checked,
                        })
                      }
                    />
                    <span>رسائل العملاء</span>
                  </label>
                </div>
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.marketingEmails}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          marketingEmails: e.target.checked,
                        })
                      }
                    />
                    <span>رسائل تسويقية</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Payment Settings */}
          {activeTab === "payment" && (
            <div className="settings-card">
              <div className="card-header">
                <CreditCard size={22} />
                <h2>إعدادات الدفع</h2>
              </div>
              <div className="settings-form">
                <p className="settings-description">
                  اختر طرق الدفع المتاحة للعملاء في المتجر
                </p>
                <div className="payment-methods">
                  {paymentMethods.map((method) => (
                    <div key={method.id} className="payment-method">
                      <div className="method-info">
                        <span className="method-name">{method.name}</span>
                        <span className="method-desc">
                          {method.id === "cash" &&
                            "يدفع العميل عند استلام الطلب"}
                          {method.id === "bank" && "تحويل مباشر للحساب البنكي"}
                          {method.id === "card" && "Visa, Mastercard, Mada"}
                          {method.id === "tamara" && "اشترِ الآن وادفع لاحقاً"}
                        </span>
                      </div>
                      <label className="toggle">
                        <input
                          type="checkbox"
                          checked={method.enabled}
                          onChange={() => togglePaymentMethod(method.id)}
                          disabled={method.id === "card"}
                        />
                        <span className="toggle-slider"></span>
                      </label>
                    </div>
                  ))}
                </div>

                {/* Bank Transfer Settings */}
                <div className="bank-settings">
                  <h3>
                    <CreditCard size={18} />
                    بيانات الحساب البنكي (التحويل البنكي)
                  </h3>
                  <p className="settings-description">
                    تظهر هذه البيانات للعميل عند اختياره "التحويل البنكي" في صفحة
                    الدفع
                  </p>
                  <div className="form-row">
                    <div className="form-group">
                      <label>اسم البنك</label>
                      <input
                        type="text"
                        value={bankSettings.bankName}
                        onChange={(e) =>
                          setBankSettings((prev) => ({
                            ...prev,
                            bankName: e.target.value,
                          }))
                        }
                        placeholder="مثال: البنك الأهلي"
                      />
                    </div>
                    <div className="form-group">
                      <label>اسم صاحب الحساب</label>
                      <input
                        type="text"
                        value={bankSettings.accountName}
                        onChange={(e) =>
                          setBankSettings((prev) => ({
                            ...prev,
                            accountName: e.target.value,
                          }))
                        }
                        placeholder="مثال: جبوري للإلكترونيات"
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>رقم الآيبان (IBAN)</label>
                    <input
                      type="text"
                      value={bankSettings.iban}
                      onChange={(e) =>
                        setBankSettings((prev) => ({
                          ...prev,
                          iban: e.target.value.toUpperCase().replace(/\s/g, ""),
                        }))
                      }
                      placeholder="SA0000000000000000000000"
                      dir="ltr"
                    />
                  </div>
                  <div className="form-group">
                    <label>ملاحظة للعميل (اختياري)</label>
                    <input
                      type="text"
                      value={bankSettings.note}
                      onChange={(e) =>
                        setBankSettings((prev) => ({
                          ...prev,
                          note: e.target.value,
                        }))
                      }
                      placeholder="مثال: يرجى إرسال إيصال التحويل عبر الواتساب"
                    />
                  </div>
                </div>

                {/* Tamara Settings */}
                <div className="tamara-settings">
                  <h3>
                    <Clock size={18} />
                    إعدادات تمارا
                  </h3>
                  <div className="form-group">
                    <label>مفتاح API</label>
                    <input
                      type="password"
                      value={tamaraSettings.apiToken}
                      onChange={(e) =>
                        setTamaraSettings((prev) => ({
                          ...prev,
                          apiToken: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder={
                        tamaraSaved.hasApiToken
                          ? tamaraSaved.apiTokenMasked
                          : "أدخل مفتاح API من تمارا"
                      }
                    />
                    {tamaraSaved.hasApiToken && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          color: "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        ✓ مفتاح محفوظ — اتركه فارغاً للإبقاء عليه، أو اكتب
                        مفتاحاً جديداً لاستبداله
                      </small>
                    )}
                  </div>
                  <div className="tamara-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestTamara}
                      disabled={tamaraLoading}
                    >
                      {tamaraLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveTamara}
                      disabled={tamaraLoading}
                    >
                      {tamaraLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>
                  {tamaraSettings.isConnected && (
                    <p className="success-text">✓ متصل بتمارا</p>
                  )}
                </div>

                {/* Tabby Settings */}
                <div className="tabby-settings">
                  <h3>
                    <Clock size={18} />
                    إعدادات تابي
                  </h3>
                  <div className="form-group">
                    <label>المفتاح العام (Public Key)</label>
                    <input
                      type="text"
                      value={tabbySettings.publicKey}
                      onChange={(e) =>
                        setTabbySettings((prev) => ({
                          ...prev,
                          publicKey: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder="pk_xxxxx..."
                    />
                  </div>
                  <div className="form-group">
                    <label>المفتاح السري (Secret Key)</label>
                    <input
                      type="password"
                      value={tabbySettings.secretKey}
                      onChange={(e) =>
                        setTabbySettings((prev) => ({
                          ...prev,
                          secretKey: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder={
                        tabbySaved.hasSecretKey
                          ? tabbySaved.secretKeyMasked
                          : "sk_xxxxx..."
                      }
                    />
                    {tabbySaved.hasSecretKey && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          color: "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        ✓ مفتاح محفوظ — اتركه فارغاً للإبقاء عليه، أو اكتب
                        مفتاحاً جديداً لاستبداله
                      </small>
                    )}
                  </div>
                  <div className="tabby-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestTabby}
                      disabled={tabbyLoading}
                    >
                      {tabbyLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveTabby}
                      disabled={tabbyLoading}
                    >
                      {tabbyLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>
                  {tabbySettings.isConnected && (
                    <p className="success-text">✓ متصل بتابي</p>
                  )}
                </div>

                {/* Tap Settings */}
                <div className="tabby-settings">
                  <h3>
                    <CreditCard size={18} />
                    إعدادات تاب (Tap)
                  </h3>
                  <p className="settings-hint">
                    نموذج البطاقة يظهر مباشرة داخل صفحة الدفع (بدون تحويل
                    لموقع تاب) لمدى، فيزا، ماستركارد وأمريكان إكسبريس. معرّف
                    التاجر (Merchant ID) أدناه <strong>مطلوب</strong> لعمل
                    النموذج — تلقاه بلوحة تاب التجارية (Business Dashboard) في
                    قسم Merchant أو Settings. لتفعيل زر آبل باي أيضاً، لازم
                    تطلب من دعم تاب تفعيله لنطاق متجرك تحديداً.
                  </p>
                  <div className="form-group">
                    <label>المفتاح العام (Public Key)</label>
                    <input
                      type="text"
                      value={tapSettings.publicKey}
                      onChange={(e) =>
                        setTapSettings((prev) => ({
                          ...prev,
                          publicKey: e.target.value.trim(),
                          isConnected: false,
                        }))
                      }
                      placeholder="pk_live_xxxxx..."
                      dir="ltr"
                    />
                  </div>
                  <div className="form-group">
                    <label>المفتاح السري (Secret Key)</label>
                    <input
                      type="password"
                      value={tapSettings.secretKey}
                      onChange={(e) =>
                        setTapSettings((prev) => ({
                          ...prev,
                          secretKey: e.target.value.trim(),
                          isConnected: false,
                        }))
                      }
                      placeholder={
                        tapSaved.hasSecretKey
                          ? tapSaved.secretKeyMasked
                          : "sk_live_xxxxx..."
                      }
                      dir="ltr"
                    />
                    {tapSaved.hasSecretKey && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          color: "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        ✓ مفتاح محفوظ ({tapSaved.isLive ? "Live" : "Test"}) —
                        اتركه فارغاً للإبقاء عليه، أو اكتب مفتاحاً جديداً
                        لاستبداله
                      </small>
                    )}
                  </div>
                  <div className="form-group">
                    <label>معرّف التاجر (Merchant ID) — مطلوب</label>
                    <input
                      type="text"
                      value={tapSettings.merchantId}
                      onChange={(e) =>
                        setTapSettings((prev) => ({
                          ...prev,
                          merchantId: e.target.value.trim(),
                        }))
                      }
                      placeholder="من لوحة تاب التجارية — قسم Merchant أو Settings"
                      dir="ltr"
                    />
                    <small style={{ display: "block", marginTop: "6px" }}>
                      بدونه نموذج البطاقة المُضمّن لن يعمل. نفس المعرّف يُستخدم
                      أيضاً لتفعيل آبل باي لاحقاً بعد تسجيل نطاقك لدى تاب.
                    </small>
                  </div>
                  <div className="tabby-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestTap}
                      disabled={tapLoading}
                    >
                      {tapLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveTap}
                      disabled={tapLoading}
                    >
                      {tapLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>
                  {tapSettings.isConnected && (
                    <p className="success-text">✓ متصل بتاب</p>
                  )}
                </div>

                {/* NeoLeap Settings */}
                <div className="settings-section">
                  <h3>
                    <CreditCard size={20} />
                    إعدادات نيوليب (NeoLeap)
                  </h3>
                  <p className="section-hint">
                    بيانات الربط من إيميل التفعيل. تُحفظ في مستند محمي لا يقرأه
                    إلا الأدمن، ولا تظهر في كود الموقع.
                    <br />
                    <strong>مهم:</strong> نيوليب تحجب أي عنوان IP غير مُسجَّل
                    لديها، فلازم ترسل لهم عنوان الخادم ليعمل الربط.
                  </p>

                  <div className="form-group">
                    <label>Tranportal ID</label>
                    <input
                      type="text"
                      value={neoleapSettings.tranportalId}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          tranportalId: e.target.value.trim(),
                        }))
                      }
                      placeholder="مثال: 3wmWx71V3Yf8nTH"
                      dir="ltr"
                    />
                  </div>

                  <div className="form-group">
                    <label>Tranportal Password</label>
                    <input
                      type="password"
                      value={neoleapSettings.tranportalPassword}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          tranportalPassword: e.target.value,
                        }))
                      }
                      placeholder={
                        neoleapSaved.configured
                          ? "محفوظة — اتركها فارغة للإبقاء عليها"
                          : "كلمة مرور البوابة"
                      }
                      dir="ltr"
                    />
                  </div>

                  <div className="form-group">
                    <label>Terminal Resource Key</label>
                    <input
                      type="password"
                      value={neoleapSettings.resourceKey}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          resourceKey: e.target.value.trim(),
                        }))
                      }
                      placeholder={
                        neoleapSaved.configured
                          ? "محفوظ — اتركه فارغاً للإبقاء عليه"
                          : "مفتاح التشفير من نيوليب"
                      }
                      dir="ltr"
                    />
                  </div>

                  <div className="form-group">
                    <label>معرّف الجهاز (Terminal ID)</label>
                    <input
                      type="text"
                      value={neoleapSettings.terminalId}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          terminalId: e.target.value.trim(),
                        }))
                      }
                      placeholder="مثال: PG540700"
                      dir="ltr"
                    />
                  </div>

                  <div className="form-group">
                    <label>رابط صفحة الدفع (Hosted URL)</label>
                    <input
                      type="text"
                      value={neoleapSettings.hostedUrl}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          hostedUrl: e.target.value.trim(),
                        }))
                      }
                      dir="ltr"
                    />
                    <small style={{ display: "block", marginTop: "6px" }}>
                      بيئة الاختبار والبيئة الحقيقية يختلفان في هذا الرابط —
                      بدّله عند الانتقال للإنتاج.
                    </small>
                  </div>

                  <div className="form-group">
                    <label>وضع التشفير</label>
                    <select
                      value={neoleapSettings.cipherMode}
                      onChange={(e) =>
                        setNeoleapSettings((prev) => ({
                          ...prev,
                          cipherMode: e.target.value,
                        }))
                      }
                      dir="ltr"
                    >
                      <option value="aes-256-raw">AES-256 (المفتاح كما هو)</option>
                      <option value="aes-128-hex">AES-128 (مفتاح سداسي)</option>
                      <option value="aes-128-raw">AES-128 (أول ١٦ محرفاً)</option>
                    </select>
                    <small style={{ display: "block", marginTop: "6px" }}>
                      حدّده حسب دليل الربط الرسمي. لو فشل الدفع برسالة بيانات
                      غير صالحة، جرّب الوضع الآخر.
                    </small>
                  </div>

                  <div className="form-group">
                    <label>عنوان استقبال النتيجة (سجّله لدى نيوليب)</label>
                    <input
                      type="text"
                      value={neoleapSaved.callbackUrl}
                      readOnly
                      dir="ltr"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  </div>

                  <div className="form-group">
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={neoleapSettings.enabled}
                        onChange={(e) =>
                          setNeoleapSettings((prev) => ({
                            ...prev,
                            enabled: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        إظهار نيوليب كوسيلة دفع للعملاء في صفحة الدفع
                      </span>
                    </label>
                    <small style={{ display: "block", marginTop: "6px" }}>
                      لا تفعّلها قبل نجاح أول عملية اختبارية — تاب يبقى شغّالاً
                      حتى ذلك الحين.
                    </small>
                  </div>

                  <div className="tabby-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestNeoleap}
                      disabled={neoleapLoading}
                    >
                      {neoleapLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveNeoleap}
                      disabled={neoleapLoading}
                    >
                      {neoleapLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>

                  {neoleapStatus && (
                    <p
                      className={
                        neoleapStatus.ok ? "success-text" : "error-text"
                      }
                    >
                      {neoleapStatus.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* الذكاء الاصطناعي: مفتاح Anthropic واحد للترجمة والمساعد */}
          {activeTab === "ai" && (
            <div className="settings-card">
              <div className="card-header">
                <Sparkles size={22} />
                <h2>الذكاء الاصطناعي</h2>
              </div>
              <div className="settings-form">
                <p className="settings-description">
                  مفتاح Anthropic واحد يشغّل الترجمة الذكية للمنتجات ومساعد
                  لوحة التحكم معاً.
                </p>

                {/* الترجمة الذكية */}
                <div className="tabby-settings">
                  <h3>
                    <Languages size={18} />
                    الترجمة الذكية للمنتجات
                  </h3>
                  <p className="settings-hint">
                    منتجات CJ تُستورد بأسماء إنجليزية. تترجمها هذه الخدمة إلى
                    عربية طبيعية تلقائياً عبر Claude. احصل على مفتاح API من{" "}
                    <a
                      href="https://console.anthropic.com/settings/keys"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      console.anthropic.com
                    </a>
                    .
                  </p>

                  <div className="form-group">
                    <label>مفتاح Anthropic API</label>
                    <input
                      type="password"
                      value={aiSettings.apiKey}
                      onChange={(e) =>
                        setAiSettings((prev) => ({
                          ...prev,
                          apiKey: e.target.value.trim(),
                        }))
                      }
                      placeholder={
                        aiSaved.hasApiKey
                          ? aiSaved.apiKeyMasked
                          : "sk-ant-xxxxx..."
                      }
                      dir="ltr"
                    />
                    {aiSaved.hasApiKey && (
                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          color: "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        ✓ مفتاح محفوظ — اتركه فارغاً للإبقاء عليه، أو اكتب
                        مفتاحاً جديداً لاستبداله
                      </small>
                    )}
                  </div>

                  <div className="tabby-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestAi}
                      disabled={aiLoading}
                    >
                      {aiLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveAi}
                      disabled={aiLoading}
                    >
                      {aiLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ المفتاح"
                      )}
                    </button>
                  </div>

                  {aiSaved.hasApiKey && (
                    <div className="translate-run">
                      <p className="settings-hint" style={{ marginTop: "18px" }}>
                        {aiSaved.pendingCount > 0
                          ? `${aiSaved.pendingCount} منتج بحاجة لترجمة`
                          : "كل المنتجات مترجمة ✓"}
                      </p>
                      {aiSaved.pendingCount > 0 && (
                        <button
                          className="btn btn-primary"
                          onClick={handleTranslateNow}
                          disabled={translating}
                        >
                          {translating ? (
                            <>
                              <Loader className="spinner" size={16} />
                              جاري الترجمة...
                            </>
                          ) : (
                            <>
                              <Languages size={16} />
                              ترجم المنتجات الآن
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* مساعد لوحة التحكم */}
                <div className="tabby-settings">
                  <h3>
                    <Sparkles size={18} />
                    مساعد لوحة التحكم
                  </h3>
                  <p className="settings-hint">
                    يستعمل مفتاح Anthropic نفسه أعلاه. الأقوى أدقّ في التعديل
                    والتحليل وأغلى، والأرخص يكفي للأسئلة السريعة.
                  </p>

                  {!assistantCfg ? (
                    assistantLoadError ? (
                      <div className="form-group">
                        <p className="settings-hint">
                          تعذّر تحميل إعدادات المساعد: {assistantLoadError}
                        </p>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={reloadAssistant}
                        >
                          إعادة المحاولة
                        </button>
                      </div>
                    ) : (
                      <p className="settings-hint">
                        جارٍ تحميل إعدادات المساعد…
                      </p>
                    )
                  ) : (
                    <>
                      <div className="form-group">
                        <label>
                          النموذج{assistantCfg.modelLocked ? " 🔒 مقفول" : ""}
                        </label>
                        <select
                          value={assistantCfg.model}
                          disabled={
                            lockBusy || (assistantCfg.modelLocked && !lockPw)
                          }
                          onChange={(e) =>
                            assistantCfg.modelLocked
                              ? changeLockedModel(e.target.value)
                              : patchAssistant({ model: e.target.value })
                          }
                        >
                          {Object.keys(MODEL_LABELS).map((id) => (
                            <option key={id} value={id}>
                              {MODEL_LABELS[id]}
                            </option>
                          ))}
                        </select>
                        {assistantCfg.modelLocked ? (
                          <>
                            <input
                              type="password"
                              autoComplete="current-password"
                              placeholder="كلمة سر الموديل"
                              value={lockPw}
                              onChange={(e) => setLockPw(e.target.value)}
                            />
                            <p className="settings-hint">
                              اكتب كلمة السر ثم اختر الموديل، أو شيل القفل.
                            </p>
                            <button
                              type="button"
                              className="btn btn-outline"
                              disabled={!lockPw || lockBusy}
                              onClick={() => saveModelLock("clear")}
                            >
                              شيل القفل
                            </button>
                          </>
                        ) : (
                          <>
                            <input
                              type="password"
                              autoComplete="new-password"
                              placeholder="كلمة سر لقفل الموديل (8 أحرف على الأقل)"
                              value={newLockPw}
                              onChange={(e) => setNewLockPw(e.target.value)}
                            />
                            <input
                              type="password"
                              autoComplete="new-password"
                              placeholder="أعد كتابة كلمة السر"
                              value={newLockPw2}
                              onChange={(e) => setNewLockPw2(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-outline"
                              disabled={
                                newLockPw.length < 8 || !newLockPw2 || lockBusy
                              }
                              onClick={() => saveModelLock("set")}
                            >
                              اقفل الموديل
                            </button>
                            <p className="settings-hint">
                              بعد القفل ما يتغيّر الموديل إلا بكلمة السر.
                            </p>
                          </>
                        )}
                        {lockMsg && <p className="settings-hint">{lockMsg}</p>}
                      </div>

                      <div className="form-group">
                        <label>مستوى التفكير</label>
                        <select
                          value={assistantCfg.effort}
                          onChange={(e) =>
                            patchAssistant({ effort: e.target.value })
                          }
                        >
                          {Object.keys(EFFORT_LABELS).map((id) => (
                            <option key={id} value={id}>
                              {EFFORT_LABELS[id]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>السقف اليومي (ألف رمز)</label>
                        <input
                          type="number"
                          min={20}
                          max={20000}
                          step={10}
                          value={
                            capDraft ??
                            String(Math.round(assistantCfg.dailyTokenCap / 1000))
                          }
                          onChange={(e) => setCapDraft(e.target.value)}
                          onBlur={commitCap}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitCap();
                            }
                          }}
                          dir="ltr"
                        />
                      </div>

                      <div className="form-group">
                        <label
                          style={{
                            display: "flex",
                            gap: "8px",
                            alignItems: "center",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={assistantCfg.enabled}
                            onChange={(e) =>
                              patchAssistant({ enabled: e.target.checked })
                            }
                          />
                          المساعد مفعّل
                        </label>
                      </div>

                      <p className="settings-hint">
                        اليوم: {assistantCfg.today.questions} سؤالاً — نحو{" "}
                        {assistantCfg.today.estimatedSar.toFixed(2)} ر.س
                        {!assistantCfg.hasApiKey &&
                          " — أضف المفتاح أعلاه ليعمل المساعد"}
                      </p>
                      {assistantMsg && (
                        <p className="settings-hint">{assistantMsg}</p>
                      )}
                    </>
                  )}
                </div>

                {/* تحسين صور المنتجات */}
                <div className="tabby-settings">
                  <h3>
                    <ImageIcon size={18} />
                    صور المنتجات
                  </h3>
                  <p className="settings-hint">
                    المساعد يرى صور منتجاتك بمفتاح Anthropic نفسه: يرتّبها،
                    ويحذف الرديئة والميتة، ويبحث في الإنترنت عن صور المنتج
                    الحقيقية ويقترح إضافتها. والصورة التي خلفيتها بيضاء أصلاً
                    يؤطّرها مجاناً بلا مفتاح: يقصّ الفراغ ويوسّط المنتج على مربع
                    أبيض. أما إزالة خلفيةٍ مزدحمة فعبر خدمة صور مدفوعة: يعرض
                    المساعد الصورة قبل وبعد لتعتمدها، وتُخصم الصورة من رصيدك عند
                    المعاينة ولو لم تعتمدها.
                  </p>

                  {assistantCfg && (
                    <>
                      <div className="form-group">
                        <label>خدمة التحسين</label>
                        <select
                          value={imageProvider}
                          onChange={(e) => {
                            setImageProviderDraft(e.target.value);
                            setImageKeyMsg(null);
                          }}
                        >
                          <option value="pixian">
                            Pixian — الأرخص، رصيد بلا اشتراك (موصى به)
                          </option>
                          <option value="photoroom">
                            Photoroom — اشتراك شهري
                          </option>
                        </select>
                        <small className="settings-hint" style={{ display: "block", marginTop: "6px" }}>
                          {imageProvider === "pixian" ? (
                            <>
                              أقل من ٠٫٠٠٤ دولار للصورة؛ أصغر باقة ٥ دولارات (٢٥٠
                              نقطة تكفي أكثر من ألف صورة) وتبقى صالحة سنتين من آخر
                              شراء. أنشئ حساباً
                              وخذ المعرّف والسرّ من{" "}
                              <a
                                href="https://pixian.ai/api"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                صفحة Pixian API
                              </a>
                              ، واشترِ باقة من{" "}
                              <a
                                href="https://pixian.ai/pricing"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                صفحة الأسعار
                              </a>
                              .
                            </>
                          ) : (
                            <>
                              ٠٫١ دولار للصورة؛ أرخص خطة ٢٠ دولاراً شهرياً
                              تكفي ٢٠٠ تحسين، وما لا يُستعمل لا يُرحَّل. خذ
                              المفتاح من{" "}
                              <a
                                href="https://app.photoroom.com/api-dashboard"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                لوحة Photoroom
                              </a>
                              . المفتاح الذي يبدأ بـ sandbox_ مجاني للتجربة
                              لكنه يطبع علامة مائية.
                            </>
                          )}
                        </small>
                      </div>

                      {imageProvider === "pixian" ? (
                        <div className="form-row">
                          <div className="form-group">
                            <label>المعرّف (API Id)</label>
                            <input
                              type="text"
                              value={pixianIdDraft}
                              onChange={(e) =>
                                setPixianIdDraft(e.target.value.trim())
                              }
                              placeholder={
                                savedKeyIsThisProvider
                                  ? assistantCfg.imageKeyMasked
                                  : "px…"
                              }
                              autoComplete="off"
                              dir="ltr"
                            />
                          </div>
                          <div className="form-group">
                            <label>السرّ (API Secret)</label>
                            <input
                              type="password"
                              value={pixianSecretDraft}
                              onChange={(e) =>
                                setPixianSecretDraft(e.target.value.trim())
                              }
                              placeholder={savedKeyIsThisProvider ? "••••••••" : ""}
                              autoComplete="new-password"
                              dir="ltr"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="form-group">
                          <label>مفتاح Photoroom API</label>
                          <input
                            type="password"
                            value={imageKeyDraft}
                            onChange={(e) =>
                              setImageKeyDraft(e.target.value.trim())
                            }
                            placeholder={
                              savedKeyIsThisProvider
                                ? assistantCfg.imageKeyMasked
                                : "الصق المفتاح هنا"
                            }
                            autoComplete="new-password"
                            dir="ltr"
                          />
                        </div>
                      )}

                      <small
                        style={{
                          display: "block",
                          marginBottom: "10px",
                          color: !assistantCfg.hasImageKey
                            ? "#64748b"
                            : assistantCfg.imageDailyCap === 0
                              ? "#b45309"
                              : "var(--success)",
                          fontWeight: 600,
                        }}
                      >
                        {assistantCfg.hasImageKey
                          ? `✓ مفتاح ${
                              assistantCfg.imageProvider === "photoroom"
                                ? "Photoroom"
                                : "Pixian"
                            } محفوظ — ${
                              assistantCfg.imageDailyCap === 0
                                ? "التحسين موقوف (السقف اليومي صفر)"
                                : "التحسين يعمل"
                            }${
                              assistantCfg.imageTestKey
                                ? " (مفتاح تجريبي: الصور بعلامة مائية — لا تعتمدها)"
                                : ""
                            }${
                              assistantCfg.imageProvider !== imageProvider
                                ? ". حفظ مفتاح للخدمة المختارة يستبدله"
                                : ""
                            }`
                          : "لا مفتاح — المساعد يرى الصور ويرتّبها، والتحسين متوقف"}
                      </small>

                      <div className="tabby-actions">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => runImageKey("test")}
                          disabled={
                            imageKeyBusy ||
                            (!imageDraftFilled && !savedKeyIsThisProvider)
                          }
                        >
                          {imageKeyBusy ? (
                            <Loader className="spinner" size={16} />
                          ) : (
                            "اختبار المفتاح"
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => runImageKey("save")}
                          disabled={imageKeyBusy || !imageDraftFilled}
                        >
                          {imageKeyBusy ? (
                            <Loader className="spinner" size={16} />
                          ) : (
                            "حفظ المفتاح"
                          )}
                        </button>
                        {assistantCfg.hasImageKey && (
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => runImageKey("clear")}
                            disabled={imageKeyBusy}
                          >
                            إزالة المفتاح
                          </button>
                        )}
                      </div>

                      {imageKeyMsg && (
                        <p
                          className="settings-hint"
                          style={{
                            color: imageKeyMsg.ok ? "var(--success)" : "#b91c1c",
                          }}
                        >
                          {imageKeyMsg.text}
                        </p>
                      )}

                      <div className="form-group" style={{ marginTop: "14px" }}>
                        <label>سقف التحسين اليومي (صورة)</label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          step={1}
                          value={
                            imageCapDraft ?? String(assistantCfg.imageDailyCap)
                          }
                          onChange={(e) => {
                            setImageCapDraft(e.target.value);
                            setImageCapMsg(null);
                          }}
                          onBlur={() => void commitImageCap()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitImageCap();
                            }
                          }}
                          dir="ltr"
                        />
                        {imageCapMsg && (
                          <small
                            style={{
                              display: "block",
                              marginTop: "6px",
                              fontWeight: 600,
                              color: imageCapMsg.ok
                                ? "var(--success)"
                                : "#b91c1c",
                            }}
                          >
                            {imageCapMsg.text}
                          </small>
                        )}
                      </div>

                      <p className="settings-hint">
                        اليوم: {assistantCfg.today.imageEdits} من{" "}
                        {assistantCfg.imageDailyCap} صورة للمتجر كله (كل
                        المديرين) — وفي الرسالة الواحدة ٤ صور كحدٍّ أقصى. صفرٌ
                        يوقف التحسين.
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Email Settings */}
          {activeTab === "email" && (
            <div className="settings-card">
              <div className="card-header">
                <Mail size={22} />
                <h2>إعدادات البريد الإلكتروني</h2>
              </div>
              <p className="section-desc" style={{ marginBottom: "20px", color: "#64748b" }}>
                إعداد SMTP لإرسال إشعارات الطلبات للعملاء تلقائياً
              </p>
              <div className="settings-form">
                <div className="form-row">
                  <div className="form-group">
                    <label>خادم SMTP</label>
                    <input
                      type="text"
                      value={emailSettings.smtpHost}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpHost: e.target.value })
                      }
                      placeholder="smtp.gmail.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>منفذ SMTP</label>
                    <input
                      type="number"
                      value={emailSettings.smtpPort}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpPort: parseInt(e.target.value) || 587 })
                      }
                      placeholder="587"
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>اسم المستخدم / البريد</label>
                    <input
                      type="email"
                      value={emailSettings.smtpUser}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpUser: e.target.value })
                      }
                      placeholder="your@email.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>كلمة مرور التطبيق</label>
                    <input
                      type="password"
                      value={emailSettings.smtpPassword}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpPassword: e.target.value })
                      }
                      placeholder="••••••••••••••••"
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>بريد المرسل</label>
                    <input
                      type="email"
                      value={emailSettings.fromEmail}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, fromEmail: e.target.value })
                      }
                      placeholder="noreply@jabory.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>اسم المرسل</label>
                    <input
                      type="text"
                      value={emailSettings.fromName}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, fromName: e.target.value })
                      }
                      placeholder="متجر جبوري"
                    />
                  </div>
                </div>
                <div className="info-box" style={{ marginTop: "20px", padding: "15px", background: "#f1f5f9", borderRadius: "8px" }}>
                  <h4 style={{ marginBottom: "10px", fontSize: "14px" }}>💡 إعدادات Gmail</h4>
                  <ul style={{ fontSize: "13px", color: "#64748b", paddingRight: "20px" }}>
                    <li>خادم SMTP: <code>smtp.gmail.com</code></li>
                    <li>المنفذ: <code>587</code></li>
                    <li>يجب تفعيل المصادقة الثنائية وإنشاء "كلمة مرور التطبيق" من حسابك</li>
                  </ul>
                </div>
                <div className="form-actions" style={{ marginTop: "20px" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      setEmailLoading(true);
                      try {
                        await updateSettings({ email: emailSettings });
                        alert("تم حفظ إعدادات البريد بنجاح");
                      } catch (error) {
                        console.error("Error saving email settings:", error);
                        alert("حدث خطأ أثناء الحفظ");
                      } finally {
                        setEmailLoading(false);
                      }
                    }}
                    disabled={emailLoading}
                  >
                    {emailLoading ? <Loader className="spinner" size={18} /> : <Save size={18} />}
                    حفظ إعدادات البريد
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Security Settings */}
          {activeTab === "security" && (
            <div className="settings-card">
              <div className="card-header">
                <Shield size={22} />
                <h2>إعدادات الأمان</h2>
              </div>
              <div className="settings-form">
                <div className="security-info">
                  <p>
                    <strong>البريد الإلكتروني:</strong> {user?.email}
                  </p>
                  <p>
                    <strong>الدور:</strong>{" "}
                    {user?.role === "admin" ? "مدير النظام" : "عميل"}
                  </p>
                  <p>
                    <strong>آخر تسجيل دخول:</strong> {lastLogin}
                  </p>
                </div>
                <div className="form-group">
                  <button
                    className="btn btn-outline"
                    onClick={() => setShowPasswordModal(true)}
                  >
                    تغيير كلمة المرور
                  </button>
                </div>
                <div className="form-group">
                  <button
                    className="btn btn-outline"
                    disabled
                    onClick={() => alert("هذه الميزة ستكون متاحة قريباً")}
                  >
                    تفعيل المصادقة الثنائية (قريباً)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Password Change Modal */}
      {showPasswordModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowPasswordModal(false)}
        >
          <div className="modal small" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>تغيير كلمة المرور</h2>
              <button
                className="close-btn"
                onClick={() => setShowPasswordModal(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleChangePassword}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">كلمة المرور الحالية</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.current}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        current: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">كلمة المرور الجديدة</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.newPass}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        newPass: e.target.value,
                      })
                    }
                    required
                    minLength={6}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">تأكيد كلمة المرور</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.confirm}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        confirm: e.target.value,
                      })
                    }
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowPasswordModal(false)}
                  disabled={passwordLoading}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={passwordLoading}
                >
                  {passwordLoading ? (
                    <Loader className="spinner" size={18} />
                  ) : (
                    "تغيير كلمة المرور"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
