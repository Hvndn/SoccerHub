"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MessageCircle,
  Users,
  Search,
  Flame,
  ChevronRight,
  Hash,
  ArrowLeft,
  Loader2,
  Lock,
  Radio,
  UserPlus,
  Clock,
  Building,
  AlertCircle,
  Scale,
  ShoppingBag,
  Building2,
  Trophy,
} from "lucide-react";
import { apiRequest, ensureLoggedIn } from "@/lib/api";
import { fetchTournaments, type Tournament } from "@/lib/tournamentService";
import CommunityChat from "./CommunityChat";
import PageSpinner from "./PageSpinner";
import { triggerRouteLoading } from "@/components/GlobalRouteTransition";
import GroupChatPanel from "./GroupChatPanel";
import TeamClubManagement from "./TeamClubManagement";
import ClubManagement from "./ClubManagement";
import { fetchMyClubs, discoverPublicClubs, joinClubByCode, type Club as PublicClub } from "@/lib/clubService";
import { getEloRankInfo } from "@/lib/eloUtils";

interface Conversation {
  partnerEmail: string;
  partnerName: string;
  lastMessage: string;
  lastTime: string;
  isMine: boolean;
}

interface ChannelInfo {
  slug: string;
  name: string;
  desc: string;
  lastMessage: string;
  lastSender: string;
  lastSenderEmail: string;
  lastTime: string | null;
  memberCount: number;
  pinned: { id: number; content: string; senderName: string } | null;
}

type HubView =
  | { kind: "home" }
  | { kind: "public"; slug: string; name: string; desc: string }
  | { kind: "dm"; partnerEmail?: string; partnerName?: string }
  | { kind: "groups" }
  | { kind: "clan" };

type Filter = "all" | "unread" | "private" | "friends";

interface CommunityHubProps {
  user?: any;
  onOpenAuth?: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
  onNavigateTab?: (tab: string) => void;
  initialDmPartner?: { partnerEmail: string; partnerName: string } | null;
  initialChannel?: string | null;
}

const SEEN_PREFIX = "shub_chat_seen_";
const TOURNAMENT_CHANNEL = "giai-dau";

function getSeen(key: string): number {
  if (typeof window === "undefined") return 0;
  const v = window.localStorage.getItem(SEEN_PREFIX + key);
  return v ? Number(v) || 0 : 0;
}

function markSeen(key: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_PREFIX + key, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function formatTime(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "unread", label: "Chưa đọc" },
  { key: "private", label: "Riêng" },
  { key: "friends", label: "Đã LH" },
];

