"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send, X, MessageCircle, ArrowUpRight, Bot, RotateCcw, Sparkles, ChevronUp, ChevronDown } from "lucide-react";
import { queryAiAssistant, type AiAssistantCard } from "@/lib/aiService";
import { apiRequest } from "@/lib/api";
import { useSiteConfig } from "@/components/SiteConfigContext";
import { useAuth } from "@/context/AuthContext";

function stripVn(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards?: AiAssistantCard[];
}

const IMAGE_HEAVY_KEYS = new Set([
  "image",
  "imageUrl",
  "images",
  "banner",
  "bannerUrl",
  "logo",
  "logoUrl",
  "avatar",
  "avatarUrl",
  "qrCode",
  "qrImage",
]);

function stripHeavyFields<T extends Record<string, any>>(items: T[]): T[] {
  return items.map((item) => {
    if (!item || typeof item !== "object") return item;
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(item)) {
      if (IMAGE_HEAVY_KEYS.has(k)) continue;
      clean[k] = v;
    }
    return clean as T;
  });
}

const CONTEXT_CACHE_TTL_MS = 3 * 60 * 1000;

function getRolePreset(role?: string) {
  const r = String(role || "PLAYER").toUpperCase();
  if (r === "OWNER") {
    return {
      subtitle: "Trợ lý vận hành cụm sân",
      welcome:
        "Xin chào Chủ sân! Tôi hỗ trợ tra cứu lịch ca trống, đánh giá cụm sân, cách đối soát cọc và các giải đấu đang diễn ra.",
      prompts: [
        "Sân nào còn trống tối nay?",
        "Giải đấu nào đang diễn ra?",
        "Cách đặt cọc VietQR",
        "Đánh giá các cụm sân",
      ],
    };
  }
  if (r === "ORGANIZER") {
    return {
      subtitle: "Trợ lý điều hành giải đấu",
      welcome:
        "Xin chào Ban Tổ Chức! Tôi hỗ trợ tra cứu giải đấu, đội đăng ký, vua phá lưới và tìm cụm sân phù hợp tại Đà Nẵng.",
      prompts: [
        "Giải nào đang mở đăng ký?",
        "BXH vua phá lưới",
        "Tìm sân 7 ở Hải Châu giá rẻ",
        "BXH phong độ đội bóng",
      ],
    };
  }
  if (r === "ADMIN") {
    return {
      subtitle: "Trợ lý giám sát hệ thống",
      welcome:
        "Xin chào Quản trị viên! Tôi hỗ trợ tra cứu nhanh dữ liệu cụm sân, giải đấu, kèo giao hữu và thành viên toàn hệ thống.",
      prompts: [
        "Giải nào đang mở đăng ký?",
        "Sân nào đánh giá cao nhất?",
        "Kèo gấp đang chờ đối",
        "BXH phong độ đội bóng",
      ],
    };
  }
  return {
    subtitle: "Trực tuyến • Tra cứu sân, giải & kèo",
    welcome:
      "Xin chào! Tôi là Trợ lý Tra Cứu AI Turfzone. Bạn cần tìm sân, xem giải đấu, tìm kèo giao hữu hay hỏi cách đặt cọc VietQR?",
    prompts: [
      "Sân nào còn trống tối nay?",
      "BXH phong độ đội bóng",
      "Tìm kèo giao hữu sân 7",
      "Cách đặt cọc VietQR",
    ],
  };
}

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: getRolePreset("PLAYER").welcome,
};

