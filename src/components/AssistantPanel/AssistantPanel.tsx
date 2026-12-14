import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Send,
  Settings2,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  askAssistant,
  decideAssistantProposal,
  EFFORT_LABELS,
  getAssistantSettings,
  MODEL_LABELS,
  saveAssistantSettings,
  undoAssistantAction,
} from "../../services/assistant";
import type {
  AssistantAction,
  AssistantActionResult,
  AssistantSettings,
  AssistantTurn,
  ProposalDecision,
} from "../../services/assistant";
import "./AssistantPanel.css";

/**
 * لوحة المساعد — زر عائم داخل لوحة التحكم.
 *
 * قرار واحد يستحق التوضيح: ردّ النموذج يُعرض نصاً خاماً عبر
 * white-space: pre-wrap، بلا Markdown ولا HTML. وصف منتج قادم من مورد
 * قد يحمل وسماً أو رابطاً، ولو عرضناه مُنسّقاً لصار النموذج قناة لرسم
 * أزرار ووصلات في لوحة المدير. الخادم يحجب الروابط، وهنا لا نُفسِّر شيئاً.
 *
 * وبطاقة الاقتراح تُبنى من نتيجة الأداة لا من نصّ الردّ: زرّ «اعتمد» يرسل
 * معرّف الاقتراح إلى assistantApprove مباشرة، فلا يملك النموذج — ولا نصٌّ
 * مدسوس في بياناته — أن يعتمد شيئاً بنفسه.
 */

interface Bubble {
  role: "user" | "assistant";
  text: string;
  actions?: AssistantAction[];
  sar?: number;
  tools?: string[];
  /** الجواب لم يكتمل: بلغ سقف الطول أو الدورات أو انقطع النداء */
  incomplete?: string;
  /**
   * ما فعله المالك بالأزرار بعد الردّ (اعتماد، إلغاء، تراجع). يُرسل قبل نصّ
   * الردّ في التاريخ، ليعرف النموذج في السؤال التالي ما صار فعلاً — قبله لا
   * بعده، لأن الخادم يقصّ كل دور عند ٤٠٠٠ حرف من آخره.
   */
  notes?: string[];
}

const DECISION_LABELS: Record<string, string> = {
  applied: "اعتُمد",
  rejected: "أُلغي",
  expired: "انتهت صلاحيته",
};

const showValue = (v: unknown): string => {
  if (v === true) return "نعم";
  if (v === false) return "لا";
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
};

const errorText = (e: unknown, fallback: string): string =>
  e && typeof e === "object" && "message" in e
    ? String((e as { message: unknown }).message)
    : fallback;

/** مفتاح Anthropic يُضاف من تبويب «الذكاء الاصطناعي» في الإعدادات */
const AI_SETTINGS_PATH = "/dashboard/settings?tab=ai";

/** خطأ «المفتاح غير مُعد» من الخادم — يطابق نصّه القديم والجديد */
const isKeyError = (message: string): boolean =>
  message.indexOf("مفتاح Anthropic") >= 0;

const SUGGESTIONS = [
  "وش مشاكل المتجر الآن؟",
  "كم بعت آخر ٧ أيام؟",
  "أكثر ٥ منتجات مبيعاً هذا الشهر",
  "كم أدين للموردين؟",
  "دوّر من الإنترنت صوراً لمنتجاتي اللي بلا صور",
];

