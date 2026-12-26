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
  Sparkles,
  RotateCcw,
  Clock,
  MapPin,
  AlertTriangle,
  Bike,
} from 'lucide-react';
import { CUISINE_LIST, getDishImage } from '../utils/media';
import type {
  ChatMessage,
  Diet,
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
  friendMode: boolean;
  savedSelfDiet?: Diet | null;
  onSend: (text: string) => void;
  onResetChat: () => void;
  onConfirmPreview: (preview: OrderPreview) => void;
  onSignInPrompt: () => void;
  onEnterFriendMode: (diet: Diet) => void;
  onExitFriendMode: () => void;
}

const STARTER_PROMPTS = [
  'Going on a date tonight — suggest dinner',
  'Order something spicy under ₹300 in 30 mins',
  'Kuch accha veg biryani dikhao under 350',
  'Order for my friend who eats non-veg',
  'Rainy day comfort food ideas',
  'Make it two',
];

function formatMarkdownLite(text: string): React.ReactNode {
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
              <strong key={j} className="font-bold text-[#02060C]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('*') && part.endsWith('*')) return <em key={j}>{part.slice(1, -1)}</em>;
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code key={j} className="rounded bg-[#FFF2E8] px-1 py-0.5 font-mono text-[11px] text-[#FC8019]">
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={j}>{part}</React.Fragment>;
        });

        if (isQuote) {
          return (
            <div key={i} className="rounded-lg border-l-3 border-[#1BA672] bg-[#E8F7F2] px-3 py-1.5 text-xs text-[#0F5132]">
              {parts}
            </div>
          );
        }
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FC8019]" />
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
    <div className="mb-2 rounded-xl border border-[#E2E2E7] bg-[#F9F9FC] text-xs">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-[#686B78] hover:text-[#02060C]"
      >
        <span className="flex items-center gap-1.5 truncate">
          <Wrench className="h-3 w-3 shrink-0 text-[#FC8019]" />
          <span className="truncate">
            {calls.length} tool call{calls.length > 1 ? 's' : ''}:{' '}
            <span className="font-mono text-[10px]">{calls.map((c) => c.name).join(' → ')}</span>
          </span>
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-[#E2E2E7] px-3 py-2">
          {calls.map((tc, idx) => (
            <div key={tc.id || idx} className="rounded-lg bg-white p-2 font-mono text-[11px] shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-[#02060C]">
                  {tc.ok === false ? (
                    <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#1BA672]" />
                  )}
                  {tc.name}
                </span>
                {tc.durationMs !== undefined && <span className="text-[10px] text-[#93959F]">{tc.durationMs}ms</span>}
              </div>
              {Object.keys(tc.args || {}).length > 0 && (
                <div className="mt-1 truncate text-[10px] text-[#686B78]">args: {JSON.stringify(tc.args)}</div>
              )}
              {tc.summary && (
                <div className={`mt-1 text-[10px] ${tc.ok === false ? 'text-red-700' : 'text-[#1BA672]'}`}>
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

const InlinePreviewCard: React.FC<{ preview: OrderPreview; onConfirm: () => void }> = ({
  preview,
  onConfirm,
}) => {
  const thumb = preview.items[0] ? getDishImage(preview.items[0].name) : '/images/biryani.jpg';
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-[#E2E2E7] bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-[#F0F0F5] bg-[#FFF8F2] p-3">
        <img src={thumb} alt={preview.restaurant_name} className="h-12 w-12 rounded-xl object-cover" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-extrabold text-[#02060C]">{preview.restaurant_name}</div>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#686B78]">
            <span className="inline-flex items-center gap-1 text-[#FC8019]">
              <Clock className="h-3 w-3" /> {preview.eta_minutes} mins
            </span>
            <span>•</span>
            <span>{preview.distance_km} km</span>
          </div>
        </div>
      </div>
      <div className="space-y-1.5 p-3 text-xs">
        {preview.items.map((it) => (
          <div key={it.dishId} className="flex justify-between font-medium text-[#3D4152]">
            <span>
              {it.qty}× {it.name}
            </span>
            <span className="font-bold text-[#02060C]">₹{it.price * it.qty}</span>
          </div>
        ))}
        <div className="flex items-start gap-1.5 border-t border-[#F0F0F5] pt-2 text-[11px] text-[#686B78]">
          <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-[#FC8019]" />
          <span>{preview.delivery_address}</span>
        </div>
        {preview.requires_high_value_confirm && (
          <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            Exceeds ₹2,000 — second confirmation required
          </div>
        )}
        <div className="flex items-center justify-between border-t border-[#F0F0F5] pt-2.5">
          <div>
            <span className="text-sm font-extrabold text-[#02060C]">₹{preview.total}</span>
            <span className="ml-1.5 text-[10px] text-[#686B78]">to pay</span>
          </div>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-[#60B246] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wide text-white transition hover:bg-[#529B3B]"
          >
            Yes, place order
          </button>
        </div>
      </div>
    </div>
  );
};

const LIVE_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export const GenieChat: React.FC<GenieChatProps> = ({
  messages,
  isStreaming,
  liveToolCalls,
  streamingText,
  profile,
  memory,
  isSignedIn,
  activeOrder,
  friendMode,
  savedSelfDiet,
  onSend,
  onResetChat,
  onConfirmPreview,
  onSignInPrompt,
  onEnterFriendMode,
  onExitFriendMode,
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<unknown>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, liveToolCalls.length]);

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

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[#F5F5F9]">
      {/* Ordering For Bar (switch effortlessly between your profile and a Friend's diet) */}
      {isSignedIn && profile && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs sm:px-6 ${
            friendMode
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-[#E2E2E7] bg-white text-[#3D4152]'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            <span>
              {friendMode ? (
                <>
                  Ordering for a <span className="text-amber-700">Friend</span> ·{' '}
                  <span className="capitalize">{profile.diet}</span>
                </>
              ) : (
                <>
                  Ordering for <span className="text-[#1BA672]">Myself</span> ·{' '}
                  <span className="capitalize">{profile.diet}</span>
                  {profile.allergens.length > 0 && (
                    <span className="font-normal text-[#686B78]">
                      {' '}
                      (no {profile.allergens.join(', ')})
                    </span>
                  )}
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {friendMode ? (
              <button
                onClick={onExitFriendMode}
                className="rounded-full bg-[#02060C] px-3 py-1 text-[11px] font-bold text-white transition hover:bg-[#1BA672]"
              >
                Back to Myself{savedSelfDiet ? ` (${savedSelfDiet})` : ''}
              </button>
            ) : (
              <>
                <span className="hidden text-[11px] text-[#686B78] sm:inline">Friend?</span>
                {(['nonveg', 'veg', 'eggetarian'] as Diet[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => onEnterFriendMode(d)}
                    className="rounded-full border border-[#D4D5D9] bg-white px-2.5 py-0.5 text-[10px] font-bold capitalize text-[#3D4152] transition hover:border-[#FC8019] hover:text-[#FC8019]"
                  >
                    {d === 'nonveg' ? 'Non-veg' : d}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Live Swiggy-style Order Tracking Bar pushed into chat */}
      {activeOrder && (
        <div className="border-b border-[#E2E2E7] bg-[#02060C] px-4 py-3 text-white sm:px-6">
          <div className="mx-auto max-w-2xl">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FC8019]">
                  <Bike className="h-4 w-4 text-white" />
                </span>
                <div>
                  <div>{activeOrder.restaurantName}</div>
                  <div className="text-[10px] font-normal text-white/70">
                    {activeOrder.statusLabel || activeOrder.status}
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span className="rounded-full bg-[#1BA672] px-2.5 py-0.5 text-[10px] font-extrabold uppercase">
                  {activeOrder.status.replace(/_/g, ' ')}
                </span>
                {activeOrder.remainingEtaMinutes &&
                  activeOrder.status !== 'DELIVERED' &&
                  activeOrder.status !== 'CANCELLED' && (
                    <div className="mt-1 text-[11px] font-bold text-[#FC8019]">
                      Arriving in {activeOrder.remainingEtaMinutes} mins
                    </div>
                  )}
              </div>
            </div>
            {activeOrder.status !== 'CANCELLED' && (
              <div className="mt-2.5 flex gap-1">
                {LIVE_STEPS.map((st, idx) => (
                  <div
                    key={st}
                    className={`h-1 flex-1 rounded-full ${
                      idx <= LIVE_STEPS.indexOf(activeOrder.status) ? 'bg-[#1BA672]' : 'bg-white/20'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 && !isStreaming ? (
          <div className="mx-auto max-w-2xl py-4">
            <div className="rounded-3xl bg-white p-6 text-center shadow-[0_8px_28px_-14px_rgba(2,6,12,0.12)]">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FC8019] text-white shadow-md shadow-orange-200">
                <Sparkles className="h-7 w-7" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#02060C]">
                Hey! I&apos;m Twiggy Genie
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-[#686B78] sm:text-sm">
                Say what you want in English or Hinglish. I filter every item for{' '}
                {profile?.diet ? (
                  <>
                    your <strong className="text-[#1BA672] capitalize">{profile.diet}</strong> diet
                  </>
                ) : (
                  <strong className="text-[#1BA672]">your diet</strong>
                )}{' '}
                and allergens — and always preview before ordering.
              </p>

              {memory?.hasHistory && memory.favoriteRestaurant && (
                <button
                  onClick={() => (isSignedIn ? onSend('Order my usual') : onSignInPrompt())}
                  className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#FC8019]/40 bg-[#FFF2E8] px-4 py-2 text-xs font-extrabold text-[#FC8019] transition hover:bg-[#FC8019] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Your usual from {memory.favoriteRestaurant.restaurantName}?
                </button>
              )}

              {/* Mini food craving avatars */}
              <div className="no-scrollbar mt-5 flex justify-center gap-3 overflow-x-auto pb-1">
                {CUISINE_LIST.slice(0, 6).map((c) => (
                  <button
                    key={c.name}
                    onClick={() =>
                      isSignedIn ? onSend(`Order something good in ${c.name}`) : onSignInPrompt()
                    }
                    className="group flex shrink-0 flex-col items-center gap-1"
                  >
                    <img
                      src={c.image}
                      alt={c.name}
                      className="h-12 w-12 rounded-full object-cover ring-2 ring-[#F0F0F5] transition group-hover:ring-[#FC8019]"
                    />
                    <span className="text-[10px] font-bold text-[#686B78] group-hover:text-[#FC8019]">
                      {c.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => (isSignedIn ? onSend(prompt) : onSignInPrompt())}
                  className="rounded-2xl border border-[#E2E2E7] bg-white px-4 py-3 text-left text-xs font-bold text-[#3D4152] shadow-2xs transition hover:border-[#FC8019] hover:text-[#FC8019]"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#02060C] px-4 py-2.5 text-sm font-medium text-white shadow-xs">
                    {msg.content}
                  </div>
                ) : (
                  <div className="flex w-full max-w-[94%] items-start gap-2.5">
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FC8019] text-white shadow-xs">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {msg.toolCalls && msg.toolCalls.length > 0 && (
                        <ToolTraceBlock calls={msg.toolCalls} />
                      )}
                      <div className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm leading-relaxed text-[#282C3F] shadow-2xs">
                        {formatMarkdownLite(msg.content)}
                        {msg.cartPreview && (
                          <InlinePreviewCard
                            preview={msg.cartPreview}
                            onConfirm={() => onConfirmPreview(msg.cartPreview!)}
                          />
                        )}
                      </div>
                      {msg.suggestions && msg.suggestions.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {msg.suggestions.map((sug) => (
                            <button
                              key={sug}
                              onClick={() => onSend(sug)}
                              className="rounded-full border border-[#FC8019]/40 bg-white px-3 py-1 text-[11px] font-bold text-[#FC8019] shadow-2xs transition hover:bg-[#FC8019] hover:text-white"
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {isStreaming && (
              <div className="flex items-start gap-2.5">
                <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FC8019] text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  {liveToolCalls.length > 0 && <ToolTraceBlock calls={liveToolCalls} />}
                  <div className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm text-[#282C3F] shadow-2xs">
                    {streamingText ? (
                      formatMarkdownLite(streamingText)
                    ) : (
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#686B78]">
                        <span className="h-2 w-2 rounded-full bg-[#FC8019] animate-pulse-dot" />
                        <span>Finding safe delicious options…</span>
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
      <div className="border-t border-[#E2E2E7] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice ordering (en-IN)"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? 'border-red-500 bg-red-50 text-red-600'
                  : 'border-[#E2E2E7] bg-[#F5F5F9] text-[#3D4152] hover:border-[#FC8019] hover:text-[#FC8019]'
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
                  ? 'Ask Genie: "spicy veg under 300 in 30 mins" or "make it two"'
                  : 'Sign in with Google to order with Genie…'
              }
              className="h-11 flex-1 rounded-xl border border-[#E2E2E7] bg-[#F5F5F9] px-4 text-sm text-[#02060C] placeholder:text-[#93959F] focus:border-[#FC8019] focus:bg-white focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setVoiceOut((v) => !v)}
              title={voiceOut ? 'Mute voice replies' : 'Speak replies aloud'}
              className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition sm:flex ${
                voiceOut
                  ? 'border-[#FC8019] bg-[#FFF2E8] text-[#FC8019]'
                  : 'border-[#E2E2E7] bg-[#F5F5F9] text-[#3D4152]'
              }`}
            >
              {voiceOut ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="submit"
              disabled={isStreaming}
              className="flex h-11 items-center gap-1.5 rounded-xl bg-[#FC8019] px-5 text-sm font-extrabold text-white transition hover:bg-[#E66D09] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>

          <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium text-[#93959F]">
            <span>English &amp; Hinglish · Safety checks always active</span>
            {messages.length > 0 && (
              <button onClick={onResetChat} className="font-bold hover:text-[#FC8019]">
                Clear chat
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
