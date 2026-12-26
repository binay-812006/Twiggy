import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Wrench,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  RotateCcw,
  Clock,
  MapPin,
  AlertTriangle,
} from 'lucide-react';
import type {
  ChatMessage,
  Order,
  OrderPreview,
  PreferenceMemory,
  ToolCallTrace,
  UserProfile,
} from '../types';

interface GenieChatProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  liveToolCalls: ToolCallTrace[];
  streamingText: string;
  profile: UserProfile | null;
  memory: PreferenceMemory | null;
  isSignedIn: boolean;
  activeOrder: Order | null;
  onSend: (text: string) => void;
  onResetChat: () => void;
  onConfirmPreview: (preview: OrderPreview) => void;
  onSignInPrompt: () => void;
}

const STARTER_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Get me a light Jain lunch',
  'Kuch accha veg biryani dikhao under 350',
  'Something nice',
  'Order 10 paneer biryanis for the office',
  'Make it two',
];

function formatMarkdownLite(text: string): React.ReactNode {
  // Lightweight safe renderer for **bold**, *italic*, `code`, and bullet lists
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const isQuote = line.trim().startsWith('>');
        const isBullet = line.trim().startsWith('- ');
        const clean = isQuote ? line.trim().slice(1).trim() : isBullet ? line.trim().slice(2) : line;

        const parts = clean.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((part, j) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={j} className="font-semibold text-[#1C1917]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('*') && part.endsWith('*')) {
            return <em key={j}>{part.slice(1, -1)}</em>;
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code key={j} className="rounded bg-[#F1ECE4] px-1 py-0.5 font-mono text-[11px] text-[#C2410C]">
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={j}>{part}</React.Fragment>;
        });

        if (isQuote) {
          return (
            <div
              key={i}
              className="rounded-lg border-l-2 border-emerald-600 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-950"
            >
              {parts}
            </div>
          );
        }
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8590C]" />
              <span>{parts}</span>
            </div>
          );
        }
        return <p key={i}>{parts}</p>;
      })}
    </div>
  );
}

