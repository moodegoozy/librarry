import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Send,
  Settings2,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  askAssistant,
  getAssistantSettings,
  saveAssistantSettings,
} from "../../services/assistant";
import type {
  AssistantAction,
  AssistantSettings,
  AssistantTurn,
} from "../../services/assistant";
import "./AssistantPanel.css";

/**
 * لوحة المساعد — زر عائم داخل لوحة التحكم.
 *
 * قرار واحد يستحق التوضيح: ردّ النموذج يُعرض نصاً خاماً عبر
 * white-space: pre-wrap، بلا Markdown ولا HTML. وصف منتج قادم من مورد
 * قد يحمل وسماً أو رابطاً، ولو عرضناه مُنسّقاً لصار النموذج قناة لرسم
 * أزرار ووصلات في لوحة المدير. الخادم يحجب الروابط، وهنا لا نُفسِّر شيئاً.
 */

interface Bubble {
  role: "user" | "assistant";
  text: string;
  actions?: AssistantAction[];
  sar?: number;
  tools?: string[];
  /** الجواب لم يكتمل: بلغ سقف الطول أو الدورات أو انقطع النداء */
  incomplete?: string;
}

const SUGGESTIONS = [
  "وش مشاكل المتجر الآن؟",
  "كم بعت آخر ٧ أيام؟",
  "أكثر ٥ منتجات مبيعاً هذا الشهر",
  "كم أدين للموردين؟",
];

const MODEL_LABELS: Record<string, string> = {
  "claude-opus-5-5": "الأقوى — Opus",
  "claude-sonnet-5-5": "متوازن — Sonnet",
  "claude-haiku-5-5": "الأرخص — Haiku",
};

const EFFORT_LABELS: Record<string, string> = {
  low: "سريع واقتصادي",
  medium: "متوسط",
  high: "تحليل أعمق",
};

