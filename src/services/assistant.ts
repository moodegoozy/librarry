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

export interface AssistantAction {
  tool: string;
  result: {
    ok?: boolean;
    actionId?: string;
    productId?: string;
    summary?: string;
    alreadyUndone?: boolean;
  };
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

export interface AssistantSettings {
  hasApiKey: boolean;
  model: string;
  effort: string;
  enabled: boolean;
  dailyTokenCap: number;
  today: {
    questions: number;
    billableTokens: number;
    remainingTokens: number;
    estimatedSar: number;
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
  effort?: string;
  enabled?: boolean;
  dailyTokenCap?: number;
}): Promise<{ success: boolean; message: string }> {
  const fn = httpsCallable(functions, "assistantSaveSettings");
  const result = await fn(patch);
  return result.data as { success: boolean; message: string };
}
