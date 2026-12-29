"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { matchmakingAi } from "@/lib/aiService";
import { buildVietQrUrl } from "@/lib/tournamentService";
import { getAllPitchesApi } from "@/lib/pitchService";
import { ConfirmModal } from "./admin/AdminUI";
import {
  MapPin,
  Clock,
  Zap,
  Star,
  ShieldCheck,
  PlusCircle,
  CheckCircle2,
  RefreshCw,
  X,
  ArrowUpDown,
  Phone,
  Users,
  AlertTriangle,
  AlertCircle,
  UserCheck,
  MessageCircle,
  LifeBuoy,
  Lock,
  SlidersHorizontal,
  ChevronDown,
  Heart,
  Share2,
  Copy,
  Flame,
  Sparkles,
} from "lucide-react";
import { API_BASE_URL, apiRequest, ensureLoggedIn, fetchWithTimeout } from "@/lib/api";
import { toastOk, toastErr } from "@/lib/toast";
import { submitTeamReview } from "@/lib/adminService";
import { getFavoritePitchIds, subscribeFavorites } from "@/lib/favoritePitchService";
import { getEloRankInfo } from "@/lib/eloUtils";
import CommunityChat from "@/components/CommunityChat";
import FormDots from "./FormDots";
import { useSiteConfig } from "@/components/SiteConfigContext";
import CustomSelect from "@/components/CustomSelect";

interface MatchmakingMarketplaceProps {
  user?: any;
  onSelectMatch?: (match: any) => void;
  onCreateMatch?: () => void;
  onOpenAuth?: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
}

