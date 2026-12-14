import { getFunctions, httpsCallable } from "firebase/functions";

const functions = getFunctions();

/**
 * مساعد لوحة التحكم.
 *
 * المهلة هي النقطة الحرجة هنا: حلقة الأدوات على الخادم قد تحتاج دقائق،
 * و@firebase/functions يقطع الاتصال عند ٧٠ ثانية افتراضياً فيظهر الخطأ
 * وكأن الدالة فشلت. لذلك نمرّر timeout صريحاً مساوياً لمهلة الدالة.
 */
const CALL_TIMEOUT_MS = 540000;

export interface AssistantTurn {
  role: "user" | "assistant";
  text: string;
}

export interface AssistantUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  estimatedSar: number;
  cacheWorking: boolean;
}

export interface ProposalRow {
  productId: string;
  name?: string;
  from?: unknown;
  to?: unknown;
  /** below_cost | big_jump */
  flag?: string;
  cost?: number;
  /** الاعتماد يُزيل السعر المشطوب لهذا المنتج (oldFrom) لأنه لم يعد أعلى */
  clearOldPrice?: boolean;
  oldFrom?: number;
}

/** صورة يبدّلها الاعتماد في موضعها: الحاضرة ← الجديدة */
export interface ImagePair {
  index: number;
  before: string;
  after: string;
}

export interface AssistantActionResult {
  ok?: boolean;
  summary?: string;
  actionId?: string;
  /** نتيجة تراجع: الأثر الذي أُلغي — لا زرّ تراجع عليها */
  undoneActionId?: string;
  alreadyUndone?: boolean;
  repeated?: boolean;
  productId?: string;
  orderId?: string;
  /** توجيه الخادم: الإيميل خرج، السلال بسعرها… */
  serverNote?: string;
  /** اقتراح ينتظر اعتماد المالك — لم يُطبَّق منه شيء */
  proposed?: boolean;
  proposalId?: string;
  kind?: string;
  title?: string;
  reason?: string;
  rows?: ProposalRow[];
  count?: number;
  flaggedCount?: number;
  skipped?: { productId: string; name?: string; reason?: string }[];
  images?: string[];
  /** كل ما يكتبه الاعتماد ولا يظهر في العنوان */
  details?: string[];
  /** وصف منتجٍ جديد كاملاً */
  description?: string;
  /** تحسين صورة أو التراجع عنه: تُرى الصورتان جنباً إلى جنب */
  imagePairs?: ImagePair[];
  /** false: الإلغاء نهائي — لا زرّ تراجع */
  reversible?: boolean;
  /** تراجعٌ عن دفعة أُرجع بعضها: الأثر يبقى قابلاً لإعادة المحاولة */
  partial?: boolean;
  restored?: number;
  remaining?: number;
}

export interface AssistantAction {
  tool: string;
  result: AssistantActionResult;
}

export interface ProposalDecision {
  ok?: boolean;
  /** applied | rejected | expired */
  status: string;
  summary?: string;
  actionId?: string | null;
  undoneActionId?: string;
  already?: boolean;
  /** false: الإلغاء نهائي — لا زرّ تراجع */
  reversible?: boolean;
  partial?: boolean;
  /** توجيه الخادم بعد التنفيذ: «التراجع نفسه أرسل للعميل إيميلاً»… */
  serverNote?: string;
}

export interface AssistantReply {
  reply: string;
  /** انقطاع في منتصف الحلقة: التعديلات المنفَّذة تصل مع هذا الحقل */
  error?: string;
  toolsUsed: string[];
  actions: AssistantAction[];
  usage: AssistantUsage;
  stoppedBy: string;
  conversationId: string;
}

/** نرسل النص والدور فقط — الخادم يبني كتل المحتوى بنفسه */
export async function askAssistant(
  messages: AssistantTurn[],
  conversationId?: string,
): Promise<AssistantReply> {
  const fn = httpsCallable<
    { messages: AssistantTurn[]; conversationId?: string },
    AssistantReply
  >(functions, "assistantChat", { timeout: CALL_TIMEOUT_MS });

  const result = await fn({
    messages: messages.map((m) => ({ role: m.role, text: m.text })),
    conversationId,
  });

  return result.data;
}