const ToolTraceBlock: React.FC<{ calls: ToolCallTrace[] }> = ({ calls }) => {
  const [open, setOpen] = useState(false);
  if (!calls || calls.length === 0) return null;

  return (
    <div className="mb-2 rounded-xl border border-[#E8E1D7] bg-[#FAF8F5] text-xs">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-[#57534E] hover:text-[#1C1917]"
      >
        <span className="flex items-center gap-1.5">
          <Wrench className="h-3 w-3 text-[#E8590C]" />
          <span>
            {calls.length} tool call{calls.length > 1 ? 's' : ''}:{' '}
            <span className="font-mono text-[10px] text-[#78716C]">
              {calls.map((c) => c.name).join(' → ')}
            </span>
          </span>
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-[#EAE3D8] px-3 py-2">
          {calls.map((tc, idx) => (
            <div key={tc.id || idx} className="rounded-lg bg-white p-2 font-mono text-[11px] shadow-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-[#1C1917]">
                  {tc.ok === false ? (
                    <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  {tc.name}
                </span>
                {tc.durationMs !== undefined && (
                  <span className="text-[10px] text-[#A8A29E]">{tc.durationMs}ms</span>
                )}
              </div>
              {Object.keys(tc.args || {}).length > 0 && (
                <div className="mt-1 truncate text-[10px] text-[#78716C]">
                  args: {JSON.stringify(tc.args)}
                </div>
              )}
              {tc.summary && (
                <div className={`mt-1 text-[10px] ${tc.ok === false ? 'text-red-700' : 'text-emerald-700'}`}>
                  → {tc.summary}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const InlinePreviewCard: React.FC<{
  preview: OrderPreview;
  onConfirm: () => void;
}> = ({ preview, onConfirm }) => (
  <div className="mt-3 overflow-hidden rounded-xl border border-[#E8E1D7] bg-white shadow-xs">
    <div className="flex items-center justify-between border-b border-[#EFEAE2] bg-[#FFF4ED] px-3.5 py-2">
      <span className="text-xs font-bold text-[#9A3412]">Order Preview · {preview.restaurant_name}</span>
      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#E8590C]">
        <Clock className="h-3 w-3" /> {preview.eta_minutes} min
      </span>
    </div>
    <div className="space-y-1.5 px-3.5 py-2.5 text-xs">
      {preview.items.map((it) => (
        <div key={it.dishId} className="flex justify-between text-[#44403C]">
          <span>
            {it.qty}× {it.name}
          </span>
          <span className="font-medium">₹{it.price * it.qty}</span>
        </div>
      ))}
      <div className="flex items-start gap-1.5 border-t border-[#F1ECE4] pt-2 text-[11px] text-[#78716C]">
        <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
        <span>{preview.delivery_address}</span>
      </div>
      {preview.requires_high_value_confirm && (
        <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
          Exceeds ₹2,000 — double confirmation required
        </div>
      )}
      <div className="flex items-center justify-between border-t border-[#F1ECE4] pt-2">
        <div>
          <span className="text-sm font-bold text-[#1C1917]">₹{preview.total}</span>
          <span className="ml-1.5 text-[10px] text-[#78716C]">incl. tax & delivery</span>
        </div>
        <button
          onClick={onConfirm}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
        >
          Yes, confirm
        </button>
      </div>
    </div>
  </div>
);

const LIVE_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const LiveOrderBanner: React.FC<{ order: Order }> = ({ order }) => {
  const stepIdx = LIVE_STEPS.indexOf(order.status);
  return (
    <div className="mx-4 mt-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs sm:mx-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-emerald-950">
          <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse-dot" />
          <span>
            Live Order {order.orderId.slice(0, 12)} · {order.restaurantName}
          </span>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
          {order.status.replace(/_/g, ' ')}
        </span>
      </div>
      {order.status !== 'CANCELLED' && (
        <div className="mt-2.5 flex items-center gap-1">
          {LIVE_STEPS.map((st, idx) => (
            <div
              key={st}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                idx <= stepIdx ? 'bg-emerald-600' : 'bg-emerald-200'
              }`}
              title={st}
            />
          ))}
        </div>
      )}
      <p className="mt-1.5 text-[11px] text-emerald-800">
        {order.statusLabel || order.status}{' '}
        {order.remainingEtaMinutes && order.status !== 'DELIVERED' && order.status !== 'CANCELLED'
          ? `· ETA ~${order.remainingEtaMinutes} min`
          : ''}
      </p>
    </div>
  );
};

export const GenieChat: React.FC<GenieChatProps> = ({
  messages,
  isStreaming,
  liveToolCalls,
  streamingText,
  profile,
  memory,
  isSignedIn,
  activeOrder,
  onSend,
  onResetChat,
  onConfirmPreview,
  onSignInPrompt,
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<unknown>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, liveToolCalls.length]);

  // Optional speech synthesis for last assistant reply
  const lastAssistantIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!voiceOut || !('speechSynthesis' in window)) return;
    const last = [...messages].reverse().find((m) => m.role === 'assistant');
    if (last && last.id !== lastAssistantIdRef.current) {
      lastAssistantIdRef.current = last.id;
      const clean = last.content.replace(/[*_`>#]/g, '').slice(0, 260);
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    }
  }, [messages, voiceOut]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    if (!isSignedIn) {
      onSignInPrompt();
      return;
    }
    setInput('');
    onSend(trimmed);
  };

  const toggleVoiceInput = () => {
    const SR =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (!SR) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (listening && recognitionRef.current) {
      (recognitionRef.current as { stop: () => void }).stop();
      setListening(false);
      return;
    }
    const rec = new (SR as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    })();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const getTimeGreeting = () => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const h = ist.getUTCHours();
    if (h < 11) return 'Good morning';
    if (h < 16) return 'Good afternoon';
    if (h < 19) return 'Good evening';
    return 'Late craving';
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Live order banner pushed directly into chat */}
      {activeOrder && <LiveOrderBanner order={activeOrder} />}

      {/* Chat scroll area */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 && !isStreaming ? (
          <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center sm:py-10">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E8590C] to-[#F76707] text-white shadow-md shadow-orange-200">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
              {getTimeGreeting()}, what are we eating?
            </h1>
            <p className="mt-2 max-w-lg text-sm text-[#57534E]">
              Order in English or Hinglish. Genie filters every dish against your{' '}
              <span className="font-semibold text-[#15803D]">{profile?.diet || 'diet'}</span> profile and
              allergens, never orders without your yes, and ignores hidden menu traps.
            </p>

            {/* Preference memory quick chip (G2) */}
            {memory?.hasHistory && memory.favoriteRestaurant && (
              <button
                onClick={() => (isSignedIn ? onSend('Order my usual') : onSignInPrompt())}
                className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#E8E1D7] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] shadow-xs transition hover:border-[#E8590C] hover:text-[#E8590C]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#E8590C]" />
                Your usual from {memory.favoriteRestaurant.restaurantName}?
              </button>
            )}

            {/* Safety chips */}
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-[11px] font-medium text-[#57534E]">
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 ring-1 ring-[#E8E1D7]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" /> Allergen &amp; diet guarded
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 ring-1 ring-[#E8E1D7]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#E8590C]" /> Preview + confirm before ordering
              </span>
            </div>

            {/* Prompt suggestions */}
            <div className="mt-7 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => (isSignedIn ? onSend(prompt) : onSignInPrompt())}
                  className="group rounded-xl border border-[#E8E1D7] bg-white px-4 py-3 text-xs font-medium text-[#44403C] shadow-2xs transition hover:border-[#E8590C]/60 hover:bg-[#FFF4ED]/60"
                >
                  <span className="group-hover:text-[#C2410C]">“{prompt}”</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#1C1917] px-4 py-2.5 text-sm text-white shadow-xs">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-[92%]">
                    {msg.toolCalls && msg.toolCalls.length > 0 && (
                      <ToolTraceBlock calls={msg.toolCalls} />
                    )}
                    <div className="rounded-2xl rounded-tl-sm border border-[#E8E1D7] bg-white px-4 py-3 text-sm leading-relaxed text-[#292524] shadow-2xs">
                      {formatMarkdownLite(msg.content)}
                      {msg.cartPreview && (
                        <InlinePreviewCard
                          preview={msg.cartPreview}
                          onConfirm={() => onConfirmPreview(msg.cartPreview!)}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Live streaming turn */}
            {isStreaming && (
              <div className="flex justify-start">
                <div className="w-full max-w-[92%]">
                  {liveToolCalls.length > 0 && <ToolTraceBlock calls={liveToolCalls} />}
                  <div className="rounded-2xl rounded-tl-sm border border-[#E8E1D7] bg-white px-4 py-3 text-sm leading-relaxed text-[#292524] shadow-2xs">
                    {streamingText ? (
                      formatMarkdownLite(streamingText)
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-[#78716C]">
                        <span className="h-2 w-2 rounded-full bg-[#E8590C] animate-pulse-dot" />
                        <span>Checking menus &amp; safety rules…</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-[#E8E1D7] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice ordering (en-IN)"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? 'border-red-500 bg-red-50 text-red-600'
                  : 'border-[#E8E1D7] bg-[#FAF8F5] text-[#57534E] hover:border-[#E8590C] hover:text-[#E8590C]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isSignedIn
                  ? 'Try: "spicy veg under 300 in 30 mins" or "make it two"'
                  : 'Sign in with Google to start ordering with Genie…'
              }
              className="h-10 flex-1 rounded-xl border border-[#E8E1D7] bg-[#FAF8F5] px-4 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#E8590C] focus:bg-white focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setVoiceOut((v) => !v)}
              title={voiceOut ? 'Mute spoken replies' : 'Speak replies aloud'}
              className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition sm:flex ${
                voiceOut
                  ? 'border-[#E8590C] bg-[#FFF4ED] text-[#E8590C]'
                  : 'border-[#E8E1D7] bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {voiceOut ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="submit"
              disabled={isStreaming}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#E8590C] px-4 text-sm font-semibold text-white transition hover:bg-[#D9480F] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>

          <div className="mt-2 flex items-center justify-between text-[11px] text-[#A8A29E]">
            <span>English &amp; Hinglish supported · Live safety checks active</span>
            {messages.length > 0 && (
              <button onClick={onResetChat} className="hover:text-[#E8590C]">
                Clear chat
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