export default function CommunityHub({
  user,
  onOpenAuth,
  onNavigateTab,
  initialDmPartner,
  initialChannel,
}: CommunityHubProps) {
  const myEmail = (user?.email || "").toLowerCase();

  const [mode, setMode] = useState<"chat" | "discover" | "clan" | "club">("chat");
  const [discoverType, setDiscoverType] = useState<"users" | "clubs">("clubs");
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [discoverUsers, setDiscoverUsers] = useState<any[]>([]);
  const [discoverClubs, setDiscoverClubs] = useState<PublicClub[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [selectedPublicUser, setSelectedPublicUser] = useState<any | null>(null);
  const [selectedPublicClub, setSelectedPublicClub] = useState<PublicClub | null>(null);
  const [discoverJoinCode, setDiscoverJoinCode] = useState("");
  const [discoverJoinMsg, setDiscoverJoinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [discoverJoining, setDiscoverJoining] = useState(false);
  const [discoverPageLoadingLabel, setDiscoverPageLoadingLabel] = useState<string | null>(null);

  const navigateDiscoverWithDelay = (label: string, action: () => void) => {
    setDiscoverPageLoadingLabel(label);
    window.setTimeout(() => {
      action();
      setDiscoverPageLoadingLabel(null);
    }, 280);
  };
  const [ownerHasClub, setOwnerHasClub] = useState(false);

  useEffect(() => {
    if (user?.role !== "OWNER") {
      setOwnerHasClub(false);
      return;
    }
    let alive = true;
    fetchMyClubs()
      .then((list) => {
        if (!alive) return;
        const has = Array.isArray(list) && list.length > 0;
        setOwnerHasClub(has);
        if (!has) setMode((prev) => (prev === "clan" ? "chat" : prev));
      })
      .catch(() => {
        if (alive) setOwnerHasClub(false);
      });
    return () => {
      alive = false;
    };
  }, [user?.role, user?.email]);
  const [view, setView] = useState<HubView>({ kind: "home" });
  const [selectedRoom, setSelectedRoom] = useState<Exclude<HubView, { kind: "home" | "clan" }>>({
    kind: "public",
    slug: "general",
    name: "Phòng Chat Chung",
    desc: "Kênh trao đổi cộng đồng bóng đá phong trào Đà Nẵng",
  });
  const [mobileRoomOpen, setMobileRoomOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [tick, setTick] = useState(0);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [accessibleTournaments, setAccessibleTournaments] = useState<Tournament[]>([]);
  const [showAllTournaments, setShowAllTournaments] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!initialDmPartner?.partnerEmail) return;
    setMode("chat");
    setView({
      kind: "dm",
      partnerEmail: initialDmPartner.partnerEmail,
      partnerName: initialDmPartner.partnerName || initialDmPartner.partnerEmail,
    });
  }, [initialDmPartner]);

  useEffect(() => {
    if (user?.role === "OWNER" && mode === "club") {
      setMode("chat");
    }
  }, [user?.role, mode]);

  const refreshSeqRef = useRef(0);
  const refreshingRef = useRef(false);
  const refresh = useCallback(async () => {
    if (!user) return;
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    const seq = ++refreshSeqRef.current;
    try {
      const [chans, convos, allTours] = await Promise.all([
        apiRequest<ChannelInfo[]>("/api/v1/chat/channels").catch(() => [] as ChannelInfo[]),
        apiRequest<Conversation[]>("/api/v1/chat/conversations").catch(() => [] as Conversation[]),
        fetchTournaments().catch(() => [] as Tournament[]),
      ]);
      if (seq !== refreshSeqRef.current) return;
      const listChans = Array.isArray(chans) ? chans : [];
      setChannels(listChans);
      if (listChans.length > 0) {
        setSelectedRoom((prev) =>
          prev.kind === "public" && prev.slug === "general" && listChans[0].slug !== "general"
            ? { kind: "public", slug: listChans[0].slug, name: listChans[0].name, desc: listChans[0].desc }
            : prev
        );
      }
      setConversations(Array.isArray(convos) ? convos : []);

      // Lọc các giải đấu mà tài khoản hiện tại có quyền tham gia phòng chat
      const isManager =
        user?.role === "OWNER" || user?.role === "ORGANIZER" || user?.role === "ADMIN";
      const uEmail = (user?.email || "").toLowerCase().trim();
      const uPhone = (user?.phone || "").trim();
      const uName = (user?.fullName || (user as any)?.name || "").toLowerCase().trim();

      const myId = user?.id != null ? Number(user.id) : null;
      const filteredTours = (Array.isArray(allTours) ? allTours : [])
        .filter((t: any) => {
          if (isManager) return true;
          return (t.teams ?? []).some((tm: any) => {
            const tEmail = (tm.captainEmail || "").toLowerCase().trim();
            const tPhone = (tm.captainPhone || "").trim();
            const tName = (tm.captainName || "").toLowerCase().trim();
            const members = String(tm.memberNames || "").toLowerCase();
            return (
              (uEmail && tEmail === uEmail) ||
              (uPhone && tPhone === uPhone) ||
              (uName && tName === uName) ||
              (uName && members.includes(uName))
            );
          });
        })
        .sort((a: any, b: any) => {
          const isMine = (t: any) =>
            (myId !== null && t?.organizerId != null && Number(t.organizerId) === myId) ||
            (uEmail && String(t?.organizerEmail || "").trim().toLowerCase() === uEmail);
          return Number(isMine(b)) - Number(isMine(a));
        });
      setAccessibleTournaments(filteredTours);
    } finally {
      refreshingRef.current = false;
      if (seq === refreshSeqRef.current) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user || mode !== "chat" || view.kind !== "home") return;
    setLoading(true);
    refresh();
    const t = window.setInterval(refresh, 5000);
    return () => window.clearInterval(t);
  }, [user, mode, view.kind, refresh]);

  const channelUnread = useMemo(() => {
    const map: Record<string, number> = {};
    const isManager = user?.role === "OWNER" || user?.role === "ORGANIZER";
    const playerOnlySlugs = new Set(["vang-lai", "bu-thieu-nguoi", "doi-30p", "tuyen-cau-thu"]);

    channels.forEach((c) => {
      if (isManager && playerOnlySlugs.has(c.slug)) return;
      const seen = getSeen("ch:" + c.slug);
      if (c.lastTime && new Date(c.lastTime).getTime() > seen && c.lastSenderEmail !== myEmail) {
        map[c.slug] = 1;
      }
    });
    return map;
  }, [channels, myEmail, tick]);

  const dmChannels = useMemo(() => {
    return conversations.map((c) => {
      const seen = getSeen("dm:" + c.partnerEmail);
      const unread = !c.isMine && new Date(c.lastTime).getTime() > seen ? 1 : 0;
      return { ...c, unread };
    });
  }, [conversations, tick]);

  const openChannel = (c: ChannelInfo) => {
    if (!user) {
      ensureLoggedIn("vào phòng chat");
      onOpenAuth?.("login", "PLAYER");
      return;
    }
    markSeen("ch:" + c.slug);
    setTick((x) => x + 1);
    triggerRouteLoading(`Đang mở ${c.name}…`);
    window.setTimeout(() => {
      setSelectedRoom({ kind: "public", slug: c.slug, name: c.name, desc: c.desc });
      setMobileRoomOpen(true);
    }, 220);
  };

  const openTournamentChat = () => {
    const t = channels.find((c) => c.slug === TOURNAMENT_CHANNEL);
    if (t) {
      openChannel(t);
      return;
    }
    openChannel({
      slug: TOURNAMENT_CHANNEL,
      name: "Chat Giải Đấu",
      desc: "Trao đổi trực tiếp với Ban Tổ Chức, đội bóng và cầu thủ trong giải đấu",
      lastMessage: "",
      lastSender: "",
      lastSenderEmail: "",
      lastTime: null,
      memberCount: 0,
      pinned: null,
    });
  };

  const openedInitialChannel = useRef<string | null>(null);
  useEffect(() => {
    if (!initialChannel) return;
    if (openedInitialChannel.current === initialChannel) return;
    if (!user) return;
    if (channels.length === 0) return;
    openedInitialChannel.current = initialChannel;
    const found = channels.find((c) => c.slug === initialChannel);
    if (found) {
      openChannel(found);
    } else {
      openChannel({
        slug: initialChannel,
        name: "Chat Giải Đấu",
        desc: "Trao đổi trực tiếp với Ban Tổ Chức, đội bóng và cầu thủ trong giải đấu",
        lastMessage: "",
        lastSender: "",
        lastSenderEmail: "",
        lastTime: null,
        memberCount: 0,
        pinned: null,
      });
    }
  }, [initialChannel, channels, user]);

  const openDm = (partnerEmail?: string, partnerName?: string) => {
    if (!user) {
      ensureLoggedIn("xem tin nhắn riêng");
      onOpenAuth?.("login", "PLAYER");
      return;
    }
    if (partnerEmail) {
      markSeen("dm:" + partnerEmail);
      setTick((x) => x + 1);
    }
    setMode("chat");
    setSelectedRoom({ kind: "dm", partnerEmail, partnerName });
    setMobileRoomOpen(true);
  };

  const back = () => {
    setView({ kind: "home" });
  };

  useEffect(() => {
    if (mode !== "discover") return;
    let alive = true;
    const timer = window.setTimeout(() => {
      setDiscoverLoading(true);
      const q = discoverQuery.trim();
      const clubReq = discoverPublicClubs(q).catch(() => [] as PublicClub[]);
      const userReq = user
        ? apiRequest<any[]>(
            `/api/v1/chat/users?discover=true${q ? `&query=${encodeURIComponent(q)}` : ""}`
          ).catch(() => [] as any[])
        : Promise.resolve([] as any[]);
      Promise.all([clubReq, userReq])
        .then(([cList, uList]) => {
          if (!alive) return;
          setDiscoverClubs(Array.isArray(cList) ? cList : []);
          const cleanUsers = (Array.isArray(uList) ? uList : [])
            .filter((u) => String(u?.role || "").toUpperCase() === "PLAYER");
          setDiscoverUsers(cleanUsers);
        })
        .finally(() => {
          if (alive) setDiscoverLoading(false);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [mode, discoverQuery, user]);

  const switchMode = (m: "chat" | "discover" | "clan" | "club") => {
    if (m === mode) return;
    if (user?.role === "OWNER" && m === "club") return;
    triggerRouteLoading("Đang chuyển mục…");
    window.setTimeout(() => {
      setMode(m);
    }, 220);
  };

  const CHANNEL_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
    general: Hash,
    "vang-lai": Flame,
    "bu-thieu-nguoi": UserPlus,
    "doi-30p": Clock,
    "tinh-trang-san": Building,
    "khieu-nai": AlertCircle,
    "ho-dap-luat": Scale,
    "do-dung-cu": ShoppingBag,
    "tuyen-cau-thu": Users,
  };

  const channelRows = useMemo(() => {
    const list: {
      id: string;
      name: string;
      preview: string;
      time: string | null;
      unread: number;
      icon: React.ComponentType<{ className?: string }>;
      isDm: boolean;
      talkedToMe: boolean;
      onClick: () => void;
    }[] = [];

    const isManager = user?.role === "OWNER" || user?.role === "ORGANIZER";
    const playerOnlySlugs = new Set(["vang-lai", "bu-thieu-nguoi", "doi-30p", "tuyen-cau-thu"]);

    channels.forEach((c) => {
      if (isManager && playerOnlySlugs.has(c.slug)) return;
      list.push({
        id: "ch:" + c.slug,
        name: c.name,
        preview: c.lastMessage
          ? c.lastSender
            ? `${c.lastSender}: ${c.lastMessage}`
            : c.lastMessage
          : c.desc,
        time: c.lastTime,
        unread: channelUnread[c.slug] ?? 0,
        icon: CHANNEL_ICON[c.slug] || Hash,
        isDm: false,
        talkedToMe: false,
        onClick: () => openChannel(c),
      });
    });

    dmChannels.forEach((c) => {
      list.push({
        id: "dm:" + c.partnerEmail,
        name: c.partnerName || c.partnerEmail,
        preview: (c.isMine ? "Bạn: " : "") + (c.lastMessage || "Bắt đầu trò chuyện"),
        time: c.lastTime,
        unread: c.unread,
        icon: MessageCircle,
        isDm: true,
        talkedToMe: !!c.isMine,
        onClick: () => openDm(c.partnerEmail, c.partnerName),
      });
    });

    return list;
  }, [channels, channelUnread, dmChannels]);

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return channelRows.filter((ch) => {
      if (q && !(ch.name + " " + ch.preview).toLowerCase().includes(q)) return false;
      if (filter === "unread" && ch.unread <= 0) return false;
      if (filter === "private" && !ch.isDm) return false;
      if (filter === "friends" && !ch.talkedToMe) return false;
      return true;
    });
  }, [channelRows, search, filter]);

  if (view.kind !== "home") {
    const title =
      view.kind === "public"
        ? view.name
        : view.kind === "dm"
        ? view.partnerName || "Tin nhắn riêng"
        : view.kind === "groups"
        ? "Nhóm chat"
        : "Đội bóng";
    const subtitle =
      view.kind === "public"
        ? view.desc
        : view.kind === "dm"
        ? view.partnerEmail || "Trò chuyện trực tiếp 1-1"
        : view.kind === "groups"
        ? "Phòng chat nhóm"
        : "Quản lý đội bóng của bạn";

    return (
      <div className="w-full space-y-4 pb-12">
        <div className="rounded-lg overflow-hidden bg-white border border-slate-300">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={back}
              className="px-3 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[13px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900 truncate">{title}</h2>
              <p className="text-[13px] text-slate-600 truncate">{subtitle}</p>
            </div>
          </div>

          <div key={view.kind === "public" ? `pub-${view.slug}` : view.kind === "dm" ? `dm-${view.partnerEmail}` : view.kind} className="bg-white t-tab-enter">
            {view.kind === "public" && (
              <CommunityChat
                user={user}
                initialMode="public"
                channel={view.slug}
                channelName={view.name}
                channelDesc={view.desc}
                hideModeTabs
              />
            )}
            {view.kind === "dm" && (
              <CommunityChat
                user={user}
                initialMode="dm"
                hideModeTabs
                initialPartner={
                  view.partnerEmail
                    ? { partnerEmail: view.partnerEmail, partnerName: view.partnerName || view.partnerEmail }
                    : undefined
                }
              />
            )}
            {view.kind === "groups" && <GroupChatPanel user={user} />}
            {view.kind === "clan" && (
              <TeamClubManagement user={user} onBackToHome={back} onNavigateTab={onNavigateTab} />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 pb-12">
      {/* 1. UNIFIED HEADER + TABS + SEARCH/FILTERS */}
      <section className="bg-white border border-slate-300 rounded-lg p-3.5 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900">
              {user?.role === "ORGANIZER" ? "Kênh Điều Phối BTC" : "Cộng Đồng & Nhắn Tin"}
            </h1>
            <p className="hidden sm:block text-[14px] text-slate-600 mt-1">
              {user?.role === "ORGANIZER"
                ? "Trao đổi trực tiếp với đội trưởng các giải đấu và chủ sân đối tác."
                : "Kênh trao đổi trực tiếp giữa cầu thủ, đội trưởng, chủ sân và ban tổ chức giải đấu."}
            </p>
          </div>

          {/* Sub-mode tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchMode("chat")}
              className={`px-4 py-2 rounded-md text-[14px] font-bold border flex items-center gap-1.5 cursor-pointer ${
                mode === "chat"
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              <span>Phòng Chat & Tin Nhắn</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode("discover")}
              className={`px-4 py-2 rounded-md text-[14px] font-bold border flex items-center gap-1.5 cursor-pointer ${
                mode === "discover"
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Tìm Thành Viên &amp; CLB</span>
            </button>
          </div>
        </div>

      </section>

      {mode === "chat" ? (
        !user ? (
          <div className="rounded-xl bg-white border border-slate-300 px-5 py-12 text-center space-y-3">
            <Lock className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-[15px] font-bold text-slate-900">Đăng nhập để tham gia trò chuyện</p>
            <p className="text-[14px] text-slate-600 max-w-sm mx-auto">
              Nhắn tin trực tiếp với chủ sân, ban tổ chức giải đấu và các đội bóng khác.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuth?.("login", "PLAYER")}
              className="px-5 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold cursor-pointer"
            >
              Đăng Nhập Ngay
            </button>
          </div>
        ) : (
          <div className="rounded-xl bg-white border border-slate-300 overflow-hidden flex flex-col md:flex-row h-[calc(100dvh-230px)] min-h-[400px] sm:min-h-[540px] md:h-[600px] lg:h-[650px]">
            {/* CỘT TRÁI: Danh sách kênh & hội thoại */}
            <aside
              className={`${
                mobileRoomOpen ? "hidden md:flex" : "flex"
              } w-full md:w-[270px] lg:w-[320px] shrink-0 flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70`}
            >
              <div className="p-3 border-b border-slate-200 bg-white space-y-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm phòng chat, người liên hệ"
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-[13px] text-slate-900 focus:outline-none focus:border-[#0369a1]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setFilter(f.key)}
                      className={`px-2.5 py-1 rounded-md text-[13px] font-bold border cursor-pointer transition-colors ${
                        filter === f.key
                          ? "bg-[#0369a1] text-white border-[#0369a1]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openDm()}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Tin Nhắn Mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRoom({ kind: "groups" });
                      setMobileRoomOpen(true);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-[13px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      selectedRoom.kind === "groups"
                        ? "bg-sky-50 text-[#0369a1] border-[#0369a1]"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Nhóm Chat</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {loading && channels.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-[13px] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Đang tải hội thoại...
                  </div>
                ) : (
                  <>
                    {accessibleTournaments.length > 0 && filter === "all" && (
                      <div className="bg-sky-50/40">
                        <div className="px-3.5 py-1.5 text-[13px] font-bold text-[#0369a1] flex items-center justify-between border-b border-sky-100">
                          <span className="inline-flex items-center gap-1.5">
                            <Trophy className="w-3.5 h-3.5" />
                            <span>Phòng chat giải đấu ({accessibleTournaments.length})</span>
                          </span>
                        </div>
                        {accessibleTournaments
                          .filter((t) => !search.trim() || (t.title || "").toLowerCase().includes(search.trim().toLowerCase()))
                          .slice(0, showAllTournaments ? 20 : 3)
                          .map((t) => {
                            const slug = `tournament_${t.id}`;
                            const isActive = selectedRoom.kind === "public" && selectedRoom.slug === slug;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() =>
                                  openChannel({
                                    slug,
                                    name: `Giải: ${t.title}`,
                                    desc: `Kênh thảo luận nội bộ giải đấu ${t.title}`,
                                    lastMessage: "",
                                    lastSender: "",
                                    lastSenderEmail: "",
                                    lastTime: null,
                                    memberCount: (t.teams ?? []).length,
                                    pinned: null,
                                  })
                                }
                                className={`w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                                  isActive
                                    ? "bg-sky-100/70 border-l-4 border-[#0369a1]"
                                    : "hover:bg-white"
                                }`}
                              >
                                <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                  <Trophy className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-bold text-slate-900 truncate">{t.title}</p>
                                  <p className="text-[13px] text-slate-500 truncate">{(t.teams ?? []).length} đội tham gia</p>
                                </div>
                              </button>
                            );
                          })}
                        {accessibleTournaments.length > 3 && !search.trim() && (
                          <button
                            type="button"
                            onClick={() => setShowAllTournaments((v) => !v)}
                            className="w-full py-1.5 text-[13px] font-bold text-[#0369a1] hover:bg-sky-50 cursor-pointer"
                          >
                            {showAllTournaments ? "Thu gọn" : `Xem thêm ${accessibleTournaments.length - 3} giải`}
                          </button>
                        )}
                      </div>
                    )}

                    {filteredChannels.length === 0 ? (
                      <div className="p-6 text-center text-[13px] text-slate-500">
                        {filter === "unread"
                          ? "Không có tin nhắn chưa đọc."
                          : filter === "private" || filter === "friends"
                          ? 'Chưa có tin nhắn riêng. Bấm "Tin Nhắn Mới".'
                          : "Không tìm thấy phòng phù hợp."}
                      </div>
                    ) : (
                      filteredChannels.map((ch) => {
                        const Icon = ch.icon;
                        const isActive =
                          (ch.isDm &&
                            selectedRoom.kind === "dm" &&
                            "dm:" + (selectedRoom.partnerEmail || "") === ch.id) ||
                          (!ch.isDm &&
                            selectedRoom.kind === "public" &&
                            "ch:" + selectedRoom.slug === ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={ch.onClick}
                            className={`w-full flex items-center gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer ${
                              isActive
                                ? "bg-sky-50 border-l-4 border-[#0369a1]"
                                : "bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className="relative shrink-0">
                              <div
                                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                  isActive
                                    ? "bg-[#0369a1] text-white"
                                    : ch.isDm
                                    ? "bg-sky-100 text-[#0369a1]"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              {ch.unread > 0 && (
                                <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p
                                  className={`text-[14px] truncate ${
                                    ch.unread > 0 || isActive
                                      ? "font-bold text-slate-900"
                                      : "font-semibold text-slate-800"
                                  }`}
                                >
                                  {ch.name}
                                </p>
                                {ch.time && (
                                  <span className="text-[12px] text-slate-400 font-mono shrink-0">
                                    {formatTime(ch.time)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[13px] text-slate-500 truncate mt-0.5">
                                {ch.preview}
                              </p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </>
                )}
              </div>
            </aside>

            {/* CỘT PHẢI: Khung trò chuyện trực tiếp */}
            <div
              className={`${
                mobileRoomOpen ? "flex" : "hidden md:flex"
              } flex-1 min-w-0 flex-col bg-white`}
            >
              <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setMobileRoomOpen(false)}
                  className="md:hidden px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[13px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Danh sách</span>
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-bold text-slate-900 truncate">
                    {selectedRoom.kind === "public"
                      ? selectedRoom.name
                      : selectedRoom.kind === "dm"
                      ? selectedRoom.partnerName || "Tin nhắn riêng"
                      : "Nhóm Chat"}
                  </h2>
                  <p className="text-[13px] text-slate-500 truncate">
                    {selectedRoom.kind === "public"
                      ? selectedRoom.desc
                      : selectedRoom.kind === "dm"
                      ? selectedRoom.partnerEmail || "Tìm hoặc chọn người để trò chuyện 1-1"
                      : "Nhắn tin nhóm đội bóng & ban tổ chức"}
                  </p>
                </div>
              </div>

              <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
                {selectedRoom.kind === "public" && (
                  <CommunityChat
                    key={`pub-${selectedRoom.slug}`}
                    user={user}
                    initialMode="public"
                    channel={selectedRoom.slug}
                    channelName={selectedRoom.name}
                    channelDesc={selectedRoom.desc}
                    hideModeTabs
                  />
                )}
                {selectedRoom.kind === "dm" && (
                  <CommunityChat
                    key={`dm-${selectedRoom.partnerEmail || "new"}`}
                    user={user}
                    initialMode="dm"
                    hideModeTabs
                    initialPartner={
                      selectedRoom.partnerEmail
                        ? {
                            partnerEmail: selectedRoom.partnerEmail,
                            partnerName: selectedRoom.partnerName || selectedRoom.partnerEmail,
                          }
                        : undefined
                    }
                  />
                )}
                {selectedRoom.kind === "groups" && <GroupChatPanel user={user} />}
              </div>
            </div>
          </div>
        )
      ) : mode === "discover" ? (
        <div className="bg-white rounded-lg border border-slate-300 p-4 sm:p-5 space-y-4">
          {discoverPageLoadingLabel ? (
            <div className="py-16 flex items-center justify-center animate-fade-in">
              <PageSpinner size="md" sub={discoverPageLoadingLabel} />
            </div>
          ) : (
            <>
          {!selectedPublicClub && !selectedPublicUser && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-lg">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder={
                  discoverType === "clubs"
                    ? "Nhập tên hoặc mã CLB để tìm kiếm"
                    : "Nhập tên cầu thủ, khu vực hoặc CLB"
                }
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-[14px] text-slate-900 focus:outline-none focus:border-[#0369a1]"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDiscoverType("clubs");
                  setSelectedPublicUser(null);
                }}
                className={`px-3.5 py-2 rounded-lg text-[13px] font-bold border cursor-pointer ${
                  discoverType === "clubs"
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Câu Lạc Bộ
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscoverType("users");
                  setSelectedPublicClub(null);
                }}
                className={`px-3.5 py-2 rounded-lg text-[13px] font-bold border cursor-pointer ${
                  discoverType === "users"
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Thành Viên
              </button>
            </div>
          </div>
          )}

          {!selectedPublicClub && !selectedPublicUser && user && discoverType === "clubs" && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-bold text-slate-700">Gia nhập bằng mã CLB</span>
              <input
                type="text"
                value={discoverJoinCode}
                onChange={(e) => setDiscoverJoinCode(e.target.value.toUpperCase())}
                placeholder="Mã CLB (VD: TZ4K9M)"
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-[13px] w-48"
              />
              <button
                type="button"
                disabled={discoverJoining || !discoverJoinCode.trim()}
                onClick={async () => {
                  setDiscoverJoining(true);
                  setDiscoverJoinMsg(null);
                  try {
                    const res = await joinClubByCode({ inviteCode: discoverJoinCode.trim().toUpperCase() });
                    setDiscoverJoinMsg({ ok: true, text: res.message || "Đã gửi yêu cầu gia nhập" });
                    setDiscoverJoinCode("");
                  } catch (err: any) {
                    setDiscoverJoinMsg({ ok: false, text: err?.message || "Mã không hợp lệ." });
                  } finally {
                    setDiscoverJoining(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold disabled:opacity-50 cursor-pointer"
              >
                {discoverJoining ? "Đang gửi..." : "Xin Gia Nhập"}
              </button>
              {discoverJoinMsg && (
                <span className={`text-[13px] font-bold ${discoverJoinMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
                  {discoverJoinMsg.text}
                </span>
              )}
            </div>
          )}

          {/* Chi tiết Trang cá nhân CLB công khai (trang riêng có nút Quay lại) */}
          {selectedPublicClub && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 overflow-hidden space-y-4 pb-4">
              <div className="relative h-36 sm:h-44 bg-slate-200">
                {selectedPublicClub.coverUrl ? (
                  <img
                    src={selectedPublicClub.coverUrl}
                    alt={selectedPublicClub.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#0369a1]" />
                )}
                <button
                  type="button"
                  onClick={() =>
                    navigateDiscoverWithDelay("Đang quay lại danh sách…", () => {
                      setSelectedPublicClub(null);
                      setDiscoverJoinMsg(null);
                    })
                  }
                  className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 text-[13px] font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Quay lại danh sách</span>
                </button>
              </div>
              <div className="px-4 sm:px-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 -mt-10 relative">
                  <div className="flex items-end gap-3">
                    <div className="w-16 h-16 rounded-2xl bg-white border-2 border-white shadow-md overflow-hidden flex items-center justify-center shrink-0">
                      {selectedPublicClub.logoUrl ? (
                        <img
                          src={selectedPublicClub.logoUrl}
                          alt={selectedPublicClub.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Building2 className="w-7 h-7 text-[#0369a1]" />
                      )}
                    </div>
                    <div className="bg-white/95 px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900">{selectedPublicClub.name}</h3>
                      <p className="text-[13px] text-slate-600">
                        {selectedPublicClub.area || "Đà Nẵng"} · {selectedPublicClub.memberCount} thành viên
                        {selectedPublicClub.ownerName ? ` · Đội trưởng: ${selectedPublicClub.ownerName}` : ""}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Thông tin tổng quan CLB */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-[13px] text-slate-500">Khu vực hoạt động</p>
                    <p className="text-[14px] font-bold text-slate-900 mt-0.5">{selectedPublicClub.area || "Đà Nẵng"}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-[13px] text-slate-500">Đội trưởng</p>
                    <p className="text-[14px] font-bold text-slate-900 mt-0.5">{selectedPublicClub.ownerName || "Đang cập nhật"}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-[13px] text-slate-500">Quy mô đội hình</p>
                    <p className="text-[14px] font-bold text-[#0369a1] mt-0.5">
                      {selectedPublicClub.memberCount}
                      {selectedPublicClub.maxMembers ? ` / ${selectedPublicClub.maxMembers}` : ""} thành viên
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-[13px] text-slate-500">Ngày thành lập</p>
                    <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                      {selectedPublicClub.createdAt
                        ? new Date(selectedPublicClub.createdAt).toLocaleDateString("vi-VN")
                        : "Mới thành lập"}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] font-bold text-slate-700 mb-1">Giới thiệu &amp; Phương châm CLB</p>
                  <p className="text-[14px] text-slate-700">
                    {selectedPublicClub.description ? `"${selectedPublicClub.description}"` : "CLB bóng đá phong trào tại Đà Nẵng, giao lưu vui khỏe và văn minh."}
                  </p>
                </div>

                {/* Danh sách thành viên công khai */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[14px] font-bold text-slate-900">
                      Danh sách thành viên ({Array.isArray(selectedPublicClub.memberList) ? selectedPublicClub.memberList.length : selectedPublicClub.memberCount})
                    </h4>
                  </div>
                  {Array.isArray(selectedPublicClub.memberList) && selectedPublicClub.memberList.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {selectedPublicClub.memberList.map((mb, idx) => (
                        <div
                          key={mb.id ?? idx}
                          className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-3"
                        >
                          <div className="w-10 h-10 rounded-full bg-sky-100 text-[#0369a1] font-bold text-[14px] flex items-center justify-center shrink-0">
                            {(mb.name || "C").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[14px] font-bold text-slate-900 truncate">
                                {mb.name || "Thành viên"}
                              </span>
                              {mb.isRepresentative && (
                                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-semibold">
                                  Đội trưởng
                                </span>
                              )}
                            </div>
                            <p className="text-[13px] text-slate-600 mt-0.5">
                              {mb.position || "Đa năng"}
                              {mb.jerseyNumber ? ` · Số áo ${mb.jerseyNumber}` : ""}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-[13px] text-slate-500">
                      CLB hiện chưa công khai chi tiết từng cầu thủ.
                    </div>
                  )}
                </div>

                {user && !selectedPublicClub.canManage && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={discoverJoining}
                      onClick={async () => {
                        setDiscoverJoining(true);
                        setDiscoverJoinMsg(null);
                        try {
                          const res = await joinClubByCode({ clubId: selectedPublicClub.id });
                          setDiscoverJoinMsg({ ok: true, text: res.message || "Đã gửi yêu cầu gia nhập CLB." });
                        } catch (err: any) {
                          setDiscoverJoinMsg({ ok: false, text: err?.message || "Không gửi được yêu cầu gia nhập." });
                        } finally {
                          setDiscoverJoining(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {discoverJoining ? "Đang gửi..." : "Xin Gia Nhập CLB"}
                    </button>
                    {discoverJoinMsg && (
                      <span className={`text-[13px] font-bold ${discoverJoinMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
                        {discoverJoinMsg.text}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <h4 className="text-[14px] font-bold text-slate-900">Ảnh &amp; Khoảnh khắc CLB</h4>
                  {Array.isArray(selectedPublicClub.galleryItems) && selectedPublicClub.galleryItems.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {selectedPublicClub.galleryItems.map((gi, idx) => (
                        <div key={idx} className="rounded-xl overflow-hidden bg-white border border-slate-200">
                          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-slate-800 truncate">{gi.uploadedBy}</span>
                            <span className="text-[13px] text-slate-500">{formatTime(gi.uploadedAt)}</span>
                          </div>
                          <img src={gi.url} alt={`Ảnh ${idx + 1}`} className="w-full h-36 object-cover" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-[13px] text-slate-500">
                      CLB chưa đăng tải ảnh hoạt động nào.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Chi tiết Trang cá nhân User công khai (inline) */}
          {selectedPublicUser && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-[#0369a1] text-white text-base font-bold flex items-center justify-center shrink-0">
                    {(selectedPublicUser.fullName || selectedPublicUser.name || "?").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {selectedPublicUser.fullName || selectedPublicUser.name}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[13px] font-bold text-[#0369a1]">
                        {selectedPublicUser.role === "OWNER"
                          ? "Chủ sân"
                          : selectedPublicUser.role === "ORGANIZER"
                          ? "Ban tổ chức"
                          : selectedPublicUser.role === "ADMIN"
                          ? "Quản trị viên"
                          : "Cầu thủ"}
                      </span>
                      {selectedPublicUser.role === "PLAYER" && typeof selectedPublicUser.eloRating === "number" && (
                        <span className={`px-2 py-0.5 rounded border text-[13px] font-bold ${getEloRankInfo(selectedPublicUser.eloRating).badgeClass}`}>
                          {getEloRankInfo(selectedPublicUser.eloRating).name} ({selectedPublicUser.eloRating})
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-slate-500">{selectedPublicUser.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {user && selectedPublicUser.email?.toLowerCase() !== myEmail && (
                    <button
                      type="button"
                      onClick={() => openDm(selectedPublicUser.email, selectedPublicUser.fullName || selectedPublicUser.name)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold cursor-pointer"
                    >
                      Nhắn tin
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigateDiscoverWithDelay("Đang quay lại danh sách…", () => {
                        setSelectedPublicUser(null);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Quay lại</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Vị trí sở trường</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.position || "Chưa khai báo"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Trình độ &amp; Bậc Rank</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.role === "PLAYER" && typeof selectedPublicUser.eloRating === "number"
                      ? `${getEloRankInfo(selectedPublicUser.eloRating).name} (${selectedPublicUser.eloRating} ELO)`
                      : selectedPublicUser.level || "Chưa khai báo"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Chân thuận &amp; Số áo</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.dominantFoot || "Chưa rõ"}
                    {selectedPublicUser.jerseyNumber ? ` · Áo #${selectedPublicUser.jerseyNumber}` : ""}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Chiều cao / Cân nặng</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.height ? `${selectedPublicUser.height} cm` : "—"} /{" "}
                    {selectedPublicUser.weight ? `${selectedPublicUser.weight} kg` : "—"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Khung giờ thường đá</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.preferredTime || "Chưa khai báo"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[13px] text-slate-500 font-semibold">Khu vực &amp; CLB hiện tại</p>
                  <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                    {selectedPublicUser.area || "Đà Nẵng"}
                    {selectedPublicUser.currentClub ? ` · ${selectedPublicUser.currentClub}` : ""}
                  </p>
                </div>
                {selectedPublicUser.favoriteSport && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 sm:col-span-2 lg:col-span-3">
                    <p className="text-[13px] text-slate-500 font-semibold">Môn thể thức yêu thích</p>
                    <p className="text-[14px] font-bold text-slate-900 mt-0.5">
                      {selectedPublicUser.favoriteSport}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {!selectedPublicClub && !selectedPublicUser && (
          discoverLoading ? (
            <div className="py-8 text-center text-slate-500 text-[14px] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Đang tìm kiếm...
            </div>
          ) : discoverType === "clubs" ? (
            discoverClubs.length === 0 ? (
              <p className="py-8 text-center text-[14px] text-slate-500">Không tìm thấy Câu Lạc Bộ nào phù hợp.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {discoverClubs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      navigateDiscoverWithDelay(`Đang mở hồ sơ ${c.name}…`, () => {
                        setSelectedPublicClub(c);
                        setSelectedPublicUser(null);
                        setDiscoverJoinMsg(null);
                      })
                    }
                    className="p-3.5 rounded-xl border border-slate-200 hover:border-[#0369a1] bg-white hover:bg-sky-50/40 text-left flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-200 overflow-hidden flex items-center justify-center shrink-0">
                      {c.logoUrl ? (
                        <img src={c.logoUrl} alt={c.name} className="w-full h-full object-cover" />
                      ) : (
                        <Building2 className="w-5 h-5 text-[#0369a1]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-bold text-slate-900 truncate">{c.name}</p>
                      <p className="text-[13px] text-slate-500 truncate">{c.area || "Đà Nẵng"}</p>
                      <p className="text-[13px] text-[#0369a1] font-semibold">{c.memberCount} thành viên · Xem trang CLB</p>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : !user ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-[14px] text-slate-600">Đăng nhập để tìm kiếm và xem trang cá nhân của thành viên khác.</p>
              <button
                type="button"
                onClick={() => onOpenAuth?.("login", "PLAYER")}
                className="px-4 py-2 rounded-lg bg-[#0369a1] text-white text-[13px] font-bold cursor-pointer"
              >
                Đăng Nhập Ngay
              </button>
            </div>
          ) : discoverUsers.length === 0 ? (
            <p className="py-8 text-center text-[14px] text-slate-500">Không tìm thấy thành viên nào phù hợp.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {discoverUsers.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() =>
                    navigateDiscoverWithDelay(
                      `Đang mở hồ sơ ${u.fullName || u.name || "thành viên"}…`,
                      () => {
                        setSelectedPublicUser(u);
                        setSelectedPublicClub(null);
                      }
                    )
                  }
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-[#0369a1] bg-white hover:bg-sky-50/40 text-left flex items-center gap-3 cursor-pointer transition-colors"
                >
                  <div className="w-11 h-11 rounded-full bg-[#0369a1] text-white text-[14px] font-bold flex items-center justify-center shrink-0">
                    {(u.fullName || u.name || "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-slate-900 truncate">{u.fullName || u.name}</p>
                    <p className="text-[13px] text-slate-500 truncate">
                      {u.role === "PLAYER"
                        ? u.position || "Cầu thủ"
                        : u.role === "OWNER"
                        ? "Chủ sân"
                        : u.role === "ORGANIZER"
                        ? "Ban tổ chức"
                        : "Quản trị viên"}
                      {u.area ? ` · ${u.area}` : ""}
                    </p>
                    <p className="text-[13px] text-[#0369a1] font-semibold">
                      {u.role === "PLAYER" && typeof u.eloRating === "number"
                        ? `${getEloRankInfo(u.eloRating).name} (${u.eloRating}) · `
                        : ""}
                      Xem hồ sơ
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )
          )}
            </>
          )}
        </div>
      ) : mode === "clan" ? (
        user ? (
          <div className="rounded-lg overflow-hidden bg-white border border-slate-300">
            <TeamClubManagement user={user} onBackToHome={() => switchMode("chat")} onNavigateTab={onNavigateTab} />
          </div>
        ) : (
          <div className="rounded-lg bg-white border border-slate-300 px-5 py-10 text-center space-y-3">
            <Users className="w-8 h-8 text-[#0369a1] mx-auto" />
            <h3 className="text-base font-bold text-slate-900">Quản Lý Đội Bóng</h3>
            <p className="text-[14px] text-slate-600 max-w-sm mx-auto">
              Đăng nhập để tạo đội bóng, quản lý thành viên và theo dõi lịch sử thi đấu.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuth?.("login", "PLAYER")}
              className="px-5 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold"
            >
              Đăng Nhập Ngay
            </button>
          </div>
        )
      ) : user ? (
        <div className="rounded-lg overflow-hidden bg-white border border-slate-300 p-4 sm:p-5">
          <ClubManagement user={user} onBack={() => switchMode("chat")} />
        </div>
      ) : (
        <div className="rounded-lg bg-white border border-slate-300 px-5 py-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-[#0369a1] mx-auto" />
          <h3 className="text-base font-bold text-slate-900">CLB Của Tôi</h3>
          <p className="text-[14px] text-slate-600 max-w-sm mx-auto">
            Đăng nhập để tạo CLB, thêm thành viên và quản lý đội bóng.
          </p>
          <button
            type="button"
            onClick={() => onOpenAuth?.("login", "PLAYER")}
            className="px-5 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold"
          >
            Đăng Nhập Ngay
          </button>
        </div>
      )}
    </div>
  );
}