/**
 * زرّا «اعتمد/ألغِ» و«تراجع» يناديان الخادم مباشرة لا عبر النموذج: القرار
 * للمالك، ولا يُدفع عنهما رمز. والمهلة الافتراضية تكفي — لا حلقة أدوات هنا.
 */
export async function decideAssistantProposal(
  proposalId: string,
  approve: boolean,
): Promise<ProposalDecision> {
  const fn = httpsCallable<
    { proposalId: string; approve: boolean },
    ProposalDecision
  >(functions, "assistantApprove");
  const result = await fn({ proposalId, approve });
  return result.data;
}

export async function undoAssistantAction(
  actionId: string,
): Promise<AssistantActionResult> {
  const fn = httpsCallable<{ actionId: string }, AssistantActionResult>(
    functions,
    "assistantUndo",
  );
  const result = await fn({ actionId });
  return result.data;
}

/** تسميات النموذج والتفكير — مصدر واحد للوحة المساعد ولصفحة الإعدادات */
export const MODEL_LABELS: Record<string, string> = {
  "claude-opus-5-5": "الأقوى — Opus",
  "claude-sonnet-5-5": "متوازن — Sonnet",
  "claude-haiku-5-5": "الأرخص — Haiku",
};

export const EFFORT_LABELS: Record<string, string> = {
  low: "سريع واقتصادي",
  medium: "متوسط",
  high: "تحليل أعمق",
};

export interface AssistantSettings {
  hasApiKey: boolean;
  model: string;
  effort: string;
  enabled: boolean;
  dailyTokenCap: number;
  /** النموذج مقفول بكلمة سر: لا يتغيّر إلا بها (البصمة لا تعود أبداً) */
  modelLocked: boolean;
  /** خدمة تحسين الصور: المفتاح لا يعود كاملاً أبداً */
  hasImageKey: boolean;
  /** pixian | photoroom */
  imageProvider: string;
  imageKeyMasked: string;
  /** مفتاح Photoroom تجريبي (sandbox_): الصور تخرج بعلامة مائية */
  imageTestKey: boolean;
  imageDailyCap: number;
  today: {
    questions: number;
    billableTokens: number;
    remainingTokens: number;
    estimatedSar: number;
    imageEdits: number;
  };
}

export async function getAssistantSettings(): Promise<AssistantSettings> {
  const fn = httpsCallable<void, AssistantSettings>(
    functions,
    "assistantGetSettings",
  );
  const result = await fn();
  return result.data;
}

export async function saveAssistantSettings(patch: {
  model?: string;
  /** مع model حين يكون مقفولاً */
  modelPassword?: string;
  /** set: قفلٌ جديد (current إن كان مقفولاً) — clear: فتحه بـcurrent */
  modelLock?: { action: "set" | "clear"; password?: string; current?: string };
  effort?: string;
  enabled?: boolean;
  dailyTokenCap?: number;
  imageDailyCap?: number;
}): Promise<{ success: boolean; message: string; model?: string; modelLocked?: boolean }> {
  const fn = httpsCallable(functions, "assistantSaveSettings");
  const result = await fn(patch);
  // model وmodelLocked: الحال بعد الحفظ كما قرأها الخادم
  return result.data as { success: boolean; message: string; model?: string; modelLocked?: boolean };
}

export interface ImageKeyInput {
  /** pixian | photoroom */
  provider: string;
  /** Photoroom */
  apiKey?: string;
  /** Pixian */
  apiId?: string;
  apiSecret?: string;
}

/**
 * مفتاح خدمة الصور: يُكتب ويُفحص ويُزال، ولا يُقرأ. الحفظ يفحصه عند الخدمة
 * أولاً، فمفتاحٌ مرفوض لا يُحفظ؛ وwarn: حُفظ مع تنبيه (رصيد صفر، تعذّر الفحص).
 */
export async function manageImageKey(
  action: "save" | "test" | "clear",
  input?: ImageKeyInput,
): Promise<{ ok: boolean; message: string; warn?: boolean }> {
  const fn = httpsCallable<
    { action: string } & Partial<ImageKeyInput>,
    { ok: boolean; message: string; warn?: boolean }
  >(functions, "assistantImageKey");
  const result = await fn({ action, ...(input || {}) });
  return result.data;
}