function KeoPaymentInfo({ post, pitch }: { post: any; pitch: any }) {
  const fee = Number(post?.estimatedFee ?? 50000);
  const rule =
    post?.paymentModel === "SPLIT_EQUAL"
      ? "Chia đôi tiền sân 50/50"
      : post?.paymentModel === "LOSER_PAYS"
      ? "Đội thua chịu 100% tiền sân"
      : "Chủ kèo bao trọn tiền sân";

  const qr = pitch
    ? buildVietQrUrl({
        bankCode: pitch.bankCode,
        bankAccount: pitch.bankAccount,
        accountName: pitch.accountName,
        entryFee: fee,
        addInfo: `Keo ${(post?.pitchName ?? "").slice(0, 18)}`.slice(0, 25),
      })
    : null;

  return (
    <div className="rounded-md bg-slate-50 border border-slate-200 p-3 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
      <div className="space-y-1 min-w-0 flex-1">
        <div className="font-bold text-slate-900 text-[13px]">
          Thanh toán tiền sân • <span className="text-[#0369a1]">{rule}</span>
        </div>
        <p className="text-slate-900 font-bold font-mono text-[14px]">
          {fee.toLocaleString("vi-VN")}đ <span className="font-normal text-slate-500 text-[13px]">/ người</span>
        </p>
        {!qr && (
          <p className="text-[13px] text-slate-600">
            Liên hệ trực tiếp chủ sân{pitch?.phone ? ` (${pitch.phone})` : ""} để thanh toán tại sân.
          </p>
        )}
      </div>
      {qr && (
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src={qr}
            alt="QR chuyển khoản tiền sân"
            className="w-20 h-20 object-contain rounded border border-slate-200 bg-white p-1"
          />
          <div className="text-[13px] text-slate-600 max-w-[140px]">
            <div className="font-bold text-slate-800">Quét VietQR</div>
            <div className="truncate">{pitch?.accountName || "Tài khoản sân"}</div>
            {pitch?.bankAccount && <div className="font-mono">{pitch.bankAccount}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function MatchmakingMarketplace({
  user,
  onSelectMatch,
  onCreateMatch,
  onOpenAuth,
}: MatchmakingMarketplaceProps) {
  const { config } = useSiteConfig();
  const canCreateMatch = config.roles.PLAYER.canCreateMatch;
  const canAcceptMatch = config.roles.PLAYER.canAcceptMatch;
  const showMatchmakingElo = config.microUi.showMatchmakingElo;
  const [activeTab, setActiveTab] = useState<"open" | "matched" | "my_posts">("open");
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [onlyFavoritePitches, setOnlyFavoritePitches] = useState(false);

  useEffect(() => {
    setFavoriteIds(getFavoritePitchIds(user?.id));
    const unsub = subscribeFavorites((ids) => {
      setFavoriteIds(ids);
    }, user?.id);
    return unsub;
  }, [user?.id]);
  const [postTypeFilter, setPostTypeFilter] = useState<"ALL" | "MATCH" | "SOS_GUEST">("ALL");
  const [selectedSport, setSelectedSport] = useState("ALL");
  const [selectedPosition, setSelectedPosition] = useState("ALL");
  const [selectedLevel, setSelectedLevel] = useState("Tất cả");
  const [selectedTimeSlot, setSelectedTimeSlot] = useState("ALL");
  const [paymentModel, setPaymentModel] = useState("ALL");
  const [pitches, setPitches] = useState<any[]>([]);
  const [showDetailedFilters, setShowDetailedFilters] = useState(false);
  const [showAgreementDetails, setShowAgreementDetails] = useState(false);

  const hasDetailedFiltersActive =
    selectedSport !== "ALL" ||
    selectedTimeSlot !== "ALL" ||
    paymentModel !== "ALL" ||
    (postTypeFilter === "SOS_GUEST" && selectedPosition !== "ALL");

  // Fair-play rating inline state
  const [reviewPost, setReviewPost] = useState<any>(null);
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewOnTime, setReviewOnTime] = useState(true);
  const [reviewFairPlay, setReviewFairPlay] = useState(true);
  const [reviewSportsmanship, setReviewSportsmanship] = useState(true);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Data from backend
  const [posts, setPosts] = useState<any[]>([]);
  const [matchedPosts, setMatchedPosts] = useState<any[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [loadPostsError, setLoadPostsError] = useState<string | null>(null);

  // Inline create form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createPostType, setCreatePostType] = useState<"MATCH" | "SOS_GUEST">("MATCH");
  const [createNeededPosition, setCreateNeededPosition] = useState<string>("BAT_KY");
  const [createNeededCount, setCreateNeededCount] = useState<number>(1);
  const [createTeamName, setCreateTeamName] = useState("");
  const [createPitchName, setCreatePitchName] = useState("");
  const [createAddress, setCreateAddress] = useState("");

  // Chuẩn hóa ngày & khung ca thi đấu
  const getTodayDateStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const STANDARD_MATCH_SLOTS = [
    { label: "16:00 - 17:30 (Ca chiều)", value: "16:00 - 17:30" },
    { label: "17:30 - 19:00 (Tan tầm)", value: "17:30 - 19:00" },
    { label: "19:00 - 20:30 (Ca vàng)", value: "19:00 - 20:30" },
    { label: "20:30 - 22:00 (Ca muộn)", value: "20:30 - 22:00" },
    { label: "Tùy chỉnh giờ khác", value: "CUSTOM" },
  ];

  const [matchDateOption, setMatchDateOption] = useState<"TODAY" | "TOMORROW" | "CUSTOM">("TODAY");
  const [customMatchDate, setCustomMatchDate] = useState<string>(getTodayDateStr());
  const [matchSlotOption, setMatchSlotOption] = useState<string>("19:00 - 20:30");
  const [customMatchSlot, setCustomMatchSlot] = useState<string>("");

  const effectiveMatchTime = useMemo(() => {
    const slot = matchSlotOption === "CUSTOM" ? customMatchSlot.trim() || "19:00 - 20:30" : matchSlotOption;
    if (matchDateOption === "TODAY") {
      const now = new Date();
      const d = String(now.getDate()).padStart(2, "0");
      const m = String(now.getMonth() + 1).padStart(2, "0");
      return `${slot} • Tối nay (${d}/${m})`;
    } else if (matchDateOption === "TOMORROW") {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const d = String(tomorrow.getDate()).padStart(2, "0");
      const m = String(tomorrow.getMonth() + 1).padStart(2, "0");
      return `${slot} • Ngày mai (${d}/${m})`;
    } else {
      if (!customMatchDate) return slot;
      const parts = customMatchDate.split("-");
      if (parts.length === 3) {
        return `${slot} (${parts[2]}/${parts[1]}/${parts[0]})`;
      }
      return `${slot} (${customMatchDate})`;
    }
  }, [matchDateOption, customMatchDate, matchSlotOption, customMatchSlot]);

  const [createMatchTime, setCreateMatchTime] = useState<string>("19:00 - 20:30 • Tối nay");

  useEffect(() => {
    setCreateMatchTime(effectiveMatchTime);
  }, [effectiveMatchTime]);
  const [createPitchType, setCreatePitchType] = useState("SAN_7");
  const [createPaymentModel, setCreatePaymentModel] = useState("SPLIT_EQUAL");
  const [createFee, setCreateFee] = useState(50000);
  const [createNote, setCreateNote] = useState("");
  const [createCaptainPhone, setCreateCaptainPhone] = useState(user?.phone || "");
  const [creating, setCreating] = useState(false);

  // Mời đích danh đối thủ & Đối thủ gần đây
  const [isDirectInvite, setIsDirectInvite] = useState(false);
  const [directOpponentContact, setDirectOpponentContact] = useState("");
  const DEFAULT_RECENT_OPPONENTS = [
    { name: "FC Rồng Vàng", contact: "0905123456" },
    { name: "FC Trẻ Đà Nẵng", contact: "0905987654" },
    { name: "FC Sơn Trà United", contact: "sontra.fc@gmail.com" },
    { name: "FC Cẩm Lệ", contact: "0914112233" },
  ];
  const [recentOpponents, setRecentOpponents] = useState<{ name: string; contact: string }[]>(DEFAULT_RECENT_OPPONENTS);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("turfzone_recent_opponents");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecentOpponents(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const saveRecentOpponent = (name: string, contact: string) => {
    if (!name || !contact) return;
    setRecentOpponents((prev) => {
      const filtered = prev.filter(
        (o) => o.contact.toLowerCase() !== contact.toLowerCase() && o.name.toLowerCase() !== name.toLowerCase()
      );
      const next = [{ name, contact }, ...filtered].slice(0, 8);
      try {
        localStorage.setItem("turfzone_recent_opponents", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Cửa sổ phân tích phong độ AI (5, 10, 15, hoặc -1 = tất cả)
  const [aiMatchWindow, setAiMatchWindow] = useState<number>(5);

  // Trạng thái nhập tỷ số trận đấu & Chat nóng 2 đội
  const [scoringPost, setScoringPost] = useState<any | null>(null);
  const [scoreA, setScoreA] = useState<number>(0);
  const [scoreB, setScoreB] = useState<number>(0);
  const [submittingScore, setSubmittingScore] = useState<boolean>(false);
  const [chatPostId, setChatPostId] = useState<number | null>(null);
  const [matchedFilter, setMatchedFilter] = useState<"ALL" | "MATCHED" | "COMPLETED">("ALL");
  const [confirmCancelPostId, setConfirmCancelPostId] = useState<number | null>(null);
  const [cancellingPostId, setCancellingPostId] = useState<number | null>(null);

  // Hồ sơ người đại diện (hiển thị popup portal)
  const [captainProfilePostId, setCaptainProfilePostId] = useState<number | null>(null);
  const [captainProfilePost, setCaptainProfilePost] = useState<any | null>(null);
  const [captainProfileLoading, setCaptainProfileLoading] = useState(false);
  const [captainProfileData, setCaptainProfileData] = useState<any | null>(null);

  const closeCaptainProfile = () => {
    setCaptainProfilePostId(null);
    setCaptainProfilePost(null);
    setCaptainProfileData(null);
  };

  const handleToggleCaptainProfile = async (post: any) => {
    if (captainProfilePostId === post.id) {
      closeCaptainProfile();
      return;
    }
    setCaptainProfilePostId(post.id);
    setCaptainProfilePost(post);
    setCaptainProfileLoading(true);
    setCaptainProfileData(null);
    try {
      const q = new URLSearchParams();
      if (post.captainPhone) q.set("phone", post.captainPhone);
      if (post.teamName) q.set("teamName", post.teamName);
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/community/captain-profile?${q.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCaptainProfileData(data);
      }
    } catch {
      // fallback hiển thị thông tin sẵn có trên bài đăng
    } finally {
      setCaptainProfileLoading(false);
    }
  };

  // Deep-link & Highlight kèo khi click từ thông báo
  const [highlightedMatchId, setHighlightedMatchId] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const mId = urlParams.get("matchId");
    if (mId) {
      setHighlightedMatchId(Number(mId));
    }

    const handleHighlightEvent = (e: any) => {
      const targetId = e?.detail?.matchId;
      if (targetId) {
        setHighlightedMatchId(Number(targetId));
      }
    };

    window.addEventListener("turfzone_highlight_match", handleHighlightEvent);
    return () => {
      window.removeEventListener("turfzone_highlight_match", handleHighlightEvent);
    };
  }, []);

  useEffect(() => {
    if (highlightedMatchId && typeof window !== "undefined") {
      const timer = setTimeout(() => {
        const el = document.getElementById(`matchmaking-card-${highlightedMatchId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [highlightedMatchId, posts]);

  const PHONE_REGEX = /^0[1-9][0-9]{8}$/;

  useEffect(() => {
    if (user?.phone) {
      setCreateCaptainPhone((prev) => prev || user.phone || "");
      setAcceptOpponentPhone((prev) => prev || user.phone || "");
    }
  }, [user]);

  // Real-time validation cho Form Đăng Kèo
  const createErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (showCreateForm) {
      if (createTeamName.trim().length > 0 && createTeamName.trim().length < 3) {
        errs.teamName = "Tên đội bóng phải có ít nhất 3 ký tự.";
      }
      if (createCaptainPhone.trim().length > 0 && !PHONE_REGEX.test(createCaptainPhone.trim())) {
        errs.captainPhone = "Số điện thoại phải gồm 10 số, bắt đầu bằng 0 (VD: 0905...).";
      }
      if (createFee < 0) {
        errs.fee = "Mức phí dự kiến không được âm.";
      }
    }
    return errs;
  }, [showCreateForm, createTeamName, createCaptainPhone, createFee]);

  const isCreateValid =
    createTeamName.trim().length >= 3 &&
    PHONE_REGEX.test(createCaptainPhone.trim()) &&
    createMatchTime.trim().length > 0 &&
    createPitchName.trim().length > 0 &&
    createFee >= 0;

  // Thỏa thuận kèo giao hữu state
  const [createMatchStyle, setCreateMatchStyle] = useState<"DUONG_SINH" | "NHIET_HUYET">("DUONG_SINH");
  const [createAgeGroup, setCreateAgeGroup] = useState<"U20_U25" | "U25_U35" | "U35_PLUS">("U25_U35");
  const [createHomeKitColor, setCreateHomeKitColor] = useState<string>("Đỏ");
  const [createRefereeOption, setCreateRefereeOption] = useState<"TU_BAT" | "THUE_TRONG_TAI">("TU_BAT");
  const [createWaterOption, setCreateWaterOption] = useState<"CAM_THUNG" | "TU_MANG">("CAM_THUNG");
  const [acceptAwayKitColor, setAcceptAwayKitColor] = useState<string>("Xanh dương");

  const KIT_COLORS = ["Đỏ", "Xanh dương", "Trắng", "Đen", "Vàng", "Xanh lá", "Cam", "Tím"];

  const KIT_COLOR_HEX: Record<string, string> = {
    "Đỏ": "#dc2626",
    "Xanh dương": "#0284c7",
    "Trắng": "#ffffff",
    "Đen": "#0f172a",
    "Vàng": "#eab308",
    "Xanh lá": "#16a34a",
    "Cam": "#ea580c",
    "Tím": "#7c3aed",
  };

  const getKitHex = (color?: string) => {
    const key = Object.keys(KIT_COLOR_HEX).find(
      (k) => k.toLowerCase() === (color || "").trim().toLowerCase()
    );
    return key ? KIT_COLOR_HEX[key] : "#dc2626";
  };

  const isKitClashing = (c1?: string, c2?: string) => {
    if (!c1 || !c2) return false;
    const n1 = c1.trim().toLowerCase();
    const n2 = c2.trim().toLowerCase();
    if (n1 === n2) return true;
    const darks = ["đen", "xanh đen", "xanh navy", "tím than", "xanh đậm"];
    if (darks.includes(n1) && darks.includes(n2)) return true;
    const lights = ["trắng", "vàng nhạt", "xám sáng", "kem"];
    if (lights.includes(n1) && lights.includes(n2)) return true;
    return false;
  };

  // Accept match popup state
  const [acceptingPost, setAcceptingPost] = useState<any | null>(null);
  const [acceptOpponentTeam, setAcceptOpponentTeam] = useState("");
  const [acceptOpponentPhone, setAcceptOpponentPhone] = useState(user?.phone || "");
  const [acceptNote, setAcceptNote] = useState("");
  const [acceptFairPlay, setAcceptFairPlay] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [lastAcceptedPost, setLastAcceptedPost] = useState<any | null>(null);
  const [myBookingsForCheck, setMyBookingsForCheck] = useState<any[]>([]);
  const [loadingConflictCheck, setLoadingConflictCheck] = useState(false);
  const [acceptConflictAck, setAcceptConflictAck] = useState(false);

  // Close accept, create, or captain profile popups on Escape key
  useEffect(() => {
    if (!acceptingPost && !showCreateForm && !captainProfilePost) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (captainProfilePost) closeCaptainProfile();
      else if (acceptingPost && !accepting) setAcceptingPost(null);
      else if (showCreateForm && !creating) setShowCreateForm(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [acceptingPost, accepting, showCreateForm, creating, captainProfilePost]);

  // Fetch current user's active pitch bookings when opening Accept popup to detect schedule overlaps
  useEffect(() => {
    setAcceptConflictAck(false);
    if (!acceptingPost || !user) {
      setMyBookingsForCheck([]);
      return;
    }
    let alive = true;
    setLoadingConflictCheck(true);
    apiRequest<any[]>("/api/v1/pitches/bookings/my-bookings")
      .then((data) => {
        if (alive) setMyBookingsForCheck(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (alive) setMyBookingsForCheck([]);
      })
      .finally(() => {
        if (alive) setLoadingConflictCheck(false);
      });
    return () => {
      alive = false;
    };
  }, [acceptingPost, user]);

  // Parse a date + time window from Vietnamese matchTime / bookingDate strings
  const parseTimeWindow = (rawTime?: string, rawDate?: string) => {
    const combined = `${rawDate || ""} ${rawTime || ""}`.trim();
    const low = combined.toLowerCase();
    const today = new Date();
    const fmtIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    let dateKey: string | null = null;
    const isoMatch = combined.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const dmMatch = combined.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
    if (isoMatch) {
      dateKey = isoMatch[1];
    } else if (dmMatch) {
      const dd = dmMatch[1].padStart(2, "0");
      const mm = dmMatch[2].padStart(2, "0");
      const yyyy = dmMatch[3] || String(today.getFullYear());
      dateKey = `${yyyy}-${mm}-${dd}`;
    } else if (low.includes("ngày mai") || low.includes("mai")) {
      const tm = new Date(today);
      tm.setDate(today.getDate() + 1);
      dateKey = fmtIso(tm);
    } else if (low.includes("hôm nay") || low.includes("tối nay") || low.includes("chiều nay") || low.includes("sáng nay")) {
      dateKey = fmtIso(today);
    }

    const times = Array.from(String(rawTime || "").matchAll(/(\d{1,2}):(\d{2})/g));
    if (!times.length) return null;
    const startMin = Number(times[0][1]) * 60 + Number(times[0][2]);
    const endMin =
      times.length >= 2
        ? Number(times[1][1]) * 60 + Number(times[1][2])
        : startMin + 120;
    return { dateKey, startMin, endMin };
  };

  const acceptScheduleConflicts = useMemo(() => {
    if (!acceptingPost) return [] as { kind: string; title: string; when: string }[];
    const target = parseTimeWindow(acceptingPost.matchTime, acceptingPost.matchDate);
    if (!target || !target.dateKey) return [];

    const conflicts: { kind: string; title: string; when: string }[] = [];
    const myPhone = String(user?.phone || "").replace(/\s/g, "");
    const myEmail = String(user?.email || "").toLowerCase();
    const myName = String(user?.fullName || user?.name || "").trim().toLowerCase();

    // 1. Check user's active pitch bookings
    for (const b of myBookingsForCheck) {
      if (!b || String(b.status || "").toUpperCase() === "CANCELLED") continue;
      const w = parseTimeWindow(b.timeSlot, b.bookingDate);
      if (!w || w.dateKey !== target.dateKey) continue;
      if (target.startMin < w.endMin && w.startMin < target.endMin) {
        conflicts.push({
          kind: "Ca đặt sân",
          title: `${b.pitchName || "Sân bóng"} · ${b.courtName || ""}`.trim(),
          when: `${b.bookingDate || target.dateKey} (${b.timeSlot || ""})`,
        });
      }
    }

    // 2. Check other matchmaking / SOS posts the user already owns or accepted
    for (const p of posts) {
      if (!p || p.id === acceptingPost.id) continue;
      const pStatus = String(p.status || "").toUpperCase();
      if (pStatus === "CANCELLED") continue;
      const pPhone = String(p.captainPhone || "").replace(/\s/g, "");
      const pEmail = String(p.captainEmail || "").toLowerCase();
      const oppPhone = String(p.opponentPhone || "").replace(/\s/g, "");
      const oppName = String(p.acceptedBy || p.opponentName || "").trim().toLowerCase();

      const isMine =
        (myPhone && (pPhone === myPhone || oppPhone === myPhone)) ||
        (myEmail && pEmail === myEmail) ||
        (myName && oppName && oppName === myName);
      if (!isMine) continue;

      const w = parseTimeWindow(p.matchTime, p.matchDate);
      if (!w || w.dateKey !== target.dateKey) continue;
      if (target.startMin < w.endMin && w.startMin < target.endMin) {
        conflicts.push({
          kind: p.postType === "SOS_GUEST" ? "Kèo gấp đã nhận/đăng" : "Kèo giao hữu",
          title: `${p.teamName || "Đội bóng"} · ${p.pitchName || ""}`.trim(),
          when: String(p.matchTime || target.dateKey),
        });
      }
    }

    return conflicts;
  }, [acceptingPost, myBookingsForCheck, posts, user]);

  // Real-time validation cho Form Bắt Kèo
  const acceptErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (acceptingPost) {
      if (acceptOpponentTeam.trim().length > 0 && acceptOpponentTeam.trim().length < 3) {
        errs.opponentTeam = "Tên đội nhận kèo phải có ít nhất 3 ký tự.";
      }
      if (acceptOpponentPhone.trim().length > 0 && !PHONE_REGEX.test(acceptOpponentPhone.trim())) {
        errs.opponentPhone = "Số điện thoại phải gồm 10 số (VD: 0905...).";
      }
      if (acceptingPost.postType !== "SOS_GUEST" && isKitClashing(acceptingPost.homeKitColor, acceptAwayKitColor)) {
        errs.kitColor = "Trùng tông màu áo với đội nhà. Vui lòng chọn màu áo khác để phân biệt.";
      }
    }
    return errs;
  }, [acceptingPost, acceptOpponentTeam, acceptOpponentPhone, acceptAwayKitColor]);

  const isAcceptValid =
    acceptOpponentTeam.trim().length >= 3 &&
    PHONE_REGEX.test(acceptOpponentPhone.trim()) &&
    acceptFairPlay &&
    (acceptScheduleConflicts.length === 0 || acceptConflictAck) &&
    (acceptingPost?.postType === "SOS_GUEST" || !isKitClashing(acceptingPost?.homeKitColor, acceptAwayKitColor));

  const userName = user?.fullName || user?.name || "Khách";

  const myTeamPost: any | null =
    (user?.phone
      ? posts.find(
          (p: any) =>
            p.captainPhone &&
            user?.phone &&
            String(p.captainPhone).replace(/\s/g, "") === String(user.phone).replace(/\s/g, "")
        )
      : null) ?? null;
  const myWinRate = myTeamPost?.winRate ?? 50;
  const myForm: string = myTeamPost?.form ?? "";
  const myTeamName: string = myTeamPost?.teamName ?? userName;
  const myElo: number = typeof user?.eloRating === "number" && user.eloRating > 0 ? user.eloRating : 1200;

  const [aiOrder, setAiOrder] = useState<string[] | null>(null);
  const [aiSorting, setAiSorting] = useState(false);
  const [aiMatchDetails, setAiMatchDetails] = useState<
    Record<
      string,
      {
        winRateDiff: number;
        formScore: number;
        eloDiff?: number;
        matchWindow?: number;
      }
    >
  >({});

  const formScoreOf = (a: string, b: string, window: number = 5) => {
    const x = window > 0 ? (a || "").toUpperCase().slice(0, window) : (a || "").toUpperCase();
    const y = window > 0 ? (b || "").toUpperCase().slice(0, window) : (b || "").toUpperCase();
    let s = 0;
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if ("WDL".includes(x[i]) && x[i] === y[i]) s += 1;
    }
    return s;
  };

  const sortBySkill = async () => {
    if (posts.length === 0 || aiSorting) return;
    try {
      setAiSorting(true);
      const res = await matchmakingAi(
        {
          id: "me",
          name: myTeamName,
          win_rate: myWinRate,
          elo_rating: myElo,
          played: myTeamPost?.played ?? 0,
          record: myTeamPost?.record ?? "",
          recent_form: myForm,
        },
        posts.map((p: any) => ({
          id: String(p.id),
          name: p.teamName || "Kèo",
          win_rate: p.winRate ?? 50,
          elo_rating: p.eloRating ?? 1200,
          played: p.played ?? 0,
          record: p.record ?? "",
          recent_form: p.form ?? "",
          contact_phone: p.captainPhone ?? null,
        })),
        25,
        aiMatchWindow
      );
      if (res && Array.isArray(res.matched_opponents) && res.matched_opponents.length > 0) {
        setAiOrder(res.matched_opponents.map((o: any) => String(o.id)));
        const details: Record<string, { winRateDiff: number; formScore: number; eloDiff?: number; matchWindow?: number }> = {};
        res.matched_opponents.forEach((o: any) => {
          details[String(o.id)] = {
            winRateDiff: Number(o.win_rate_diff ?? Math.abs((o.win_rate ?? 50) - myWinRate)),
            formScore: Number(o.form_score ?? formScoreOf(o.recent_form ?? "", myForm, aiMatchWindow)),
            eloDiff: Number(o.elo_diff ?? Math.abs((o.elo_rating ?? 1200) - myElo)),
            matchWindow: aiMatchWindow,
          };
        });
        setAiMatchDetails(details);
        const windowText = aiMatchWindow > 0 ? `${aiMatchWindow} trận gần nhất` : "toàn bộ lịch sử";
        toastOk(`AI đã so khớp và xếp hạng ${res.matched_opponents.length} đội cân sức nhất (xét ${windowText})!`);
      } else {
        const sorted = [...posts].sort(
          (a: any, b: any) =>
            Math.abs((a.eloRating ?? 1200) - myElo) - Math.abs((b.eloRating ?? 1200) - myElo) ||
            Math.abs((a.winRate ?? 50) - myWinRate) - Math.abs((b.winRate ?? 50) - myWinRate) ||
            formScoreOf(b.form, myForm, aiMatchWindow) - formScoreOf(a.form, myForm, aiMatchWindow)
        );
        setAiOrder(sorted.map((p: any) => String(p.id)));
        const details: Record<string, { winRateDiff: number; formScore: number; eloDiff?: number; matchWindow?: number }> = {};
        sorted.forEach((p: any) => {
          details[String(p.id)] = {
            winRateDiff: Math.abs((p.winRate ?? 50) - myWinRate),
            formScore: formScoreOf(p.form, myForm, aiMatchWindow),
            eloDiff: Math.abs((p.eloRating ?? 1200) - myElo),
            matchWindow: aiMatchWindow,
          };
        });
        setAiMatchDetails(details);
        toastOk(`Đã xếp đối thủ theo điểm ELO và phong độ ${aiMatchWindow > 0 ? aiMatchWindow + ' trận' : 'toàn bộ'}.`);
      }
    } finally {
      setAiSorting(false);
    }
  };

  const postPassesFilter = (p: any) => {
    if (postTypeFilter === "MATCH" && p.postType === "SOS_GUEST") return false;
    if (postTypeFilter === "SOS_GUEST" && p.postType !== "SOS_GUEST") return false;
    if (selectedPosition !== "ALL" && p.postType === "SOS_GUEST") {
      if (p.neededPosition && p.neededPosition !== "BAT_KY" && p.neededPosition !== selectedPosition) {
        return false;
      }
    }
    if (selectedSport !== "ALL" && p.pitchType !== selectedSport) return false;
    if (paymentModel !== "ALL" && p.paymentModel !== paymentModel) return false;
    if (selectedTimeSlot === "TONIGHT") {
      const mt = String(p.matchTime ?? "");
      const hour = Number.parseInt(mt.split(":")[0] ?? "0", 10) || 0;
      if (!/mai/i.test(mt) && hour < 17) return false;
    } else if (selectedTimeSlot === "TOMORROW") {
      if (!/mai/i.test(String(p.matchTime ?? ""))) return false;
    }
    const form: string = p.form ?? "";
    const winRate: number = p.winRate ?? 50;
    if (selectedLevel === "Có lịch sử") return form !== "";
    if (selectedLevel === "Phong độ cao") return winRate >= 60;
    if (selectedLevel === "Tân binh") return form === "";

    if (onlyFavoritePitches) {
      const matchFav = favoriteIds.some((fId) => {
        if (p.pitchId && Number(p.pitchId) === fId) return true;
        const favPitch = pitches.find((pitch) => Number(pitch.id) === fId);
        if (
          favPitch?.name &&
          p.pitchName &&
          (p.pitchName.toLowerCase().includes(favPitch.name.toLowerCase()) ||
            favPitch.name.toLowerCase().includes(p.pitchName.toLowerCase()))
        ) {
          return true;
        }
        return false;
      });
      if (!matchFav) return false;
    }

    return true;
  };

  const isUrgent = (post: any) => {
    const t = `${post.matchTime || ""} ${post.note || ""}`.toLowerCase();
    return (
      post.postType === "SOS_GUEST" ||
      t.includes("tối nay") ||
      t.includes("gấp") ||
      t.includes("ngay") ||
      t.includes("chiều nay")
    );
  };

  const handleShareZalo = (post: any) => {
    const isSos = post.postType === "SOS_GUEST";
    const typeText = isSos ? "TÌM CẦU THỦ BỔ SUNG / SOS" : "KÈO BÓNG ĐÁ PHONG TRÀO";
    const ruleText =
      post.paymentModel === "SPLIT_EQUAL"
        ? "Chia đôi tiền sân 50/50"
        : post.paymentModel === "LOSER_PAYS"
        ? "Đội thua chịu 100% tiền sân"
        : "Chủ kèo bao trọn tiền sân";
    const text = `${typeText}\n- Đội: ${post.teamName}\n- Sân: ${post.pitchName}${post.address ? ` (${post.address})` : ""}\n- Giờ: ${post.matchTime}\n- Tiền sân: ${ruleText}\n- Liên hệ: ${post.captainName} (${post.captainPhone})\n👉 Vào TurfZone để chốt kèo: ${typeof window !== "undefined" ? window.location.origin : ""}/?tab=matchmaking`;
    navigator.clipboard?.writeText(text);
    toastOk("Đã sao chép nội dung rủ kèo để dán vào Zalo / Facebook");
  };

  const myPhoneClean = (user?.phone || "").toString().replace(/\D/g, "");
  const myPosts = useMemo(() => {
    if (!user) return [];
    const allList = [...posts, ...matchedPosts];
    return allList.filter((p: any) => {
      const creatorMatch =
        (p.creatorId && user.id && String(p.creatorId) === String(user.id)) ||
        (myPhoneClean && String(p.captainPhone || "").replace(/\D/g, "") === myPhoneClean);
      const acceptedMatch =
        (p.acceptedBy && user.id && String(p.acceptedBy) === String(user.id)) ||
        (myPhoneClean && String(p.opponentPhone || "").replace(/\D/g, "") === myPhoneClean);
      return creatorMatch || acceptedMatch;
    });
  }, [posts, matchedPosts, user, myPhoneClean]);

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter(postPassesFilter);
    if (!aiOrder) return filtered;
    return [...filtered].sort((a: any, b: any) => {
      const ra = aiOrder.indexOf(String(a.id));
      const rb = aiOrder.indexOf(String(b.id));
      return (ra === -1 ? Number.MAX_SAFE_INTEGER : ra) - (rb === -1 ? Number.MAX_SAFE_INTEGER : rb);
    });
  }, [posts, postTypeFilter, selectedPosition, selectedSport, paymentModel, selectedTimeSlot, selectedLevel, onlyFavoritePitches, favoriteIds, pitches, aiOrder]);

  const fetchPosts = async () => {
    try {
      setLoadingPosts(true);
      setLoadPostsError(null);
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/community/matchmaking-posts`, {}, 12000);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setPosts(list.filter((p: any) => p.status === "OPEN"));
        setMatchedPosts(list.filter((p: any) => p.status === "MATCHED" || p.status === "COMPLETED"));
      } else {
        setLoadPostsError(`Máy chủ phản hồi lỗi (${res.status}). Vui lòng thử lại.`);
      }
    } catch (err) {
      console.error("Error fetching matchmaking posts:", err);
      setLoadPostsError("Không tải được danh sách kèo do kết nối chậm hoặc máy chủ đang khởi động lại.");
    } finally {
      setLoadingPosts(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, []);

  useEffect(() => {
    let alive = true;
    getAllPitchesApi()
      .then((list) => {
        if (alive) setPitches(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const findPitchByName = (name?: string | null) => {
    const n = (name ?? "").trim().toLowerCase();
    if (!n) return null;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/\(.*?\)/g, " ")
        .replace(/[^a-z0-9à-ỹ]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const target = norm(n);
    return (
      pitches.find((p) => norm(String(p.name)) === target) ||
      pitches.find((p) => norm(String(p.name)).includes(target)) ||
      pitches.find((p) => target.includes(norm(String(p.name)))) ||
      null
    );
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!ensureLoggedIn("đăng kèo giao lưu hoặc báo SOS")) return;
      if (!isCreateValid) {
        toastErr("Vui lòng kiểm tra lại: Tên đội ≥ 3 ký tự, SĐT gồm 10 số và đầy đủ thông tin bắt buộc.");
        return;
      }
      setCreating(true);
      await apiRequest<any>("/api/v1/community/matchmaking-posts", {
        method: "POST",
        body: JSON.stringify({
          teamName: createTeamName.trim(),
          captainName: userName,
          captainPhone: createCaptainPhone.trim(),
          pitchName: createPitchName.trim(),
          address: createAddress.trim(),
          matchTime: createMatchTime.trim(),
          pitchType: createPitchType,
          paymentModel: createPaymentModel,
          estimatedFee: Math.max(0, createFee),
          note: createNote.trim() || (createPostType === "SOS_GUEST" ? "Cần người tham gia bổ sung, văn minh." : "Tìm đối giao lưu vui vẻ, đúng giờ."),
          postType: createPostType,
          neededPosition: createNeededPosition,
          neededCount: createNeededCount,
          matchStyle: createMatchStyle,
          ageGroup: createAgeGroup,
          homeKitColor: createHomeKitColor,
          refereeOption: createRefereeOption,
          waterOption: createWaterOption,
          isDirectInvite: isDirectInvite,
          invitedContact: isDirectInvite ? directOpponentContact.trim() : null,
          eloRating: myElo,
        }),
      });

      setShowCreateForm(false);
      setCreateTeamName("");
      setCreateNote("");
      setIsDirectInvite(false);
      setDirectOpponentContact("");
      fetchPosts();
      toastOk(createPostType === "SOS_GUEST" ? "Đã phát tin SOS bổ sung người thành công" : "Đã đăng kèo thành công");
    } catch (err: any) {
      toastErr(err?.message || "Lỗi kết nối máy chủ khi tạo bài đăng.");
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptingPost) return;
    if (!ensureLoggedIn("nhận kèo")) return;
    if (!isAcceptValid) {
      toastErr("Vui lòng kiểm tra lại: Tên đội ≥ 3 ký tự, SĐT 10 số và màu áo không trùng lặp.");
      return;
    }
    try {
      setAccepting(true);
      const data = await apiRequest<any>(
        `/api/v1/community/matchmaking-posts/${acceptingPost.id}/accept`,
        {
          method: "POST",
          body: JSON.stringify({
            opponentTeamName: acceptOpponentTeam.trim(),
            opponentCaptainName: userName,
            opponentCaptainPhone: acceptOpponentPhone.trim(),
            awayKitColor: acceptAwayKitColor,
          }),
        }
      );

      toastOk(data?.message || (acceptingPost.postType === "SOS_GUEST" ? "Nhận chân thành công" : "Ghép kèo thành công"));
      if (acceptingPost.teamName && acceptingPost.captainPhone) {
        saveRecentOpponent(acceptingPost.teamName, acceptingPost.captainPhone);
      }
      setActiveTab("matched");
      setLastAcceptedPost({
        ...acceptingPost,
        captainPhone: acceptingPost.captainPhone,
        captainName: acceptingPost.captainName,
        teamName: acceptingPost.teamName,
        pitchName: acceptingPost.pitchName,
        matchTime: acceptingPost.matchTime,
        postType: acceptingPost.postType,
        awayKitColor: acceptAwayKitColor,
        acceptNote: acceptNote.trim(),
      });
      setAcceptingPost(null);
      setAcceptOpponentTeam("");
      setAcceptNote("");
      fetchPosts();
    } catch (err: any) {
      toastErr(err?.message || "Lỗi kết nối máy chủ khi nhận kèo.");
    } finally {
      setAccepting(false);
    }
  };

  const handleCompleteMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoringPost) return;
    try {
      setSubmittingScore(true);
      const data = await apiRequest<any>(
        `/api/v1/community/matchmaking-posts/${scoringPost.id}/complete`,
        {
          method: "POST",
          body: JSON.stringify({
            scoreA: Math.max(0, scoreA),
            scoreB: Math.max(0, scoreB),
          }),
        }
      );

      if (scoringPost.opponentTeamName && scoringPost.opponentCaptainPhone) {
        saveRecentOpponent(scoringPost.opponentTeamName, scoringPost.opponentCaptainPhone);
      }
      if (scoringPost.teamName && scoringPost.captainPhone) {
        saveRecentOpponent(scoringPost.teamName, scoringPost.captainPhone);
      }

      toastOk(data?.message || "Đã lưu kết quả trận đấu và kết toán điểm ELO");
      setScoringPost(null);
      fetchPosts();
    } catch (err: any) {
      toastErr(err?.message || "Không thể lưu kết quả trận đấu.");
    } finally {
      setSubmittingScore(false);
    }
  };

  const handleCancelPost = async (post: any) => {
    if (!ensureLoggedIn("hủy hoặc rút khỏi kèo")) return;
    try {
      setCancellingPostId(post.id);
      const data = await apiRequest<any>(
        `/api/v1/community/matchmaking-posts/${post.id}/cancel`,
        { method: "POST" }
      );
      toastOk(data?.message || "Đã cập nhật trạng thái kèo.");
      setConfirmCancelPostId(null);
      fetchPosts();
    } catch (err: any) {
      toastErr(err?.message || "Không thể hủy hoặc rút khỏi kèo.");
    } finally {
      setCancellingPostId(null);
    }
  };

  const parseSosParticipants = (raw?: string | null): { name: string; phone: string }[] => {
    if (!raw) return [];
    return raw
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const [name, phone] = item.split("|");
        return { name: (name || "").trim(), phone: (phone || "").trim() };
      })
      .filter((p) => p.name || p.phone);
  };

  const pitchLabel = (pt?: string) =>
    pt === "SAN_7" ? "Sân 7" : pt === "SAN_5" ? "Sân 5" : pt === "FUTSAL" ? "Futsal" : "Sân 11";

  const paymentLabel = (pm?: string) =>
    pm === "SPLIT_EQUAL" ? "Chia đôi 50/50" : pm === "LOSER_PAYS" ? "Đội thua trả" : "Chủ kèo bao sân";

  const positionLabel = (pos?: string) => {
    switch (pos) {
      case "THU_MON":
        return "Thủ Môn";
      case "HAU_VE":
        return "Hậu Vệ";
      case "TIEN_VE":
        return "Tiền Vệ";
      case "TIEN_DAO":
        return "Tiền Đạo";
      default:
        return "Bất Kỳ Vị Trí";
    }
  };

  return (
    <div className="w-full space-y-4 pb-14 text-slate-900">
      {/* THÔNG BÁO VỪA NHẬN KÈO / NHẬN CHÂN SOS THÀNH CÔNG */}
      {lastAcceptedPost && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fade-in">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-emerald-900 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {lastAcceptedPost.postType === "SOS_GUEST"
                  ? "Đã đăng ký tham gia bổ sung thành công"
                  : "Đã ghép kèo giao hữu thành công"}
              </span>
            </div>
            <p className="text-[13px] text-emerald-800">
              Trận đấu: <strong>{lastAcceptedPost.teamName}</strong> tại <strong>{lastAcceptedPost.pitchName}</strong> ({lastAcceptedPost.matchTime}). Vui lòng liên hệ Đội trưởng <strong>{lastAcceptedPost.captainName}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastAcceptedPost.captainPhone && (
              <>
                <a
                  href={`tel:${lastAcceptedPost.captainPhone}`}
                  className="px-3 py-1.5 rounded bg-white border border-emerald-300 text-emerald-800 text-[13px] font-bold flex items-center gap-1.5 hover:bg-emerald-100 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Gọi {lastAcceptedPost.captainPhone}</span>
                </a>
                <a
                  href={`https://zalo.me/${String(lastAcceptedPost.captainPhone).replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded bg-[#0369a1] text-white text-[13px] font-bold flex items-center gap-1.5 hover:bg-[#075985] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Nhắn Zalo</span>
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => setLastAcceptedPost(null)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. HEADER & TABS */}
      <section className="bg-white border border-slate-300 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Chợ Kèo &amp; SOS Bổ Sung Người Giờ Chót
            </h1>
            <p className="text-[14px] text-slate-600 mt-1">
              Ghép đối giao lưu hoặc tìm người đá thế giờ chót.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center shrink-0">
            {canCreateMatch && (
            <>
            {config.microUi.showMatchmakingSosBtn && (
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  toastErr("Vui lòng đăng nhập để phát tin SOS bổ sung người.");
                  onOpenAuth?.("login", "PLAYER");
                  return;
                }
                setCreatePostType("SOS_GUEST");
                setShowCreateForm(true);
              }}
              className="px-3 sm:px-3.5 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] sm:text-[14px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              {user ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
              <span>Báo SOS</span>
              <span className="hidden sm:inline">Thiếu Người</span>
            </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  toastErr("Vui lòng đăng nhập để đăng kèo giao lưu trên sàn.");
                  onOpenAuth?.("login", "PLAYER");
                  return;
                }
                setCreatePostType("MATCH");
                setShowCreateForm(true);
              }}
              className="px-3 sm:px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] sm:text-[14px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {user ? <PlusCircle className="w-4 h-4 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
              <span>
                <span>+ Đăng Kèo</span>
                <span className="hidden sm:inline"> Giao Lưu</span>
              </span>
            </button>
            </>
            )}
          </div>
        </div>

        {/* CREATE MATCHMAKING / SOS POPUP (portal to body, z-[120]) */}
        {showCreateForm &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto t-backdrop-in"
              onClick={() => !creating && setShowCreateForm(false)}
            >
              <form
                onSubmit={handleCreatePost}
                onClick={(ev) => ev.stopPropagation()}
                className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden text-[14px] t-modal-in"
              >
                <div className="shrink-0 bg-white border-b border-slate-100 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-900 text-base sm:text-lg">
                      {createPostType === "SOS_GUEST"
                        ? "Đăng tin SOS bổ sung người"
                        : "Đăng kèo giao lưu tìm đối"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[13px] font-bold">
                      <button
                        type="button"
                        onClick={() => setCreatePostType("MATCH")}
                        className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                          createPostType === "MATCH" ? "bg-[#0369a1] text-white" : "text-slate-700 hover:bg-white"
                        }`}
                      >
                        Kèo Giao Hữu
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreatePostType("SOS_GUEST")}
                        className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                          createPostType === "SOS_GUEST" ? "bg-rose-600 text-white" : "text-slate-700 hover:bg-white"
                        }`}
                      >
                        SOS Thiếu Người
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() => setShowCreateForm(false)}
                      aria-label="Đóng"
                      className="text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg p-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Tên đội bóng (FC) *</label>
                <input
                  type="text"
                  required
                  value={createTeamName}
                  onChange={(e) => setCreateTeamName(e.target.value)}
                  placeholder={`Ví dụ: FC ${userName}`}
                  className={`w-full bg-white px-3 py-2 rounded-md border text-[13px] focus:outline-none ${
                    createErrors.teamName ? "border-rose-400 focus:border-rose-500" : "border-slate-300 focus:border-[#0369a1]"
                  }`}
                />
                {createErrors.teamName && (
                  <p className="text-[13px] text-rose-600 font-medium mt-1">{createErrors.teamName}</p>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Số điện thoại liên hệ *</label>
                <input
                  type="tel"
                  required
                  value={createCaptainPhone}
                  onChange={(e) => setCreateCaptainPhone(e.target.value)}
                  placeholder="Ví dụ: 0905123456"
                  className={`w-full bg-white px-3 py-2 rounded-md border text-[13px] font-mono focus:outline-none ${
                    createErrors.captainPhone ? "border-rose-400 focus:border-rose-500" : "border-slate-300 focus:border-[#0369a1]"
                  }`}
                />
                {createErrors.captainPhone && (
                  <p className="text-[13px] text-rose-600 font-medium mt-1">{createErrors.captainPhone}</p>
                )}
              </div>

              {createPostType === "SOS_GUEST" ? (
                <>
                  <div>
                    <label className="block text-[13px] font-bold text-slate-700 mb-1">Vị trí cần tìm *</label>
                    <CustomSelect
                      value={createNeededPosition}
                      onChange={(e) => setCreateNeededPosition(e.target.value)}
                      className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 font-semibold text-[13px] focus:outline-none focus:border-[#0369a1]"
                    >
                      <option value="BAT_KY">Bất kỳ vị trí</option>
                      <option value="THU_MON">🧤 Thủ Môn (Gôn)</option>
                      <option value="HAU_VE">Hậu Vệ (Thòng/Biên)</option>
                      <option value="TIEN_VE">Tiền Vệ (Giữa)</option>
                      <option value="TIEN_DAO">Tiền Đạo (Tiền đạo cắm)</option>
                    </CustomSelect>
                  </div>
                  <div>
                    <label className="block text-[13px] font-bold text-slate-700 mb-1">Số lượng thiếu *</label>
                    <CustomSelect
                      value={createNeededCount}
                      onChange={(e) => setCreateNeededCount(Number(e.target.value))}
                      className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 font-semibold text-[13px] focus:outline-none focus:border-[#0369a1]"
                    >
                      <option value={1}>Cần 1 người</option>
                      <option value={2}>Cần 2 người</option>
                      <option value={3}>Cần 3 người</option>
                      <option value={4}>Cần 4+ người</option>
                    </CustomSelect>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-[13px] font-bold text-slate-700 mb-1">Loại sân</label>
                  <CustomSelect
                    value={createPitchType}
                    onChange={(e) => setCreatePitchType(e.target.value)}
                    className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 font-semibold text-[13px] focus:outline-none focus:border-[#0369a1]"
                  >
                    <option value="SAN_7">Sân 7 người</option>
                    <option value="SAN_5">Sân 5 người</option>
                    <option value="SAN_11">Sân 11 người</option>
                    <option value="FUTSAL">Sân Futsal</option>
                  </CustomSelect>
                </div>
              )}

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[13px] font-bold text-slate-700">
                    Khung giờ thi đấu *
                  </label>
                  <span className="text-[#0369a1] font-bold font-mono text-[12px] bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                    {effectiveMatchTime}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {/* 1. Chọn ngày */}
                  <div className="space-y-1">
                    <div className="inline-flex rounded p-0.5 bg-slate-100 border border-slate-300 w-full">
                      <button
                        type="button"
                        onClick={() => setMatchDateOption("TODAY")}
                        className={`flex-1 py-1 text-center rounded text-[12px] font-bold transition-colors cursor-pointer ${
                          matchDateOption === "TODAY"
                            ? "bg-[#0369a1] text-white shadow-xs"
                            : "text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        Hôm nay
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchDateOption("TOMORROW")}
                        className={`flex-1 py-1 text-center rounded text-[12px] font-bold transition-colors cursor-pointer ${
                          matchDateOption === "TOMORROW"
                            ? "bg-[#0369a1] text-white shadow-xs"
                            : "text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        Ngày mai
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchDateOption("CUSTOM")}
                        className={`flex-1 py-1 text-center rounded text-[12px] font-bold transition-colors cursor-pointer ${
                          matchDateOption === "CUSTOM"
                            ? "bg-[#0369a1] text-white shadow-xs"
                            : "text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        Ngày khác
                      </button>
                    </div>
                    {matchDateOption === "CUSTOM" && (
                      <input
                        type="date"
                        min={getTodayDateStr()}
                        value={customMatchDate}
                        onChange={(e) => setCustomMatchDate(e.target.value)}
                        className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 text-[13px] font-semibold focus:outline-none focus:border-[#0369a1]"
                      />
                    )}
                  </div>

                  {/* 2. Chọn ca thi đấu */}
                  <div className="space-y-1">
                    <CustomSelect
                      value={matchSlotOption}
                      onChange={(e) => setMatchSlotOption(e.target.value)}
                      className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 text-[13px] font-bold text-slate-800 focus:outline-none focus:border-[#0369a1]"
                    >
                      {STANDARD_MATCH_SLOTS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </CustomSelect>
                    {matchSlotOption === "CUSTOM" && (
                      <input
                        type="text"
                        value={customMatchSlot}
                        onChange={(e) => setCustomMatchSlot(e.target.value)}
                        placeholder="VD: 06:00 - 07:30"
                        className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 text-[13px] focus:outline-none focus:border-[#0369a1]"
                      />
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Tên sân thi đấu *</label>
                <input
                  type="text"
                  required
                  value={createPitchName}
                  onChange={(e) => setCreatePitchName(e.target.value)}
                  placeholder="Ví dụ: Sân Tuyên Sơn (Sân 7A)"
                  className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 text-[13px] focus:outline-none focus:border-[#0369a1]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Địa chỉ sân (tuỳ chọn)</label>
                <input
                  type="text"
                  value={createAddress}
                  onChange={(e) => setCreateAddress(e.target.value)}
                  placeholder="Ví dụ: Hải Châu, Đà Nẵng"
                  className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 focus:outline-none focus:border-[#0369a1]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">
                  {createPostType === "SOS_GUEST" ? "Chi phí cho người tham gia" : "Hình thức tiền sân"}
                </label>
                <CustomSelect
                  value={createPaymentModel}
                  onChange={(e) => setCreatePaymentModel(e.target.value)}
                  className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 font-semibold focus:outline-none focus:border-[#0369a1]"
                >
                  <option value="HOST_COVER">Đội bao sân (Miễn phí)</option>
                  <option value="SPLIT_EQUAL">Cưa đôi / Đóng góp nhỏ</option>
                  <option value="LOSER_PAYS">Đội thua trả 100%</option>
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Mức phí dự kiến (đ)</label>
                <input
                  type="number"
                  step={5000}
                  value={createFee}
                  onChange={(e) => setCreateFee(Number(e.target.value))}
                  className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 font-mono focus:outline-none focus:border-[#0369a1]"
                />
              </div>

              {createPostType === "MATCH" && (
                <div className="sm:col-span-2 lg:col-span-4 border border-slate-200 rounded-md bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAgreementDetails((v) => !v)}
                    className="w-full px-3 py-2 text-left text-[13px] font-bold text-slate-700 hover:text-[#0369a1] bg-slate-50 flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <span>📑 Thỏa thuận giao hữu chi tiết (Màu áo, Trọng tài, Độ tuổi)</span>
                      <span className="text-slate-400 font-normal">(Tùy chọn)</span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        showAgreementDetails ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showAgreementDetails && (
                    <div className="p-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[13px] animate-fade-in">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Tính chất thi đấu</label>
                        <CustomSelect
                          value={createMatchStyle}
                          onChange={(e) => setCreateMatchStyle(e.target.value as any)}
                          className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-[#0369a1]"
                        >
                          <option value="DUONG_SINH">Văn phòng dưỡng sinh</option>
                          <option value="NHIET_HUYET">Cọ xát nhiệt huyết</option>
                        </CustomSelect>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Độ tuổi đội hình</label>
                        <CustomSelect
                          value={createAgeGroup}
                          onChange={(e) => setCreateAgeGroup(e.target.value as any)}
                          className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-[#0369a1]"
                        >
                          <option value="U25_U35">U25 - U35 (Đi làm/Công sở)</option>
                          <option value="U20_U25">U20 - U25 (Sinh viên/Trẻ)</option>
                          <option value="U35_PLUS">U35+ (Trung niên U35+)</option>
                        </CustomSelect>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Màu áo đội nhà</label>
                        <CustomSelect
                          value={createHomeKitColor}
                          onChange={(e) => setCreateHomeKitColor(e.target.value)}
                          className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-bold focus:outline-none focus:border-[#0369a1]"
                        >
                          {KIT_COLORS.map((c) => (
                            <option key={c} value={c}>Áo màu {c}</option>
                          ))}
                        </CustomSelect>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Trọng tài điều khiển</label>
                        <CustomSelect
                          value={createRefereeOption}
                          onChange={(e) => setCreateRefereeOption(e.target.value as any)}
                          className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-[#0369a1]"
                        >
                          <option value="TU_BAT">Hai bên tự bắt Fairplay</option>
                          <option value="THUE_TRONG_TAI">Thuê trọng tài (Cưa đôi)</option>
                        </CustomSelect>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* MỜI ĐÍCH DANH ĐỐI THỦ (SĐT HOẶC EMAIL) + ĐỐI THỦ GẦN ĐÂY */}
              {createPostType === "MATCH" && (
                <div className="sm:col-span-2 lg:col-span-4 border border-indigo-200 rounded-md bg-indigo-50/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 text-[13px]">
                      <input
                        type="checkbox"
                        checked={isDirectInvite}
                        onChange={(e) => setIsDirectInvite(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                      />
                      <span>Mời đích danh đối thủ thi đấu (Nhập SĐT hoặc Email)</span>
                    </label>
                    <span className="text-slate-500 text-[12px] font-medium">Kèo riêng tư / Chỉ định</span>
                  </div>

                  {isDirectInvite && (
                    <div className="space-y-2.5 pt-1 animate-fade-in">
                      <div>
                        <input
                          type="text"
                          value={directOpponentContact}
                          onChange={(e) => setDirectOpponentContact(e.target.value)}
                          placeholder="Nhập SĐT (0905...) hoặc Email đối thủ muốn mời đích danh"
                          className="w-full bg-white px-3 py-2 rounded-md border border-indigo-300 text-[13px] font-medium focus:outline-none focus:border-indigo-600"
                        />
                      </div>

                      {/* Đối thủ gần đây - 1-Click chọn nhanh */}
                      <div>
                        <span className="text-[12px] font-bold text-slate-600 block mb-1.5">
                          Đối thủ đã giao lưu gần đây (Bấm để chọn nhanh):
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {recentOpponents.map((opp, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setDirectOpponentContact(opp.contact);
                                toastOk(`Đã chọn đối thủ: ${opp.name} (${opp.contact})`);
                              }}
                              className={`px-2.5 py-1 rounded-md text-[13px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                                directOpponentContact === opp.contact
                                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                  : "bg-white text-slate-700 border-slate-300 hover:bg-indigo-50 hover:border-indigo-300"
                              }`}
                            >
                              <span>{opp.name}</span>
                              <span className="text-[12px] opacity-75 font-mono">({opp.contact})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-[13px] font-bold text-slate-700 mb-1">Lời nhắn / Yêu cầu</label>
                <input
                  type="text"
                  value={createNote}
                  onChange={(e) => setCreateNote(e.target.value)}
                  placeholder={
                    createPostType === "SOS_GUEST"
                      ? "Ví dụ: Đội đá văn phòng dưỡng sinh, thiếu 1 gôn nhiệt tình, có mặt trước 15p..."
                      : "Giao lưu vui vẻ, đúng giờ, đá đẹp..."
                  }
                  className="w-full bg-white px-3 py-2 rounded-md border border-slate-300 focus:outline-none focus:border-[#0369a1]"
                />
              </div>
            </div>

                </div>

                <div className="shrink-0 bg-white border-t border-slate-100 px-5 py-3.5 flex justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setShowCreateForm(false)}
                    className="px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-[13px] text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={creating || !isCreateValid}
                    className={`px-5 py-2 rounded-lg text-white font-bold text-[14px] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      createPostType === "SOS_GUEST"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-[#0369a1] hover:bg-[#075985]"
                    }`}
                  >
                    {creating && <RefreshCw className="w-4 h-4 animate-spin" />}
                    <span>
                      {creating
                        ? "Đang phát tin..."
                        : createPostType === "SOS_GUEST"
                        ? "Phát Tin SOS Lên Chợ Kèo"
                        : "Đăng Kèo Lên Sàn"}
                    </span>
                  </button>
                </div>
              </form>
            </div>,
            document.body
          )}

        {/* TAB SWITCHER & FILTERS */}
        <div className="pt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 pb-1 max-w-full">
            <button
              type="button"
              onClick={() => {
                setActiveTab("open");
                setPostTypeFilter("ALL");
              }}
              className={`px-3.5 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "open" && postTypeFilter === "ALL"
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              Tất Cả ({posts.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("open");
                setPostTypeFilter("MATCH");
              }}
              className={`px-3.5 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "open" && postTypeFilter === "MATCH"
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              Kèo Giao Hữu ({posts.filter((p) => p.postType !== "SOS_GUEST").length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("open");
                setPostTypeFilter("SOS_GUEST");
              }}
              className={`px-3.5 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "open" && postTypeFilter === "SOS_GUEST"
                  ? "bg-rose-600 text-white border-rose-600"
                  : "bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100"
              }`}
            >
              SOS Bổ Sung ({posts.filter((p) => p.postType === "SOS_GUEST").length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("matched")}
              className={`px-3.5 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "matched"
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              Kèo Đã Chốt ({matchedPosts.length})
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setActiveTab("my_posts")}
                className={`px-3.5 py-1.5 rounded-md text-[14px] font-bold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  activeTab === "my_posts"
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                }`}
              >
                Kèo Của Tôi ({myPosts.length})
              </button>
            )}
          </div>

          {activeTab === "open" && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setOnlyFavoritePitches((prev) => !prev)}
                className={`px-3 py-1.5 rounded-md text-[13px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  onlyFavoritePitches
                    ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-200"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
                title="Lọc chỉ các kèo tại cụm sân yêu thích của bạn"
              >
                <Heart className={`w-3.5 h-3.5 ${onlyFavoritePitches ? "fill-rose-500 text-rose-500" : "text-rose-400"}`} />
                <span>Sân yêu thích {favoriteIds.length > 0 ? `(${favoriteIds.length})` : ""}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDetailedFilters((v) => !v)}
                className={`px-3 py-1.5 rounded-md text-[13px] font-bold border transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  hasDetailedFiltersActive
                    ? "bg-sky-50 text-[#0369a1] border-sky-300"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Bộ lọc</span>
                {hasDetailedFiltersActive && (
                  <span className="w-2 h-2 rounded-full bg-[#0369a1]" />
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    showDetailedFilters ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* BỘ LỌC CHI TIẾT (PROGRESSIVE DISCLOSURE: BẤM MỞ KHI CẦN) */}
        {activeTab === "open" && showDetailedFilters && (
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2 text-[13px] animate-fade-in">
            {postTypeFilter === "SOS_GUEST" && (
              <CustomSelect
                aria-label="Lọc theo vị trí cần tuyển"
                value={selectedPosition}
                onChange={(e) => setSelectedPosition(e.target.value)}
                className="px-3 py-1.5 rounded-md border border-rose-300 bg-white font-semibold text-rose-900 focus:outline-none focus:border-rose-500"
              >
                <option value="ALL">Mọi vị trí cần</option>
                <option value="THU_MON">🧤 Thủ Môn</option>
                <option value="HAU_VE">Hậu Vệ</option>
                <option value="TIEN_VE">Tiền Vệ</option>
                <option value="TIEN_DAO">Tiền Đạo</option>
              </CustomSelect>
            )}

            <CustomSelect
              aria-label="Lọc theo loại sân"
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-slate-300 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#0369a1]"
            >
              <option value="ALL">Mọi loại sân</option>
              <option value="SAN_7">Sân 7 người</option>
              <option value="SAN_5">Sân 5 người</option>
              <option value="SAN_11">Sân 11 người</option>
              <option value="FUTSAL">Futsal</option>
            </CustomSelect>

            <CustomSelect
              aria-label="Lọc theo khung giờ"
              value={selectedTimeSlot}
              onChange={(e) => setSelectedTimeSlot(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-slate-300 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#0369a1]"
            >
              <option value="ALL">Mọi khung giờ</option>
              <option value="TONIGHT">Tối nay (từ 17h)</option>
              <option value="TOMORROW">Ngày mai</option>
            </CustomSelect>

            <CustomSelect
              aria-label="Lọc theo tiền sân"
              value={paymentModel}
              onChange={(e) => setPaymentModel(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-slate-300 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#0369a1]"
            >
              <option value="ALL">Mọi hình thức chia tiền</option>
              <option value="HOST_COVER">Chủ kèo bao sân (0đ)</option>
              <option value="SPLIT_EQUAL">Chia đôi 50/50</option>
              <option value="LOSER_PAYS">Đội thua trả 100%</option>
            </CustomSelect>

            {/* Bộ chọn số trận phân tích phong độ AI (Mục 6) */}
            <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-md border border-slate-300 text-[13px]">
              <span className="text-slate-600 font-semibold flex items-center gap-1 whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Xét phong độ:</span>
              </span>
              <div className="inline-flex rounded p-0.5 bg-white border border-slate-200">
                {[
                  { label: "5 trận", value: 5 },
                  { label: "10 trận", value: 10 },
                  { label: "15 trận", value: 15 },
                  { label: "Tất cả", value: -1 },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => {
                      setAiMatchWindow(item.value);
                      if (aiOrder) {
                        toastOk(`Đã chọn xét ${item.label}. Bấm "AI Gợi Ý Tìm Đối" để cập nhật xếp hạng.`);
                      }
                    }}
                    className={`px-2 py-0.5 rounded text-[12px] font-bold transition-colors cursor-pointer ${
                      aiMatchWindow === item.value
                        ? "bg-[#0369a1] text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={sortBySkill}
              disabled={aiSorting || posts.length === 0}
              className="px-3 py-1.5 rounded-md border border-[#0369a1] bg-sky-50 hover:bg-sky-100 text-[#0369a1] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>
                {aiSorting
                  ? "Đang phân tích AI..."
                  : aiOrder
                  ? `Đã xếp ELO & phong độ (${aiMatchWindow > 0 ? aiMatchWindow + ' trận' : 'tất cả'})`
                  : "AI Gợi Ý Tìm Đối (Theo ELO & Phong Độ)"}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* 2. OPEN MATCHES GRID (2 COLUMNS) */}
      {activeTab === "open" && (
        <section className="t-tab-enter">
          {loadingPosts ? (
            <div className="p-8 text-center bg-white rounded-lg border border-slate-300">
              <RefreshCw className="w-6 h-6 animate-spin text-[#0369a1] mx-auto mb-2" />
              <p className="text-[14px] text-slate-600 font-semibold">Đang tải danh sách kèo giao hữu...</p>
            </div>
          ) : loadPostsError ? (
            <div className="p-8 text-center bg-white rounded-lg border border-amber-300 space-y-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
              <p className="text-[14px] text-slate-800 font-semibold">{loadPostsError}</p>
              <button
                type="button"
                onClick={fetchPosts}
                className="px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tải lại danh sách kèo</span>
              </button>
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-lg border border-slate-300 space-y-3">
              <p className="text-[15px] text-slate-600 font-semibold">
                Không có kèo nào khớp bộ lọc hiện tại.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    toastErr("Vui lòng đăng nhập để đăng kèo giao lưu trên sàn.");
                    onOpenAuth?.("login", "PLAYER");
                    return;
                  }
                  setShowCreateForm(true);
                }}
                className="px-4 py-2 rounded-md bg-[#0369a1] text-white text-[14px] font-bold flex items-center gap-1.5 mx-auto"
              >
                {!user && <Lock className="w-4 h-4" />}
                <span>+ Đăng Kèo Giao Lưu Đầu Tiên</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visiblePosts.map((post) => {
                const isSos = post.postType === "SOS_GUEST";
                const neededSlots = Math.max(1, (post.neededCount || 1) - (post.joinedCount || 0));
                const postElo = Number(post.eloRating ?? 1200);
                const postRank = getEloRankInfo(postElo);

                const isHighlighted = highlightedMatchId === post.id;

                return (
                  <article
                    key={post.id}
                    id={`matchmaking-card-${post.id}`}
                    className={`rounded-lg p-4 sm:p-5 border flex flex-col justify-between gap-3.5 transition-colors ${
                      isHighlighted
                        ? "ring-2 ring-indigo-500 border-indigo-400 bg-indigo-50/25 shadow-lg scale-[1.01]"
                        : isSos
                        ? "bg-rose-50/20 border-rose-300 hover:border-rose-400"
                        : "bg-white border-slate-300"
                    }`}
                  >
                    {isHighlighted && (
                      <div className="p-2.5 rounded-md bg-indigo-100/80 border border-indigo-300 text-indigo-950 text-[13px] font-bold flex items-center justify-between shadow-2xs">
                        <span className="flex items-center gap-1.5">
                          <span className="text-base">🎯</span>
                          <span>Kèo thi đấu giao hữu gửi đích danh cho bạn</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setHighlightedMatchId(null)}
                          className="text-indigo-700 hover:text-indigo-900 text-[12px] font-semibold underline cursor-pointer ml-2"
                        >
                          Đã xem
                        </button>
                      </div>
                    )}
                    <div className="space-y-3">
                      {/* Top row: 1 status badge + quiet meta */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2 flex-wrap text-[13px]">
                          {isSos ? (
                            <>
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>SOS Thiếu Người</span>
                              </span>
                              <span className="font-medium text-slate-600">
                                Cần {positionLabel(post.neededPosition)} ({neededSlots} người)
                              </span>
                            </>
                          ) : isUrgent(post) ? (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold inline-flex items-center gap-1">
                              <Flame className="w-3.5 h-3.5 text-amber-600" />
                              <span>Kèo gấp</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                              Đang tìm đối
                            </span>
                          )}
                          {!isSos && (
                            <span className="text-slate-500 font-medium tabular-nums">
                              {pitchLabel(post.pitchType)}
                              {showMatchmakingElo ? ` · ${postElo} ELO (${postRank.name})` : ""}
                            </span>
                          )}
                          {!isSos && Boolean(post.isDirectInvite && post.invitedContact) && (
                            <span className="text-indigo-700 font-medium font-mono">
                              · Mời: {post.invitedContact}
                            </span>
                          )}
                        </div>
                        {!isSos ? (
                          <div className="flex items-center gap-1.5 text-[13px] font-medium text-slate-600 tabular-nums">
                            <FormDots form={post.form} size="sm" />
                            <span>
                              {post.record && post.record !== "0-0-0" ? `${post.record} · ` : ""}
                              Thắng {post.winRate ?? 50}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-[13px] font-semibold text-rose-700">
                            Cần gấp hôm nay
                          </span>
                        )}
                      </div>

                      {/* AI Match Compatibility Pill */}
                      {aiMatchDetails[String(post.id)] && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50/70 border border-amber-300 text-[13px] shadow-2xs animate-fade-in">
                          <div className="flex items-center gap-1.5 font-bold text-amber-950 flex-wrap">
                            <Sparkles className="w-4 h-4 text-amber-600 fill-amber-500 shrink-0" />
                            <span>
                              {aiMatchDetails[String(post.id)].winRateDiff <= 5 && (aiMatchDetails[String(post.id)].eloDiff ?? 0) <= 60
                                ? "Kèo Đồng Banh • Rất Cân Sức"
                                : aiMatchDetails[String(post.id)].winRateDiff <= 15 && (aiMatchDetails[String(post.id)].eloDiff ?? 0) <= 150
                                ? "Kèo Cân Sức · Chênh Nhẹ"
                                : "Kèo Thử Thách"}
                            </span>
                            <span className="text-amber-800 font-semibold text-[13px]">
                              (Lệch {aiMatchDetails[String(post.id)].winRateDiff}% tỷ lệ thắng • Lệch {aiMatchDetails[String(post.id)].eloDiff ?? Math.abs(postElo - myElo)} ELO)
                            </span>
                          </div>
                          <span className="text-[13px] font-bold text-amber-900 bg-amber-200/60 px-2 py-0.5 rounded shrink-0">
                            Trùng {aiMatchDetails[String(post.id)].formScore}/{(aiMatchDetails[String(post.id)].matchWindow ?? 5) > 0 ? aiMatchDetails[String(post.id)].matchWindow : "toàn bộ"} trận phong độ
                          </span>
                        </div>
                      )}

                      {/* Team Name & Fee */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-lg font-bold text-slate-900 truncate">
                            {post.teamName}
                          </h3>
                          <p className="text-[13px] text-slate-600 flex items-center gap-2 mt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleToggleCaptainProfile(post)}
                              className="inline-flex items-center gap-1 font-semibold text-[#0369a1] hover:underline cursor-pointer"
                              title="Xem hồ sơ người đại diện"
                            >
                              <Users className="w-3.5 h-3.5 shrink-0" />
                              <span>{post.captainName}</span>
                            </button>
                            {post.captainPhone && (
                              <span className="inline-flex items-center gap-1 text-slate-500 font-mono">
                                <Phone className="w-3 h-3" />
                                {post.captainPhone}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-base font-bold text-slate-900 font-mono">
                            {post.paymentModel === "HOST_COVER" ? (
                              <span className="text-emerald-700">Miễn phí</span>
                            ) : (
                              <>
                                {(post.estimatedFee || 50000).toLocaleString("vi-VN")}đ
                                <span className="text-[13px] font-normal text-slate-500">/người</span>
                              </>
                            )}
                          </div>
                          <span className="text-[13px] font-bold text-[#0369a1]">
                            {isSos && post.paymentModel === "HOST_COVER"
                              ? "Đội bao trọn tiền sân"
                              : paymentLabel(post.paymentModel)}
                          </span>
                        </div>
                      </div>

                      {/* Info Row (không đóng khung hộp lồng) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5 text-[13px]">
                        <div className="flex items-center gap-1.5 text-slate-700 font-medium truncate">
                          <MapPin className="w-4 h-4 text-[#0369a1] shrink-0" />
                          <span className="truncate">
                            {post.pitchName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-800 font-mono font-semibold tabular-nums">
                          <Clock className="w-4 h-4 text-[#0369a1] shrink-0" />
                          <span>{post.matchTime}</span>
                        </div>
                      </div>

                      {post.note && (
                        <p className="text-[13px] text-slate-600 line-clamp-1">
                          {post.note}
                        </p>
                      )}

                      {!isSos && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
                          <span>{post.matchStyle === "NHIET_HUYET" ? "Cọ xát" : "Dưỡng sinh"}</span>
                          <span>·</span>
                          <span>Áo {post.homeKitColor || "Đỏ"}</span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Bar */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        {config.microUi.showMatchmakingZaloBtn && (
                        <button
                          type="button"
                          onClick={() => handleShareZalo(post)}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[13px] flex items-center gap-1 cursor-pointer transition-colors"
                          title="Sao chép tin rủ kèo để gửi vào nhóm Zalo / Facebook"
                        >
                          <Copy className="w-3.5 h-3.5 text-[#0369a1]" />
                          <span>Sao chép tin</span>
                        </button>
                        )}
                      </div>
                      {Boolean(user?.phone && post.captainPhone && user.phone.trim() === post.captainPhone.trim()) ? (
                        <span className="px-3.5 py-1.5 rounded-md bg-slate-100 text-slate-600 font-bold text-[13px] border border-slate-200">
                          Kèo do bạn tạo
                        </span>
                      ) : canAcceptMatch ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) {
                              toastErr("Vui lòng đăng nhập để nhận kèo giao lưu hoặc tham gia bổ sung.");
                              onOpenAuth?.("login", "PLAYER");
                              return;
                            }
                            if (!isSos && isKitClashing(post.homeKitColor, acceptAwayKitColor)) {
                              const safeColor =
                                KIT_COLORS.find((c) => !isKitClashing(post.homeKitColor, c)) || "Xanh dương";
                              setAcceptAwayKitColor(safeColor);
                            }
                            setAcceptingPost(post);
                            setAcceptOpponentTeam(isSos ? userName : `FC ${userName}`);
                            setAcceptOpponentPhone(user?.phone || acceptOpponentPhone || "");
                            setAcceptNote("");
                            setAcceptFairPlay(true);
                          }}
                          className={`px-4 py-2 rounded-md text-white font-bold text-[14px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                            isSos ? "bg-rose-600 hover:bg-rose-700" : "bg-[#0369a1] hover:bg-[#075985]"
                          }`}
                        >
                          {!user ? <Lock className="w-4 h-4" /> : isSos ? <UserCheck className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
                          <span>{isSos ? "Nhận Chân Ngay" : "Nhận Kèo"}</span>
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-500 font-semibold text-[13px] border border-slate-200">
                          Đang tạm khoá nhận kèo
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4. MY POSTS TAB (KÈO CỦA TÔI) */}
      {activeTab === "my_posts" && (
        <section className="space-y-4 t-tab-enter">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4.5 h-4.5 text-[#0369a1]" />
              <span>Kèo Do Bạn Đăng &amp; Kèo Đã Nhận Bắt ({myPosts.length})</span>
            </h2>
            <span className="text-[13px] text-slate-500">Quản lý các trận giao lưu của bạn</span>
          </div>

          {myPosts.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-lg border border-slate-300 space-y-3">
              <p className="text-[15px] text-slate-700 font-semibold">
                Bạn chưa đăng hoặc nhận bắt kèo nào trên hệ thống.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreatePostType("MATCH");
                  setShowCreateForm(true);
                }}
                className="px-4 py-2 rounded-md bg-[#0369a1] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>+ Đăng Kèo Giao Lưu Ngay</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myPosts.map((post: any) => {
                const isCreator =
                  (post.creatorId && user?.id && String(post.creatorId) === String(user.id)) ||
                  (myPhoneClean && String(post.captainPhone || "").replace(/\D/g, "") === myPhoneClean);
                const isMatched = post.status === "MATCHED";
                const isCompleted = post.isCompleted || post.status === "COMPLETED";
                const isCancelled = post.status === "CANCELLED";
                const oppPhoneValue = post.opponentCaptainPhone || post.opponentPhone;

                return (
                  <article
                    key={post.id}
                    className="rounded-lg p-4 sm:p-5 border border-slate-300 bg-white flex flex-col justify-between gap-3 shadow-2xs"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2.5 py-0.5 rounded text-[13px] font-bold border ${
                              isCreator
                                ? "bg-sky-50 text-[#0369a1] border-sky-200"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200"
                            }`}
                          >
                            {isCreator ? "Kèo do bạn đăng" : "Kèo bạn đã nhận bắt"}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[13px] font-bold border ${
                              isCompleted
                                ? "bg-sky-50 text-[#0369a1] border-sky-200"
                                : isMatched
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : isCancelled
                                    ? "bg-slate-100 text-slate-600 border-slate-300"
                                    : "bg-amber-50 text-amber-900 border-amber-300"
                            }`}
                          >
                            {isCompleted ? "Đã xong trận" : isMatched ? "Đã chốt kèo" : isCancelled ? "Đã hủy" : "Đang chờ đối"}
                          </span>
                        </div>

                        {config.microUi.showMatchmakingZaloBtn && (
                        <button
                          type="button"
                          onClick={() => handleShareZalo(post)}
                          className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
                          title="Sao chép tin rủ kèo để gửi vào Zalo"
                        >
                          <Copy className="w-3.5 h-3.5 text-[#0369a1]" />
                          <span>Rủ Zalo</span>
                        </button>
                        )}
                      </div>

                      <div>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900">
                          {post.teamName} {isMatched ? `vs ${post.opponentTeamName || "Đối thủ"}` : ""}
                        </h3>
                        <p className="text-[13px] text-slate-600 flex items-center gap-1 mt-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{post.pitchName} {post.address ? `• ${post.address}` : ""}</span>
                        </p>
                        <p className="text-[13px] text-slate-600 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3.5 h-3.5 text-[#0369a1] shrink-0" />
                          <span>Thời gian: <strong>{post.matchTime}</strong></span>
                        </p>
                      </div>

                      <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-[13px] text-slate-700 space-y-1">
                        <div>
                          Hình thức tiền sân: <strong>{post.paymentModel === "SPLIT_EQUAL" ? "Chia đôi 50/50" : post.paymentModel === "LOSER_PAYS" ? "Đội thua trả 100%" : "Chủ kèo bao sân"}</strong>
                        </div>
                        {oppPhoneValue && (
                          <div className="flex items-center gap-2 pt-1 border-t border-slate-200 flex-wrap">
                            <span>SĐT đối thủ: <strong className="font-mono text-slate-900">{oppPhoneValue}</strong></span>
                            <a
                              href={`tel:${oppPhoneValue}`}
                              className="text-[#0369a1] hover:underline font-bold"
                            >
                              Gọi
                            </a>
                            <a
                              href={`https://zalo.me/${String(oppPhoneValue).replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0369a1] hover:underline font-bold"
                            >
                              Zalo
                            </a>
                          </div>
                        )}
                      </div>
                      {!isCompleted && !isCancelled && (
                        <div className="pt-1 flex items-center justify-end gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setConfirmCancelPostId(post.id)}
                            className="px-3 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-semibold cursor-pointer"
                          >
                            {isCreator ? "Hủy kèo" : "Rút khỏi kèo"}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 3. MATCHED POSTS GRID (2 COLUMNS) */}
      {activeTab === "matched" && (
        <section className="space-y-4 t-tab-enter">
          {matchedPosts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {([
                { id: "ALL", label: `Tất cả (${matchedPosts.length})` },
                { id: "MATCHED", label: `Chờ đá (${matchedPosts.filter((p: any) => p.status === "MATCHED" && !p.isCompleted).length})` },
                { id: "COMPLETED", label: `Đã xong (${matchedPosts.filter((p: any) => p.status === "COMPLETED" || p.isCompleted).length})` },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMatchedFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-[13px] font-semibold border cursor-pointer transition-colors ${
                    matchedFilter === f.id
                      ? "bg-[#0369a1] text-white border-[#0369a1]"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {matchedPosts.filter((p: any) => {
            if (matchedFilter === "MATCHED") return p.status === "MATCHED" && !p.isCompleted;
            if (matchedFilter === "COMPLETED") return p.status === "COMPLETED" || p.isCompleted;
            return true;
          }).length === 0 ? (
            <div className="p-8 text-center bg-white rounded-lg border border-slate-300">
              <p className="text-[15px] text-slate-600 font-semibold">
                {matchedPosts.length === 0
                  ? "Chưa có kèo nào đã chốt trên hệ thống."
                  : "Không có kèo nào ở trạng thái đã chọn."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {matchedPosts
                .filter((p: any) => {
                  if (matchedFilter === "MATCHED") return p.status === "MATCHED" && !p.isCompleted;
                  if (matchedFilter === "COMPLETED") return p.status === "COMPLETED" || p.isCompleted;
                  return true;
                })
                .map((post: any) => {
                const isReviewingThis = reviewPost?.id === post.id;
                const isDone = Boolean(post.isCompleted || post.status === "COMPLETED");
                const sosList = parseSosParticipants(post.sosParticipants);
                const isCreator =
                  myPhoneClean && String(post.captainPhone || "").replace(/\D/g, "") === myPhoneClean;
                const isParticipant =
                  isCreator ||
                  (myPhoneClean && String(post.opponentCaptainPhone || "").replace(/\D/g, "") === myPhoneClean) ||
                  sosList.some((p) => p.phone.replace(/\D/g, "") === myPhoneClean);
                return (
                  <div
                    key={post.id}
                    className="p-4 sm:p-5 rounded-lg border border-slate-300 bg-white space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                      <div className="min-w-0">
                        <p className="font-bold text-base text-slate-900 truncate">
                          {post.teamName}
                          <span className="font-normal text-slate-500 text-[14px] mx-1.5">đối đầu</span>
                          <span className="text-[#0369a1]">{post.opponentTeamName || "Đã ghép"}</span>
                        </p>
                        <p className="text-[13px] text-slate-600 truncate mt-0.5">
                          {post.pitchName} • {post.matchTime}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded font-bold text-[13px] shrink-0 border ${
                        post.isCompleted || post.status === "COMPLETED"
                          ? "bg-sky-50 text-[#0369a1] border-sky-200"
                          : "bg-emerald-50 text-emerald-800 border-emerald-200"
                      }`}>
                        {post.isCompleted || post.status === "COMPLETED" ? "Đã xong trận" : "Đã chốt kèo"}
                      </span>
                    </div>

                    <KeoPaymentInfo post={post} pitch={findPitchByName(post.pitchName)} />

                    {sosList.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-rose-50/60 border border-rose-200 text-[13px] space-y-1">
                        <p className="font-bold text-rose-900">
                          Viện binh đã nhận chân ({sosList.length}/{post.neededCount || sosList.length}):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {sosList.map((m, idx) => (
                            <span
                              key={`${m.phone}-${idx}`}
                              className="px-2 py-0.5 rounded bg-white border border-rose-200 text-slate-800"
                            >
                              {m.name} {m.phone ? `• ${m.phone}` : ""}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* HIỂN THỊ KẾT QUẢ TỶ SỐ & ELO NẾU TRẬN ĐÃ XONG */}
                    {Boolean(post.isCompleted || post.status === "COMPLETED") && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-base text-emerald-950 font-mono">
                            Tỷ số: {post.scoreA ?? 0} - {post.scoreB ?? 0}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[12px]">
                            Đã kết toán ELO
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-semibold text-emerald-900 flex-wrap">
                          <span>Biến động ELO:</span>
                          <span className="font-bold text-[#0369a1]">
                            {post.teamName} ({(post.eloChangeA ?? 25) > 0 ? `+${post.eloChangeA ?? 25}` : post.eloChangeA ?? 25} ELO)
                          </span>
                          <span>•</span>
                          <span className="font-bold text-amber-700">
                            {post.opponentTeamName || "Đối thủ"} ({(post.eloChangeB ?? -18) > 0 ? `+${post.eloChangeB ?? -18}` : post.eloChangeB ?? -18} ELO)
                          </span>
                        </div>
                      </div>
                    )}

                    {/* FORM NHẬP TỶ SỐ TRẬN ĐẤU INLINE */}
                    {scoringPost?.id === post.id && (
                      <form
                        onSubmit={handleCompleteMatch}
                        className="p-3.5 rounded-lg bg-sky-50/60 border border-sky-300 space-y-3 text-[13px] animate-fade-in"
                      >
                        <div className="flex items-center justify-between border-b border-sky-200 pb-2">
                          <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                            <span>Xác Nhận Kết Quả & Nhập Tỷ Số Trận Đấu</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setScoringPost(null)}
                            className="text-slate-500 hover:text-slate-800 p-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                          <div className="p-2.5 rounded-md bg-white border border-slate-300 space-y-1">
                            <span className="block font-bold text-slate-800 truncate">
                              {post.teamName} (Đội nhà)
                            </span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                max={99}
                                value={scoreA}
                                onChange={(e) => setScoreA(Math.max(0, parseInt(e.target.value) || 0))}
                                className="w-20 px-3 py-1.5 rounded border border-slate-300 font-mono font-semibold text-lg text-center focus:outline-none focus:border-[#0369a1]"
                              />
                              <span className="text-slate-500 text-[12px]">Bàn thắng</span>
                            </div>
                          </div>

                          <div className="p-2.5 rounded-md bg-white border border-slate-300 space-y-1">
                            <span className="block font-bold text-slate-800 truncate">
                              {post.opponentTeamName || "Đội khách"}
                            </span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                max={99}
                                value={scoreB}
                                onChange={(e) => setScoreB(Math.max(0, parseInt(e.target.value) || 0))}
                                className="w-20 px-3 py-1.5 rounded border border-slate-300 font-mono font-semibold text-lg text-center focus:outline-none focus:border-[#0369a1]"
                              />
                              <span className="text-slate-500 text-[12px]">Bàn thắng</span>
                            </div>
                          </div>
                        </div>

                        <div className="p-2 rounded bg-white border border-slate-200 text-[12px] flex items-center justify-between text-slate-700 flex-wrap gap-1">
                          <span>Dự kiến cộng/trừ ELO:</span>
                          <span className="font-bold text-[#0369a1]">
                            {scoreA > scoreB
                              ? `${post.teamName} (+25 ELO) • ${post.opponentTeamName || "Đối thủ"} (-18 ELO)`
                              : scoreB > scoreA
                              ? `${post.teamName} (-18 ELO) • ${post.opponentTeamName || "Đối thủ"} (+25 ELO)`
                              : "Hòa trận: Cả hai đội (+5 ELO)"}
                          </span>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setScoringPost(null)}
                            className="px-3 py-1.5 rounded bg-white border border-slate-300 font-bold text-slate-700 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={submittingScore}
                            className="px-4 py-1.5 rounded bg-[#0369a1] hover:bg-[#075985] text-white font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            {submittingScore && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>Lưu & Kết Toán Trận Đấu</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* KHUNG CHAT TRAO ĐỔI NÓNG GIỮA 2 ĐỘI */}
                    {chatPostId === post.id && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-300 space-y-2 animate-fade-in">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <span className="font-bold text-slate-900 text-[13px] flex items-center gap-1.5">
                            <MessageCircle className="w-4 h-4 text-[#0369a1]" />
                            <span>Phòng Chat Nóng: {post.teamName} ⚔️ {post.opponentTeamName || "Đối thủ"}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setChatPostId(null)}
                            className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="h-[380px] overflow-hidden rounded border border-slate-200 bg-white">
                          <CommunityChat
                            user={user}
                            channel={`match_${post.id}`}
                            channelName={`Kèo ${post.teamName} vs ${post.opponentTeamName || "Đối thủ"}`}
                            channelDesc={`Trao đổi nóng giờ đá ${post.matchTime} tại ${post.pitchName}`}
                          />
                        </div>
                      </div>
                    )}

                    {isReviewingThis ? (
                      <div className="p-3 rounded-md bg-slate-50 border border-slate-300 space-y-2.5 text-[13px]">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            Đánh giá Fair-play: {post.opponentTeamName || post.teamName}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReviewPost(null)}
                            className="text-slate-500 hover:text-slate-800"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setReviewStars(s)}
                              className="p-0.5"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  s <= reviewStars ? "text-amber-500 fill-amber-500" : "text-slate-300"
                                }`}
                              />
                            </button>
                          ))}
                          <span className="ml-1.5 font-bold text-slate-800">{reviewStars}/5 sao</span>
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={reviewOnTime}
                              onChange={(e) => setReviewOnTime(e.target.checked)}
                              className="w-4 h-4 accent-[#0369a1]"
                            />
                            Đúng giờ
                          </label>
                          <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={reviewFairPlay}
                              onChange={(e) => setReviewFairPlay(e.target.checked)}
                              className="w-4 h-4 accent-[#0369a1]"
                            />
                            Sòng phẳng tiền sân
                          </label>
                          <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={reviewSportsmanship}
                              onChange={(e) => setReviewSportsmanship(e.target.checked)}
                              className="w-4 h-4 accent-[#0369a1]"
                            />
                            Fairplay
                          </label>
                        </div>
                        <input
                          type="text"
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Nhận xét thêm (tuỳ chọn)"
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white focus:outline-none focus:border-[#0369a1]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReviewPost(null)}
                            className="px-3 py-1.5 rounded bg-white border border-slate-300 font-bold text-slate-700"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={reviewSubmitting}
                            onClick={async () => {
                              try {
                                setReviewSubmitting(true);
                                const reviewed = post.opponentTeamName || post.teamName;
                                const reviewer =
                                  post.teamName === reviewed ? post.opponentTeamName : post.teamName;
                                await submitTeamReview({
                                  reviewedTeamName: reviewed,
                                  reviewerTeamName: reviewer,
                                  matchmakingPostId: post.id,
                                  stars: reviewStars,
                                  onTime: reviewOnTime,
                                  fairPlay: reviewFairPlay,
                                  sportsmanship: reviewSportsmanship,
                                  comment: reviewComment.trim() || undefined,
                                });
                                toastOk("Đã gửi đánh giá Fair-play");
                                setReviewPost(null);
                              } catch (err: any) {
                                toastErr(err?.message || "Không gửi được đánh giá.");
                              } finally {
                                setReviewSubmitting(false);
                              }
                            }}
                            className="px-4 py-1.5 rounded bg-[#0369a1] hover:bg-[#075985] text-white font-bold"
                          >
                            {reviewSubmitting ? "Đang gửi..." : "Gửi Đánh Giá"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Nút 1: Nhập Tỷ Số & Kết toán ELO (chỉ khi chưa kết toán) */}
                          {!isDone ? (
                            <button
                              type="button"
                              onClick={() => {
                                setScoringPost(post);
                                setScoreA(post.scoreA ?? 0);
                                setScoreB(post.scoreB ?? 0);
                              }}
                              className="px-3 py-1.5 rounded-md text-[13px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs"
                            >
                              <span>Nhập tỷ số & ELO</span>
                            </button>
                          ) : (
                            <span className="px-3 py-1.5 rounded-md text-[13px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                              Đã kết toán kết quả
                            </span>
                          )}

                          {/* Nút 2: Chat Nóng 2 Đội */}
                          <button
                            type="button"
                            onClick={() => setChatPostId(chatPostId === post.id ? null : post.id)}
                            className={`px-3 py-1.5 rounded-md text-[13px] font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                              chatPostId === post.id
                                ? "bg-[#0369a1] text-white border-[#0369a1]"
                                : "bg-sky-50 hover:bg-sky-100 text-[#0369a1] border-sky-300"
                            }`}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{chatPostId === post.id ? "Đóng Chat" : "Trao Đổi Nhanh"}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Nút 3: Đánh giá Fair-play */}
                          <button
                            type="button"
                            onClick={() => {
                              setReviewPost(post);
                              setReviewStars(5);
                              setReviewOnTime(true);
                              setReviewFairPlay(true);
                              setReviewSportsmanship(true);
                              setReviewComment("");
                            }}
                            className="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13px] font-bold flex items-center gap-1.5 border border-slate-300 cursor-pointer"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500" />
                            <span>Đánh giá Fair-play</span>
                          </button>

                          {/* Nút 4: Hủy / Rút khỏi kèo (popup xác nhận, chỉ khi chưa xong trận) */}
                          {!isDone && isParticipant && (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelPostId(post.id)}
                              className="px-3 py-1.5 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-semibold cursor-pointer"
                            >
                              {isCreator ? "Hủy kèo" : "Rút khỏi kèo"}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Popup xác nhận ghép kèo / nhận chân SOS (portal lên body, z-[120]) */}
      {acceptingPost &&
        typeof document !== "undefined" &&
        createPortal(
          (() => {
            const isSos = acceptingPost.postType === "SOS_GUEST";
            const hostElo = Number(acceptingPost.eloRating ?? 1200);
            const hostRank = getEloRankInfo(hostElo);
            const myElo = Number(user?.eloRating ?? 1200);
            const myRank = getEloRankInfo(myElo);
            const fee = Number(acceptingPost.estimatedFee ?? 50000);
            const paymentLabel =
              acceptingPost.paymentModel === "SPLIT_EQUAL"
                ? "Chia đôi 50/50"
                : acceptingPost.paymentModel === "LOSER_PAYS"
                ? "Đội thua chịu 100%"
                : "Chủ kèo bao trọn";
            const hostKit = acceptingPost.homeKitColor || "Đỏ";

            return (
              <div
                className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto t-backdrop-in"
                onClick={() => !accepting && setAcceptingPost(null)}
              >
                <form
                  onSubmit={handleAcceptPost}
                  onClick={(ev) => ev.stopPropagation()}
                  className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[88vh] overflow-y-auto t-modal-in"
                >
                  {/* Header */}
                  <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900">
                        {isSos
                          ? "Xác nhận tham gia bổ sung"
                          : "Xác nhận ghép kèo giao hữu"}
                      </h3>
                      <p className="text-[13px] text-slate-500 mt-0.5">
                        {isSos
                          ? `Bổ sung vị trí ${positionLabel(acceptingPost.neededPosition)} cùng ${acceptingPost.teamName}`
                          : "Kiểm tra thông tin đối thủ, màu áo và thỏa thuận trước khi chốt"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => !accepting && setAcceptingPost(null)}
                      aria-label="Đóng"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* VS Comparison Card */}
                    {!isSos ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: getKitHex(hostKit) }}
                              title={`Áo ${hostKit}`}
                            />
                            <span className="text-[13px] text-slate-500 font-medium">
                              Đội nhà
                            </span>
                          </div>
                          <div className="font-bold text-slate-900 text-sm line-clamp-2">
                            {acceptingPost.teamName}
                          </div>
                          <div className="text-[13px] text-slate-600 tabular-nums">
                            {hostElo} ELO · {hostRank.name}
                          </div>
                          <div className="text-[13px] text-slate-500 tabular-nums">
                            Áo {hostKit} · Thắng {acceptingPost.winRate ?? 0}%
                          </div>
                        </div>

                        <div className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[#0369a1] font-extrabold text-[13px] shadow-2xs">
                          VS
                        </div>

                        <div className="min-w-0 space-y-1 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-[13px] text-slate-500 font-medium">
                              Đội bạn
                            </span>
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: getKitHex(acceptAwayKitColor) }}
                              title={`Áo ${acceptAwayKitColor}`}
                            />
                          </div>
                          <div className="font-bold text-slate-900 text-sm line-clamp-2">
                            {acceptOpponentTeam.trim() || `FC ${userName}`}
                          </div>
                          <div className="text-[13px] text-slate-600 tabular-nums">
                            {myElo} ELO · {myRank.name}
                          </div>
                          <div className="text-[13px] text-slate-500 tabular-nums">
                            Áo {acceptAwayKitColor}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-rose-50/60 border border-rose-200 p-4 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-bold text-slate-900 text-sm">
                            {acceptingPost.teamName}
                          </div>
                          <div className="text-[13px] text-rose-700 font-medium">
                            Cần gấp {Math.max(1, (acceptingPost.neededCount || 1) - (acceptingPost.joinedCount || 0))} người · {positionLabel(acceptingPost.neededPosition)}
                          </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-white border border-rose-200 text-rose-700 font-bold text-[13px] shrink-0">
                          SOS
                        </span>
                      </div>
                    )}

                    {/* Match Summary Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
                      <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                        <MapPin className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-slate-500">Địa điểm</div>
                          <div className="font-semibold text-slate-900 line-clamp-2">
                            {acceptingPost.pitchName || "Chưa rõ cụm sân"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                        <Clock className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-slate-500">Giờ thi đấu</div>
                          <div className="font-semibold text-slate-900">
                            {acceptingPost.matchTime || "Thỏa thuận"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                        <Users className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-slate-500">Chi phí sân</div>
                          <div className="font-semibold text-slate-900 tabular-nums">
                            {fee.toLocaleString("vi-VN")}đ/người · {paymentLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-slate-500">Tính chất & Trọng tài</div>
                          <div className="font-semibold text-slate-900">
                            {acceptingPost.matchStyle === "NHIET_HUYET" ? "Nhiệt huyết" : "Dưỡng sinh"}
                            {" · "}
                            {acceptingPost.refereeOption === "THUE_TRONG_TAI"
                              ? "Thuê trọng tài"
                              : "Tự bắt"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Team & Contact Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          {isSos ? "Tên / Biệt danh của bạn *" : "Tên đội nhận kèo *"}
                        </label>
                        <input
                          type="text"
                          required
                          value={acceptOpponentTeam}
                          onChange={(e) => setAcceptOpponentTeam(e.target.value)}
                          placeholder={isSos ? "VD: Minh Anh (Tiền đạo)" : "VD: FC Sông Hàn"}
                          className={`w-full bg-white px-3 py-2 rounded-lg border text-sm focus:outline-none ${
                            acceptErrors.opponentTeam
                              ? "border-rose-400 focus:border-rose-500"
                              : "border-slate-300 focus:border-[#0369a1]"
                          }`}
                        />
                        {acceptErrors.opponentTeam && (
                          <p className="text-[13px] text-rose-600 font-medium mt-1">
                            {acceptErrors.opponentTeam}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          Số điện thoại Zalo liên hệ *
                        </label>
                        <input
                          type="tel"
                          required
                          value={acceptOpponentPhone}
                          onChange={(e) => setAcceptOpponentPhone(e.target.value)}
                          placeholder="0905..."
                          className={`w-full bg-white px-3 py-2 rounded-lg border text-sm font-mono focus:outline-none ${
                            acceptErrors.opponentPhone
                              ? "border-rose-400 focus:border-rose-500"
                              : "border-slate-300 focus:border-[#0369a1]"
                          }`}
                        />
                        {acceptErrors.opponentPhone && (
                          <p className="text-[13px] text-rose-600 font-medium mt-1">
                            {acceptErrors.opponentPhone}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Visual Jersey Color Picker */}
                    {!isSos && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="text-[13px] font-semibold text-slate-700">
                            Chọn màu áo đội bạn
                          </label>
                          <span className="text-[13px] text-slate-500">
                            Khác màu áo đội nhà ({hostKit})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {KIT_COLORS.map((c) => {
                            const clashing = isKitClashing(hostKit, c);
                            const selected = acceptAwayKitColor === c && !clashing;
                            return (
                              <button
                                key={c}
                                type="button"
                                disabled={clashing}
                                onClick={() => setAcceptAwayKitColor(c)}
                                title={
                                  clashing
                                    ? `Trùng tông màu áo với đội nhà (${hostKit})`
                                    : `Chọn áo ${c}`
                                }
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[13px] font-semibold transition-colors ${
                                  clashing
                                    ? "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed line-through opacity-70"
                                    : selected
                                    ? "bg-sky-50 text-[#0369a1] border-[#0369a1] ring-1 ring-[#0369a1] cursor-pointer"
                                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer"
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                  style={{ backgroundColor: getKitHex(c) }}
                                />
                                <span>{c}</span>
                              </button>
                            );
                          })}
                        </div>
                        {acceptErrors.kitColor && (
                          <p className="text-[13px] text-rose-600 font-medium flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{acceptErrors.kitColor}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {/* Match Traits Strip */}
                    {!isSos && (
                      <div className="flex flex-wrap gap-2 text-[13px] text-slate-600">
                        <span className="px-2.5 py-1 rounded-md bg-slate-100">
                          Độ tuổi:{" "}
                          <strong className="text-slate-800">
                            {acceptingPost.ageGroup === "U20_U25"
                              ? "U20 - U25"
                              : acceptingPost.ageGroup === "U35_PLUS"
                              ? "U35+ Lão tướng"
                              : "U25 - U35"}
                          </strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-slate-100">
                          Nước uống:{" "}
                          <strong className="text-slate-800">
                            {acceptingPost.waterOption === "TU_MANG"
                              ? "Đội tự mang"
                              : "Chia thùng nước"}
                          </strong>
                        </span>
                      </div>
                    )}

                    {/* Optional Note */}
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                        Lời nhắn cho đội trưởng (tùy chọn)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={200}
                        value={acceptNote}
                        onChange={(e) => setAcceptNote(e.target.value)}
                        placeholder="VD: Đội mình đến sớm 10 phút, nhờ chủ sân chuẩn bị sẵn bóng..."
                        className="w-full bg-white px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0369a1] resize-none"
                      />
                    </div>

                    {/* Cảnh báo kiểm tra trùng giờ thi đấu */}
                    {loadingConflictCheck ? (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[13px] text-slate-600 flex items-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin text-[#0369a1] shrink-0" />
                        <span>Đang kiểm tra trùng lịch thi đấu của bạn...</span>
                      </div>
                    ) : acceptScheduleConflicts.length > 0 ? (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5 text-[13px]">
                        <div className="flex items-start gap-2 text-amber-900">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="font-bold">
                              Cảnh báo: phát hiện {acceptScheduleConflicts.length} lịch bị trùng giờ!
                            </p>
                            <ul className="space-y-1 text-amber-800">
                              {acceptScheduleConflicts.map((cf, i) => (
                                <li key={i} className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 font-semibold">
                                    {cf.kind}
                                  </span>
                                  <span className="font-medium text-slate-900">{cf.title}</span>
                                  <span className="font-mono text-amber-900">· {cf.when}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        <label className="flex items-start gap-2 pt-2 border-t border-amber-200 text-amber-950 font-semibold cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={acceptConflictAck}
                            onChange={(e) => setAcceptConflictAck(e.target.checked)}
                            className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                          />
                          <span>Tôi đã biết bị trùng giờ và vẫn muốn nhận kèo này.</span>
                        </label>
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[13px] text-emerald-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Không trùng với lịch đặt sân hoặc kèo đã nhận.</span>
                      </div>
                    )}

                    {/* Fair-play Commitment */}
                    <label className="flex items-start gap-2.5 text-[13px] text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={acceptFairPlay}
                        onChange={(e) => setAcceptFairPlay(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#0369a1] shrink-0"
                      />
                      <span>
                        Cam kết đúng giờ, mặc đúng màu áo đã chọn và thi đấu{" "}
                        <strong>Fair-play</strong> cùng {acceptingPost.teamName}.
                      </span>
                    </label>
                  </div>

                  {/* Footer */}
                  <div className="sticky bottom-0 bg-white border-t border-slate-100 px-5 py-3.5 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={accepting}
                      onClick={() => setAcceptingPost(null)}
                      className="px-4 py-2 rounded-lg bg-white border border-slate-300 font-semibold text-[13px] text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={accepting || !isAcceptValid}
                      className={`px-5 py-2 rounded-lg text-white font-bold text-sm flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSos
                          ? "bg-rose-600 hover:bg-rose-700"
                          : "bg-[#0369a1] hover:bg-[#075985]"
                      }`}
                    >
                      {accepting ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : isSos ? (
                        <UserCheck className="w-4 h-4" />
                      ) : (
                        <Zap className="w-4 h-4" />
                      )}
                      <span>
                        {accepting
                          ? "Đang xác nhận..."
                          : isSos
                          ? "Xác Nhận Tham Gia"
                          : "Chốt Kèo Ngay"}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            );
          })(),
          document.body
        )}

      {/* Popup xác nhận hủy / rút khỏi kèo giao hữu */}
      {(() => {
        const allAvailablePosts = [...posts, ...matchedPosts];
        const targetPost =
          confirmCancelPostId !== null
            ? allAvailablePosts.find((p) => p.id === confirmCancelPostId)
            : null;
        const isPostCreator = targetPost
          ? Boolean(
              (targetPost.creatorId && user?.id && String(targetPost.creatorId) === String(user.id)) ||
                (myPhoneClean &&
                  String(targetPost.captainPhone || "").replace(/\D/g, "") === myPhoneClean)
            )
          : false;
        return (
          <ConfirmModal
            open={Boolean(targetPost)}
            title={isPostCreator ? "Hủy bài kèo này?" : "Rút khỏi kèo này?"}
            message={
              targetPost ? (
                <>
                  {isPostCreator ? (
                    <>
                      Bài kèo của đội <strong>{targetPost.teamName}</strong> sẽ bị hủy khỏi Chợ kèo.
                    </>
                  ) : (
                    <>
                      Bạn chắc chắn muốn rút khỏi kèo với đội <strong>{targetPost.teamName}</strong>?
                    </>
                  )}
                </>
              ) : null
            }
            confirmLabel={isPostCreator ? "Xác nhận hủy" : "Rút khỏi kèo"}
            danger
            busy={targetPost ? cancellingPostId === targetPost.id : false}
            onCancel={() => setConfirmCancelPostId(null)}
            onConfirm={() => {
              if (targetPost) handleCancelPost(targetPost);
            }}
          />
        );
      })()}

      {/* Popup Hồ sơ người đại diện (Portal, chuẩn transitions.dev) */}
      {captainProfilePost && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs t-backdrop-in overflow-y-auto"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeCaptainProfile();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hồ sơ người đại diện"
            className="t-modal-in w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h3 className="text-[16px] font-bold text-slate-900 truncate">
                  {captainProfileData?.fullName || captainProfilePost.captainName || "Người đại diện"}
                </h3>
                <p className="text-[13px] text-slate-500 truncate">
                  Đại diện đội {captainProfilePost.teamName}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCaptainProfile}
                aria-label="Đóng hồ sơ"
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-[14px]">
              {captainProfileLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-slate-500 text-[13px]">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0369a1]" />
                  <span>Đang tải hồ sơ...</span>
                </div>
              ) : (() => {
                const capElo = captainProfileData?.eloRating ?? captainProfilePost.eloRating ?? 1200;
                const capRank = getEloRankInfo(capElo);
                return (
                  <>
                    <div className="flex flex-wrap gap-2 text-[13px]">
                      <span className={`px-2.5 py-1 rounded-full border font-semibold ${capRank.badgeClass}`}>
                        {capRank.name} · {capElo} ELO
                      </span>
                      {captainProfileData?.position && (
                        <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-slate-700 font-medium">
                          {captainProfileData.position}
                        </span>
                      )}
                      {captainProfileData?.jerseyNumber && (
                        <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-slate-700 font-mono">
                          Áo #{captainProfileData.jerseyNumber}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[13px]">
                      {captainProfileData?.currentClub && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Câu lạc bộ</span>
                          <strong className="text-slate-900">{captainProfileData.currentClub}</strong>
                        </div>
                      )}
                      {captainProfileData?.area && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Khu vực</span>
                          <strong className="text-slate-900">{captainProfileData.area}</strong>
                        </div>
                      )}
                      {captainProfileData?.dominantFoot && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Chân thuận</span>
                          <strong className="text-slate-900">{captainProfileData.dominantFoot}</strong>
                        </div>
                      )}
                      {captainProfilePost.captainPhone && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Liên hệ</span>
                          <a
                            href={`tel:${captainProfilePost.captainPhone}`}
                            className="font-mono font-semibold text-[#0369a1] hover:underline"
                          >
                            {captainProfilePost.captainPhone}
                          </a>
                        </div>
                      )}
                    </div>

                    {Array.isArray(captainProfileData?.recentMatches) && captainProfileData.recentMatches.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[13px] font-bold text-slate-800">Lịch sử thi đấu gần nhất</p>
                        <div className="space-y-1.5">
                          {captainProfileData.recentMatches.slice(0, 5).map((rm: any, idx: number) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px]"
                            >
                              <span className="truncate text-slate-700">
                                {rm.teamA} vs {rm.teamB}
                              </span>
                              <span className="font-mono font-bold text-slate-900 shrink-0">
                                {rm.scoreA} - {rm.scoreB}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              {captainProfilePost.captainPhone && (
                <a
                  href={`tel:${captainProfilePost.captainPhone}`}
                  className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold"
                >
                  Gọi điện
                </a>
              )}
              <button
                type="button"
                onClick={closeCaptainProfile}
                className="px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
