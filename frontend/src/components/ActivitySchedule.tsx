"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  MapPin,
  Trophy,
  RefreshCw,
  CheckCircle2,
  X,
  Copy,
  Navigation,
  AlertTriangle,
  Bell,
  Users,
  Check,
  Search,
} from "lucide-react";
import { API_BASE_URL, apiRequest, fetchWithTimeout } from "@/lib/api";
import { ConfirmModal } from "./admin/AdminUI";
import { pitchTypeLabel } from "@/lib/pitchLabels";
import { isPastDay } from "@/lib/dateUtils";
import {
  sendHandoverReminderApi,
  getBookingAttendanceApi,
  voteBookingAttendanceApi,
  removeBookingAttendanceApi,
  type BookingAttendanceItem,
} from "@/lib/pitchService";
import CustomSelect from "@/components/CustomSelect";
import { UserCheck, UserX, UserMinus, Plus } from "lucide-react";
import {
  fetchTournaments,
  type Tournament,
  type TournamentBracketData,
} from "@/lib/tournamentService";

interface ActivityScheduleProps {
  user?: any;
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
  onOpenBracket?: (tournamentId: number | string) => void;
}

type MatchRow = {
  key: string;
  matchId: string;
  roundName: string;
  tournamentId: number;
  tournamentTitle: string;
  teamA: string;
  teamB: string;
  formA?: string;
  recordA?: string;
  formB?: string;
  recordB?: string;
  scoreA?: number;
  scoreB?: number;
  status: string;
  matchDate?: string;
  timeSlot?: string;
  pitchName?: string;
  startAt?: Date;
};

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const money = (n?: number | null) => `${(n ?? 0).toLocaleString("vi-VN")}đ`;

