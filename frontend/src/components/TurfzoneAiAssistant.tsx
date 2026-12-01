"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Send, X, Sparkles, ArrowUpRight, MessageSquare } from "lucide-react";
import { queryAiAssistant, type AiAssistantCard } from "@/lib/aiService";
import { apiRequest } from "@/lib/api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards?: AiAssistantCard[];
}

const QUICK_PROMPTS = [
  "Tìm sân ở Hải Châu",
  "Giải đang mở đăng ký",
  "Tìm kèo giao hữu sân 7",
  "Cách đặt cọc VietQR",
];

export default function TurfzoneAiAssistant() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Xin chào! Tôi là Trợ lý Tra Cứu AI Turfzone. Bạn cần tìm sân, xem giải đấu, tìm kèo giao hữu hay hỏi cách đặt cọc VietQR?",
    },
  ]);

  const contextRef = useRef<{
    loaded: boolean;
    pitches: any[];
    tournaments: any[];
    posts: any[];
    clubs: any[];
  }>({ loaded: false, pitches: [], tournaments: [], posts: [], clubs: [] });

  const listEndRef = useRef<HTMLDivElement | null>(null);

  const loadContextData = async () => {
    const [pitchesRes, toursRes, postsRes, clubsRes] = await Promise.all([
      apiRequest<any[]>("/api/v1/pitches").catch(() => []),
      apiRequest<any[]>("/api/v1/tournaments").catch(() => []),
      apiRequest<any[]>("/api/v1/matchmaking/posts").catch(() => []),
      apiRequest<any[]>("/api/v1/clubs").catch(() => []),
    ]);
    contextRef.current = {
      loaded: true,
      pitches: Array.isArray(pitchesRes) ? pitchesRes : [],
      tournaments: Array.isArray(toursRes) ? toursRes : [],
      posts: Array.isArray(postsRes) ? postsRes : [],
      clubs: Array.isArray(clubsRes) ? clubsRes : [],
    };
  };

  useEffect(() => {
    if (!open || contextRef.current.loaded) return;
    loadContextData();
  }, [open]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, open]);

  const handleSend = async (rawText?: string) => {
    const q = (rawText ?? input).trim();
    if (!q || busy) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!rawText) setInput("");
    setBusy(true);

    try {
      const startedAt = Date.now();
      if (!contextRef.current.loaded) {
        await loadContextData();
      }

      const res = await queryAiAssistant({
        query: q,
        pitches: contextRef.current.pitches,
        tournaments: contextRef.current.tournaments,
        matchmaking_posts: contextRef.current.posts,
        clubs: contextRef.current.clubs,
      });

      const elapsed = Date.now() - startedAt;
      if (elapsed < 650) {
        await new Promise((r) => setTimeout(r, 650 - elapsed));
      }

      if (res) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: res.answer,
            cards: res.cards || [],
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: "Dịch vụ AI tạm thời chưa phản hồi. Bạn có thể dùng thanh tìm kiếm trên trang Đặt Sân hoặc tab Giải Đấu để tra cứu trực tiếp.",
          },
        ]);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 w-12 h-12 inline-flex items-center justify-center rounded-full bg-[#0369a1] hover:bg-[#075985] text-white shadow-lg border border-sky-400/40 transition-all active:scale-95 cursor-pointer"
        title="Mở Trợ lý Tra Cứu AI Turfzone"
        aria-label="Mở Trợ lý Tra Cứu AI Turfzone"
      >
        <Bot className="w-5 h-5 shrink-0" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] sm:w-[375px] max-h-[540px] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-fade-in">
      {/* Header */}
      <div className="px-4 py-3 bg-[#0369a1] text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-bold leading-tight truncate">Trợ Lý Tra Cứu AI</p>
            <p className="text-[13px] text-sky-100 leading-tight truncate">Tra cứu sân, giải đấu & kèo</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer transition-colors"
          title="Thu gọn trợ lý"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tin nhắn */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"} space-y-2`}
          >
            <div
              className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-[13px] leading-relaxed whitespace-pre-line ${
                m.role === "user"
                  ? "bg-[#0369a1] text-white rounded-br-sm font-medium"
                  : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm shadow-2xs"
              }`}
            >
              {m.text}
            </div>

            {m.cards && m.cards.length > 0 && (
              <div className="w-full space-y-1.5">
                {m.cards.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      router.push(c.href);
                      setOpen(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-white hover:bg-sky-50/70 border border-slate-200 hover:border-sky-300 transition-colors cursor-pointer flex items-center justify-between gap-2 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 truncate">{c.title}</p>
                      <p className="text-[13px] text-slate-500 truncate">{c.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 text-[#0369a1] border border-sky-200 text-[13px] font-bold">
                        {c.badge}
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white border border-slate-200 text-[13px] text-slate-500">
            <MessageSquare className="w-3.5 h-3.5 animate-pulse text-[#0369a1]" />
            <span>Đang tra cứu dữ liệu...</span>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Gợi ý nhanh */}
      <div className="px-3 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5 shrink-0">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={busy}
            onClick={() => handleSend(prompt)}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-[#0369a1] border border-slate-200 text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Ô nhập */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Nhập câu hỏi tra cứu..."
          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 focus:border-[#0369a1] focus:outline-none text-[13px] text-slate-800 bg-slate-50"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="p-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white disabled:opacity-50 cursor-pointer transition-colors shrink-0"
          title="Gửi câu hỏi"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
