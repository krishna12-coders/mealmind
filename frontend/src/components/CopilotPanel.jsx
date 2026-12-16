import { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api';

const QUICK_PROMPTS = [
  {
    label: "Tomorrow's Prep",
    question: 'What should we prepare tomorrow across all meal periods?',
  },
  {
    label: 'Stockout Risks',
    question: 'What are today’s top stockout risks and prep recommendations?',
  },
  {
    label: 'Season & Weather',
    question: 'Which dishes are trending this season and how does weather affect them?',
  },
  {
    label: 'Wastage & Stock',
    question: 'Show low-stock ingredients and wastage hotspots.',
  },
  {
    label: 'AI Accuracy & Combos',
    question: 'Summarize AI prediction accuracy, error rate, and top combos.',
  },
  {
    label: 'Approve Plan',
    question: 'Approve tomorrow’s recommended preparation plan.',
  },
];

function FormattedCopilotText({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        // Render **bold** segments cleanly
        const renderInline = (str) =>
          str.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={j} className="font-bold text-olive-900">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <span key={j}>{part}</span>
            )
          );

        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-saffron-500" />
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }

        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          return (
            <div key={i} className="pt-1 text-[12px] font-bold text-olive-800">
              {trimmed.replace(/^#{2,3}\s+/, '')}
            </div>
          );
        }

        return <div key={i}>{renderInline(trimmed)}</div>;
      })}
    </div>
  );
}

const WELCOME_MSG = {
  role: 'assistant',
  text:
    'Hi! Main **MealMind Copilot** hoon.\n' +
    '- Kal ke liye kitna **Prep** karna hai, **Stockout risk**, **Wastage**, ya **Seasonal & Weather** impact — kuch bhi pooch sakte hain.\n' +
    '- Har answer aapke real SQLite sales data aur ML models par based hota hai.',
  grounding_sources: [],
};

export default function CopilotPanel({
  open,
  onClose,
  branchId = 1,
  targetDate,
  city,
  onPlanApproved,
}) {
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  async function sendQuestion(questionText, confirmAction = false) {
    const q = (questionText ?? input).trim();
    if (!q || sending) return;

    if (!confirmAction) {
      setMessages((prev) => [...prev, { role: 'user', text: q }]);
      setInput('');
    }
    setSending(true);
    try {
      const res = await api.askCopilot({
        question: q,
        branchId,
        targetDate,
        city,
        confirmAction,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer || 'No response generated.',
          grounding_sources: res.grounding_sources || [],
          intents: res.intents || [],
          requires_confirmation: Boolean(res.requires_confirmation),
          pending_action: res.pending_action || null,
          action_executed: Boolean(res.action_executed),
          originalQuestion: q,
        },
      ]);
      if (res.action_executed && onPlanApproved) {
        onPlanApproved();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `Error: ${err.message}`,
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  async function handleCopyMessage(text, idx) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-olive-900/40 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-sage-200 bg-[#fffdf9] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-sage-200 bg-olive-700 px-4 py-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-saffron-500 text-white shadow-xs">
                  <Bot className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold leading-tight">
                    <span>MealMind Copilot</span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <div className="text-[11px] text-white/80">
                    Real Kitchen Data &amp; ML • {targetDate || 'Latest'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMessages([WELCOME_MSG])}
                  title="New chat"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-olive-800/70 text-white hover:bg-olive-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Copilot"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-olive-800/70 text-white hover:bg-olive-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick Action Chips */}
            <div className="flex flex-wrap gap-1.5 border-b border-sage-200 bg-sage-50/70 px-3 py-2.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => sendQuestion(p.question)}
                  disabled={sending}
                  className="cursor-pointer rounded-full border border-sage-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-olive-800 transition hover:-translate-y-0.5 hover:border-saffron-400 hover:bg-saffron-50 disabled:opacity-50"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((m, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`group relative max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-olive-700 text-white'
                        : m.isError
                          ? 'border border-rose-200 bg-rose-50 text-rose-900'
                          : 'border border-sage-200 bg-white text-olive-900 shadow-2xs'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <span>{m.text}</span>
                    ) : (
                      <FormattedCopilotText text={m.text} />
                    )}

                    {m.role === 'assistant' && !m.isError && idx > 0 && (
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(m.text, idx)}
                        title="Copy answer"
                        className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-md border border-sage-200 bg-sage-50 px-2 py-0.5 text-[10px] font-semibold text-sage-700 hover:bg-saffron-50"
                      >
                        {copiedIdx === idx ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Grounding sources */}
                  {m.grounding_sources?.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {m.grounding_sources.map((src) => (
                        <span
                          key={src}
                          className="inline-flex items-center gap-1 rounded-md bg-sage-100 px-1.5 py-0.5 text-[10px] font-semibold text-sage-700"
                        >
                          <Database className="h-2.5 w-2.5 text-olive-600" />
                          {src}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Explicit Confirmation Prompt */}
                  {m.requires_confirmation && !m.action_executed && (
                    <div className="mt-2 w-[92%] rounded-xl border border-saffron-300 bg-saffron-50 p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-saffron-800">
                        <ShieldAlert className="h-4 w-4 text-saffron-600" />
                        Confirmation Required
                      </div>
                      <p className="mt-1 text-sage-700">
                        {m.pending_action?.description ||
                          'Approve and save the recommended preparation plan to the database?'}
                      </p>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => sendQuestion(m.originalQuestion || 'Confirm action', true)}
                        className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-olive-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-olive-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm &amp; Execute
                      </button>
                    </div>
                  )}

                  {m.action_executed && (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-olive-100 px-2 py-0.5 text-[11px] font-semibold text-olive-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Action executed &amp; saved
                    </div>
                  )}
                </motion.div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-xs text-sage-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-olive-700" />
                  Analyzing your kitchen data &amp; ML forecasts...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuestion();
              }}
              className="border-t border-sage-200 bg-white p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask in simple words: e.g. Kal kitna poha banaye?"
                  className="flex-1 rounded-xl border border-sage-300 bg-sage-50/50 px-3 py-2 text-xs text-olive-900 placeholder:text-sage-500 focus:border-olive-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-olive-700 text-white transition hover:bg-olive-800 disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
              <div className="mt-1.5 flex items-center gap-1 text-[10px] text-sage-600">
                <Sparkles className="h-3 w-3 text-saffron-600" />
                Zero fake numbers • Never auto-approves plans without your confirmation.
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