const AssistantPanel = () => {
  const [open, setOpen] = useState(false);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const conversationId = useRef(
    `c${Math.floor(Date.now() / 1000).toString(36)}`,
  );
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;

    getAssistantSettings()
      .then(setSettings)
      .catch(() => setSettings(null));

    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [bubbles, open, busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setShowSettings(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;

    setError("");
    setInput("");

    const nextBubbles: Bubble[] = [
      ...bubbles,
      { role: "user", text: question },
    ];
    setBubbles(nextBubbles);
    setBusy(true);

    try {
      // نرسل آخر ٢٠ دوراً نصاً فقط — الخادم يرفض أي شيء غير ذلك
      const turns: AssistantTurn[] = nextBubbles
        .slice(-20)
        .map((b) => ({ role: b.role, text: b.text }));

      const res = await askAssistant(turns, conversationId.current);

      const incomplete = res.error
        ? "انقطع قبل الإكمال — راجع ما طُبّق أدناه"
        : res.stoppedBy === "max_tokens"
          ? "الجواب طويل وقُطع — اسأل عن جزء أصغر"
          : res.stoppedBy === "round_limit" || res.stoppedBy === "tool_limit"
            ? "بلغ حدّ الخطوات في سؤال واحد — جزّئ الطلب"
            : undefined;

      setBubbles([
        ...nextBubbles,
        {
          role: "assistant",
          text: res.reply,
          actions: res.actions,
          sar: res.usage?.estimatedSar,
          tools: res.toolsUsed,
          incomplete,
        },
      ]);

      if (res.usage) {
        setSettings((prev) =>
          prev
            ? {
                ...prev,
                today: {
                  ...prev.today,
                  questions: prev.today.questions + 1,
                  estimatedSar:
                    Math.round(
                      (prev.today.estimatedSar + res.usage.estimatedSar) * 1000,
                    ) / 1000,
                },
              }
            : prev,
        );
      }
    } catch (e) {
      const message =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: unknown }).message)
          : "تعذّر الاتصال بالمساعد";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const patchSettings = async (patch: Partial<AssistantSettings>) => {
    if (!settings) return;

    const previous = settings;
    setSettings({ ...settings, ...patch } as AssistantSettings);

    try {
      // المفاتيح المتغيّرة وحدها. @firebase/functions يمرّ على كل مفتاح
      // موجود في الكائن ويحوّل undefined إلى null، والخادم يرفض null
      // كقيمة غير مدعومة — فإرسال الأربعة دائماً كان يُفشل كل حفظ.
      const payload: {
        model?: string;
        effort?: string;
        enabled?: boolean;
        dailyTokenCap?: number;
      } = {};

      if (patch.model !== undefined) payload.model = patch.model;
      if (patch.effort !== undefined) payload.effort = patch.effort;
      if (patch.enabled !== undefined) payload.enabled = patch.enabled;
      if (patch.dailyTokenCap !== undefined) {
        payload.dailyTokenCap = patch.dailyTokenCap;
      }

      await saveAssistantSettings(payload);
    } catch {
      // الإرجاع ضروري: لو بقيت القائمة تعرض "الأرخص — Haiku" والمحفوظ
      // أوبس، حُسب كل سؤال بأربعين ضعف السعر والمالك يظن أنه وفّر.
      //
      // لكن المفاتيح المعدَّلة وحدها: إرجاع اللقطة كاملة يمحو عدّاد
      // أسئلة اليوم وكلفتها إن انتهى سؤال أثناء انتظار الحفظ.
      setSettings((current) => {
        if (!current) return current;
        const reverted = { ...current } as unknown as Record<string, unknown>;
        const old = previous as unknown as Record<string, unknown>;
        for (const key of Object.keys(patch)) {
          reverted[key] = old[key];
        }
        return reverted as unknown as AssistantSettings;
      });
      setError("تعذّر حفظ الإعدادات — بقي الإعداد السابق");
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        className="assistant-fab"
        onClick={() => setOpen(true)}
        title="مساعد المتجر"
        aria-label="افتح مساعد المتجر"
      >
        <Sparkles size={22} />
      </button>
    );
  }

  return (
    <div className="assistant-panel" role="dialog" aria-label="مساعد المتجر">
      <div className="assistant-head">
        <div className="assistant-title">
          <Sparkles size={18} />
          <span>مساعد المتجر</span>
        </div>

        <div className="assistant-head-actions">
          {settings && (
            <span className="assistant-cost" title="تقدير كلفة اليوم">
              {settings.today.estimatedSar.toFixed(2)} ر.س
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            title="إعدادات المساعد"
            aria-label="إعدادات المساعد"
          >
            <Settings2 size={17} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="إغلاق"
            aria-label="إغلاق"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {showSettings && settings && (
        <div className="assistant-settings">
          <label>
            <span>النموذج</span>
            <select
              value={settings.model}
              onChange={(e) => patchSettings({ model: e.target.value })}
            >
              {Object.keys(MODEL_LABELS).map((id) => (
                <option key={id} value={id}>
                  {MODEL_LABELS[id]}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>مستوى التفكير</span>
            <select
              value={settings.effort}
              onChange={(e) => patchSettings({ effort: e.target.value })}
            >
              {Object.keys(EFFORT_LABELS).map((id) => (
                <option key={id} value={id}>
                  {EFFORT_LABELS[id]}
                </option>
              ))}
            </select>
          </label>

          <div className="assistant-settings-note">
            أسئلة اليوم: {settings.today.questions} — المتبقي من السقف:{" "}
            {Math.round(settings.today.remainingTokens / 1000)} ألف رمز
            {!settings.hasApiKey && " — المفتاح غير مُعد بعد"}
          </div>
        </div>
      )}

      <div className="assistant-body">
        {bubbles.length === 0 && (
          <div className="assistant-empty">
            <p>
              اسألني عن أرقام متجرك، أو كلّفني بعمل: تحسين أسماء المنتجات،
              ترتيب صورها، نقل منتج لتصنيفه الصحيح، أو إخفاء منتج نافد.
            </p>
            <div className="assistant-chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {bubbles.map((b, i) => (
          <div key={i} className={`assistant-msg ${b.role}`}>
            <div className="assistant-text">{b.text}</div>

            {b.actions && b.actions.length > 0 && (
              <div className="assistant-actions">
                {b.actions.map((a, j) => (
                  <div key={j} className="assistant-action">
                    <span>{a.result?.summary || a.tool}</span>
                    {a.result?.actionId && !a.result?.alreadyUndone && (
                      <button
                        type="button"
                        onClick={() =>
                          send(`ارجع التعديل رقم ${a.result.actionId}`)
                        }
                      >
                        <Undo2 size={13} /> تراجع
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {b.incomplete && (
              <div className="assistant-incomplete">{b.incomplete}</div>
            )}

            {b.role === "assistant" && typeof b.sar === "number" && (
              <div className="assistant-meta">
                {b.sar.toFixed(3)} ر.س
                {b.tools && b.tools.length > 0
                  ? ` — ${b.tools.length} استعلام`
                  : ""}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="assistant-msg assistant-busy">
            <Loader2 size={15} className="assistant-spin" />
            <span>أفحص بيانات المتجر…</span>
          </div>
        )}

        {error && (
          <div className="assistant-error">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      <form
        className="assistant-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="اكتب سؤالك أو المطلوب…"
          rows={1}
          maxLength={4000}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !input.trim()} title="إرسال">
          <Send size={16} />
        </button>
      </form>

      {/* ثابت في الواجهة لا في ردّ النموذج: نصّ يكتبه المساعد لا يستطيع
          إزالته أو تعديله، فيبقى التحذير صادقاً دائماً. */}
      <div className="assistant-foot">
        يقرأ بياناتك ويعدّل نصوص المنتجات فقط. لا يعدّل الأسعار ولا المخزون
        ولا الطلبات — راجع أي رقم من صفحته في اللوحة.
      </div>
    </div>
  );
};

export default AssistantPanel;
