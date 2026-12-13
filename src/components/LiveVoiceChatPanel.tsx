import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  X,
  MessageSquare,
  Loader2,
  Square,
} from 'lucide-react';
import { ByokSettings, ChatMessage, ValidationIssue } from '../types';
import { Lang } from '../shared/academicRules';
import { apiFetch } from '../lib/api';
import { getFreshIdToken } from '../lib/firebase';

interface LiveVoiceChatPanelProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  spssVersion: string;
  thesisExcerpt: string;
  activeIssue: ValidationIssue | null;
  byok: ByokSettings;
}

function pcmFloatToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export const LiveVoiceChatPanel: React.FC<LiveVoiceChatPanelProps> = ({
  open,
  onClose,
  lang,
  spssVersion,
  thesisExcerpt,
  activeIssue,
  byok,
}) => {
  const [mode, setMode] = useState<'chat' | 'voice'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [fastMode, setFastMode] = useState(false);
  const [ttsPlayingIdx, setTtsPlayingIdx] = useState<number | null>(null);
  const [chatError, setChatError] = useState('');

  // Live voice refs & state
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voiceTranscripts, setVoiceTranscripts] = useState<
    { speaker: 'you' | 'ai'; text: string }[]
  >([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceActiveRef = useRef<boolean>(false);

  const issueContextText = activeIssue
    ? `Issue ${activeIssue.issueCode} (${activeIssue.severity.toUpperCase()} — ${activeIssue.ruleId} ${activeIssue.ruleTitle})\nPage ${activeIssue.pageNumber} · ${activeIssue.sectionName}\nOriginal Line: "${activeIssue.originalText}"\nProblem: ${activeIssue.problemExplanation}\nSuggested Fix: ${activeIssue.suggestedFix}`
    : 'General Lincoln University & APA 7th Edition thesis review.';

  useEffect(() => {
    return () => {
      stopLiveVoice();
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const stopLiveVoice = () => {
    voiceActiveRef.current = false;
    setVoiceActive(false);
    setVoiceConnecting(false);

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    nextStartTimeRef.current = 0;
  };

  const playPcmChunk24k = (base64Pcm: string) => {
    if (!outputCtxRef.current) {
      outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
    }
    const ctx = outputCtxRef.current;
    const floatData = base64PcmToFloat32(base64Pcm);
    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
  };

  const startLiveVoice = async () => {
    setVoiceError('');
    setVoiceConnecting(true);

    try {
      const idToken = await getFreshIdToken();
      if (!idToken) {
        throw new Error('Sign in with Google first to start a voice session.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-voice`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            idToken,
            issueContext: issueContextText,
            lang,
            spssVersion,
            byokKey: byok.provider === 'gemini' ? byok.apiKey : undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type: string;
          audio?: string;
          text?: string;
          error?: string;
        };

        if (msg.type === 'ready') {
          setVoiceConnecting(false);
          setVoiceActive(true);
          voiceActiveRef.current = true;

          // Begin 16kHz PCM mic capture
          const inputCtx = new AudioContext({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;
          const src = inputCtx.createMediaStreamSource(stream);
          const proc = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = proc;

          proc.onaudioprocess = (e) => {
            if (!voiceActiveRef.current || ws.readyState !== WebSocket.OPEN) return;
            const b64 = pcmFloatToBase64(e.inputBuffer.getChannelData(0));
            ws.send(JSON.stringify({ type: 'audio', audio: b64 }));
          };

          src.connect(proc);
          proc.connect(inputCtx.destination);
        } else if (msg.type === 'audio' && msg.audio) {
          playPcmChunk24k(msg.audio);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          setVoiceTranscripts((prev) => [...prev, { speaker: 'you', text: msg.text! }]);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          setVoiceTranscripts((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === 'ai') {
              return [...prev.slice(0, -1), { speaker: 'ai', text: last.text + msg.text! }];
            }
            return [...prev, { speaker: 'ai', text: msg.text! }];
          });
        } else if (msg.type === 'interrupted') {
          nextStartTimeRef.current = 0;
        } else if (msg.type === 'error') {
          setVoiceError(msg.error || 'Voice session error.');
          stopLiveVoice();
        } else if (msg.type === 'closed') {
          stopLiveVoice();
        }
      };

      ws.onerror = () => {
        setVoiceError('Unable to reach the live voice server.');
        stopLiveVoice();
      };
    } catch (error: unknown) {
      setVoiceError(
        error instanceof Error ? error.message : 'Microphone or voice session failed.'
      );
      stopLiveVoice();
    }
  };

  const handleSendChat = async (overridePrompt?: string) => {
    const content = (overridePrompt ?? input).trim();
    if (!content || sending) return;
    setChatError('');

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content }];
    setMessages(nextMessages);
    if (!overridePrompt) setInput('');
    setSending(true);

    try {
      const data = await apiFetch<{ reply: string }>(
        '/api/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            messages: nextMessages,
            issueContext: issueContextText,
            thesisExcerpt,
            spssVersion,
            lang,
            fastMode,
          }),
        },
        byok
      );
      setMessages([...nextMessages, { role: 'assistant', content: data.reply }]);
    } catch (error: unknown) {
      setChatError(error instanceof Error ? error.message : 'Chat failed.');
    } finally {
      setSending(false);
    }
  };

  const playMessageTts = async (text: string, idx: number) => {
    if (ttsPlayingIdx === idx) {
      audioRef.current?.pause();
      setTtsPlayingIdx(null);
      return;
    }
    setTtsPlayingIdx(idx);
    try {
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>(
        '/api/tts',
        {
          method: 'POST',
          body: JSON.stringify({ text: text.slice(0, 1200), voiceName: 'Kore' }),
        },
        byok
      );
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setTtsPlayingIdx(null);
      await audio.play();
    } catch (error: unknown) {
      setTtsPlayingIdx(null);
      setChatError(error instanceof Error ? error.message : 'Speech playback failed.');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-slate-200 shadow-xl flex flex-col">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'ne'
              ? 'लाइन-टु-लाइन भ्वाइस र एआई सल्लाहकार'
              : 'Line-by-Line Voice & AI Mentor'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[280px]">
            {activeIssue
              ? `${activeIssue.issueCode} · Page ${activeIssue.pageNumber} · ${activeIssue.ruleId}`
              : lang === 'ne'
              ? 'सम्पूर्ण थेसिस परामर्श'
              : 'Active thesis consultation'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopLiveVoice();
            onClose();
          }}
          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
          aria-label="Close mentor panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              mode === 'chat'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'टेक्स्ट च्याट' : 'Text Chat'}
          </button>
          <button
            type="button"
            onClick={() => setMode('voice')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              mode === 'voice'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'लाइभ भ्वाइस' : 'Live Voice'}
          </button>
        </div>

        {mode === 'chat' && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={fastMode}
              onChange={(e) => setFastMode(e.target.checked)}
              className="rounded border-slate-300 text-[#1E3A5F]"
            />
            {lang === 'ne' ? 'छिटो उत्तर' : 'Fast mode'}
          </label>
        )}
      </div>

      {activeIssue && (
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs space-y-1">
          <div className="font-medium text-slate-800">
            Focused Line · {activeIssue.sectionName}
          </div>
          <p className="font-serif text-slate-700 line-clamp-2 italic">
            “{activeIssue.originalText || activeIssue.locationSnippet}”
          </p>
        </div>
      )}

      {mode === 'voice' ? (
        <div className="flex-1 flex flex-col p-5 overflow-hidden">
          <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 space-y-3 text-center">
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'ne'
                ? `माइक्रोफोन सुरु गरी यो त्रुटि किन आयो, गुगल डक्स / वर्ड वा SPSS ${spssVersion} मा कसरी सच्याउने भनेर सिधै कुराकानी गर्नुहोस्।`
                : `Start a live bidirectional voice session to discuss this exact line, APA 7 reasoning, or IBM SPSS ${spssVersion} steps in English or Nepali.`}
            </p>
            <div className="flex justify-center">
              {!voiceActive ? (
                <button
                  type="button"
                  disabled={voiceConnecting}
                  onClick={startLiveVoice}
                  className="px-4 py-2.5 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] transition-colors flex items-center gap-2 disabled:opacity-60"
                >
                  {voiceConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  {voiceConnecting
                    ? lang === 'ne'
                      ? 'जडान हुँदैछ...'
                      : 'Connecting Live Voice...'
                    : lang === 'ne'
                    ? 'लाइभ भ्वाइस कुराकानी सुरु गर्नुहोस्'
                    : 'Start Live Voice Conversation'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveVoice}
                  className="px-4 py-2.5 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors flex items-center gap-2"
                >
                  <MicOff className="w-4 h-4" />
                  {lang === 'ne' ? 'भ्वाइस सत्र बन्द गर्नुहोस्' : 'End Voice Session'}
                </button>
              )}
            </div>
            {voiceError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 text-left">
                {voiceError}
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto mt-4 space-y-3">
            {voiceTranscripts.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                {voiceActive
                  ? lang === 'ne'
                    ? 'सुनिँदैछ — कृपया आफ्नो प्रश्न बोल्नुहोस्...'
                    : 'Listening — ask your question about this thesis line...'
                  : lang === 'ne'
                  ? 'भ्वाइस ट्रान्सक्रिप्ट यहाँ देखिनेछ।'
                  : 'Live voice transcripts will appear here.'}
              </p>
            ) : (
              voiceTranscripts.map((t, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-lg text-xs leading-relaxed ${
                    t.speaker === 'you'
                      ? 'bg-slate-100 text-slate-900 ml-8'
                      : 'bg-sky-50/70 border border-sky-100 text-slate-800 mr-6'
                  }`}
                >
                  <div className="font-medium text-[11px] text-slate-500 mb-1">
                    {t.speaker === 'you' ? 'You' : 'Thesis Voice Coach'}
                  </div>
                  {t.text}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500">
                  {lang === 'ne'
                    ? 'तलका द्रुत प्रश्नहरू क्लिक गर्नुहोस् वा आफ्नै प्रश्न सोध्नुहोस्:'
                    : 'Ask about this line, APA 7 rules, ethical humanization, or SPSS steps:'}
                </p>
                {[
                  lang === 'ne'
                    ? 'यो त्रुटि किन आयो र यसलाई नेपालीमा बुझाइदिनुहोस्।'
                    : 'Explain why this exact line violates APA 7 / Lincoln rules.',
                  lang === 'ne'
                    ? `यसलाई SPSS ${spssVersion} मा चरणबद्ध कसरी मिलाउने?`
                    : `Walk me step-by-step through fixing this in SPSS ${spssVersion} / Word.`,
                  lang === 'ne'
                    ? 'प्लेजरिजम नलाग्ने गरी ह्युमनाइज शैलीमा कसरी लेख्ने?'
                    : 'Rewrite this naturally in academic English without losing originality.',
                ].map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendChat(q)}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#1E3A5F] text-white ml-8'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className={`text-[11px] font-medium ${
                      m.role === 'user' ? 'text-sky-200' : 'text-slate-500'
                    }`}
                  >
                    {m.role === 'user' ? 'Researcher' : 'Academic QA Mentor'}
                  </span>
                  {m.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() => playMessageTts(m.content, idx)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#1E3A5F] hover:underline"
                    >
                      {ttsPlayingIdx === idx ? (
                        <>
                          <Square className="w-3 h-3" /> Stop
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" /> Listen
                        </>
                      )}
                    </button>
                  )}
                </div>
                {m.content}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {lang === 'ne' ? 'जवाफ तयार हुँदैछ...' : 'Thinking...'}
              </div>
            )}

            {chatError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                {chatError}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-4 border-t border-slate-200 flex items-center gap-2 bg-white"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'ne'
                  ? 'यो लाइन वा नियमबारे प्रश्न सोध्नुहोस्...'
                  : 'Ask about this line, APA 7, or SPSS...'
              }
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="p-2 bg-[#1E3A5F] text-white rounded-md hover:bg-[#162C49] disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
};