const AssistantPanel = () => {
  const [open, setOpen] = useState(false);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // ثوانٍ وحدها كانت تُعطي مديرَين فتحا اللوحة في الثانية نفسها المعرّف ذاته
  const conversationId = useRef(
    `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
  );
  const [decisions, setDecisions] = useState<Record<string, ProposalDecision>>(
    {},
  );
  const [undone, setUndone] = useState<Record<string, boolean>>({});
  /** اعتمادٌ أو تراجع قيد التنفيذ — زرٌّ واحد في كل مرة */
  const [pendingId, setPendingId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  // كل حفظٍ يرفعه: قراءةٌ بدأت قبله لا تكتب فوق اختيار المالك الأحدث
  const settingsSeq = useRef(0);
  const refetchSettings = () => {
    const seq = settingsSeq.current;
    getAssistantSettings()
      .then((s) => {
        if (settingsSeq.current === seq) setSettings(s);
      })
      .catch(() => undefined);
  };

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
    if (!question || busy || pendingId) return;

    setError("");
    setInput("");

    const nextBubbles: Bubble[] = [
      ...bubbles,
      { role: "user", text: question },
    ];
    setBubbles(nextBubbles);
    setBusy(true);

    try {
      // نرسل آخر ٢٠ دوراً نصاً فقط — الخادم يرفض أي شيء غير ذلك، ويُسقط
      // دور المساعد في صدر النافذة. ملاحظةٌ وقعت على فقاعةٍ خارج ما يُرسل
      // تُحمل على أول ردٍّ داخله، وإلا ظنّ النموذج أن ما تراجع عنه المالك قائم.
      const windowed = nextBubbles.slice(-20);
      let lead = 0;
      while (lead < windowed.length && windowed[lead].role !== "user") lead++;
      const kept = windowed.slice(lead);
      const orphaned = nextBubbles
        .slice(0, nextBubbles.length - kept.length)
        .flatMap((b) => b.notes || [])
        .slice(-8);
      const carrier = kept.findIndex((b) => b.role === "assistant");
      const turns: AssistantTurn[] = kept.map((b, k) => {
        const notes = [
          ...(k === carrier ? orphaned : []),
          ...(b.notes || []),
        ];
        return {
          role: b.role,
          text: notes.length ? `${notes.join("\n")}\n\n${b.text}` : b.text,
        };
      });

      const res = await askAssistant(turns, conversationId.current);

      const incomplete = res.error
        ? "انقطع قبل الإكمال — راجع ما طُبّق أدناه"
        : res.stoppedBy === "max_tokens"
          ? "الجواب طويل وقُطع — اسأل عن جزء أصغر"
          : res.stoppedBy === "round_limit" || res.stoppedBy === "tool_limit"
            ? "بلغ حدّ الخطوات في سؤال واحد — جزّئ الطلب"
            : res.stoppedBy === "timeout"
              ? "انتهى وقت الرسالة قبل الإكمال — راجع ما طُبّق أدناه، واطلب الباقي في رسالة جديدة"
              : res.stoppedBy === "cap"
                ? "بلغ سقف الاستهلاك اليومي قبل الإكمال — ارفعه من الإعدادات أو انتظر للغد"
                : undefined;

      setBubbles((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.reply,
          actions: res.actions,
          sar: res.usage?.estimatedSar,
          tools: res.toolsUsed,
          incomplete,
        },
      ]);

      // تراجعٌ نفّذه النموذج يُطفئ زرّ «تراجع» على الأثر الأصلي
      const undoneNow = (res.actions || [])
        .map((a) => a.result?.undoneActionId)
        .filter((id): id is string => Boolean(id));
      if (undoneNow.length) {
        setUndone((prev) => {
          const next = { ...prev };
          for (const id of undoneNow) next[id] = true;
          return next;
        });
      }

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
      setError(errorText(e, "تعذّر الاتصال بالمساعد"));
    } finally {
      setBusy(false);
    }
  };

  const addNote = (bubbleIndex: number, note: string) =>
    setBubbles((prev) =>
      prev.map((b, i) =>
        i === bubbleIndex ? { ...b, notes: [...(b.notes || []), note] } : b,
      ),
    );

  const decide = async (
    bubbleIndex: number,
    proposalId: string,
    approve: boolean,
  ) => {
    if (busy || pendingId) return;
    setPendingId(proposalId);
    setError("");

    try {
      const res = await decideAssistantProposal(proposalId, approve);
      setDecisions((prev) => ({ ...prev, [proposalId]: res }));

      if (res.undoneActionId) {
        const id = res.undoneActionId;
        setUndone((prev) => ({ ...prev, [id]: true }));
      }

      addNote(
        bubbleIndex,
        res.status === "applied"
          ? `[اعتمد صاحب المتجر الاقتراح ${proposalId}: ${res.summary || ""}${
              res.serverNote ? ` — ${res.serverNote}` : ""
            }]`
          : res.status === "rejected"
            ? `[ألغى صاحب المتجر الاقتراح ${proposalId}]`
            : `[لم يُعتمد الاقتراح ${proposalId}: ${res.summary || ""}]`,
      );
    } catch (e) {
      setError(errorText(e, "تعذّر تنفيذ الاقتراح"));
    } finally {
      setPendingId(null);
    }
  };

  const undo = async (bubbleIndex: number, actionId: string) => {
    if (busy || pendingId) return;
    setPendingId(actionId);
    setError("");

    try {
      const res = await undoAssistantAction(actionId);
      // دفعةٌ أُرجع بعضها: يبقى الزرّ، فما تغيّر منها يُعاد بعد إصلاحه
      if (!res.partial) setUndone((prev) => ({ ...prev, [actionId]: true }));
      addNote(
        bubbleIndex,
        res.alreadyUndone
          ? `[التعديل ${actionId} كان قد تُراجع عنه من قبل]`
          : `[تراجع صاحب المتجر ${res.partial ? "جزئياً " : ""}عن ${actionId}: ${
              res.summary || ""
            }${res.serverNote ? ` — ${res.serverNote}` : ""}]`,
      );
    } catch (e) {
      setError(errorText(e, "تعذّر التراجع"));
    } finally {
      setPendingId(null);
    }
  };

  const undoButton = (
    actionId: string | undefined,
    bubbleIndex: number,
    reversible = true,
  ) => {
    if (!actionId) return null;
    // الإلغاء نهائي: الخادم يرفض التراجع عنه، فزرّه لا يفعل إلا أن يفشل
    if (!reversible) {
      return <span className="assistant-undone">نهائي — لا تراجع</span>;
    }
    if (undone[actionId]) {
      return <span className="assistant-undone">تم التراجع</span>;
    }
    return (
      <button
        type="button"
        disabled={busy || pendingId !== null}
        onClick={() => undo(bubbleIndex, actionId)}
      >
        {pendingId === actionId ? (
          <Loader2 size={13} className="assistant-spin" />
        ) : (
          <Undo2 size={13} />
        )}{" "}
        تراجع
      </button>
    );
  };

  const renderProposal = (
    r: AssistantActionResult,
    bubbleIndex: number,
    key: number,
  ) => {
    const id = r.proposalId as string;
    const decision = decisions[id];

    return (
      <div key={key} className="assistant-proposal">
        <div className="assistant-proposal-head">
          <strong>{r.title || "اقتراح"}</strong>
          <span>
            {decision
              ? DECISION_LABELS[decision.status] || decision.status
              : "اقتراح — لم يُطبَّق"}
          </span>
        </div>

        {r.reason && <div className="assistant-proposal-reason">{r.reason}</div>}

        {/* كل ما يكتبه الاعتماد: ما لا يراه المالك هنا لا يُعتمد */}
        {r.details && r.details.length > 0 && (
          <ul className="assistant-proposal-details">
            {r.details.map((d, k) => (
              <li key={k}>{d}</li>
            ))}
          </ul>
        )}

        {r.description && (
          <details className="assistant-proposal-desc">
            <summary>الوصف الذي سيُكتب</summary>
            <p>{r.description}</p>
          </details>
        )}

        {/* تحسين صورة: الحاضرة يميناً والتي يكتبها الاعتماد يساراً */}
        {r.imagePairs && r.imagePairs.length > 0 && (
          <div className="assistant-image-pairs">
            {r.imagePairs.map((p) => (
              <div key={`${p.index}-${p.after}`} className="assistant-image-pair">
                {[
                  { src: p.before, label: "قبل" },
                  { src: p.after, label: "بعد" },
                ].map((side) => (
                  <figure key={side.label}>
                    <a href={side.src} target="_blank" rel="noopener noreferrer">
                      <img
                        src={side.src}
                        alt={side.label}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    </a>
                    <figcaption>
                      {side.label}
                      {r.imagePairs && r.imagePairs.length > 1
                        ? ` — الصورة ${p.index + 1}`
                        : ""}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ))}
          </div>
        )}

        {r.images && r.images.length > 0 && (
          <div className="assistant-proposal-images">
            {r.images.map((src) => (
              <img
                key={src}
                src={src}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ))}
          </div>
        )}

        {r.rows && r.rows.length > 0 && (
          <div className="assistant-proposal-rows">
            {r.rows.map((row, k) => (
              <div
                key={`${row.productId}-${k}`}
                className={row.flag ? "flagged" : undefined}
              >
                <span className="assistant-row-name">
                  {row.name || row.productId}
                </span>
                <span className="assistant-row-change">
                  {showValue(row.from)} ← {showValue(row.to)}
                </span>
                {row.flag && (
                  <span className="assistant-row-flag">
                    {row.flag === "below_cost"
                      ? `عند التكلفة أو تحتها (${showValue(row.cost)})`
                      : "قفزة كبيرة"}
                  </span>
                )}
                {row.clearOldPrice && (
                  <span className="assistant-row-flag">
                    يُزال المشطوب {showValue(row.oldFrom)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {r.skipped && r.skipped.length > 0 && (
          <div className="assistant-proposal-reason">
            مستثنى {r.skipped.length}:{" "}
            {r.skipped
              .slice(0, 3)
              .map((s) => `${s.name || s.productId} (${s.reason || ""})`)
              .join("، ")}
          </div>
        )}

        {decision ? (
          <div className="assistant-action">
            <div className="assistant-action-text">
              <span>{decision.summary}</span>
              {decision.serverNote && <small>{decision.serverNote}</small>}
            </div>
            {decision.status === "applied" &&
              undoButton(
                decision.actionId || undefined,
                bubbleIndex,
                decision.reversible !== false,
              )}
          </div>
        ) : (
          <div className="assistant-proposal-buttons">
            <button
              type="button"
              className="approve"
              disabled={busy || pendingId !== null}
              onClick={() => decide(bubbleIndex, id, true)}
            >
              {pendingId === id && (
                <Loader2 size={13} className="assistant-spin" />
              )}
              اعتمد
            </button>
            <button
              type="button"
              disabled={busy || pendingId !== null}
              onClick={() => decide(bubbleIndex, id, false)}
            >
              ألغِ
            </button>
          </div>
        )}
      </div>
    );
  };

  const patchSettings = async (patch: Partial<AssistantSettings>) => {
    if (!settings) return;

    const previous = settings;
    settingsSeq.current++;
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
    } catch (e) {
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
      // رسالة الخادم («الموديل مقفول بكلمة سر…») بدل عبارةٍ عامة، والإعدادات من جديد:
      // القفل ربما وُضع بعد فتح اللوحة
      setError(errorText(e, "تعذّر حفظ الإعدادات — بقي الإعداد السابق"));
      refetchSettings();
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

  // يغلق اللوحة: صفحة الإعدادات تُفتح تحتها، وحقل المفتاح قد يقع خلفها
  const keyLink = (
    <Link
      to={AI_SETTINGS_PATH}
      className="assistant-key-link"
      onClick={() => setOpen(false)}
    >
      <KeyRound size={14} />
      أضف مفتاح Anthropic من الإعدادات
    </Link>
  );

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
            onClick={() => {
              // اللوحة تبقى مفتوحة بين الصفحات: الترس يقرأ القفل والموديل من جديد
              if (!showSettings) refetchSettings();
              setShowSettings((v) => !v);
            }}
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
            {settings.modelLocked ? (
              // مقفول بكلمة سر: يتغيّر من صفحة الإعدادات وحدها
              <span title="مقفول بكلمة سر — يتغيّر من صفحة الإعدادات">
                {MODEL_LABELS[settings.model] || settings.model} 🔒
              </span>
            ) : (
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
            )}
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
          {!settings.hasApiKey && keyLink}
        </div>
      )}

      <div className="assistant-body">
        {bubbles.length === 0 && (
          <div className="assistant-empty">
            {settings && !settings.hasApiKey && (
              <div className="assistant-key-notice">
                <span>المساعد لا يعمل قبل إضافة مفتاح Anthropic.</span>
                {keyLink}
              </div>
            )}
            <p>
              اسألني عن أرقام متجرك، أو كلّفني بعمل: سعر أو مخزون، أسماء
              المنتجات وصورها، منتج جديد، حالة طلب، أو تعديل جماعي — وما كان
              كبيراً أعرضه عليك لتعتمده.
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
                {b.actions.map((a, j) =>
                  a.result?.proposed && a.result.proposalId ? (
                    renderProposal(a.result, i, j)
                  ) : (
                    <div key={j} className="assistant-action">
                      <div className="assistant-action-text">
                        <span>{a.result?.summary || a.tool}</span>
                        {a.result?.serverNote && (
                          <small>{a.result.serverNote}</small>
                        )}
                      </div>
                      {undoButton(
                        a.result?.actionId,
                        i,
                        a.result?.reversible !== false,
                      )}
                    </div>
                  ),
                )}
              </div>
            )}

            {b.notes && b.notes.length > 0 && (
              <div className="assistant-notes">
                {b.notes.map((n, j) => (
                  <div key={j}>{n}</div>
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
            <div className="assistant-error-body">
              <span>{error}</span>
              {isKeyError(error) && keyLink}
            </div>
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
        <button
          type="submit"
          disabled={busy || pendingId !== null || !input.trim()}
          title="إرسال"
        >
          <Send size={16} />
        </button>
      </form>

      {/* ثابت في الواجهة لا في ردّ النموذج: نصّ يكتبه المساعد لا يستطيع
          إزالته أو تعديله، فيبقى التحذير صادقاً دائماً. */}
      <div className="assistant-foot">
        التعديلات الكبيرة والجماعية والمنتجات الجديدة تنتظر «اعتمد» منك، وكل
        تعديل يُتراجع عنه ما لم يتغيّر بعده — إلا إلغاء الطلب فنهائي، وإيميل
        حالة الطلب يصل العميل فوراً. لا يلمس حالة الدفع ولا المستحقات ولا
        الإعدادات.
      </div>
    </div>
  );
};

export default AssistantPanel;