export default function TurfzoneAiAssistant() {
  const router = useRouter();
  const { user } = useAuth();

  const navigateFromAi = (href: string) => {
    if (!href) return;
    if (
      href.startsWith("/admin") ||
      href.startsWith("/notifications") ||
      href.startsWith("/register") ||
      href.startsWith("/tournaments")
    ) {
      router.push(href);
      return;
    }
    const [rawPath, rawQuery] = href.split("?");
    const params = new URLSearchParams(rawQuery || "");
    const SLUG_TO_TAB: Record<string, string> = {
      "/": "home",
      "/trang-chu": "home",
      "/dat-san": "booking",
      "/cho-keo": "matchmaking",
      "/cong-dong": "community",
      "/giai-dau": "tournaments",
      "/cau-lac-bo": "team-management",
      "/dieu-hanh-giai": "organizer",
      "/ho-so": "profile",
      "/quan-tri-san": "admin",
      "/hoat-dong": "profile",
    };
    const normalizeTab = (t: string | null | undefined): string | null => {
      if (!t) return null;
      const key = t.trim().toLowerCase();
      if (key === "club") return "team-management";
      if (key === "my-activities") return "profile";
      return key;
    };

    // Ưu tiên ?tab=... khi href là dạng "/?tab=club" / "/?tab=community" / "/?tab=tournaments&tournamentId=..."
    const queryTab = normalizeTab(params.get("tab"));
    const tab = (rawPath === "/" && queryTab) ? queryTab : normalizeTab(SLUG_TO_TAB[rawPath]);
    if (!tab) {
      router.push(href);
      return;
    }

    const tidRaw = params.get("tournamentId");
    const tournamentId = tidRaw && !isNaN(Number(tidRaw)) ? Number(tidRaw) : null;
    const currentPath = typeof window !== "undefined" ? window.location.pathname : "/";
    const isOnHomeShell = currentPath === "/" || Boolean(SLUG_TO_TAB[currentPath]);

    if (isOnHomeShell && !params.get("pitchId")) {
      window.dispatchEvent(new CustomEvent("turfzone:navigate-tab", { detail: { tab, tournamentId } }));
    } else {
      const nextParams = new URLSearchParams(rawQuery || "");
      nextParams.set("tab", tab);
      window.location.assign(`/?${nextParams.toString()}`);
    }
  };
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showQuickPrompts, setShowQuickPrompts] = useState(true);
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const rolePreset = useMemo(() => getRolePreset(user?.role), [user?.role]);
  const [typedText, setTypedText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    { ...WELCOME_MESSAGE, text: getRolePreset(user?.role).welcome },
  ]);

  // Update welcome message automatically when user switches role/account before sending anything
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === "welcome") {
        return [{ ...WELCOME_MESSAGE, text: rolePreset.welcome }];
      }
      return prev;
    });
  }, [rolePreset.welcome]);

  const contextRef = useRef<{
    loaded: boolean;
    loadedAt: number;
    pitches: any[];
    tournaments: any[];
    posts: any[];
    clubs: any[];
    topScorers: any[];
    myBookings: any[];
    leaderboard: any[];
    urgentMarket: any[];
    pitchReviews: Record<string, any>;
    availabilityToday: Record<string, any>;
  }>({
    loaded: false,
    loadedAt: 0,
    pitches: [],
    tournaments: [],
    posts: [],
    clubs: [],
    topScorers: [],
    myBookings: [],
    leaderboard: [],
    urgentMarket: [],
    pitchReviews: {},
    availabilityToday: {},
  });

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    contextRef.current.loaded = false;
  }, [user?.email]);

  const stopTypingTimer = () => {
    if (typingTimerRef.current) {
      clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  };

  const revealMessageSmoothly = (msgId: string, fullText: string) => {
    stopTypingTimer();
    if (!fullText || fullText.length <= 16) {
      setTypingMsgId(null);
      setTypedText("");
      return;
    }
    setTypingMsgId(msgId);
    setTypedText("");
    const tokens = fullText.split(/(\s+)/);
    let tokenIdx = 0;
    // Scale tokens per tick so answers stream word-by-word in ~1.0s-1.5s smoothly
    const tokensPerTick = tokens.length > 70 ? 2 : 1;
    let acc = "";
    typingTimerRef.current = setInterval(() => {
      const nextEnd = Math.min(tokens.length, tokenIdx + tokensPerTick);
      for (let i = tokenIdx; i < nextEnd; i++) {
        acc += tokens[i];
      }
      tokenIdx = nextEnd;
      setTypedText(acc);
      if (tokenIdx >= tokens.length) {
        stopTypingTimer();
        setTypingMsgId(null);
        setTypedText("");
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    }, 28);
  };

  useEffect(() => {
    return () => stopTypingTimer();
  }, []);

  const loadContextData = async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const [pitchesRes, toursRes, postsRes, clubsRes, scorersRes, bookingsRes, leaderboardRes, urgentRes] = await Promise.all([
      apiRequest<any[]>("/api/v1/pitches").catch(() => []),
      apiRequest<any[]>("/api/v1/tournaments").catch(() => []),
      apiRequest<any[]>("/api/v1/community/matchmaking-posts").catch(() => []),
      apiRequest<any[]>("/api/v1/clubs/discover").catch(() => []),
      apiRequest<any[]>("/api/v1/tournaments/top-scorers?limit=20").catch(() => []),
      user
        ? apiRequest<any[]>("/api/v1/pitches/bookings/my-bookings").catch(() => [])
        : Promise.resolve([]),
      apiRequest<any[]>("/api/v1/community/players/leaderboard").catch(() => []),
      apiRequest<any[]>("/api/v1/community/urgent-market").catch(() => []),
    ]);

    const cleanPitches = stripHeavyFields(Array.isArray(pitchesRes) ? pitchesRes : []);
    const activePitches = cleanPitches.filter((p: any) => p && p.active !== false && p.id != null).slice(0, 6);

    const pitchReviews: Record<string, any> = {};
    const availabilityToday: Record<string, any> = {};

    await Promise.all(
      activePitches.map(async (p: any) => {
        const pid = String(p.id);
        const [revRes, matrixRes] = await Promise.all([
          apiRequest<any>(`/api/v1/pitches/${pid}/reviews`).catch(() => null),
          apiRequest<any[]>(`/api/v1/pitches/${pid}/matrix?date=${todayIso}`).catch(() => null),
        ]);
        if (revRes && typeof revRes === "object") {
          pitchReviews[pid] = {
            rating: revRes.rating ?? p.rating ?? 5.0,
            reviewCount: revRes.reviewCount ?? 0,
            reviews: Array.isArray(revRes.reviews)
              ? revRes.reviews.slice(0, 4).map((r: any) => ({
                  reviewerName: r?.reviewerName || "Cầu thủ",
                  stars: r?.stars || 5,
                  comment: String(r?.comment || "").slice(0, 180),
                }))
              : [],
          };
        }
        if (Array.isArray(matrixRes)) {
          const emptySlots: Array<{ court: string; time: string; price: number }> = [];
          for (const court of matrixRes) {
            const courtName = String(court?.pitchName || court?.type || "Sân");
            for (const slot of Array.isArray(court?.slots) ? court.slots : []) {
              if (slot?.status === "empty") {
                emptySlots.push({
                  court: courtName,
                  time: String(slot?.time || ""),
                  price: Number(slot?.priceValue || 0),
                });
              }
            }
          }
          availabilityToday[pid] = {
            date: todayIso,
            emptySlots: emptySlots.slice(0, 16),
          };
        }
      })
    );

    contextRef.current = {
      loaded: true,
      loadedAt: Date.now(),
      pitches: cleanPitches,
      tournaments: stripHeavyFields(Array.isArray(toursRes) ? toursRes : []),
      posts: stripHeavyFields(Array.isArray(postsRes) ? postsRes : []),
      clubs: stripHeavyFields(Array.isArray(clubsRes) ? clubsRes : []),
      topScorers: Array.isArray(scorersRes) ? scorersRes : [],
      myBookings: Array.isArray(bookingsRes) ? bookingsRes : [],
      leaderboard: Array.isArray(leaderboardRes) ? leaderboardRes : [],
      urgentMarket: Array.isArray(urgentRes) ? urgentRes : [],
      pitchReviews,
      availabilityToday,
    };
  };

  useEffect(() => {
    if (!open) return;
    if (!contextRef.current.loaded || Date.now() - contextRef.current.loadedAt > CONTEXT_CACHE_TTL_MS) {
      loadContextData();
    }
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 120);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: typingMsgId ? "auto" : "smooth" });
  }, [messages, busy, open, typedText, typingMsgId]);

  const handleSend = async (rawText?: string) => {
    const q = (rawText ?? input).trim();
    if (!q || busy) return;

    stopTypingTimer();
    setTypingMsgId(null);
    setTypedText("");

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    setShowQuickPrompts(false);
    if (!rawText) setInput("");
    setBusy(true);

    try {
      const startedAt = Date.now();
      if (!contextRef.current.loaded || Date.now() - contextRef.current.loadedAt > CONTEXT_CACHE_TTL_MS) {
        await loadContextData();
      }

      const recentHistory = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      // Nếu người dùng hỏi tìm cầu thủ / thành viên / tài khoản và đã đăng nhập,
      // truy vấn trực tiếp bảng users (/api/v1/chat/users) để gửi kèm cho AI engine.
      let matchedUsersForAi: any[] = [];
      const qNormForUser = stripVn(q);
      const looksLikePlayerSearch = [
        "cau thu",
        "thanh vien",
        "nguoi choi",
        "nguoi dung",
        "tai khoan",
        "thong tin",
        "ho so",
        "la ai",
        "doi truong",
        "chu san",
      ].some((k) => qNormForUser.includes(k));
      if (looksLikePlayerSearch && user) {
        const cleanUserQuery = qNormForUser
          .replace(
            /\b(tim kiem|tim|thong tin|ho so|tai khoan|nguoi dung|cua|ve|cau thu|thanh vien|nguoi choi|la ai|o dau|o clb nao|da giai nao|hien tai|giup|toi|cho|doi truong|chu san|ghi bao nhieu ban|nhu the nao|ra sao)\b/g,
            " "
          )
          .replace(/\s+/g, " ")
          .trim();
        if (cleanUserQuery.length >= 2) {
          // Fetch full player directory and match accent-insensitively on client
          // because backend Java .contains() is accent-sensitive.
          const allPlayers = await apiRequest<any[]>(
            "/api/v1/chat/users?discover=true"
          ).catch(() => [] as any[]);
          if (Array.isArray(allPlayers)) {
            matchedUsersForAi = allPlayers
              .filter((u: any) => {
                const uName = stripVn(u?.fullName || u?.name || "");
                const uClub = stripVn(u?.currentClub || "");
                const uArea = stripVn(u?.area || "");
                return (
                  uName.includes(cleanUserQuery) ||
                  cleanUserQuery.includes(uName) && uName.length >= 4 ||
                  uClub.includes(cleanUserQuery) ||
                  uArea.includes(cleanUserQuery)
                );
              })
              .slice(0, 8);
          }
        }
      }

      const res = await queryAiAssistant({
        query: q,
        pitches: contextRef.current.pitches,
        tournaments: contextRef.current.tournaments,
        matchmaking_posts: contextRef.current.posts,
        clubs: contextRef.current.clubs,
        current_user: user || undefined,
        top_scorers: contextRef.current.topScorers,
        my_bookings: contextRef.current.myBookings,
        history: recentHistory,
        leaderboard: contextRef.current.leaderboard,
        urgent_market: contextRef.current.urgentMarket,
        pitch_reviews: contextRef.current.pitchReviews,
        availability_today: contextRef.current.availabilityToday,
        matched_users: matchedUsersForAi,
      });

      const elapsed = Date.now() - startedAt;
      if (elapsed < 150) {
        await new Promise((r) => setTimeout(r, 150 - elapsed));
      }

      const replyId = `a-${Date.now()}`;
      if (res) {
        setMessages((prev) => [
          ...prev,
          {
            id: replyId,
            role: "assistant",
            text: res.answer,
            cards: res.cards || [],
          },
        ]);
        revealMessageSmoothly(replyId, res.answer);
      } else {
        const qNorm = stripVn(q);
        const { pitches, tournaments, posts, clubs, topScorers, myBookings } = contextRef.current;

        const isSelfQuery = ["cua toi", "toi la ai", "ho so cua toi", "tai khoan cua toi"].some((k) =>
          qNorm.includes(k)
        );
        const isPersonQuery =
          isSelfQuery ||
          ["thong tin", "cau thu", "thanh vien", "ho so", "la ai", "doi truong", "chu san"].some((k) =>
            qNorm.includes(k)
          );

        let fallbackText = "";
        let fallbackCards: AiAssistantCard[] = [];

        if (["lich dat", "don dat", "lich da cua toi", "san da dat", "ca da cua toi"].some((k) => qNorm.includes(k))) {
          if (!user) {
            fallbackText = "Bạn chưa đăng nhập nên mình chưa xem được lịch đặt sân riêng của bạn. Hãy đăng nhập hoặc vào mục Đặt Sân để tra cứu nhé";
          } else if (myBookings.length === 0) {
            fallbackText = `Hiện tài khoản ${user.fullName} chưa có đơn đặt sân nào trên hệ thống.`;
          } else {
            fallbackText =
              `Bạn hiện có ${myBookings.length} đơn đặt sân:\n` +
              myBookings
                .slice(0, 4)
                .map((b: any) => `• ${b.pitchName || "Cụm sân"} (${b.bookingDate || ""} ${b.timeSlot || ""}) — ${b.status || "Đã đặt"}`)
                .join("\n");
          }
          fallbackCards = [{ title: "Quản lý Đặt Sân", subtitle: "Xem chi tiết lịch đặt", badge: "Đặt sân", href: "/dat-san" }];
        } else if (["vua pha luoi", "ghi ban nhieu", "top ghi ban", "chan sut"].some((k) => qNorm.includes(k))) {
          fallbackText =
            topScorers.length > 0
              ? "Top Vua phá lưới trên hệ thống:\n" +
                topScorers
                  .slice(0, 5)
                  .map((s: any, idx: number) => `${idx + 1}. ${s.playerName || s.name} (${s.teamName || "CLB"}) — ${s.goals || 0} bàn`)
                  .join("\n")
              : "Hiện chưa có dữ liệu bàn thắng mới nhất. Bạn có thể theo dõi bảng xếp hạng trực tiếp tại mục Giải Đấu.";
          fallbackCards = [{ title: "Mở Giải Đấu", subtitle: "Xem bảng xếp hạng ghi bàn", badge: "Giải đấu", href: "/giai-dau" }];
        } else if (["doi hinh", "chien thuat", "so do", "tang elo", "elo la gi"].some((k) => qNorm.includes(k))) {
          fallbackText =
            "Gợi ý chiến thuật & tăng ELO:\n• Sân 5/Futsal: Sơ đồ Kim Cương (1-2-1) hoặc 2-2.\n• Sân 7: Sơ đồ 2-3-1 cân bằng công thủ hoặc 3-2-1 chắc chắn.\n• Cách tăng ELO: Bắt kèo đều đặn trên Chợ Kèo (thắng đối thủ ELO cao được cộng nhiều điểm hơn) và tham gia giải đấu.";
        } else if (isPersonQuery) {
          const cleanName = qNorm
            .replace(/\b(tim kiem|tim|thong tin|ho so|cua|ve|cau thu|thanh vien|nguoi choi|nguoi dung|la ai|o dau|giup|toi|cho|doi truong|chu san)\b/g, " ")
            .replace(/\s+/g, " ")
            .trim();

          if (!isSelfQuery && !cleanName) {
            fallbackText =
              "Bạn muốn tìm kiếm thông tin của ai? Hãy nhập tên cầu thủ, đội trưởng hoặc chủ sân cụ thể nhé (ví dụ: \"Tìm thông tin Hồ Văn Diện\").";
            fallbackCards = [
              { title: "Mở Cộng Đồng", subtitle: "Tìm kiếm & xem hồ sơ thành viên", badge: "Cộng đồng", href: "/cong-dong" },
            ];
          } else {
            const hits: string[] = [];

            if (user?.fullName) {
              const nu = stripVn(user.fullName);
              if (isSelfQuery || (cleanName && nu.includes(cleanName)) || (nu.length >= 4 && qNorm.includes(nu))) {
                const roleLabel =
                  user.role === "OWNER"
                    ? "Chủ sân"
                    : user.role === "ORGANIZER"
                      ? "Ban tổ chức"
                      : user.role === "ADMIN"
                        ? "Quản trị viên"
                        : "Cầu thủ";
                const info = [
                  `Vai trò: ${roleLabel}`,
                  user.position ? `Vị trí: ${user.position}` : "",
                  user.level ? `Trình độ: ${user.level}` : "",
                  user.area ? `Khu vực: ${user.area}` : "",
                  user.eloRating ? `ELO: ${user.eloRating}` : "",
                  user.currentClub ? `CLB: ${user.currentClub}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                hits.push(`• ${user.fullName} — ${info}`);
                fallbackCards.push({
                  title: user.fullName,
                  subtitle: info,
                  badge: roleLabel,
                  href: "/ho-so",
                });
              }
            }

            if (cleanName && user) {
              const matchedUsers = await apiRequest<any[]>(
                `/api/v1/chat/users?query=${encodeURIComponent(cleanName)}`
              ).catch(() => [] as any[]);
              for (const u of (Array.isArray(matchedUsers) ? matchedUsers : []).slice(0, 3)) {
                const uName = String(u?.name || u?.fullName || "").trim();
                if (!uName) continue;
                const rLabel =
                  u.role === "OWNER"
                    ? "Chủ sân"
                    : u.role === "ORGANIZER"
                      ? "Ban tổ chức"
                      : u.role === "ADMIN"
                        ? "Quản trị viên"
                        : "Cầu thủ";
                const detail = [
                  rLabel,
                  u.position || "",
                  u.area || "",
                  u.eloRating ? `ELO ${u.eloRating}` : "",
                  u.currentClub ? `CLB ${u.currentClub}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                hits.push(`• ${uName} (${detail})`);
                fallbackCards.push({
                  title: uName,
                  subtitle: detail,
                  badge: rLabel,
                  href: "/cong-dong",
                });
              }
            }

            for (const p of pitches) {
              const owner = String(p.ownerName || "").trim();
              const no = stripVn(owner);
              if (owner && ((cleanName && no.includes(cleanName)) || (no.length >= 4 && qNorm.includes(no)))) {
                hits.push(`• ${owner} là Chủ sân quản lý ${p.name} (${p.address || p.area || "Đà Nẵng"})`);
                fallbackCards.push({
                  title: `${owner} · Chủ sân`,
                  subtitle: String(p.name || "Cụm sân"),
                  badge: "Chủ sân",
                  href: `/dat-san?pitchId=${p.id}`,
                });
              }
            }

            for (const c of clubs) {
              for (const mb of c.members || []) {
                const mName = String(mb?.fullName || mb?.name || "").trim();
                const nm = stripVn(mName);
                if (mName && ((cleanName && nm.includes(cleanName)) || (nm.length >= 4 && qNorm.includes(nm)))) {
                  hits.push(`• ${mName} thuộc CLB ${c.name} (${c.area || "Đà Nẵng"})`);
                }
              }
            }

            for (const t of tournaments) {
              for (const tm of t.teams || []) {
                const cap = String(tm?.captainName || "").trim();
                const ncap = stripVn(cap);
                if (cap && ((cleanName && ncap.includes(cleanName)) || (ncap.length >= 4 && qNorm.includes(ncap)))) {
                  hits.push(`• ${cap} là đội trưởng đội ${tm.teamName} tại giải ${t.title}`);
                }
              }
            }

            const uniqueHits = Array.from(new Set(hits));
            fallbackText =
              uniqueHits.length > 0
                ? `Thông tin tìm thấy:\n${uniqueHits.slice(0, 4).join("\n")}`
                : `Hiện chưa tìm thấy hồ sơ công khai khớp "${q}" trên hệ thống.`;
          }
        } else if (qNorm.includes("vietqr") || qNorm.includes("dat coc") || qNorm.includes("thanh toan")) {
          fallbackText =
            "Để đặt cọc VietQR: Bạn chọn cụm sân tại mục Đặt Sân → chọn ngày & ca trống → bấm Đặt Ca & Thanh Toán → quét mã VietQR bằng app ngân hàng. Hệ thống sẽ giữ chỗ tức thì trong 15 phút.";
        } else if (qNorm.includes("luat") || qNorm.includes("futsal") || qNorm.includes("the do") || qNorm.includes("the vang")) {
          fallbackText =
            "Tóm tắt luật bóng đá phong trào Turfzone: Sân 5/Futsal (5 người, không việt vị, thay người không giới hạn, đá biên); Sân 7 (7 người, ném/đá biên theo điều lệ giải); 2 thẻ vàng = 1 thẻ đỏ gián tiếp.";
        } else if (qNorm.includes("clb") || qNorm.includes("cau lac bo")) {
          fallbackText =
            `Hệ thống hiện có ${clubs.length} Câu Lạc Bộ đang hoạt động. Bạn có thể vào mục Câu Lạc Bộ để tạo đội, quản lý quỹ đội và rủ kèo giao hữu.`;
          fallbackCards = clubs.slice(0, 3).map((c: any) => ({
            title: String(c.name || "CLB Turfzone"),
            subtitle: `${c.area || "Đà Nẵng"} · ${(c.members || []).length} thành viên`,
            badge: "CLB",
            href: "/cau-lac-bo",
          }));
        } else if (qNorm.includes("giai") || tournaments.some((t: any) => qNorm.includes(stripVn(t.title || "")))) {
          const matchedTours = tournaments.filter((t: any) =>
            stripVn(t.title || "").includes(qNorm) || qNorm.includes(stripVn(t.title || ""))
          );
          const list = (matchedTours.length > 0 ? matchedTours : tournaments).slice(0, 3);
          fallbackText =
            list.length > 0
              ? `Hiện hệ thống có ${tournaments.length} giải đấu. Nổi bật: ${list
                  .map((t: any) => `${t.title} (${t.status === "OPEN" ? "Đang mở đăng ký" : t.status || "Đang diễn ra"})`)
                  .join("; ")}.`
              : "Hiện chưa có giải đấu phù hợp. Bạn có thể kiểm tra trực tiếp tại mục Giải Đấu.";
          fallbackCards = list.map((t: any) => ({
            title: String(t.title || "Giải đấu"),
            subtitle: String(t.location || "Đà Nẵng"),
            badge: t.status === "OPEN" ? "Đang mở" : "Giải đấu",
            href: `/giai-dau?tournamentId=${t.id}`,
          }));
        } else if (qNorm.includes("keo") || qNorm.includes("doi thu") || qNorm.includes("giao huu") || qNorm.includes("sos")) {
          fallbackText =
            posts.length > 0
              ? `Trên Chợ Kèo hiện có ${posts.length} kèo giao hữu đang mở (ví dụ: ${posts
                  .slice(0, 2)
                  .map((m: any) => `${m.teamName || "Đội bóng"} tại ${m.pitchName || "Đà Nẵng"}`)
                  .join(", ")}).`
              : "Hiện Chợ Kèo chưa có tin mới, bạn có thể vào mục Chợ Kèo để tự đăng tin tìm đối hoặc SOS bổ sung người.";
        } else {
          const matchedPitches = pitches.filter(
            (p: any) =>
              stripVn(p.name || "").includes(qNorm) ||
              stripVn(p.address || p.location || "").includes(qNorm) ||
              qNorm.split(/\s+/).some((w) => w.length >= 4 && stripVn(p.name || "").includes(w))
          );
          if (matchedPitches.length > 0 || qNorm.includes("san") || qNorm.includes("hai chau") || qNorm.includes("da nang") || qNorm.includes("re")) {
            const pool = matchedPitches.length > 0 ? matchedPitches : pitches;
            const sorted = qNorm.includes("re")
              ? [...pool].sort((a: any, b: any) => Number(a.avgPricePerHour || 0) - Number(b.avgPricePerHour || 0))
              : pool;
            const list = sorted.slice(0, 3);
            fallbackText =
              list.length > 0
                ? `Gợi ý ${list.length} cụm sân phù hợp: ${list
                    .map((p: any) => `${p.name} (${p.address || p.location || "Đà Nẵng"})`)
                    .join("; ")}.`
                : "Bạn có thể dùng bộ lọc ở trang Đặt Sân để tìm nhanh theo quận, loại sân và khung giờ trống.";
            fallbackCards = list.map((p: any) => ({
              title: String(p.name || "Cụm sân"),
              subtitle: String(p.address || p.location || "Đà Nẵng"),
              badge: "Đặt sân",
              href: `/dat-san?pitchId=${p.id}`,
            }));
          } else {
            fallbackText =
              `Hệ thống Turfzone hiện có ${pitches.length} cụm sân, ${tournaments.length} giải đấu, ${posts.length} kèo giao hữu và ${clubs.length} CLB. Bạn muốn mình tra cứu tên cầu thủ/chủ sân, tìm sân giá rẻ, xem giải đấu hay hỏi luật bóng đá?`;
          }
        }

        setMessages((prev) => [
          ...prev,
          {
            id: replyId,
            role: "assistant",
            text: fallbackText,
            cards: fallbackCards,
          },
        ]);
        revealMessageSmoothly(replyId, fallbackText);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetChat = () => {
    stopTypingTimer();
    setTypingMsgId(null);
    setTypedText("");
    setBusy(false);
    setMessages([{ ...WELCOME_MESSAGE, text: rolePreset.welcome }]);
    setShowQuickPrompts(true);
  };

  const { config: siteConfig } = useSiteConfig();
  const isLeftAi = siteConfig.microUi.aiAssistantPosition === "left";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        style={{ backgroundColor: siteConfig.theme.accentColor || "#0369a1" }}
        className={`fixed bottom-20 lg:bottom-5 ${isLeftAi ? "left-4 sm:left-5" : "right-4 sm:right-5"} z-40 px-4 py-2.5 min-h-[44px] inline-flex items-center gap-2 rounded-full hover:opacity-90 text-white shadow-lg border border-sky-400/40 cursor-pointer transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 ${
          open
            ? "scale-75 opacity-0 pointer-events-none translate-y-2"
            : "scale-100 opacity-100 pointer-events-auto translate-y-0"
        }`}
        title="Hỗ trợ & Tra cứu Turfzone"
        aria-label="Hỗ trợ & Tra cứu Turfzone"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span className="text-[13px] font-bold whitespace-nowrap">
          {siteConfig.microUi.aiAssistantLabel || "Hỗ trợ"}
        </span>
      </button>

      <div
        aria-hidden={!open}
        className={`fixed bottom-20 lg:bottom-4 ${isLeftAi ? "left-3 sm:left-4 origin-bottom-left" : "right-3 sm:right-4 origin-bottom-right"} z-40 w-[calc(100vw-1.5rem)] sm:w-[390px] md:w-[410px] h-[min(590px,calc(100dvh_-_7.5rem))] lg:h-[min(590px,calc(100dvh_-_5.5rem))] flex flex-col rounded-3xl bg-white border border-slate-200/90 shadow-2xl overflow-hidden transition-colors duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          open
            ? "scale-100 translate-y-0 opacity-100 pointer-events-auto"
            : "scale-90 translate-y-4 opacity-0 pointer-events-none"
        }`}
      >
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#0369a1] text-white flex items-center justify-between gap-2 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-9 h-9 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-white" />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0369a1]" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-bold leading-tight truncate">Trợ Lý Turfzone</p>
            <p className="text-[13px] text-sky-100/95 leading-tight truncate mt-0.5">
              {rolePreset.subtitle}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 1 && (
            <button
              type="button"
              onClick={handleResetChat}
              className="p-2 rounded-xl hover:bg-white/15 text-white/90 hover:text-white cursor-pointer transition-colors"
              title="Làm mới cuộc trò chuyện"
              aria-label="Làm mới cuộc trò chuyện"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-2 rounded-xl hover:bg-white/15 text-white/90 hover:text-white cursor-pointer transition-colors"
            title="Thu gọn trợ lý"
            aria-label="Thu gọn trợ lý"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tin nhắn */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5 bg-slate-50/80 scroll-smooth [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/80 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
        {messages.map((m) => {
          const isTypingThis = typingMsgId === m.id;
          const displayText = isTypingThis ? typedText : m.text;
          const isUser = m.role === "user";
          return (
          <div
            key={m.id}
            className={`flex flex-col ${isUser ? "items-end" : "items-start"} space-y-2 transition-opacity duration-150`}
          >
            <div className={`flex items-end gap-2 max-w-full ${isUser ? "justify-end" : "justify-start"}`}>
              {!isUser && (
                <div className="w-7 h-7 rounded-xl bg-sky-100 text-[#0369a1] flex items-center justify-center shrink-0 border border-sky-200/70">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-line ${
                  isUser
                    ? "bg-[#0369a1] text-white rounded-br-sm font-medium shadow-xs"
                    : "bg-white text-slate-800 border border-slate-200/85 rounded-bl-sm shadow-2xs"
                }`}
              >
                {displayText}
                {isTypingThis && (
                  <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-[#0369a1]/70 animate-pulse rounded-xs" />
                )}
              </div>
            </div>

            {!isTypingThis && m.cards && m.cards.length > 0 && (
              <div className="w-full pl-9 space-y-1.5 animate-fade-in">
                {m.cards.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      navigateFromAi(c.href);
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
          );
        })}

        {busy && (
          <div className="flex items-end gap-2">
            <div className="w-7 h-7 rounded-xl bg-sky-100 text-[#0369a1] flex items-center justify-center shrink-0 border border-sky-200/70">
              <Bot className="w-4 h-4" />
            </div>
            <div className="inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white border border-slate-200/85 text-[13px] text-slate-500 shadow-2xs">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0369a1]" style={{ animationDelay: "0ms" }} />
                <span className="w-1.5 h-1.5 rounded-full bg-[#0369a1]" style={{ animationDelay: "140ms" }} />
                <span className="w-1.5 h-1.5 rounded-full bg-[#0369a1]" style={{ animationDelay: "280ms" }} />
              </span>
              <span>Đang tra cứu...</span>
            </div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Gợi ý nhanh (tự thu gọn sau khi bắt đầu chat, có nút bật/tắt) */}
      <div className="bg-white border-t border-slate-200/80 px-3 pt-2 pb-1.5 shrink-0">
        <div className="flex items-center justify-between mb-1.5">
          <button
            type="button"
            onClick={() => setShowQuickPrompts((v) => !v)}
            className="inline-flex items-center gap-1 text-[13px] font-bold text-[#0369a1] hover:text-[#075985] cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gợi ý nhanh</span>
            {showQuickPrompts ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showQuickPrompts && (
          <div className="flex flex-wrap gap-1.5 pb-1.5">
            {rolePreset.prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => handleSend(prompt)}
                className="px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-sky-50 text-slate-700 hover:text-[#0369a1] border border-slate-200 hover:border-sky-200 text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Thanh nhập liệu hợp nhất */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="px-3 pb-3 pt-1 bg-white shrink-0"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-1.5 focus-within:border-[#0369a1] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0369a1]/15 transition-colors">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhập câu hỏi tra cứu"
            className="flex-1 bg-transparent py-1 text-[13.5px] text-slate-800 placeholder:text-slate-400 focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="w-8 h-8 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white disabled:opacity-40 cursor-pointer transition-colors shrink-0 flex items-center justify-center"
            title="Gửi câu hỏi"
            aria-label="Gửi câu hỏi"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
    </>
  );
}