function parseStart(date?: string, slot?: string): Date | undefined {
  if (!date) return undefined;
  const hhmm = /(\d{1,2}):(\d{2})/.exec(slot ?? "");
  const d = new Date(`${date}T${hhmm ? `${hhmm[1].padStart(2, "0")}:${hhmm[2]}` : "00:00"}:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function parseSlotRange(dateStr?: string, slotStr?: string): { start?: Date; end?: Date } {
  if (!dateStr || !slotStr) return {};
  const m = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/.exec(slotStr);
  if (!m) {
    const s = parseStart(dateStr, slotStr);
    return { start: s, end: s ? new Date(s.getTime() + 120 * 60000) : undefined };
  }
  const start = new Date(`${dateStr}T${m[1].padStart(2, "0")}:${m[2]}:00`);
  const end = new Date(`${dateStr}T${m[3].padStart(2, "0")}:${m[4]}:00`);
  return {
    start: Number.isNaN(start.getTime()) ? undefined : start,
    end: Number.isNaN(end.getTime()) ? undefined : end,
  };
}

function prettyDate(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export const ActivitySchedule: React.FC<ActivityScheduleProps> = ({
  user,
  onNavigateTab,
  onOpenBracket,
}) => {
  const [activeFilter, setActiveFilter] = useState<
    "bookings" | "upcoming" | "tournaments" | "matchmaking" | "history"
  >("bookings");

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [myBookings, setMyBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedMatchKey, setSelectedMatchKey] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [bookingFilter, setBookingFilter] = useState<"ALL" | "UPCOMING" | "PAST" | "CANCELLED">("ALL");
  const [bookingSearch, setBookingSearch] = useState<string>("");
  const [bookingSort, setBookingSort] = useState<"SOONEST" | "LATEST" | "PRICE_DESC">("SOONEST");

  // SOS Mượn Chân state
  const [sosBookingId, setSosBookingId] = useState<number | null>(null);
  const [sosPosition, setSosPosition] = useState<string>("BAT_KY");
  const [sosCount, setSosCount] = useState<number>(1);
  const [sosFeeModel, setSosFeeModel] = useState<string>("HOST_COVER");
  const [sosFeeAmount, setSosFeeAmount] = useState<number>(30000);
  const [sosNote, setSosNote] = useState<string>("");
  const [sosPosting, setSosPosting] = useState<boolean>(false);
  const [sosSuccessId, setSosSuccessId] = useState<number | null>(null);

  // Handover reminder state
  const [sendingReminderId, setSendingReminderId] = useState<number | null>(null);
  const [reminderSent, setReminderSent] = useState<boolean>(false);

  // Điểm danh quân số ca đá state
  const [attendanceBookingId, setAttendanceBookingId] = useState<number | null>(null);
  const [attendanceMap, setAttendanceMap] = useState<Record<number, BookingAttendanceItem[]>>({});
  const [attendanceLoadingId, setAttendanceLoadingId] = useState<number | null>(null);
  const [newPlayerName, setNewPlayerName] = useState<string>("");
  const [newPlayerStatus, setNewPlayerStatus] = useState<"GOING" | "MAYBE" | "ABSENT">("GOING");
  const [votingBookingId, setVotingBookingId] = useState<number | null>(null);

  const loadAttendance = async (bookingId: number) => {
    try {
      setAttendanceLoadingId(bookingId);
      const list = await getBookingAttendanceApi(bookingId);
      setAttendanceMap((prev) => ({ ...prev, [bookingId]: list }));
    } catch (e) {
      console.warn("Lỗi tải điểm danh:", e);
    } finally {
      setAttendanceLoadingId(null);
    }
  };

  const handleToggleAttendance = (bookingId: number) => {
    if (attendanceBookingId === bookingId) {
      setAttendanceBookingId(null);
    } else {
      setAttendanceBookingId(bookingId);
      if (!attendanceMap[bookingId]) {
        loadAttendance(bookingId);
      }
    }
  };

  const handleVoteAttendance = async (
    bookingId: number,
    playerName: string,
    status: "GOING" | "MAYBE" | "ABSENT",
    playerPhone?: string
  ) => {
    if (!playerName.trim()) return;
    try {
      setVotingBookingId(bookingId);
      const res = await voteBookingAttendanceApi(bookingId, {
        playerName: playerName.trim(),
        playerPhone: playerPhone || user?.phone || "",
        status,
      });
      setAttendanceMap((prev) => ({ ...prev, [bookingId]: res.attendance }));
      const statusLabel =
        status === "GOING"
          ? "Chắc chắn đi đá"
          : status === "MAYBE"
          ? "50/50 chưa chắc"
          : "Báo bận vắng";
      setNotice(`✓ Đã điểm danh cho "${playerName.trim()}": ${statusLabel}`);
      setTimeout(() => setNotice(null), 3000);
    } catch (e: any) {
      setNotice(e?.message || "Lỗi khi điểm danh");
    } finally {
      setVotingBookingId(null);
    }
  };

  const handleRemoveAttendance = async (bookingId: number, playerName: string) => {
    try {
      setVotingBookingId(bookingId);
      const res = await removeBookingAttendanceApi(bookingId, playerName);
      setAttendanceMap((prev) => ({ ...prev, [bookingId]: res.attendance }));
      setNotice(`✓ Đã xóa "${playerName}" khỏi bảng điểm danh.`);
      setTimeout(() => setNotice(null), 3000);
    } catch (e: any) {
      setNotice(e?.message || "Lỗi xóa cầu thủ");
    } finally {
      setVotingBookingId(null);
    }
  };

  const getPitchCapacity = (courtName?: string, courtType?: string) => {
    const raw = `${courtName || ""} ${courtType || ""}`.toLowerCase();
    if (raw.includes("11")) return 22;
    if (raw.includes("7")) return 14;
    return 10; // Sân 5 / Futsal
  };

  // Live timer tick every second
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const cancelMyBooking = async (b: any) => {
    try {
      setCancellingId(b.id);
      const res = await apiRequest<any>(`/api/v1/pitches/bookings/${b.id}/cancel-by-customer`, {
        method: "POST",
        body: JSON.stringify({ reason: "Người đặt tự hủy từ màn Vé của tôi" }),
      });
      setNotice(res?.message || `Đã hủy vé ${b.code}. Khung giờ đã mở lại.`);
      await load();
    } catch (e: any) {
      setNotice(e?.message || "Không hủy được vé. Vui lòng thử lại.");
    } finally {
      setCancellingId(null);
      setConfirmCancelId(null);
    }
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ts, ps] = await Promise.all([
        fetchTournaments().catch(() => [] as Tournament[]),
        fetchWithTimeout(`${API_BASE_URL}/api/v1/community/matchmaking-posts`)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [] as any[]),
      ]);
      setTournaments(ts);
      setPosts(Array.isArray(ps) ? ps : []);

      const phone = (user?.phone ?? "").toString().replace(/\s/g, "");
      if (phone.length >= 8) {
        const bs = await apiRequest<any[]>(
          `/api/v1/pitches/bookings/search?query=${encodeURIComponent(phone)}`
        )
          .then((r) => (Array.isArray(r) ? r : []))
          .catch(() => [] as any[]);
        setMyBookings(Array.isArray(bs) ? bs : []);
      } else {
        setMyBookings([]);
      }
    } catch (e: any) {
      setLoadError(e?.message || "Không tải được dữ liệu từ máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.phone]);

  const allMatches = useMemo<MatchRow[]>(() => {
    const rows: MatchRow[] = [];
    for (const t of tournaments) {
      if (!t.bracketJson) continue;
      let b: TournamentBracketData | null = null;
      try {
        const p = JSON.parse(t.bracketJson) as TournamentBracketData;
        b = p && Array.isArray(p.rounds) ? p : null;
      } catch {
        b = null;
      }
      if (!b) continue;
      for (const r of b.rounds) {
        for (const m of r.matches) {
          if (!m.teamA || !m.teamB || m.status === "BYE") continue;
          rows.push({
            key: `t${t.id}-${m.matchId}`,
            matchId: m.matchId,
            roundName: r.name,
            tournamentId: t.id,
            tournamentTitle: t.title,
            teamA: m.teamA.name,
            teamB: m.teamB.name,
            formA: m.teamA.form ?? "",
            recordA: m.teamA.record ?? "0-0-0",
            formB: m.teamB.form ?? "",
            recordB: m.teamB.record ?? "0-0-0",
            scoreA: m.scoreA,
            scoreB: m.scoreB,
            status: m.status ?? "SCHEDULED",
            matchDate: m.matchDate,
            timeSlot: m.timeSlot,
            pitchName: m.pitchName ?? t.pitchName ?? t.location ?? undefined,
            startAt: parseStart(m.matchDate, m.timeSlot),
          });
        }
      }
    }
    return rows.sort((a, b) => (a.startAt?.getTime() ?? Infinity) - (b.startAt?.getTime() ?? Infinity));
  }, [tournaments]);

  const upcoming = useMemo(
    () => allMatches.filter((m) => m.status !== "DONE" && (m.startAt ? m.startAt.getTime() > now.getTime() : true)),
    [allMatches, now]
  );
  const doneMatches = useMemo(() => allMatches.filter((m) => m.status === "DONE"), [allMatches]);
  const matchedPosts = useMemo(() => posts.filter((p: any) => p.status === "MATCHED"), [posts]);

  // Vé đặt sân hôm nay hoặc sắp diễn ra gần nhất để đếm ngược
  const todayActiveBooking = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayList = myBookings.filter(
      (b) => b.status !== "CANCELLED" && b.bookingDate === todayStr
    );
    if (todayList.length > 0) return todayList[0];
    const upcomingList = myBookings
      .filter((b) => b.status !== "CANCELLED" && !isPastDay(b.bookingDate))
      .sort((a, b) => (a.bookingDate || "").localeCompare(b.bookingDate || ""));
    return upcomingList[0] || null;
  }, [myBookings]);

  // Tính toán đếm ngược ca đá & tiến độ
  const countdownData = useMemo(() => {
    if (!todayActiveBooking) return null;
    const { start, end } = parseSlotRange(todayActiveBooking.bookingDate, todayActiveBooking.timeSlot);
    if (!start || !end) return null;

    const startMs = start.getTime();
    const endMs = end.getTime();
    const nowMs = now.getTime();

    const isUpcoming = nowMs < startMs;
    const isPlaying = nowMs >= startMs && nowMs < endMs;
    const isOverdue = nowMs >= endMs;

    let targetMs = isUpcoming ? startMs - nowMs : isPlaying ? endMs - nowMs : nowMs - endMs;
    if (targetMs < 0) targetMs = 0;

    const totalSeconds = Math.floor(targetMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const timeFormatted = `${hours > 0 ? `${String(hours).padStart(2, "0")}:` : ""}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

    const totalDurationMs = Math.max(1, endMs - startMs);
    const elapsedMs = Math.max(0, nowMs - startMs);
    const progressPercent = Math.min(100, Math.max(0, (elapsedMs / totalDurationMs) * 100));
    const isNearEnd = isPlaying && endMs - nowMs <= 10 * 60 * 1000;

    return {
      booking: todayActiveBooking,
      start,
      end,
      isUpcoming,
      isPlaying,
      isOverdue,
      isNearEnd,
      timeFormatted,
      progressPercent,
      minutesLeft: Math.floor((endMs - nowMs) / 60000),
    };
  }, [todayActiveBooking, now]);

  const handlePostSosFromBooking = async (b: any) => {
    try {
      setSosPosting(true);
      const teamName = b.customerName ? `FC ${b.customerName}` : (user?.fullName || "FC Đội Nhà");
      const pitchName = pitchTypeLabel(b.courtName) || b.courtType || "Sân bóng";
      const matchTime = `${b.timeSlot} ngày ${prettyDate(b.bookingDate)}`;
      const note = sosNote.trim() || `Cần bổ sung người cho ca đấu ${b.timeSlot} tại ${pitchName}.`;

      await apiRequest<any>("/api/v1/community/matchmaking-posts", {
        method: "POST",
        body: JSON.stringify({
          teamName,
          captainName: user?.fullName || b.customerName || "Đội trưởng",
          captainPhone: user?.phone || b.customerPhone || "",
          pitchName,
          address: "",
          matchTime,
          pitchType: b.courtType || "SAN_7",
          paymentModel: sosFeeModel,
          estimatedFee: sosFeeModel === "HOST_COVER" ? 0 : sosFeeAmount,
          note,
          postType: "SOS_GUEST",
          neededPosition: sosPosition,
          neededCount: sosCount,
        }),
      });

      setSosSuccessId(b.id);
      setNotice(`Đã phát tin SOS bổ sung người lên Chợ Kèo cho ca ${b.timeSlot}.`);
      setTimeout(() => setNotice(null), 4000);
      setSosBookingId(null);
    } catch (err: any) {
      setNotice(err?.message || "Lỗi khi phát tin SOS. Vui lòng thử lại.");
    } finally {
      setSosPosting(false);
    }
  };

  const handleSendHandoverReminder = async (b: any) => {
    try {
      setSendingReminderId(b.id);
      await sendHandoverReminderApi(b.id);
      setReminderSent(true);
      setNotice("Đã gửi lời nhắc bàn giao sân đến đội và chủ sân.");
      setTimeout(() => {
        setNotice(null);
        setReminderSent(false);
      }, 4000);
    } catch (err: any) {
      setNotice(err?.message || "Lỗi gửi nhắc nhở. Vui lòng thử lại.");
    } finally {
      setSendingReminderId(null);
    }
  };

  const filterTabs: { id: typeof activeFilter; label: string; count: number }[] = [
    { id: "bookings", label: "Vé Đặt Sân Của Tôi", count: myBookings.length },
    { id: "upcoming", label: "Lịch Đấu Sắp Tới", count: upcoming.length },
    { id: "tournaments", label: "Tất Cả Trận Giải", count: allMatches.length },
    { id: "matchmaking", label: "Kèo Đã Ghép", count: matchedPosts.length },
    { id: "history", label: "Kết Quả Đã Đá", count: doneMatches.length },
  ];

  const dateBox = (m: MatchRow) => {
    const d = m.startAt ?? (m.matchDate ? new Date(`${m.matchDate}T00:00:00`) : null);
    if (!d) return { top: "Lịch", num: "—", bot: m.timeSlot?.slice(0, 5) || "—" };
    return {
      top: WEEKDAY[d.getDay()],
      num: String(d.getDate()),
      bot: m.timeSlot?.slice(0, 5) || d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
    };
  };

  const visibleMatches =
    activeFilter === "upcoming"
      ? upcoming
      : activeFilter === "tournaments"
      ? allMatches
      : activeFilter === "history"
      ? doneMatches
      : [];

  return (
    <div className="w-full space-y-4 pb-12 text-slate-900">
      {/* 1. UNIFIED HEADER & TABS */}
      <section className="bg-white border border-slate-300 rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Vé Đặt Sân & Lịch Thi Đấu
            </h1>
            <p className="text-[14px] text-slate-600 mt-1">
              Tra cứu vé đặt sân của bạn, lịch thi đấu giải và các kèo giao hữu đã chốt.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white text-slate-800 text-[14px] font-bold hover:bg-slate-50 border border-slate-300 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#0369a1] ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Đang tải..." : "Làm mới"}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab && onNavigateTab("booking")}
              className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              <span>+ Đặt Sân Mới</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveFilter(t.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-[14px] font-bold border transition-colors cursor-pointer ${
                activeFilter === t.id
                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-2 py-0.5 rounded text-[13px] font-mono font-bold ${
                  activeFilter === t.id ? "bg-white/20 text-white" : "bg-white text-slate-700 border border-slate-200"
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>
      </section>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-[14px] font-bold flex items-center justify-between gap-2 animate-fade-in">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* WIDGET: ĐỒNG HỒ ĐẾM NGƯỢC CA ĐÁ & NHẮC TRẢ SÂN VĂN MINH */}
      {countdownData && (
        <section className={`p-4 sm:p-5 rounded-lg border transition-colors ${
          countdownData.isNearEnd
            ? "bg-amber-50/70 border-amber-300"
            : countdownData.isOverdue
            ? "bg-rose-50/70 border-rose-300"
            : countdownData.isPlaying
            ? "bg-sky-50/60 border-sky-300"
            : "bg-white border-slate-300"
        }`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2.5 py-0.5 rounded text-[13px] font-bold border ${
                  countdownData.isNearEnd
                    ? "bg-amber-100 text-amber-900 border-amber-300"
                    : countdownData.isOverdue
                    ? "bg-rose-100 text-rose-800 border-rose-300"
                    : countdownData.isPlaying
                    ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                    : "bg-sky-100 text-sky-900 border-sky-300"
                }`}>
                  {countdownData.isNearEnd
                    ? "Sắp hết ca (Dưới 10 phút)"
                    : countdownData.isOverdue
                    ? "Đã quá giờ ca đá"
                    : countdownData.isPlaying
                    ? "🟢 Đang trong ca thi đấu"
                    : "Sắp đến giờ bóng lăn"}
                </span>
                <span className="font-bold text-slate-800 text-[14px]">
                  {pitchTypeLabel(countdownData.booking.courtName) || countdownData.booking.courtName} • {countdownData.booking.timeSlot}
                </span>
                <span className="text-[13px] text-slate-500 font-mono">
                  ({prettyDate(countdownData.booking.bookingDate)})
                </span>
              </div>

              <p className="text-[14px] text-slate-600">
                {countdownData.isNearEnd
                  ? "Ca đá còn dưới 10 phút. Vui lòng thu dọn đồ đạc và bàn giao sân đúng giờ cho đội tiếp theo."
                  : countdownData.isOverdue
                  ? "Ca đá đã quá giờ quy định. Vui lòng bàn giao sân ngay để tránh phát sinh phụ phí."
                  : countdownData.isPlaying
                  ? "Trận đấu đang diễn ra. Chúc hai đội thi đấu an toàn và cống hiến."
                  : "Vé thi đấu sắp tới của bạn. Vui lòng có mặt trước 15 phút để khởi động và nhận sân."}
              </p>

              {/* Progress Bar for Active Match */}
              {countdownData.isPlaying && (
                <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full transition-colors duration-1000 ${
                      countdownData.isNearEnd ? "bg-amber-500" : "bg-[#0369a1]"
                    }`}
                    style={{ width: `${countdownData.progressPercent}%` }}
                  />
                </div>
              )}
            </div>

            {/* Live Timer Box & Quick Actions */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
              <div className="text-left sm:text-right">
                <span className="text-[13px] font-bold text-slate-500 block">
                  {countdownData.isUpcoming ? "Thời gian đếm ngược:" : countdownData.isPlaying ? "Thời gian ca còn lại:" : "Đã quá giờ:"}
                </span>
                <strong className={`font-mono text-2xl sm:text-3xl font-bold ${
                  countdownData.isNearEnd
                    ? "text-amber-700"
                    : countdownData.isOverdue
                    ? "text-rose-600"
                    : "text-[#0369a1]"
                }`}>
                  {countdownData.timeFormatted}
                </strong>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const msg = `LỜI NHẮC BÀN GIAO SÂN:\nSân: ${pitchTypeLabel(countdownData.booking.courtName) || countdownData.booking.courtName}\nCa thi đấu: ${countdownData.booking.timeSlot} (${prettyDate(countdownData.booking.bookingDate)})\nĐội ca sau đã có mặt chuẩn bị thi đấu. Quý khách vui lòng thu dọn và bàn giao sân đúng giờ. Xin cảm ơn.`;
                    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                      navigator.clipboard.writeText(msg);
                      setNotice("Đã sao chép lời nhắc bàn giao sân.");
                      setTimeout(() => setNotice(null), 3500);
                    }
                  }}
                  className="px-3 py-2 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-[13px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Copy className="w-4 h-4 text-slate-600" />
                  <span>Sao chép lời nhắc bàn giao</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendHandoverReminder(countdownData.booking)}
                  disabled={sendingReminderId === countdownData.booking.id || reminderSent}
                  className="px-3 py-2 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  <Bell className="w-4 h-4" />
                  <span>{reminderSent ? "Đã gửi nhắc nhở" : "Báo chuông nhắc trả sân"}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {loadError && (
        <p className="rounded-lg bg-rose-50 border border-rose-300 px-4 py-3 text-[14px] font-bold text-rose-700">
          {loadError}
        </p>
      )}

      {/* 2. TAB: MY BOOKINGS */}
      {activeFilter === "bookings" && (
        <section>
          {myBookings.length === 0 ? (
            <div className="rounded-lg bg-white border border-slate-300 p-8 text-center space-y-3">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-[15px] font-semibold text-slate-700">
                {user?.phone
                  ? "Bạn chưa có vé đặt sân nào."
                  : "Tài khoản chưa cập nhật số điện thoại nên chưa tra cứu được vé đặt sân."}
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab("booking")}
                className="px-4 py-2 rounded-md bg-[#0369a1] text-white text-[14px] font-bold"
              >
                Tìm & Đặt Sân Ngay
              </button>
            </div>
          ) : (() => {
            const nowLocal = new Date();
            const todayIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
            const nowMin = nowLocal.getHours() * 60 + nowLocal.getMinutes();

            const getStartMs = (b: any) => {
              const m = String(b.timeSlot || "").match(/(\d{1,2}):(\d{2})/);
              const hh = m ? String(m[1]).padStart(2, "0") : "00";
              const mm = m ? String(m[2]).padStart(2, "0") : "00";
              const t = new Date(`${b.bookingDate || "2099-12-31"}T${hh}:${mm}:00`).getTime();
              return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
            };

            const classify = (b: any): "UPCOMING" | "PAST" | "CANCELLED" => {
              if (String(b.status || "").toUpperCase() === "CANCELLED") return "CANCELLED";
              const m = String(b.timeSlot || "").match(/(\d{1,2}):(\d{2})/);
              const isPastToday =
                b.bookingDate === todayIso &&
                m !== null &&
                nowMin >= Number(m[1]) * 60 + Number(m[2]);
              const expired = isPastDay(b.bookingDate) || isPastToday;
              if ((String(b.status || "").toUpperCase() === "COMPLETED" || expired) && String(b.status || "").toUpperCase() !== "PLAYING") {
                return "PAST";
              }
              return "UPCOMING";
            };

            const bCounts = { ALL: myBookings.length, UPCOMING: 0, PAST: 0, CANCELLED: 0 };
            for (const b of myBookings) bCounts[classify(b)] += 1;

            const q = bookingSearch.trim().toLowerCase();
            const filteredBookings = myBookings
              .filter((b) => {
                if (bookingFilter !== "ALL" && classify(b) !== bookingFilter) return false;
                if (q) {
                  const hay = `${b.code || ""} ${b.pitchName || ""} ${b.courtName || ""} ${b.bookingDate || ""} ${b.timeSlot || ""}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              })
              .sort((a, b) => {
                if (bookingSort === "PRICE_DESC") {
                  return Number(b.totalPrice || 0) - Number(a.totalPrice || 0);
                }
                if (bookingSort === "LATEST") {
                  return getStartMs(b) - getStartMs(a);
                }
                // SOONEST (mặc định): Sắp đá lên ĐẦU (ca sớm nhất trước), rồi Đã qua ngày, cuối cùng Đã hủy
                const rank = { UPCOMING: 0, PAST: 1, CANCELLED: 2 };
                const ca = classify(a);
                const cb = classify(b);
                if (rank[ca] !== rank[cb]) return rank[ca] - rank[cb];
                if (ca === "UPCOMING") return getStartMs(a) - getStartMs(b);
                return getStartMs(b) - getStartMs(a);
              });

            return (
              <div className="space-y-4">
                {/* Thanh lọc + tìm kiếm + sắp xếp */}
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { key: "ALL", label: "Tất cả" },
                        { key: "UPCOMING", label: "Sắp đá" },
                        { key: "PAST", label: "Đã qua ngày" },
                        { key: "CANCELLED", label: "Đã hủy" },
                      ] as const
                    ).map((chip) => {
                      const active = bookingFilter === chip.key;
                      return (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => setBookingFilter(chip.key)}
                          className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                            active
                              ? "bg-[#0369a1] text-white border-[#0369a1]"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <span>{chip.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[13px] font-mono ${
                              active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {bCounts[chip.key]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-7 relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                        placeholder="Tìm mã vé (VS-...), tên sân hoặc ngày đá"
                        className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[13px] text-slate-900 outline-none focus:border-[#0369a1]"
                      />
                      {bookingSearch && (
                        <button
                          type="button"
                          onClick={() => setBookingSearch("")}
                          aria-label="Xóa từ khóa"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="sm:col-span-5">
                      <select
                        value={bookingSort}
                        onChange={(e) => setBookingSort(e.target.value as any)}
                        aria-label="Sắp xếp vé đặt sân"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-slate-800 outline-none focus:border-[#0369a1]"
                      >
                        <option value="SOONEST">Ưu tiên: Ca sớm nhất trước</option>
                        <option value="LATEST">Ngày đá mới nhất trước</option>
                        <option value="PRICE_DESC">Giá cao → thấp</option>
                      </select>
                    </div>
                  </div>
                </div>

                {filteredBookings.length === 0 ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-8 text-center space-y-2.5">
                    <p className="text-[14px] font-semibold text-slate-700">Không có vé nào khớp bộ lọc.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setBookingFilter("ALL");
                        setBookingSearch("");
                      }}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[13px] font-semibold text-slate-700 cursor-pointer"
                    >
                      Đặt lại bộ lọc
                    </button>
                  </div>
                ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBookings.map((b) => {
                const nowLocal = new Date();
                const todayIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
                const startMatch = String(b.timeSlot || "").match(/(\d{1,2}):(\d{2})/);
                const isSlotPastToday =
                  b.bookingDate === todayIso &&
                  startMatch !== null &&
                  nowLocal.getHours() * 60 + nowLocal.getMinutes() >=
                    Number(startMatch[1]) * 60 + Number(startMatch[2]);
                const isExpired = isPastDay(b.bookingDate) || isSlotPastToday;
                const started =
                  b.status === "PLAYING" || b.status === "COMPLETED" || isExpired;
                const canCancel =
                  b.status === "BOOKED" || b.status === "PENDING_PAYMENT" || b.status === "RESALE";
                const statusVi =
                  b.status === "CANCELLED"
                    ? "Đã hủy"
                    : b.status === "COMPLETED"
                    ? "Đã hoàn thành"
                    : isExpired && b.status !== "PLAYING"
                    ? "Đã qua ngày"
                    : b.status === "PENDING_PAYMENT"
                    ? "Chờ xác nhận cọc"
                    : b.status === "PLAYING"
                    ? "Đang thi đấu"
                    : "Đã đặt lịch";

                return (
                  <div
                    key={b.id}
                    className="rounded-lg bg-white border border-slate-300 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 truncate">
                          {pitchTypeLabel(b.courtName) || b.courtType || "Sân bóng"} • {b.timeSlot}
                        </h3>
                        <p className="text-[13px] text-slate-600 mt-0.5">
                          Ngày đá: <strong className="text-slate-900">{prettyDate(b.bookingDate)}</strong> • Mã vé:{" "}
                          <span className="font-mono font-bold text-[#0369a1]">{b.code}</span>
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[13px] font-bold border shrink-0 ${
                          b.status === "CANCELLED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : b.status === "COMPLETED" || (isExpired && b.status !== "PLAYING")
                            ? "bg-slate-100 text-slate-600 border-slate-300"
                            : b.status === "PENDING_PAYMENT"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                        }`}
                      >
                        {statusVi}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                      <div className="text-slate-700">
                        Tổng tiền: <strong className="font-mono text-slate-900">{money(b.totalPrice)}</strong>{" "}
                        <span className="text-[13px] text-slate-500">(Đã cọc {money(b.depositPaid)})</span>
                      </div>

                      {canCancel && !started && (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(b.id)}
                          className="px-3 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-[13px] font-bold cursor-pointer"
                        >
                          Hủy vé
                        </button>
                      )}
                    </div>

                    {/* Tiện ích Zalo & Chỉ đường cho vé còn hiệu lực */}
                    {b.status !== "CANCELLED" && !isExpired && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            const splitAmt = Math.round((b.totalPrice || 350000) / 14).toLocaleString("vi-VN");
                            const totalAmt = (b.totalPrice || 350000).toLocaleString("vi-VN");
                            const msg = `THÔNG BÁO LỊCH THI ĐẤU\nSân: ${pitchTypeLabel(b.courtName) || b.courtType || "Sân bóng"}\nNgày: ${prettyDate(b.bookingDate)}\nKhung giờ: ${b.timeSlot}\nMã vé: ${b.code}\nTiền sân: ${totalAmt}đ (~${splitAmt}đ / người, chia 14 người)\nVui lòng có mặt trước 15 phút để khởi động.`;
                            if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                              navigator.clipboard.writeText(msg);
                              setNotice("Đã sao chép thông tin ca đấu.");
                              setTimeout(() => setNotice(null), 3000);
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-[13px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép tin Zalo ca đá</span>
                        </button>

                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.courtName || "Sân bóng đá")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 text-[13px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <Navigation className="w-3.5 h-3.5 text-sky-700" />
                          <span>Chỉ đường</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => {
                            if (sosBookingId === b.id) {
                              setSosBookingId(null);
                            } else {
                              setSosBookingId(b.id);
                              setSosFeeAmount(Math.round((b.totalPrice || 350000) / 14));
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-[13px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            sosBookingId === b.id
                              ? "bg-rose-600 text-white"
                              : "bg-rose-50 text-rose-800 border border-rose-300 hover:bg-rose-100"
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{sosBookingId === b.id ? "Đóng SOS" : "Báo SOS Thiếu Người"}</span>
                        </button>

                        {/* Nút Điểm Danh Quân Số */}
                        {(() => {
                          const cap = getPitchCapacity(b.courtName, b.courtType);
                          const att = attendanceMap[b.id] || [];
                          const going = att.filter((x) => x.status === "GOING").length;
                          const isOpen = attendanceBookingId === b.id;
                          return (
                            <button
                              type="button"
                              onClick={() => handleToggleAttendance(b.id)}
                              className={`px-2.5 py-1 rounded text-[13px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                                isOpen
                                  ? "bg-[#0369a1] text-white"
                                  : "bg-sky-50 text-sky-800 border border-sky-300 hover:bg-sky-100"
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>{isOpen ? "Đóng Điểm Danh" : `Điểm Danh (${going}/${cap})`}</span>
                            </button>
                          );
                        })()}
                      </div>
                    )}

                    {/* INLINE BẢNG ĐIỂM DANH QUÂN SỐ CA ĐÁ */}
                    {attendanceBookingId === b.id && (() => {
                      const capacity = getPitchCapacity(b.courtName, b.courtType);
                      const attList = attendanceMap[b.id] || [];
                      const goingList = attList.filter((a) => a.status === "GOING");
                      const maybeList = attList.filter((a) => a.status === "MAYBE");
                      const absentList = attList.filter((a) => a.status === "ABSENT");
                      const myVote = attList.find(
                        (a) =>
                          (user?.phone && a.playerPhone === user.phone) ||
                          (user?.fullName && a.playerName.toLowerCase() === user.fullName.toLowerCase())
                      );
                      const missingCount = Math.max(0, capacity - goingList.length);

                      return (
                        <div className="p-3.5 rounded-md bg-sky-50/70 border border-sky-300 space-y-3.5 mt-2 text-[13px] animate-fade-in">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-sky-200 pb-2.5">
                            <div>
                              <span className="font-bold text-sky-950 text-[14px] flex items-center gap-1.5">
                                <Users className="w-4 h-4 text-[#0369a1]" />
                                <span>Bảng Điểm Danh Quân Số ({goingList.length}/{capacity} người)</span>
                              </span>
                              <p className="text-[13px] text-slate-600 mt-0.5">
                                {pitchTypeLabel(b.courtName) || b.courtType || "Sân bóng"} • {b.timeSlot} ({prettyDate(b.bookingDate)})
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const lines: string[] = [
                                    `[ĐIỂM DANH CA ĐÁ TURFZONE]`,
                                    `Sân: ${pitchTypeLabel(b.courtName) || b.courtName}`,
                                    `Ngày đá: ${prettyDate(b.bookingDate)}`,
                                    `Giờ: ${b.timeSlot}`,
                                    `SĨ SỐ HIỆN TẠI: ${goingList.length}/${capacity} người sẵn sàng`,
                                    ``,
                                    `🟢 CHẮC CHẮN ĐI (${goingList.length}):`,
                                    ...(goingList.length > 0
                                      ? goingList.map((p, i) => `${i + 1}. ${p.playerName}`)
                                      : ["(Chưa có ai điểm danh)"]),
                                    ``,
                                    `🟡 50/50 CHƯA CHẮC (${maybeList.length}):`,
                                    ...(maybeList.length > 0 ? maybeList.map((p) => `- ${p.playerName}`) : ["(Không có)"]),
                                    ``,
                                    `🔴 BÁO BẬN (${absentList.length}):`,
                                    ...(absentList.length > 0 ? absentList.map((p) => `- ${p.playerName}`) : ["(Không có)"]),
                                    ``,
                                    `Vui lòng điểm danh hoặc báo bận sớm để chốt quân số.`,
                                  ];
                                  const msg = lines.join("\n");
                                  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                                    navigator.clipboard.writeText(msg);
                                    setNotice("Đã sao chép danh sách điểm danh.");
                                    setTimeout(() => setNotice(null), 3000);
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-white border border-sky-300 hover:bg-sky-100 text-sky-900 font-bold text-[13px] flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Copy className="w-3.5 h-3.5 text-[#0369a1]" />
                                <span>Sao chép gửi Zalo</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setAttendanceBookingId(null)}
                                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* SĨ SỐ PROGRESS BAR */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[13px]">
                              <span className="font-bold text-slate-700">Tiến độ gom quân:</span>
                              <span className="font-mono font-bold text-slate-900">
                                {goingList.length} / {capacity} cầu thủ ({Math.min(100, Math.round((goingList.length / capacity) * 100))}%)
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                              <div
                                className={`h-2.5 rounded-full transition-colors ${
                                  goingList.length >= capacity ? "bg-emerald-600" : goingList.length >= capacity / 2 ? "bg-amber-500" : "bg-sky-600"
                                }`}
                                style={{ width: `${Math.min(100, (goingList.length / capacity) * 100)}%` }}
                              />
                            </div>
                          </div>

                          {/* NẾU THIẾU NGƯỜI -> CẢNH BÁO & NÚT 1 CHẠM KẾT NỐI SOS */}
                          {missingCount > 0 && (
                            <div className="p-2.5 rounded bg-amber-50 border border-amber-300 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 font-bold">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>Đang thiếu {missingCount} người để đủ quân 2 đội</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSosBookingId(b.id);
                                  setSosCount(Math.min(4, missingCount));
                                  setSosFeeAmount(Math.round((b.totalPrice || 350000) / 14));
                                }}
                                className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] flex items-center gap-1 self-start sm:self-auto cursor-pointer shadow-xs transition-colors"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Báo SOS Bổ Sung {Math.min(4, missingCount)} Người</span>
                              </button>
                            </div>
                          )}

                          {/* ĐIỂM DANH 1 CHẠM CHO TÀI KHOẢN ĐANG ĐĂNG NHẬP */}
                          {user && (
                            <div className="p-2.5 rounded bg-white border border-sky-200 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-800">
                                  Bạn ({user.fullName || user.name || "Tôi"}):
                                </span>
                                {myVote && (
                                  <span className="text-[13px] font-bold text-slate-600">
                                    Đang báo:{" "}
                                    <strong className={myVote.status === "GOING" ? "text-emerald-700" : myVote.status === "MAYBE" ? "text-amber-700" : "text-rose-700"}>
                                      {myVote.status === "GOING" ? "Chắc chắn đi" : myVote.status === "MAYBE" ? "50/50 chưa chắc" : "Báo vắng"}
                                    </strong>
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={votingBookingId === b.id}
                                  onClick={() => handleVoteAttendance(b.id, user.fullName || user.name || "Tôi", "GOING")}
                                  className={`px-3 py-1.5 rounded-md font-bold text-[13px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    myVote?.status === "GOING"
                                      ? "bg-emerald-600 text-white shadow-xs"
                                      : "bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                                  }`}
                                >
                                  <span>🟢 Tôi Chắc Chắn Đi</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={votingBookingId === b.id}
                                  onClick={() => handleVoteAttendance(b.id, user.fullName || user.name || "Tôi", "MAYBE")}
                                  className={`px-3 py-1.5 rounded-md font-bold text-[13px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    myVote?.status === "MAYBE"
                                      ? "bg-amber-600 text-white shadow-xs"
                                      : "bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100"
                                  }`}
                                >
                                  <span>🟡 50/50 Chưa Chắc</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={votingBookingId === b.id}
                                  onClick={() => handleVoteAttendance(b.id, user.fullName || user.name || "Tôi", "ABSENT")}
                                  className={`px-3 py-1.5 rounded-md font-bold text-[13px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    myVote?.status === "ABSENT"
                                      ? "bg-rose-600 text-white shadow-xs"
                                      : "bg-rose-50 text-rose-800 border border-rose-300 hover:bg-rose-100"
                                  }`}
                                >
                                  <span>🔴 Tôi Bận Việc (Vắng)</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* THÊM TÊN ĐỒNG ĐỘI NHANH */}
                          <div className="p-2.5 rounded bg-white border border-sky-200 space-y-2">
                            <span className="font-bold text-slate-800 block text-[13px]">
                              + Điểm danh hộ đồng đội (cho bạn bè chưa vào web):
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={newPlayerName}
                                onChange={(e) => setNewPlayerName(e.target.value)}
                                placeholder="Nhập tên bạn bè (vd: Tuấn Anh, Hải...)"
                                className="bg-white px-2.5 py-1.5 rounded border border-slate-300 text-[13px] flex-1 min-w-[160px] focus:outline-none focus:border-[#0369a1]"
                              />
                              <CustomSelect
                                value={newPlayerStatus}
                                onChange={(e) => setNewPlayerStatus(e.target.value as any)}
                                className="bg-white px-2.5 py-1.5 rounded border border-slate-300 text-[13px] font-bold focus:outline-none focus:border-[#0369a1]"
                              >
                                <option value="GOING">🟢 Đi đá</option>
                                <option value="MAYBE">🟡 50/50</option>
                                <option value="ABSENT">🔴 Vắng</option>
                              </CustomSelect>
                              <button
                                type="button"
                                disabled={!newPlayerName.trim() || votingBookingId === b.id}
                                onClick={() => {
                                  if (newPlayerName.trim()) {
                                    handleVoteAttendance(b.id, newPlayerName.trim(), newPlayerStatus);
                                    setNewPlayerName("");
                                  }
                                }}
                                className="px-3 py-1.5 rounded bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] cursor-pointer disabled:opacity-50"
                              >
                                + Thêm
                              </button>
                            </div>
                          </div>

                          {/* DANH SÁCH ANH EM ĐÃ ĐIỂM DANH */}
                          <div className="space-y-2 pt-1">
                            <div>
                              <span className="font-bold text-emerald-900 block mb-1">
                                🟢 Chắc chắn đi ({goingList.length}):
                              </span>
                              {goingList.length === 0 ? (
                                <p className="text-slate-500 text-[13px]">Chưa có ai xác nhận đi chắc chắn.</p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {goingList.map((p, idx) => (
                                    <span
                                      key={p.id || idx}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-100 text-emerald-900 font-bold text-[13px] border border-emerald-300"
                                    >
                                      <span>{p.playerName}</span>
                                      <button
                                        type="button"
                                        title="Xóa khỏi danh sách"
                                        onClick={() => handleRemoveAttendance(b.id, p.playerName)}
                                        className="text-emerald-700 hover:text-rose-700 ml-1 cursor-pointer font-bold"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {maybeList.length > 0 && (
                              <div>
                                <span className="font-bold text-amber-900 block mb-1">
                                  🟡 50/50 Chưa chắc ({maybeList.length}):
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {maybeList.map((p, idx) => (
                                    <span
                                      key={p.id || idx}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-100 text-amber-900 font-bold text-[13px] border border-amber-300"
                                    >
                                      <span>{p.playerName}</span>
                                      <button
                                        type="button"
                                        title="Xóa khỏi danh sách"
                                        onClick={() => handleRemoveAttendance(b.id, p.playerName)}
                                        className="text-amber-700 hover:text-rose-700 ml-1 cursor-pointer font-bold"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {absentList.length > 0 && (
                              <div>
                                <span className="font-bold text-rose-900 block mb-1">
                                  🔴 Báo bận vắng ({absentList.length}):
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {absentList.map((p, idx) => (
                                    <span
                                      key={p.id || idx}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-100 text-rose-900 font-bold text-[13px] border border-rose-300"
                                    >
                                      <span>{p.playerName}</span>
                                      <button
                                        type="button"
                                        title="Xóa khỏi danh sách"
                                        onClick={() => handleRemoveAttendance(b.id, p.playerName)}
                                        className="text-rose-700 hover:text-rose-900 ml-1 cursor-pointer font-bold"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* INLINE SOS FORM CHO TỪNG VÉ */}
                    {sosBookingId === b.id && (
                      <div className="p-3.5 rounded-md bg-rose-50/60 border border-rose-300 space-y-3 mt-2 text-[13px] animate-fade-in">
                        <div className="flex items-center justify-between border-b border-rose-200 pb-2">
                          <span className="font-bold text-rose-950 text-[14px]">
                            Phát Tin SOS Bổ Sung Người Cho Ca {b.timeSlot}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSosBookingId(null)}
                            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Vị trí cần tuyển:</label>
                            <CustomSelect
                              value={sosPosition}
                              onChange={(e) => setSosPosition(e.target.value)}
                              className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-rose-500"
                            >
                              <option value="BAT_KY">Bất kỳ vị trí</option>
                              <option value="THU_MON">🧤 Thủ Môn (Gôn)</option>
                              <option value="HAU_VE">Hậu Vệ (Thòng/Biên)</option>
                              <option value="TIEN_VE">Tiền Vệ (Giữa)</option>
                              <option value="TIEN_DAO">Tiền Đạo</option>
                            </CustomSelect>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Số lượng thiếu:</label>
                            <CustomSelect
                              value={sosCount}
                              onChange={(e) => setSosCount(Number(e.target.value))}
                              className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-rose-500"
                            >
                              <option value={1}>Cần 1 người</option>
                              <option value={2}>Cần 2 người</option>
                              <option value={3}>Cần 3 người</option>
                              <option value={4}>Cần 4+ người</option>
                            </CustomSelect>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Chi phí cho người tham gia:</label>
                            <CustomSelect
                              value={sosFeeModel}
                              onChange={(e) => setSosFeeModel(e.target.value)}
                              className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 font-semibold focus:outline-none focus:border-rose-500"
                            >
                              <option value="HOST_COVER">Đội bao sân (Miễn phí 0đ)</option>
                              <option value="SPLIT_EQUAL">Cưa đôi tiền sân ({sosFeeAmount.toLocaleString("vi-VN")}đ)</option>
                            </CustomSelect>
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Lời nhắn / Lưu ý:</label>
                          <input
                            type="text"
                            value={sosNote}
                            onChange={(e) => setSosNote(e.target.value)}
                            placeholder="Ví dụ: Đội giao lưu văn phòng, cần 1 thủ môn đúng giờ"
                            className="w-full bg-white px-2.5 py-1.5 rounded border border-slate-300 focus:outline-none focus:border-rose-500"
                          />
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSosBookingId(null)}
                            className="px-3 py-1.5 rounded bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePostSosFromBooking(b)}
                            disabled={sosPosting}
                            className="px-4 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {sosPosting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            <span>{sosPosting ? "Đang phát tin..." : "Phát Tin SOS Lên Chợ Kèo"}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {sosSuccessId === b.id && (
                      <p className="p-2.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[13px] font-bold animate-fade-in">
                        Đã phát tin SOS bổ sung người lên Chợ Kèo. Người chơi tự do sẽ thấy tin và liên hệ với bạn.
                      </p>
                    )}

                    {b.status === "CANCELLED" && (
                      <div className="space-y-1">
                        {String(b.refundStatus || "").toUpperCase() === "PENDING_REFUND" && Number(b.refundAmount || 0) > 0 && (
                          <span className="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-semibold font-mono">
                            Chờ hoàn cọc: {money(Number(b.refundAmount))}
                          </span>
                        )}
                        {String(b.refundStatus || "").toUpperCase() === "REFUNDED" && Number(b.refundAmount || 0) > 0 && (
                          <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] font-semibold font-mono">
                            Đã hoàn cọc: {money(Number(b.refundAmount))}
                          </span>
                        )}
                        {String(b.refundStatus || "").toUpperCase() === "FORFEITED" && (
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 text-[13px] font-medium">
                            Không hoàn cọc (hủy sát giờ &lt; 6h)
                          </span>
                        )}
                        {b.cancelReason && (
                          <p className="text-[13px] text-rose-600">Lý do hủy: {b.cancelReason}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {/* 3. TAB: MATCHMAKING */}
      {activeFilter === "matchmaking" && (
        <section>
          {matchedPosts.length === 0 ? (
            <div className="rounded-lg bg-white border border-slate-300 p-8 text-center">
              <p className="text-[15px] text-slate-600 font-semibold">Chưa có kèo giao hữu nào đã ghép.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {matchedPosts.map((p: any) => (
                <div
                  key={p.id}
                  className="rounded-lg bg-white p-4 border border-slate-300 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-base text-slate-900 truncate">
                      {p.teamName}{" "}
                      {p.opponentTeamName ? (
                        <span className="text-[#0369a1]">vs {p.opponentTeamName}</span>
                      ) : (
                        ""
                      )}
                    </p>
                    <p className="text-[13px] text-slate-600 truncate mt-0.5">
                      {p.pitchName} • {p.matchTime}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[13px] font-bold shrink-0">
                    Đã chốt kèo
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. TABS: TOURNAMENT MATCHES (UPCOMING / ALL / HISTORY) */}
      {(activeFilter === "upcoming" || activeFilter === "tournaments" || activeFilter === "history") && (
        <section>
          {visibleMatches.length === 0 ? (
            <div className="rounded-lg bg-white border border-slate-300 p-8 text-center">
              <p className="text-[15px] text-slate-600 font-semibold">
                Chưa có trận đấu nào trong mục này.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleMatches.map((m) => {
                const db = dateBox(m);
                const isExpanded = selectedMatchKey === m.key;
                return (
                  <div
                    key={m.key}
                    className="rounded-lg bg-white p-4 border border-slate-300 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-13 h-13 rounded-md bg-slate-100 flex flex-col items-center justify-center shrink-0 text-center border border-slate-300 px-2 py-1">
                          <span className="text-[12px] font-bold text-slate-600">{db.top}</span>
                          <span className="text-base leading-tight text-[#0369a1] font-bold">{db.num}</span>
                          <span className="text-[12px] text-slate-600 font-mono">{db.bot}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[12px] font-bold border ${
                                m.status === "DONE"
                                  ? "bg-sky-50 text-[#0369a1] border-sky-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {m.status === "DONE" ? "Đã kết thúc" : m.roundName}
                            </span>
                            <span className="text-[13px] font-semibold text-slate-600 truncate">
                              {m.tournamentTitle}
                            </span>
                          </div>

                          <p className="text-base font-bold text-slate-900 mt-1">
                            <span>{m.teamA}</span>
                            {m.status === "DONE" ? (
                              <span className="font-mono text-[#0369a1] mx-2">
                                {m.scoreA} - {m.scoreB}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal mx-2">vs</span>
                            )}
                            <span>{m.teamB}</span>
                          </p>

                          <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#0369a1]" />
                              {m.timeSlot ?? "Chưa xếp giờ"}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="w-3.5 h-3.5 text-[#0369a1]" />
                              {m.pitchName ?? "Chưa xếp sân"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedMatchKey(isExpanded ? null : m.key)}
                        className="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13px] font-bold border border-slate-300 shrink-0 cursor-pointer"
                      >
                        {isExpanded ? "Thu gọn" : "Chi tiết"}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-600">
                        <div>
                          Mã trận: <strong className="font-mono text-slate-900">{m.matchId}</strong> • Ngày:{" "}
                          <strong className="text-slate-900">
                            {m.matchDate ? prettyDate(m.matchDate) : "Chưa xếp"}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (m.tournamentId && onOpenBracket) {
                              onOpenBracket(m.tournamentId);
                            } else if (onNavigateTab) {
                              onNavigateTab("tournaments");
                            }
                          }}
                          className="px-3 py-1.5 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] flex items-center gap-1 cursor-pointer"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          <span>Mở nhánh đấu giải</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {notice && (
        <div className="fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-md">
          <div className="rounded-lg bg-slate-900 text-white text-[14px] font-bold px-4 py-3 shadow-lg flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              {notice}
            </span>
            <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Popup xác nhận hủy vé đặt sân kèm dự tính hoàn cọc theo chính sách */}
      {(() => {
        const targetBooking = confirmCancelId !== null ? myBookings.find((x) => x.id === confirmCancelId) : null;
        let estRefundText: string | null = null;
        let estRefundTone = "bg-slate-50 border-slate-200 text-slate-700";
        if (targetBooking) {
          const paid = Number(targetBooking.depositPaid || 0);
          const wasPaid =
            String(targetBooking.status || "").toUpperCase() !== "PENDING_PAYMENT" ||
            String(targetBooking.paymentStatus || "").toUpperCase() === "CONFIRMED";
          const startMatch = String(targetBooking.timeSlot || "").match(/(\d{1,2}):(\d{2})/);
          const hh = startMatch ? Number(startMatch[1]) : 0;
          const mm = startMatch ? Number(startMatch[2]) : 0;
          const startDt = new Date(`${targetBooking.bookingDate}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`);
          const hoursLeft = (startDt.getTime() - Date.now()) / (1000 * 60 * 60);

          if (!wasPaid || paid <= 0) {
            estRefundText = "Đơn chưa phát sinh tiền cọc cần hoàn.";
          } else if (hoursLeft >= 24) {
            estRefundText = `Hủy trước ≥ 24 giờ: dự kiến hoàn 100% cọc (${money(paid)}).`;
            estRefundTone = "bg-emerald-50 border-emerald-200 text-emerald-800";
          } else if (hoursLeft >= 6) {
            const half = Math.round(paid * 0.5);
            estRefundText = `Hủy trước 6–24 giờ: dự kiến hoàn 50% cọc (${money(half)}).`;
            estRefundTone = "bg-amber-50 border-amber-200 text-amber-800";
          } else {
            estRefundText = "Hủy sát giờ (< 6 giờ): không hoàn tiền cọc theo chính sách.";
            estRefundTone = "bg-rose-50 border-rose-200 text-rose-700";
          }
        }
        return (
          <ConfirmModal
            open={Boolean(targetBooking)}
            title="Hủy vé đặt sân?"
            message={
              targetBooking ? (
                <div className="space-y-2.5">
                  <p>
                    Bạn chắc chắn muốn hủy ca <strong>{targetBooking.timeSlot || ""}</strong> ngày{" "}
                    <strong>{targetBooking.bookingDate || ""}</strong> tại{" "}
                    <strong>{targetBooking.pitchName || "cụm sân"}</strong>?
                  </p>
                  {estRefundText && (
                    <div className={`p-2.5 rounded-lg border text-[13px] font-medium ${estRefundTone}`}>
                      {estRefundText}
                    </div>
                  )}
                </div>
              ) : null
            }
            confirmLabel="Xác nhận hủy"
            danger
            busy={targetBooking ? cancellingId === targetBooking.id : false}
            onCancel={() => setConfirmCancelId(null)}
            onConfirm={() => {
              if (targetBooking) cancelMyBooking(targetBooking);
            }}
          />
        );
      })()}
    </div>
  );
};

export default ActivitySchedule;
