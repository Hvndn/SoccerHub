"use client";

import TournamentInviteModal from "./TournamentInviteModal";
import { Mail } from "lucide-react";
import SafeImage from "@/components/SafeImage";

import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
 Trophy,
 RefreshCw,
 Award,
 Shield,
 Check,
 ListOrdered,
 Video,
 Flame,
 Clock,
 Users,
 Play,
 Pause,
 RotateCcw,
 Dices,
 FileText,
 QrCode,
 Zap,
 CheckCircle2,
 AlertTriangle,
 ChevronRight,
 Shuffle,
 UserPlus,
 Calendar,
 Filter,
  Sparkles,
  Info,
  Share2,
  Trash2
} from "lucide-react";
import DrawLotteryOverlay from "./DrawLotteryOverlay";
import TournamentMatchDetail from "./TournamentMatchDetail";
import CommunityChat from "./CommunityChat";
import { MessageSquare, Layers } from "lucide-react";
import UefaChampionsBracket from "./UefaChampionsBracket";
import { ConfirmModal } from "./admin/AdminUI";
import {
 Tournament,
 fetchTournaments,
 subscribeTournaments,
 fillSimulatedTeams,
 clearSimulatedTeams,
 drawTournamentBracket,
 simulateTournamentResults,
 generateTournamentSchedule,
 undoMatchResult,
 confirmTeamPayment,
 saveMatchResult,
 cancelRegistration,
 registeredCount,
 confirmedCount,
 refreshTournamentInCache,
 isFull as isTournamentFull,
 fillPercent,
 formatDate,
 formatMoney,
 sportLabel,
 formatLabel,
  shortTournamentCode,
 type TournamentBracketData,
 type BracketMatch,
} from "@/lib/tournamentService";
import { apiRequest } from "@/lib/api";
import CustomSelect from "@/components/CustomSelect";

export default function TournamentBracket({
  initialTournamentId,
  initialTournaments,
}: {
  /** Mã giải cần mở sẵn (VD: giải vừa bốc thăm xong từ card giải ở tab "Giải đấu"). */
  initialTournamentId?: number | string | null;
  initialTournaments?: Tournament[];
}) {
  const [tournaments, setTournaments] = useState<Tournament[]>(() => initialTournaments ?? []);
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialTournamentId) return String(initialTournamentId);
    if (initialTournaments && initialTournaments.length > 0) {
      const open = initialTournaments.find((t) => (t.status ?? "OPEN") === "OPEN");
      return String(open ? open.id : initialTournaments[0].id);
    }
    return "";
  });
 const [showInviteModal, setShowInviteModal] = useState(false);

 // Quyền quản trị giải đấu — backend chỉ cho ADMIN / ORGANIZER / OWNER.
 const { user: authUser } = useAuth();
 const [fillBusy, setFillBusy] = useState(false);
// Số đội Test muốn thêm vào giải đang chọn (API fill-teams nhận {"count": n}).
const [addCount, setAddCount] = useState("4");
 const [clearBusy, setClearBusy] = useState(false);
 const [drawBusy, setDrawBusy] = useState(false);
 const [scheduleBusy, setScheduleBusy] = useState(false);
 const [showScheduleForm, setShowScheduleForm] = useState(false);
 const [scheduleForm, setScheduleForm] = useState({
 startDate: "",
 matchesPerDay: "2",
 daysBetweenRounds: "2",
 startHour: "17",
 matchMinutes: "120",
 });

 const scheduleErrors = useMemo(() => {
   const errs: Record<string, string> = {};
   if (scheduleForm.startDate) {
     const todayStr = new Date().toISOString().split("T")[0];
     if (scheduleForm.startDate < todayStr) {
       errs.startDate = "Ngày thi đấu không được nằm trong quá khứ.";
     }
   }
   const mpd = parseInt(scheduleForm.matchesPerDay, 10);
   if (!Number.isFinite(mpd) || mpd < 1 || mpd > 12) {
     errs.matchesPerDay = "Số trận/ngày phải từ 1 đến 12 trận.";
   }
   const dbr = parseInt(scheduleForm.daysBetweenRounds, 10);
   if (!Number.isFinite(dbr) || dbr < 0 || dbr > 14) {
     errs.daysBetweenRounds = "Khoảng cách giữa các vòng phải từ 0 đến 14 ngày.";
   }
   const sh = parseInt(scheduleForm.startHour, 10);
   if (!Number.isFinite(sh) || sh < 0 || sh > 23) {
     errs.startHour = "Giờ bắt đầu phải từ 0h đến 23h.";
   }
   const mm = parseInt(scheduleForm.matchMinutes, 10);
   if (!Number.isFinite(mm) || mm < 30 || mm > 240) {
     errs.matchMinutes = "Độ dài mỗi trận phải từ 30 đến 240 phút.";
   }
   return errs;
 }, [scheduleForm]);

 const isScheduleValid = Object.keys(scheduleErrors).length === 0;
 const [confirmingTeam, setConfirmingTeam] = useState<string | null>(null);
 const [savingMatch, setSavingMatch] = useState<string | null>(null);
 const [scores, setScores] = useState<Record<string, { a: string; b: string }>>({});
 const [scorerOpen, setScorerOpen] = useState<Record<string, boolean>>({});
 const [scorerRows, setScorerRows] = useState<Record<string, { player: string; team: string; goals: string; assists: string }[]>>({});
 const [matchStats, setMatchStats] = useState<Record<string, { yellowA?: string; yellowB?: string; redA?: string; redB?: string; subA?: string; subB?: string; mvp?: string; notes?: string }>>({});
 const [statsOpen, setStatsOpen] = useState<Record<string, boolean>>({});
 const [confirmDraw, setConfirmDraw] = useState(false);
 const [confirmUndo, setConfirmUndo] = useState<BracketMatch | null>(null);

 const [confirmSimulate, setConfirmSimulate] = useState(false);
 const [confirmStageSimulate, setConfirmStageSimulate] = useState(false);
 const [cancellingMyTeam, setCancellingMyTeam] = useState(false);
 const [confirmCancelMyTeam, setConfirmCancelMyTeam] = useState(false);

 const handleCancelMyRegistration = async () => {
   if (!selected || !myTeam) return;
   try {
     setCancellingMyTeam(true);
     await cancelRegistration(Number(selected.id), myTeam.teamName);
     triggerToast(`Đã hủy đăng ký thành công cho đội "${myTeam.teamName}".`);
     setConfirmCancelMyTeam(false);
     const fullList = await fetchTournaments(true);
     if (fullList.length) setTournaments(fullList);
   } catch (err: any) {
     triggerToast("" + (err?.message || "Không thể hủy đăng ký giải."));
   } finally {
     setCancellingMyTeam(false);
   }
 };
 // Tu cuon toi hop xac nhan inline de BTC khong phai tim (xac nhan hien ngay duoi hang nut).
 // ConfirmModal mở dạng popup gọn giữa màn hình, không cần tự cuộn trang.
 const [simulateBusy, setSimulateBusy] = useState(false);
 const [lottery, setLottery] = useState<{ pairs: { matchId: string; teamA: string; teamB: string }[]; byes: string[]; groups?: any[] } | null>(null);

 // Tự cuộn mượt tới sân khấu bốc thăm khi lễ bốc thăm bắt đầu
 useEffect(() => {
   if (lottery !== null) {
     const raf = requestAnimationFrame(() => {
       document.getElementById("draw-lottery-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
     });
     return () => cancelAnimationFrame(raf);
   }
 }, [lottery]);
  const [activeTab, setActiveTab] = useState<"bracket" | "rounds" | "schedule" | "standings" | "my_team" | "info" | "esheet" | "chat">("bracket");
 const [selectedRoundFilter, setSelectedRoundFilter] = useState<string>("ALL");
 const [selectedMatchDetail, setSelectedMatchDetail] = useState<{ match: BracketMatch; roundName?: string } | null>(null);
 const [bracketViewMode, setBracketViewMode] = useState<"uefa" | "tree">("uefa");
 useEffect(() => { setSelectedMatchDetail(null); }, [selectedId]);

 // --- Trận đấu được chọn để lập / in Biên Bản Điện Tử ---
 const [sheetMatchId, setSheetMatchId] = useState<string>("");
 const [toastMessage, setToastMessage] = useState<string | null>(null);

 // Vua phá lưới & Bảng xếp hạng
 const [standingsSubTab, setStandingsSubTab] = useState<"teams" | "scorers">("teams");
 const [topScorers, setTopScorers] = useState<any[]>([]);
 const [loadingScorers, setLoadingScorers] = useState(false);

 const loadTopScorers = async (tournamentId: number) => {
 try {
 setLoadingScorers(true);
 const res = await apiRequest<any[]>(`/api/v1/tournaments/${tournamentId}/scorers`);
 setTopScorers(Array.isArray(res) ? res : []);
 } catch (e) {
 console.warn("Lỗi tải Vua phá lưới:", e);
 setTopScorers([]);
 } finally {
 setLoadingScorers(false);
 }
 };

 const triggerToast = (msg: string) => {
 setToastMessage(msg);
 setTimeout(() => setToastMessage(null), 3500);
 };

 /** "2026-11-02" -> "02/11/2026" (dd/MM/yyyy) */
 const prettyDate = (iso?: string) => {
 if (!iso) return "";
 const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
 return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
 };

 // Danh sách giải thật (cache dùng chung)
 useEffect(() => {
 let alive = true;
 fetchTournaments()
 .then((list) => {
 if (!alive) return;
 setTournaments(list);
 setSelectedId((prev) => {
   // List chưa về (cache rỗng) -> giữ lựa chọn hiện tại, không reset về ""
   // (nếu reset, <CustomSelect> sẽ hiển thị option đầu tiên dù state đang trỏ giải khác).
   if (!list.length) return prev;
 if (prev && list.some((t) => String(t.id) === prev)) return prev;
 const open = list.find((t) => (t.status ?? "OPEN") === "OPEN");
 return open ? String(open.id) : list.length ? String(list[0].id) : "";
 });
 })
 .catch(() => {});
  // Cleanup: phai SET alive = false truoc khi huy subscription, neu khong
  // setState sau unmount van chay (canh bao React + memory leak).
  const unsubscribe = subscribeTournaments((list) => {
   if (!alive) return;
   setTournaments(list);
  });
  return () => {
   alive = false;
   unsubscribe();
  };
  }, []);

 const selected = useMemo(() => {
  if (selectedId) {
    const match = tournaments.find((t) => String(t.id) === selectedId);
    if (match) return match;
  }
  if (tournaments.length > 0) {
    const open = tournaments.find((t) => (t.status ?? "OPEN") === "OPEN");
    return open ?? tournaments[0];
  }
  return null;
 }, [tournaments, selectedId]);

 useEffect(() => {
  if (selected?.id) {
    loadTopScorers(selected.id);
  }
 }, [selected?.id, activeTab]);

  // Quyền quản trị: ADMIN & ORGANIZER (BTC) quản lý tất cả giải;
  // OWNER (Chủ sân) chỉ quản lý giải do mình tạo hoặc được BTC ủy quyền.
  const canManage = useMemo(() => {
    if (!authUser || !selected) return false;
    const role = String(authUser.role || "").toUpperCase();
    if (role === "ADMIN" || role === "ORGANIZER") return true;
    const myId = authUser.id != null ? Number(authUser.id) : null;
    const myEmail = String(authUser.email || "").trim().toLowerCase();
    const isCreator =
      (myId !== null && selected.organizerId != null && Number(selected.organizerId) === myId) ||
      (Boolean(myEmail) && String(selected.organizerEmail || "").trim().toLowerCase() === myEmail);
    const isDelegated =
      (myId !== null && selected.delegatedOwnerId != null && Number(selected.delegatedOwnerId) === myId) ||
      (Boolean(myEmail) && String(selected.delegatedOwnerEmail || "").trim().toLowerCase() === myEmail);
    return isCreator || isDelegated;
  }, [authUser, selected]);

  // Kiểm tra giải đấu đã kết thúc hoặc hết thời gian tổ chức
  const isClosed = Boolean(
    selected?.status === "COMPLETED" ||
    selected?.status === "FINISHED" ||
    (selected?.endDate && new Date(selected?.endDate) < new Date(new Date().toDateString()))
  );

  // Chỉ cho phép tác động (bốc thăm, giả lập, xếp lịch...) khi có quyền VÀ giải chưa kết thúc
  const canAct = canManage && !isClosed;

  // Tự động đồng bộ danh sách giải đấu từ component cha (TournamentLeaderboard) ngay khi có cập nhật
  useEffect(() => {
    if (initialTournaments && initialTournaments.length > 0) {
      setTournaments(initialTournaments);
    }
  }, [initialTournaments]);

 // Mở sẵn giải được chỉ định hoặc tự động chọn giải đang mở / đầu tiên nếu chưa chọn
 useEffect(() => {
   if (initialTournamentId) {
     setSelectedId(String(initialTournamentId));
   } else if (tournaments.length > 0 && (!selectedId || !tournaments.some((t) => String(t.id) === selectedId))) {
     const open = tournaments.find((t) => (t.status ?? "OPEN") === "OPEN");
     setSelectedId(String(open ? open.id : tournaments[0].id));
   }
 }, [initialTournamentId, tournaments, selectedId]);

  useEffect(() => {
    setSelectedRoundFilter("ALL");
  }, [selectedId]);

 // Nhánh đấu đọc thẳng từ bracketJson trong cache (không request thừa, không 404 console).
 // Sau fill/draw, cache được refresh nên canvas tự đồng bộ.
 const bracket = useMemo<TournamentBracketData | null>(() => {
 if (!selected?.bracketJson) return null;
 try {
 const parsed = JSON.parse(selected.bracketJson) as TournamentBracketData;
 return parsed && Array.isArray(parsed.rounds) ? parsed : null;
 } catch {
 return null;
 }
 }, [selected]);

 const nextPlayableStage = useMemo(() => {
   if (!bracket?.rounds) return null;
   for (const r of bracket.rounds) {
     const hasPlayable = (r.matches ?? []).some(
       (m) =>
         m.status !== "DONE" &&
         m.status !== "BYE" &&
         m.teamA &&
         m.teamB &&
         !m.teamA.tbd &&
         !m.teamB.tbd
     );
     if (hasPlayable) {
       return r.name;
     }
   }
   return null;
 }, [bracket]);

 // Chi dem doi DA VAO GIAI (da cong le phi) — doi cho phep phi chua duoc tinh vao suc chua
 const teamCount = selected ? confirmedCount(selected) : 0;
 const teamCap = selected?.totalTeams ?? 0;
 const full = selected ? isTournamentFull(selected) : false;
 const simulatedCount = selected?.teams?.filter((t) => Boolean(t.simulated) || t.registrationStatus === "SIMULATED").length ?? 0;
 const pendingTeams = useMemo(
 () => (selected?.teams ?? []).filter((t) => t.registrationStatus === "PENDING_PAYMENT"),
 [selected]
 );

 // Ràng buộc kiểm duyệt điều kiện thi đấu (Validation Gates)
 const isTeamCountValid = teamCount >= 2 && (!teamCap || teamCount >= teamCap);
 const isPaymentValid = pendingTeams.length === 0;
 const isBracketValid = !!bracket && (bracket.rounds?.length ?? 0) > 0;

 const stageValidation = useMemo(() => {
 if (!bracket?.rounds || !nextPlayableStage) {
 return { isValid: false, uncompletedStage: null as string | null };
 }
 const currentRoundIdx = bracket.rounds.findIndex((r) => r.name === nextPlayableStage);
 if (currentRoundIdx <= 0) {
 return { isValid: true, uncompletedStage: null as string | null };
 }
 for (let i = 0; i < currentRoundIdx; i++) {
 const prevRound = bracket.rounds[i];
 const hasUnfinished = (prevRound.matches ?? []).some(
 (m) => m.status !== "DONE" && m.status !== "BYE"
 );
 if (hasUnfinished) {
 return { isValid: false, uncompletedStage: prevRound.name };
 }
 }
 return { isValid: true, uncompletedStage: null as string | null };
 }, [bracket, nextPlayableStage]);

 const canSimulateNextStage = isTeamCountValid && isPaymentValid && isBracketValid && stageValidation.isValid;
 const canSimulateAll = isTeamCountValid && isPaymentValid && isBracketValid;

 /** Số trận đã có lịch (BTC đã bấm "Xếp lịch thi đấu"). */
 const scheduledCount = useMemo(
 () =>
 (bracket?.rounds ?? []).reduce(
 (sum, r) => sum + (r.matches ?? []).filter((m) => !!m.matchDate && m.status !== "BYE").length,
 0
 ),
 [bracket]
 );

 /**
 * Danh sách trận cho Biên Bản Điện Tử: mọi trận có 2 đội thật.
 * Ưu tiên trận chưa đánh (để nhập tỷ số) rồi tới trận đã đánh gần nhất.
 */
 const playableMatches = useMemo(() => {
 const rows: { match: BracketMatch; roundName: string }[] = [];
 for (const r of bracket?.rounds ?? []) {
 for (const m of (r.matches ?? [])) {
 if (!m.teamA || !m.teamB) continue;
 if (m.teamA.tbd || m.teamB.tbd) continue;
 rows.push({ match: m, roundName: r.name });
 }
 }
 return rows.sort((a, b) => {
 const rank = (m: BracketMatch) => (m.status === "DONE" ? 1 : 0);
 return rank(a.match) - rank(b.match) || (a.match.matchDate ?? "").localeCompare(b.match.matchDate ?? "");
 });
 }, [bracket]);

   // Tìm đội bóng của Cầu thủ hiện tại trong giải này (nếu có)
  const myTeam = useMemo(() => {
    if (!selected || !authUser) return null;
    const myEmail = (authUser.email || "").toLowerCase().trim();
    const myPhone = (authUser.phone || "").trim();
    const myName = (authUser.fullName || (authUser as any)?.name || "").toLowerCase().trim();

    return (selected?.teams ?? []).find((t: any) => {
      const tEmail = (t.captainEmail || "").toLowerCase().trim();
      const tPhone = (t.captainPhone || "").trim();
      const tName = (t.captainName || "").toLowerCase().trim();
      const members = String(t.memberNames || "").toLowerCase();

      return (
        (myEmail && tEmail === myEmail) ||
        (myPhone && tPhone === myPhone) ||
        (myName && tName === myName) ||
        (myName && members.includes(myName))
      );
    }) ?? null;
  }, [selected, authUser]);

  // Kiểm tra Cầu thủ này có nằm trong danh sách email được mời không
  const isInvited = useMemo(() => {
    if (!selected) return false;
    const myEmail = (authUser?.email || "").toLowerCase().trim();
    if (!myEmail) return false;
    return (selected?.invitedEmails ?? []).some((e) => (e ?? "").toLowerCase().trim() === myEmail);
  }, [selected, authUser?.email]);

  // Quyền truy cập Kênh Trao Đổi (Chat) giải đấu:
  // Chỉ Ban Tổ Chức (canManage) hoặc Cầu thủ có đội bóng tham gia giải (myTeam) mới có quyền truy cập
  const canAccessTournamentChat = useMemo(() => {
    return Boolean(canManage || myTeam);
  }, [canManage, myTeam]);

  // Trận đấu tiếp theo của đội Cầu thủ (nếu giải đã bốc thăm và có lịch)
  const myNextMatch = useMemo(() => {
    if (!bracket?.rounds || !myTeam) return null;
    for (const r of bracket.rounds) {
      for (const m of (r.matches ?? [])) {
        if (!m.teamA || !m.teamB || m.status === "BYE") continue;
        const isTeamA = m.teamA.name === myTeam.teamName;
        const isTeamB = m.teamB.name === myTeam.teamName;
        if (isTeamA || isTeamB) {
          const opponent = isTeamA ? m.teamB : m.teamA;
          return {
            match: m,
            roundTitle: r.name || (r as any)?.title || "Vòng đấu",
            opponentName: opponent.name || "Chưa xác định",
            isDone: m.status === "DONE",
            scoreA: m.scoreA,
            scoreB: m.scoreB,
            myScore: isTeamA ? m.scoreA : m.scoreB,
            oppScore: isTeamA ? m.scoreB : m.scoreA,
            matchDate: m.matchDate,
            timeSlot: m.timeSlot,
            pitchName: m.pitchName,
          };
        }
      }
    }
    return null;
  }, [bracket, myTeam]);

  // Danh sách toàn bộ các trận đã có lịch để hiển thị cho Cầu thủ
  const allScheduledMatches = useMemo(() => {
    if (!bracket?.rounds) return [];
    const rows: { match: BracketMatch; roundName: string }[] = [];
    for (const r of bracket.rounds) {
      for (const m of (r.matches ?? [])) {
        if (!m.teamA || !m.teamB || m.status === "BYE") continue;
        rows.push({ match: m, roundName: r.name });
      }
    }
    return rows.sort((a, b) => {
      const da = a.match.matchDate ?? "9999-99-99";
      const db = b.match.matchDate ?? "9999-99-99";
      return da.localeCompare(db) || (a.match.timeSlot ?? "").localeCompare(b.match.timeSlot ?? "");
    });
  }, [bracket]);

  // Tự động chuyển tab thông minh theo thể thức giải đấu
  useEffect(() => {
    if (!selected) return;
    if (selected?.format === "ROUND_ROBIN") {
      setActiveTab("rounds");
    } else {
      setActiveTab("bracket");
    }
  }, [selected?.id, selected?.format]);

  // Trận cầu nổi bật dành cho khán giả vãng lai
  const guestSpotlightMatch = useMemo(() => {
    if (!allScheduledMatches.length) return null;
    const live = allScheduledMatches.find((m) => m.match.status === "IN_PROGRESS");
    if (live) return live;
    const upcoming = allScheduledMatches.find(
      (m) =>
        m.match.status === "SCHEDULED" &&
        m.match.teamA &&
        !m.match.teamA.tbd &&
        m.match.teamB &&
        !m.match.teamB.tbd
    );
    if (upcoming) return upcoming;
    return allScheduledMatches[0] || null;
  }, [allScheduledMatches]);

  // Đội quán quân của giải đấu (nếu đã xong trận chung kết)
  const tournamentChampion = useMemo(() => {
    if (!bracket?.rounds?.length) return null;
    const finalRound = bracket.rounds[bracket.rounds.length - 1];
    const finalMatch = finalRound?.matches?.[0];
    return finalMatch?.status === "DONE" && finalMatch?.winner ? finalMatch.winner : null;
  }, [bracket]);

  const sheetMatch = useMemo(
    () => playableMatches.find((p) => p.match.matchId === sheetMatchId)?.match ?? null,
    [playableMatches, sheetMatchId]
  );
  const sheetRound = useMemo(
    () => playableMatches.find((p) => p.match.matchId === sheetMatchId)?.roundName ?? "",
    [playableMatches, sheetMatchId]
  );

  // Mặc định chọn trận đầu tiên trong danh sách cho biên bản.
  useEffect(() => {
    if (!playableMatches.length) {
      setSheetMatchId("");
      return;
    }
    if (!playableMatches.some((p) => p.match.matchId === sheetMatchId)) {
      setSheetMatchId(playableMatches[0].match.matchId);
    }
  }, [playableMatches, sheetMatchId]);

   const syncTournamentUpdate = (updated: Tournament | null) => {
    if (!updated) return;
    setTournaments((prev) => {
      const idx = prev.findIndex((t) => t.id === updated.id);
      if (idx >= 0) {
        return [...prev.slice(0, idx), updated, ...prev.slice(idx + 1)];
      }
      return [updated, ...prev];
    });
  };

  const handleConfirmPayment = async (teamName: string) => {
    if (!selected) return;
    if (!canManage) {
      triggerToast("Chỉ Ban tổ chức (BTC) hoặc Quản trị viên mới có quyền duyệt lệ phí.");
      return;
    }
    try {
      setConfirmingTeam(teamName);
      const res = await confirmTeamPayment(selected.id, teamName);
      const updated = await refreshTournamentInCache(selected.id);
      syncTournamentUpdate(updated);
      triggerToast(res.message);
    } catch (err: any) {
      triggerToast(err?.message || "Xác nhận thất bại.");
    } finally {
      setConfirmingTeam(null);
    }
  };

 const handleFill = async (count?: number) => {
    if (!selected) return;
    try {
      setFillBusy(true);
      const res = await fillSimulatedTeams(selected.id, count);
      // Cập nhật ngay lập tức giải đấu vừa thay đổi trong cache & local state (0ms độ trễ)
      const updated = await refreshTournamentInCache(selected.id);
      if (updated) {
        syncTournamentUpdate(updated);
      } else {
        const fullList = await fetchTournaments(true);
        if (fullList.length) setTournaments(fullList);
      }
      triggerToast(res.message);
    } catch (err: any) {
      triggerToast(err?.message || "Cần đăng nhập ORGANIZER hoặc ADMIN để giả lập.");
    } finally {
      setFillBusy(false);
    }
  };

  const handleClearSimulated = async () => {
    if (!selected) return;
    try {
      setClearBusy(true);
      const res = await clearSimulatedTeams(selected.id);
      // Xoá sạch đội Test và đồng bộ ngay lập tức không cần tải lại trang
      const updated = await refreshTournamentInCache(selected.id);
      if (updated) {
        syncTournamentUpdate(updated);
      } else {
        const fullList = await fetchTournaments(true);
        if (fullList.length) setTournaments(fullList);
      }
      triggerToast(res.message);
    } catch (err: any) {
      triggerToast(err?.message || "Cần đăng nhập ORGANIZER hoặc ADMIN để dọn đội Test.");
    } finally {
      setClearBusy(false);
    }
  };

   const startSimulate = async (nextStageOnly: boolean = false) => {
  if (!selected) return;
  try {
  setSimulateBusy(true);
  const res = await simulateTournamentResults(selected.id, nextStageOnly);
  // Tai lai giai de ket qua gia lap hien ngay tren cay nhanh dau
  const updated = await refreshTournamentInCache(selected.id);
  syncTournamentUpdate(updated);
  triggerToast(res.message);
  setConfirmSimulate(false);
  setConfirmStageSimulate(false);
  } catch (err: any) {
  triggerToast(err?.message || "Cần đăng nhập ORGANIZER, OWNER hoặc ADMIN để giả lập.");
  } finally {
  setSimulateBusy(false);
  }
  };

 const startDraw = async () => {
 if (!selected) return;
 try {
 setDrawBusy(true);
 const res = await drawTournamentBracket(selected.id);
 const r1 = res.bracket.rounds[0]?.matches ?? [];
 const pairs = r1
 .filter((m) => m.status === "SCHEDULED" && m.teamA && m.teamB)
 .map((m) => ({ matchId: m.matchId, teamA: m.teamA!.name, teamB: m.teamB!.name }));
 const byes = r1.filter((m) => m.status === "BYE" && m.bye).map((m) => m.bye!.name);
 setLottery({ pairs, byes, groups: (res.bracket as any)?.groups });
 setConfirmDraw(false);
 // Tai lai giai de cay nhanh dau (bracketJson moi) hien ngay, khong can F5
 const updated = await refreshTournamentInCache(selected.id);
   syncTournamentUpdate(updated);
 } catch (err: any) {
 triggerToast(err?.message || "Cần đăng nhập ORGANIZER hoặc ADMIN để bốc thăm.");
 } finally {
 setDrawBusy(false);
 }
 };

 /** BTC sinh lịch thật cho toàn bộ trận (ngày + khung giờ + sân) rồi lưu vào hệ thống. */
 const handleSchedule = async () => {
 if (!selected || !isScheduleValid) return;
 try {
 setScheduleBusy(true);
 const num = (v: string, fb: number) => {
 const n = parseInt(v, 10);
 return Number.isFinite(n) && n > 0 ? n : fb;
 };
 const res = await generateTournamentSchedule(selected.id, {
 startDate: scheduleForm.startDate.trim() || undefined,
 matchesPerDay: num(scheduleForm.matchesPerDay, 2),
 daysBetweenRounds: parseInt(scheduleForm.daysBetweenRounds, 10) || 0,
 startHour: num(scheduleForm.startHour, 17),
 matchMinutes: num(scheduleForm.matchMinutes, 120),
 });
 triggerToast(res.message);
 setShowScheduleForm(false);
 setActiveTab("bracket");
 // Tai lai giai de lich da sinh hien ngay tren cay nhanh dau
 const updated = await refreshTournamentInCache(selected.id);
   syncTournamentUpdate(updated);
 } catch (err: any) {
 triggerToast(err?.message || "Cần đăng nhập ORGANIZER hoặc ADMIN để xếp lịch.");
 } finally {
 setScheduleBusy(false);
 }
 };

 // BXH thật: thắng/hòa/thua/điểm/hiệu số/bàn thắng/bàn thua tính từ các trận DONE trong nhánh đấu.
 // Thắng = 3đ, Hòa = 1đ. Xếp: điểm → hiệu số → bàn thắng → tỷ lệ thắng.
 const tableRows = useMemo(() => {
 const base = new Map<string, { team: string; captain: string; winRate: number; simulated: boolean; played: number; won: number; drawn: number; lost: number; gf: number; ga: number }>();
 (selected?.teams ?? []).forEach((t) =>
 base.set(t.teamName, {
 team: t.teamName,
 captain: t.captainName ?? "—",
 winRate: t.winRate ?? 0,
 simulated: !!t.simulated,
 played: 0,
 won: 0,
 drawn: 0,
 lost: 0,
 gf: 0,
 ga: 0,
 })
 );
 bracket?.rounds.forEach((r) =>
 r.matches.forEach((m) => {
 if (m.status !== "DONE" || !m.teamA || !m.teamB) return;
 const a = base.get(m.teamA.name);
 const b = base.get(m.teamB.name);
 const sa = m.scoreA ?? 0;
 const sb = m.scoreB ?? 0;
 if (a) {
 a.played += 1;
 a.gf += sa;
 a.ga += sb;
 }
 if (b) {
 b.played += 1;
 b.gf += sb;
 b.ga += sa;
 }
 if (!m.winner) {
 if (a) a.drawn += 1;
 if (b) b.drawn += 1;
 } else if (m.winner === m.teamA.name) {
 if (a) a.won += 1;
 if (b) b.lost += 1;
 } else {
 if (b) b.won += 1;
 if (a) a.lost += 1;
 }
 })
 );

 const getStageStatus = (teamName: string) => {
 if (!bracket?.rounds || bracket.rounds.length === 0) {
 return { label: "Đã ghi danh", tone: "bg-slate-100 text-slate-700 border-slate-200" };
 }
 const totalRounds = bracket.rounds.length;
 const finalRound = bracket.rounds[totalRounds - 1];
 const finalMatch = finalRound?.matches?.[0];

 if (finalMatch?.status === "DONE" && finalMatch.winner) {
 if (finalMatch.winner === teamName) {
 return { label: "Vô Địch", tone: "bg-amber-100 text-amber-900 border-amber-300 font-bold shadow-xs" };
 }
 if ((finalMatch.teamA?.name === teamName || finalMatch.teamB?.name === teamName) && finalMatch.winner !== teamName) {
 return { label: "Á Quân", tone: "bg-slate-100 text-slate-800 border-slate-300 font-bold" };
 }
 }

 for (let ri = totalRounds - 1; ri >= 0; ri--) {
 const round = bracket.rounds[ri];
 for (const m of (round.matches ?? [])) {
 const isInMatch = m.teamA?.name === teamName || m.teamB?.name === teamName;
 if (!isInMatch) continue;

 if (m.status === "DONE") {
 if (m.winner === teamName) {
 return { label: `Thắng ${round.name}`, tone: "bg-emerald-50 text-emerald-800 border-emerald-200 font-bold" };
 } else if (m.winner && m.winner !== teamName) {
 return { label: `Dừng bước (${round.name})`, tone: "bg-slate-50 text-slate-500 border-slate-200" };
 }
 } else {
 const isFinal = ri === totalRounds - 1;
 return {
 label: isFinal ? "Tranh Chung Kết" : `Đang đấu ${round.name}`,
 tone: isFinal ? "bg-amber-50 text-amber-800 border-amber-200 font-bold" : "bg-sky-50 text-sky-800 border-sky-200 font-bold"
 };
 }
 }
 }

 return { label: "Đang thi đấu", tone: "bg-sky-50 text-sky-700 border-sky-200" };
 };

 return Array.from(base.values())
 .map((r) => ({
 ...r,
 points: r.won * 3 + r.drawn,
 diff: r.gf - r.ga,
 stageStatus: getStageStatus(r.team),
 }))
 .sort((x, y) => y.points - x.points || y.diff - x.diff || y.gf - x.gf || (y.winRate ?? 0) - (x.winRate ?? 0));
 }, [selected, bracket]);

 /** Huỷ kết quả để nhập lại — backend xóa bản ghi và cầu thủ ghi bàn, phong độ tự tính lại. */
 const handleUndoScore = async (m: BracketMatch) => {
 if (!selected) return;
 try {
 setSavingMatch(m.matchId);
 const res = await undoMatchResult(selected.id, m.matchId);
 triggerToast(
 `${res.message}` +
 (res.goalEventsRemoved ? ` • Đã xóa ${res.goalEventsRemoved} dòng cầu thủ ghi bàn.` : "")
 );
 setScorerOpen((o) => {
 const next = { ...o };
 delete next[m.matchId];
 return next;
 });
 setMatchStats((prev) => {
  const next = { ...prev };
  delete next[m.matchId];
  return next;
 });
 setScorerRows((prev) => {
 const next = { ...prev };
 delete next[m.matchId];
 return next;
 });
 } catch (err: any) {
 triggerToast(err?.message || "Huỷ kết quả thất bại.");
 } finally {
 setSavingMatch(null);
 }
 };

 const handleSaveScore = async (m: BracketMatch) => {
 if (!selected || !m.teamA || !m.teamB) return;
 const s = scores[m.matchId] ?? { a: String(m.scoreA ?? 0), b: String(m.scoreB ?? 0) };
 const scoreA = Number(s.a);
 const scoreB = Number(s.b);
 if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
 triggerToast("Tỷ số phải là số nguyên lớn hơn hoặc bằng 0.");
 return;
 }
 const isLeague = selected?.format === "ROUND_ROBIN";
 if (scoreA === scoreB && !isLeague) {
 triggerToast("Vòng loại trực tiếp cần phân thắng bại, không nhận tỷ số hòa.");
 return;
 }
 const rows = (scorerRows[m.matchId] ?? [])
 .map((r) => ({
 playerName: r.player.trim(),
 teamName: r.team,
 goals: Math.max(0, Math.floor(Number(r.goals) || 0)),
 assists: Math.max(0, Math.floor(Number(r.assists) || 0)),
 }))
 .filter((r) => r.playerName && (r.goals > 0 || r.assists > 0));
 try {
 setSavingMatch(m.matchId);
 const res = await saveMatchResult(selected.id, {
 matchId: m.matchId,
 scoreA,
 scoreB,
 scorers: rows,
  yellowCardsA: Number((matchStats[m.matchId] ?? {}).yellowA ?? 0),
  yellowCardsB: Number((matchStats[m.matchId] ?? {}).yellowB ?? 0),
  redCardsA: Number((matchStats[m.matchId] ?? {}).redA ?? 0),
  redCardsB: Number((matchStats[m.matchId] ?? {}).redB ?? 0),
  substitutionsA: Number((matchStats[m.matchId] ?? {}).subA ?? 0),
  substitutionsB: Number((matchStats[m.matchId] ?? {}).subB ?? 0),
  mvpPlayer: ((matchStats[m.matchId] ?? {}).mvp ?? "").trim() || undefined,
  notes: ((matchStats[m.matchId] ?? {}).notes ?? "").trim() || undefined,
 });
 const forms = (res.formChanges ?? [])
 .map((c: any) => `${c.team} ${c.after?.record ?? ""}`)
 .join(" • ");
 triggerToast(`${res.message}${forms ? ` | Phong độ: ${forms}` : ""}`);
 if (selected?.id) loadTopScorers(selected.id);
 setScorerRows((prev) => {
 const next = { ...prev };
 delete next[m.matchId];
 return next;
 });
 } catch (err: any) {
 triggerToast(err?.message || "Lưu kết quả thất bại.");
 } finally {
 setSavingMatch(null);
 }
 };

 const addScorerRow = (m: BracketMatch) => {
 if (!m.teamA || !m.teamB) return;
 setScorerRows((prev) => ({
 ...prev,
 [m.matchId]: [...(prev[m.matchId] ?? []), { player: "", team: m.teamA!.name, goals: "1", assists: "0" }],
 }));
 };

 const setScorerRow = (matchId: string, idx: number, patch: Partial<{ player: string; team: string; goals: string; assists: string }>) => {
 setScorerRows((prev) => ({
 ...prev,
 [matchId]: (prev[matchId] ?? []).map((r, i) => (i === idx ? { ...r, ...patch } : r)),
 }));
 };

 const removeScorerRow = (matchId: string, idx: number) => {
 setScorerRows((prev) => ({
 ...prev,
 [matchId]: (prev[matchId] ?? []).filter((_, i) => i !== idx),
 }));
 };

 const handleSetMatchScore = (matchId: string, side: "a" | "b", val: string) => {
   setScores((s) => ({
     ...s,
     [matchId]: {
       a: side === "a" ? val : (s[matchId]?.a ?? "0"),
       b: side === "b" ? val : (s[matchId]?.b ?? "0"),
     },
   }));
 };





 const renderMatch = (match: BracketMatch, idx: number, roundName?: string) => {
 if (match.status === "BYE" && match.bye) {
 return (
 <div key={match.matchId} style={{ animationDelay: `${Math.min(idx, 6) * 60}ms` }} className="animate-fade-in-up bg-amber-50 rounded-2xl border border-amber-300 overflow-hidden text-[14px]">
 <div className="p-3 flex justify-between items-center gap-2">
 <span className="font-bold text-amber-900 truncate">{match.bye.name}</span>
 <span className="px-2 py-0.5 rounded bg-amber-500 text-white text-[14px] font-bold shrink-0">Miễn vòng</span>
 </div>
 {match.bye.record && (
 <div className="px-3 pb-2 text-[14px] font-mono text-amber-700 ">Thành tích {match.bye.record} • Hạt giống #{match.bye.seed ?? "—"}</div>
 )}
 </div>
 );
 }
 const tbd = match.status === "TBD";
 const done = match.status === "DONE";
 const isMyMatch = Boolean(myTeam && (match.teamA?.name === myTeam.teamName || match.teamB?.name === myTeam.teamName));
  const editable = canManage && !isClosed && match.status === "SCHEDULED" && match.teamA && !match.teamA.tbd && match.teamB && !match.teamB.tbd;
 const cur = scores[match.matchId] ?? { a: String(match.scoreA ?? 0), b: String(match.scoreB ?? 0) };
 const setScore = (side: "a" | "b", v: string) =>
 setScores((s) => ({ ...s, [match.matchId]: { a: side === "a" ? v : (s[match.matchId]?.a ?? String(match.scoreA ?? 0)), b: side === "b" ? v : (s[match.matchId]?.b ?? String(match.scoreB ?? 0)) } }));
 return (
 <div key={match.matchId} style={{ animationDelay: `${Math.min(idx, 6) * 60}ms` }} className={`animate-fade-in-up rounded-2xl border overflow-hidden text-[14px] shadow-xs ${isMyMatch ? "ring-2 ring-[#0369a1] border-sky-400 bg-sky-50/70" : done ? "bg-sky-50 border-sky-300 " : "bg-slate-50 border-slate-200 "}`}>
 <div className="px-2.5 pt-2 font-mono text-[14px] font-bold text-slate-500 flex items-center justify-between gap-1">
 <span>{match.matchId} {isMyMatch && <span className="ml-1 px-1.5 py-0.5 rounded bg-[#0369a1] text-white text-[13px] font-bold">Trận của bạn</span>}</span>
 <div className="flex items-center gap-1">
 {done && <span className="text-sky-700 ">{match.winner ? "✓ ĐÃ ĐÁ" : "= HÒA"}</span>}
 {canManage && !isClosed && done && (
 <button
 type="button"
 title="Huỷ kết quả: mở lại trận để nhập tỷ số mới (phong độ tự tính lại)"
 aria-label={`Huỷ kết quả trận ${match.matchId}`}
 disabled={savingMatch === match.matchId}
 onClick={() => setConfirmUndo(match)}
 className="px-1.5 py-0.5 rounded-md border border-rose-300 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors text-[14px] font-bold disabled:opacity-40 active:scale-95"
 >
 {savingMatch === match.matchId ? "…" : "Huỷ KQ"}
 </button>
 )}
 </div>
 </div>
 {/* Lịch thi đấu thật do BTC sinh (POST /schedule) */}
 {match.matchDate && (
 <div className="px-2.5 pt-1.5 flex flex-wrap items-center gap-1">
 <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-700 text-[14px] font-bold">
 <Calendar className="w-2.5 h-2.5" />
 {prettyDate(match.matchDate)}
 </span>
 {match.timeSlot && (
 <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[14px] font-mono font-bold">
 <Clock className="w-2.5 h-2.5" />
 {match.timeSlot}
 </span>
 )}
 {match.pitchName && (
 <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[14px] font-bold truncate max-w-full">
 {match.pitchName}
 </span>
 )}
 </div>
 )}
 {[match.teamA, match.teamB].map((t, i) => {
 const isWinner = done && match.winner === t?.name;
 return (
 <div key={i}>
 {i === 1 && <div className="border-t border-slate-200 " />}
 <div className={`p-3 flex justify-between items-center gap-2 ${t?.tbd ? "text-slate-500 font-semibold" : isWinner ? "text-sky-900 font-bold" : "text-slate-700 font-bold"}`}>
 <span className="truncate flex items-center gap-1">{t?.name ?? "?"}{isWinner ? " 👑" : ""}{myTeam && t?.name === myTeam.teamName && <span className="px-1.5 py-0.2 rounded bg-sky-200 text-sky-900 font-bold text-[13px]">Đội bạn</span>}</span>
 {t && !t.tbd && (t.record || t.form) && (
 <span className="font-mono text-[14px] text-slate-500 shrink-0">{t.record ?? t.form}</span>
 )}
 </div>
 </div>
 );
 })}
 {editable && (
 <div className="px-2.5 pb-2.5 space-y-2">
 <div className="flex items-center gap-1.5">
 <input
 type="number"
 min={0}
 aria-label={`Bàn thắng ${match.teamA?.name}`}
 value={cur.a}
 onChange={(e) => setScore("a", e.target.value)}
 className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
 />
 <span className="font-mono font-bold text-slate-500">–</span>
 <input
 type="number"
 min={0}
 aria-label={`Bàn thắng ${match.teamB?.name}`}
 value={cur.b}
 onChange={(e) => setScore("b", e.target.value)}
 className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
 />
 <button
 type="button"
 onClick={() => handleSaveScore(match)}
 disabled={savingMatch === match.matchId}
 className="flex-1 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1"
 >
 {savingMatch === match.matchId ? (
 <RefreshCw className="w-3.5 h-3.5 animate-spin" />
 ) : (
 <Check className="w-3.5 h-3.5" />
 )}
 <span>{savingMatch === match.matchId ? "Đang lưu…" : "Lưu KQ"}</span>
 </button>
 </div>
 <div>
 <button
 type="button"
 onClick={() => setScorerOpen((o) => ({ ...o, [match.matchId]: !o[match.matchId] }))}
 aria-expanded={!!scorerOpen[match.matchId]}
 className="text-[14px] font-bold text-sky-800 hover:underline"
 >
 {scorerOpen[match.matchId] ? "▾ Ẩn ghi bàn/kiến tạo" : "＋ Ghi bàn/kiến tạo (tùy chọn)"}
 </button>
 {scorerOpen[match.matchId] && (
 <div className="mt-1.5 space-y-1.5 rounded-lg bg-white border border-slate-200 p-2">
 {(scorerRows[match.matchId] ?? []).map((row, ri) => (
 <div key={ri} className="grid grid-cols-[1fr_86px_44px_44px_24px] gap-1 items-center">
 <input
 type="text"
 aria-label="Tên cầu thủ"
 placeholder="Tên cầu thủ"
 value={row.player}
 onChange={(e) => setScorerRow(match.matchId, ri, { player: e.target.value })}
 className="px-1.5 py-1 rounded-md border border-slate-300 bg-white text-[14px] min-w-0 focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
 />
 <CustomSelect
 aria-label="Đội của cầu thủ"
 value={row.team}
 onChange={(e) => setScorerRow(match.matchId, ri, { team: e.target.value })}
 className="px-1 py-1 rounded-md border border-slate-300 bg-white text-[14px] font-bold focus:outline-none focus:ring-1 focus:ring-[#0369a1] truncate"
 >
 <option value={match.teamA?.name}>{match.teamA?.name}</option>
 <option value={match.teamB?.name}>{match.teamB?.name}</option>
 </CustomSelect>
 <input
 type="number" min={0} aria-label="Số bàn" title="Bàn"
 value={row.goals}
 onChange={(e) => setScorerRow(match.matchId, ri, { goals: e.target.value })}
 className="px-1 py-1 rounded-md border border-slate-300 bg-white text-[14px] font-mono text-center focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
 />
 <input
 type="number" min={0} aria-label="Kiến tạo" title="Kiến tạo"
 value={row.assists}
 onChange={(e) => setScorerRow(match.matchId, ri, { assists: e.target.value })}
 className="px-1 py-1 rounded-md border border-slate-300 bg-white text-[14px] font-mono text-center focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
 />
 <button
 type="button"
 aria-label="Xóa dòng"
 onClick={() => removeScorerRow(match.matchId, ri)}
 className="text-rose-600 hover:text-rose-700 font-bold"
 >
 ×
 </button>
 </div>
 ))}
 <div className="flex items-center justify-between">
 <span className="text-[14px] text-slate-600">Cột: tên • đội • bàn • kiến tạo</span>
 <button
 type="button"
 onClick={() => addScorerRow(match)}
 className="text-[14px] font-bold text-sky-700 hover:underline"
 >
 + Thêm cầu thủ
 </button>
 </div>
 </div>
 )}
 </div>
 </div>
 )}
 {done && (
 <div className="px-2.5 pb-2.5 font-mono text-center text-sm font-bold text-sky-800 ">
 {match.scoreA} – {match.scoreB}
 </div>
 )}
 {/* Nút Xem Chi Tiết Trận Inline (Motip FotMob / Flashscore) */}
 <div className="px-2.5 py-1.5 bg-slate-50/90 border-t border-slate-200/80 flex items-center justify-between">
   <button
     type="button"
     onClick={() => setSelectedMatchDetail({ match, roundName })}
     className="text-[13px] font-bold text-[#0369a1] hover:text-[#075985] hover:underline inline-flex items-center gap-1 cursor-pointer transition-colors"
   >
     <span>Chi tiết trận</span>
     <ChevronRight className="w-3.5 h-3.5" />
   </button>
   {done ? (
     <span className="font-mono text-[13px] font-bold text-sky-800 px-1.5 py-0.5 rounded bg-sky-100">
       {match.scoreA} – {match.scoreB}
     </span>
   ) : (
     <span className="text-[13px] text-slate-500 font-medium">
       {match.timeSlot || (tbd ? "Chờ bốc" : "Sắp đá")}
     </span>
   )}
 </div>
  </div>
);
};

  if (tournaments.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-[#0369a1] animate-spin mx-auto" />
        <p className="text-sm font-bold text-slate-700">Đang tải thông tin giải đấu...</p>
      </div>
    );
  }

  if (!selected) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
        <p className="text-sm font-bold text-slate-700">Không tìm thấy thông tin giải đấu</p>
        {tournaments.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedId(String(tournaments[0].id))}
            className="px-4 py-2 rounded-xl bg-[#0369a1] text-white font-bold text-[14px] cursor-pointer"
          >
            Xem giải: {tournaments[0].title}
          </button>
        )}
      </div>
    );
  }

  return (
 <div className="space-y-4 sm:space-y-8 text-slate-900 transition-colors duration-200">

      {/* BANNER THÔNG BÁO GIẢI ĐÃ KẾT THÚC / CHẾ ĐỘ CHỈ XEM */}
      {isClosed && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-slate-800 shadow-xs animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                Giải Đấu Đã Kết Thúc (Chế Độ Lưu Trữ / Chỉ Xem)
              </h4>
              <p className="text-[14px] text-amber-800 mt-0.5">
                Toàn bộ kết quả, tỷ số các vòng và nhánh đấu đã được đóng băng. Bạn chỉ có thể tra cứu và xem lại dữ liệu lịch sử.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-500 text-slate-950 font-bold text-[14px] self-start sm:self-auto shrink-0 shadow-xs">
            Đã Hoàn Tất
          </span>
        </div>
      )}
 {/* Toast Notification */}
 {toastMessage && (
 <div className="fixed top-4 inset-x-4 sm:inset-x-auto sm:top-6 sm:right-6 z-50 bg-slate-900 text-white px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl shadow-2xl flex items-center space-x-3 border border-sky-400 animate-fade-in-up sm:max-w-sm">
 <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
 <span className="font-semibold text-[14px] sm:text-sm">{toastMessage}</span>
 </div>
 )}

 {/* Banner Ảnh Bìa Giải Đấu Trực Quan */}
 {selected && (
   <div className="relative h-44 sm:h-56 w-full rounded-2xl bg-slate-900 overflow-hidden border border-slate-200 shadow-xs">
     <SafeImage
       src={(() => {
         const raw = selected?.bannerUrl || (selected as any)?.imageUrl || "";
         if (raw && !String(raw).includes("copa-action")) return raw;
         const st = String(selected?.sportType || "").toUpperCase();
         if (st.includes("FUTSAL")) return "/images/pitch-futsal.jpg";
         if (st.includes("11")) return "/images/pitch-11.jpg";
         if (st.includes("5")) return "/images/pitch-5.jpg";
         return "/images/pitch-7.jpg";
       })()}
       alt={selected?.title}
       className="w-full h-full object-cover brightness-75"
     />
     <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
     <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 text-white">
       <div>
         <div className="flex items-center gap-2 mb-1.5 flex-wrap">
           <span className="px-2.5 py-0.5 rounded-md bg-white/20 backdrop-blur-md text-white font-bold text-[13px] border border-white/20">
             {sportLabel(selected?.sportType)}
           </span>
           <span className="px-2.5 py-0.5 rounded-md bg-white/20 backdrop-blur-md text-white font-bold text-[13px] border border-white/20">
             {formatLabel(selected?.format)}
           </span>
           <span className="px-2.5 py-0.5 rounded-md bg-emerald-600/90 text-white font-bold text-[13px]">
             {selected?.status === "ONGOING" ? "Đang diễn ra" : selected?.status === "COMPLETED" ? "Đã kết thúc" : "Đang mở"}
           </span>
         </div>
         <h2 className="text-xl sm:text-2xl font-bold text-white leading-tight drop-shadow-sm">
           {selected?.title}
         </h2>
         <p className="text-[13px] text-slate-300 font-medium mt-1">
           📍 {selected?.pitchName || selected?.location || "Đà Nẵng"} • Thưởng: {formatMoney(selected?.prizePool)}
         </p>
       </div>

       <div className="text-right shrink-0">
         <span className="px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-amber-300 font-bold text-[13px] border border-amber-300/30">
           {teamCount}/{teamCap || "—"} Đội Thi Đấu
         </span>
       </div>
     </div>
   </div>
 )}

 {/* Main Header Banner */}
 <div className="bg-white border border-slate-300 rounded-lg p-5 text-slate-900">
 <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-6 relative z-10">
 <div className="min-w-0">
 <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#0369a1]/10 border border-[#0369a1]/30 text-sky-800 text-[14px] font-bold mb-3">
 <Trophy className="w-4 h-4 text-sky-700 " />
 <span>
   {canManage
     ? (selected ? `${selected?.title} • Quản Trị Nhánh Đấu` : "Quản trị giải đấu & Lịch trình")
     : (selected ? `${selected?.title} • Bảng Đấu & Lịch Thi Đấu` : "Theo dõi giải đấu & Lịch thi đấu")}
 </span>
 </div>
 <h1 className="text-lg sm:text-3xl font-semibold tracking-tight text-slate-900 ">
   {canManage ? "Quản Trị Nhánh Đấu & Lịch Trình" : "Bảng Đấu & Lịch Thi Đấu"}
 </h1>
 <p className="text-slate-600 text-[14px] sm:text-sm mt-1 max-w-2xl">
 {selected
 ? `${sportLabel(selected?.sportType)} • ${Boolean((bracket as any)?.groups?.length) ? "Chia Bảng & Loại Trực Tiếp" : formatLabel(selected?.format)} • ${teamCount}/${teamCap || "—"} đội • Khởi tranh ${formatDate(selected?.startDate)}`
 : canManage
 ? "Chọn một giải đấu để quản lý nhánh đấu và xếp lịch."
 : "Chọn giải đấu để theo dõi bảng đấu, nhánh thi đấu và phong độ các đội."}
 </p>
 </div>

 {/* Tournament selector + management actions */}
 <div className="flex flex-col gap-3 min-w-0 lg:min-w-[320px]">
 {canManage ? (
   <>
     <label className="text-[14px] font-bold text-slate-500 tracking-wider" htmlFor="bracket-tournament">
       Giải đấu đang quản lý
     </label>
     <CustomSelect
       id="bracket-tournament"
       value={selectedId}
       onChange={(e) => setSelectedId(e.target.value)}
       className="bg-slate-50 border border-slate-200 text-[14px] font-semibold text-slate-900 rounded-xl px-3.5 py-2.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#0369a1] max-w-full"
     >
       {tournaments.length === 0 && <option value="">Chưa có giải đấu</option>}
       {[...tournaments].sort((a, b) => Number(b.id) - Number(a.id)).map((t) => (
         <option key={t.id} value={t.id}>
           {t.title} ({confirmedCount(t)}/{t.totalTeams ?? "—"} đội • {t.status})
         </option>
       ))}
     </CustomSelect>

     <div className="flex flex-wrap items-center gap-2">
       {selected?.joinMode === "INVITE_ONLY" && (
         <button
           type="button"
           onClick={() => setShowInviteModal(true)}
           title="Giải có ràng buộc mời qua email — Mở popup gửi thư mời"
           className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs active:scale-95 cursor-pointer"
         >
           <Mail className="w-4 h-4 text-[#0369a1]" />
           <span>Mời Email</span>
         </button>
       )}
       <button
         onClick={() => handleFill()}
         disabled={!canAct || !selected || full || fillBusy}
         title="Tự động thêm đúng số đội ngẫu nhiên còn thiếu cho đủ quy mô giải, giữ nguyên 100% các đội thủ công bạn đã tạo"
         className="px-3.5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
       >
         {fillBusy ? (
           <RefreshCw className="w-4 h-4 animate-spin" />
         ) : (
           <UserPlus className="w-4 h-4" />
         )}
         <span>{full ? "Đã đủ đội" : `+ Điền Ngẫu Nhiên (${selected && teamCap ? teamCap - teamCount : ""} Đội)`}</span>
       </button>

       {selected && !full && (
         <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5">
           <UserPlus className="w-3.5 h-3.5 text-[#0369a1] shrink-0" />
           <input
             type="number"
             min={1}
             max={Math.max(1, teamCap - teamCount)}
             value={addCount}
             onChange={(e) => setAddCount(e.target.value.replace(/[^0-9]/g, ""))}
             aria-label="Số đội Test muốn thêm vào giải"
             title="Nhập số đội muốn thêm (tối đa sức chứa còn trống)"
             className="w-12 bg-white border border-slate-200 rounded-lg px-2 py-1 text-[14px] font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
           />
           <span className="text-[14px] font-bold text-slate-500 shrink-0">đội</span>
           <button
             onClick={() => handleFill(Number(addCount))}
             disabled={fillBusy || !canManage || !Number(addCount)}
             title="Thêm đúng số đội Test đã nhập vào giải đang chọn"
             className="px-2.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
           >
             {fillBusy ? "..." : "Thêm đội"}
           </button>
         </div>
       )}

       {simulatedCount > 0 && (
         <button
           onClick={handleClearSimulated}
           disabled={!canAct || !selected || clearBusy}
           title="Xóa đội ngẫu nhiên đã giả lập, giữ nguyên 100% các đội thủ công bạn đã tạo"
           className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs active:scale-95 disabled:opacity-40"
         >
           {clearBusy ? (
             <RefreshCw className="w-4 h-4 animate-spin" />
           ) : (
             <RotateCcw className="w-4 h-4 text-rose-600" />
           )}
           <span>Xoá {simulatedCount} Đội Ngẫu Nhiên</span>
         </button>
       )}

       <button
         onClick={() => (bracket ? setConfirmDraw(true) : startDraw())}
         disabled={!canAct || !selected || teamCount < 2 || drawBusy}
         title="Bốc thăm hạt giống theo thứ tự đăng ký, lưu nhánh đấu vào hệ thống"
         className="px-3.5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
       >
         {drawBusy ? (
           <RefreshCw className="w-4 h-4 animate-spin" />
         ) : (
           <Shuffle className="w-4 h-4" />
         )}
         <span>{bracket ? "Bốc thăm lại" : selected?.format === "ROUND_ROBIN" ? "Xếp lịch" : "Bốc thăm"}</span>
       </button>

       {bracket && (
         <>
           <button
             type="button"
             onClick={() => setConfirmStageSimulate(true)}
             disabled={!canAct || !selected || simulateBusy || !nextPlayableStage}
             title={nextPlayableStage ? `Giả lập kết quả vòng ${nextPlayableStage}` : "Đã hoàn thành toàn bộ các vòng đấu"}
             className="px-3.5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
           >
             {simulateBusy ? (
               <RefreshCw className="w-4 h-4 animate-spin" />
             ) : (
               <Play className="w-4 h-4 fill-white" />
             )}
             <span>{nextPlayableStage ? `Giả lập: ${nextPlayableStage}` : "Đã xong tất cả vòng"}</span>
           </button>

           {nextPlayableStage && (
             <button
               type="button"
               onClick={() => setConfirmSimulate(true)}
               disabled={!canAct || !selected || simulateBusy}
               title="Tự random tỷ số tất cả các vòng còn lại một lèo"
               className="px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-[14px] transition-colors flex items-center space-x-1.5 shadow-xs border border-slate-300 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
             >
               <Dices className="w-4 h-4 text-slate-500" />
               <span className="hidden sm:inline">Giả lập cả giải</span>
             </button>
           )}
         </>
       )}

       {bracket && (
         <button
           onClick={() => setShowScheduleForm((v) => !v)}
           disabled={!canAct || !selected || scheduleBusy}
           title="Sinh ngày + khung giờ + sân cho từng trận, lưu vào hệ thống"
           className={`px-3.5 py-2.5 rounded-xl font-semibold text-[14px] transition-colors flex items-center space-x-1.5 active:scale-95 disabled:opacity-40 ${
             showScheduleForm ? "bg-[#0369a1] text-white shadow-xs" : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-300"
           }`}
         >
           <Calendar className="w-4 h-4" />
           <span>Xếp Lịch</span>
         </button>
       )}
     </div>
   </>
 ) : (
   /* GIAO DIỆN CẦU THỦ & KHÁN GIẢ XEM GIẢI */
   <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
     {!full && !myTeam && !isClosed && (
       <a
         href={`/tournaments/register?tournamentId=${selected?.id}`}
         className="px-4 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] shadow-sm flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
       >
         <UserPlus className="w-4 h-4" />
         <span>Đăng Ký Đội</span>
       </a>
     )}
     {myTeam && (
       <span className="px-3.5 py-2.5 rounded-xl bg-sky-100 border border-sky-300 text-sky-900 font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-2xs shrink-0">
         <CheckCircle2 className="w-4 h-4 text-sky-700" />
         <span>Đã Đăng Ký ({myTeam.teamName})</span>
       </span>
     )}
   </div>
 )}

  {/* Các hộp xác nhận mở dạng popup gọn */}
 <ConfirmModal
 open={confirmDraw}
 title="Bốc thăm lại?"
 message={
 <>
 Giải <strong>“{selected?.title}”</strong> đã có nhánh đấu. Bốc thăm lại sẽ{" "}
 <strong>ghi đè toàn bộ nhánh cũ</strong>.
 </>
 }
 confirmLabel="Bốc thăm lại"
 danger={false}
 busy={drawBusy}
 onCancel={() => setConfirmDraw(false)}
 onConfirm={startDraw}
 />

 {/* Xác nhận giả lập từng giai đoạn */}
 <ConfirmModal
 open={confirmStageSimulate}
 title={`Kiểm tra điều kiện & giả lập: ${nextPlayableStage || "giai đoạn tiếp theo"}`}
 disabled={!canSimulateNextStage}
 message={
 <div className="space-y-3">
 <p className="text-[14px] text-slate-700">
 Hệ thống sẽ tự động phân định kết quả các trận thuộc <strong>“{nextPlayableStage}”</strong> của giải{" "}
 <strong>“{selected?.title}”</strong> sau khi kiểm tra đạt các tiêu chuẩn thi đấu:
 </p>

 <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-[13px] space-y-2">
 <div className="font-semibold text-slate-900 flex items-center justify-between pb-1.5 border-b border-slate-200">
 <span>Tiêu chuẩn thi đấu ({nextPlayableStage})</span>
 <span
 className={`px-2.5 py-0.5 rounded-lg text-[13px] font-bold ${
 canSimulateNextStage
 ? "bg-emerald-100 text-emerald-800"
 : "bg-rose-100 text-rose-800"
 }`}
 >
 {canSimulateNextStage ? "Đủ điều kiện" : "Chưa đủ điều kiện"}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isTeamCountValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Quân số đăng ký theo điều lệ</span>
 </span>
 <span className={`font-bold ${isTeamCountValid ? "text-emerald-700" : "text-rose-600"}`}>
 {teamCount}/{teamCap || "—"} Đội {isTeamCountValid ? "(Đạt)" : "(Chưa đủ)"}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isPaymentValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Xác nhận lệ phí tham gia</span>
 </span>
 <span className={`font-bold ${isPaymentValid ? "text-emerald-700" : "text-rose-600"}`}>
 {isPaymentValid ? "100% Đã thu phí" : `Còn ${pendingTeams.length} đội chờ thu phí`}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isBracketValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Sơ đồ phân nhánh thi đấu</span>
 </span>
 <span className={`font-bold ${isBracketValid ? "text-emerald-700" : "text-rose-600"}`}>
 {isBracketValid ? "Đã bốc thăm" : "Chưa bốc thăm"}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {stageValidation.isValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Tiến độ các vòng trước</span>
 </span>
 <span className={`font-bold ${stageValidation.isValid ? "text-emerald-700" : "text-rose-600"}`}>
 {stageValidation.isValid ? "Đã hoàn tất 100%" : `Chưa xong ${stageValidation.uncompletedStage}`}
 </span>
 </div>
 </div>

 {!canSimulateNextStage && (
 <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2">
 <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
 <span>
 {!isPaymentValid
 ? `Vui lòng bấm nút "Đã thu phí" cho ${pendingTeams.length} đội ở danh sách phía trên trước khi tiến hành thi đấu.`
 : !isTeamCountValid
 ? `Giải đấu chưa đủ ${teamCap} đội theo điều lệ. Hãy điền hoặc thêm đủ đội trước khi giả lập.`
 : !stageValidation.isValid
 ? `Cần hoàn tất các trận của vòng "${stageValidation.uncompletedStage}" trước khi tiến hành vòng này.`
 : "Chưa đủ điều kiện khởi tranh."}
 </span>
 </div>
 )}
 </div>
 }
 confirmLabel={canSimulateNextStage ? `Giả lập ${nextPlayableStage || "giai đoạn này"}` : "Chưa đủ điều kiện"}
 danger={false}
 busy={simulateBusy}
 onCancel={() => setConfirmStageSimulate(false)}
 onConfirm={() => startSimulate(true)}
 />

 {/* Xác nhận giả lập kết quả toàn giải */}
 <ConfirmModal
 open={confirmSimulate}
 title="Kiểm tra điều kiện & giả lập kết quả cả giải"
 disabled={!canSimulateAll}
 message={
 <div className="space-y-3">
 <p className="text-[14px] text-slate-700">
 Hệ thống sẽ tự động phân định kết quả cho mọi trận chưa đấu của giải{" "}
 <strong>“{selected?.title}”</strong> để tìm ra nhà vô địch sau khi kiểm tra các điều kiện:
 </p>

 <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-[13px] space-y-2">
 <div className="font-semibold text-slate-900 flex items-center justify-between pb-1.5 border-b border-slate-200">
 <span>Tiêu chuẩn thi đấu toàn giải</span>
 <span
 className={`px-2.5 py-0.5 rounded-lg text-[13px] font-bold ${
 canSimulateAll
 ? "bg-emerald-100 text-emerald-800"
 : "bg-rose-100 text-rose-800"
 }`}
 >
 {canSimulateAll ? "Đủ điều kiện" : "Chưa đủ điều kiện"}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isTeamCountValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Quân số đăng ký</span>
 </span>
 <span className={`font-bold ${isTeamCountValid ? "text-emerald-700" : "text-rose-600"}`}>
 {teamCount}/{teamCap || "—"} Đội {isTeamCountValid ? "(Đạt)" : "(Chưa đủ)"}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isPaymentValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Lệ phí tham gia</span>
 </span>
 <span className={`font-bold ${isPaymentValid ? "text-emerald-700" : "text-rose-600"}`}>
 {isPaymentValid ? "100% Đã thu phí" : `Còn ${pendingTeams.length} đội chờ thu phí`}
 </span>
 </div>

 <div className="flex items-center justify-between">
 <span className="flex items-center gap-1.5 text-slate-600">
 {isBracketValid ? (
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
 ) : (
 <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
 )}
 <span>Sơ đồ phân nhánh</span>
 </span>
 <span className={`font-bold ${isBracketValid ? "text-emerald-700" : "text-rose-600"}`}>
 {isBracketValid ? "Đã bốc thăm" : "Chưa bốc thăm"}
 </span>
 </div>
 </div>

 {!canSimulateAll && (
 <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2">
 <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
 <span>
 {!isPaymentValid
 ? `Vui lòng bấm nút "Đã thu phí" cho ${pendingTeams.length} đội ở danh sách phía trên trước khi tiến hành thi đấu.`
 : !isTeamCountValid
 ? `Giải đấu chưa đủ ${teamCap} đội theo điều lệ. Hãy điền hoặc thêm đủ đội trước khi giả lập.`
 : "Chưa đủ điều kiện khởi tranh."}
 </span>
 </div>
 )}
 </div>
 }
 confirmLabel={canSimulateAll ? "Giả lập toàn bộ" : "Chưa đủ điều kiện"}
 danger={false}
 busy={simulateBusy}
 onCancel={() => setConfirmSimulate(false)}
 onConfirm={() => startSimulate(false)}
 />

 {/* Xác nhận huỷ kết quả (xóa bản ghi + cầu thủ ghi bàn, phong độ tự tính lại) */}
 <ConfirmModal
 open={confirmUndo !== null}
 title="Huỷ kết quả trận đấu?"
 message={
 confirmUndo ? (
 <>
 Trận <strong>{confirmUndo.matchId}</strong> (
 <strong>
 {confirmUndo.teamA?.name} {confirmUndo.scoreA ?? 0}-{confirmUndo.scoreB ?? 0}{" "}
 {confirmUndo.teamB?.name}
 </strong>
 ) sẽ được mở lại. Hệ thống sẽ <strong>mở lại trận</strong> và{" "}
 <strong>xóa danh sách cầu thủ ghi bàn</strong> của trận này (phong độ tính lại từ các trận còn lại).
 </>
 ) : null
 }
 confirmLabel="Huỷ kết quả"
 danger
 busy={savingMatch !== null}
 onCancel={() => setConfirmUndo(null)}
 onConfirm={async () => {
 const m = confirmUndo;
 setConfirmUndo(null);
 if (m) await handleUndoScore(m);
 }}
 />
 {/* Form tham số xếp lịch */}
 {showScheduleForm && bracket && (
 <div className="rounded-xl bg-[#0369a1]/10 border border-[#0369a1]/30 p-3 space-y-3">
 <p className="text-[14px] font-bold text-[#0b4f6c] tracking-wider">
 Tham số xếp lịch
 </p>
 <div className="grid grid-cols-2 gap-2">
 <label className="col-span-2 sm:col-span-1 block">
 <span className="text-[14px] font-bold text-slate-700 block mb-1">
 Ngày thi đấu đầu tiên
 </span>
 <input
 type="date"
 value={scheduleForm.startDate}
 onChange={(e) => setScheduleForm((f) => ({ ...f, startDate: e.target.value }))}
 className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-slate-900 text-[14px] focus:outline-none focus:ring-2 ${
   scheduleErrors.startDate ? "border-rose-400 focus:ring-rose-500" : "border-slate-300 focus:ring-[#0369a1]"
 }`}
 />
 {scheduleErrors.startDate ? (
   <p className="mt-1 text-[13px] font-semibold text-rose-600">{scheduleErrors.startDate}</p>
 ) : !scheduleForm.startDate ? (
   <span className="text-[14px] text-slate-600">
   Để trống = dùng ngày khai giải ({prettyDate(selected?.startDate) || "—"}).
   </span>
 ) : null}
 </label>
 <label className="block">
 <span className="text-[14px] font-bold text-slate-700 block mb-1">Trận / ngày</span>
 <input
 type="number"
 min={1}
 max={12}
 value={scheduleForm.matchesPerDay}
 onChange={(e) => setScheduleForm((f) => ({ ...f, matchesPerDay: e.target.value }))}
 className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-slate-900 text-[14px] font-mono focus:outline-none focus:ring-2 ${
   scheduleErrors.matchesPerDay ? "border-rose-400 focus:ring-rose-500" : "border-slate-300 focus:ring-[#0369a1]"
 }`}
 />
 {scheduleErrors.matchesPerDay && (
   <p className="mt-1 text-[13px] font-semibold text-rose-600">{scheduleErrors.matchesPerDay}</p>
 )}
 </label>
 <label className="block">
 <span className="text-[14px] font-bold text-slate-700 block mb-1">Cách giữa vòng (ngày)</span>
 <input
 type="number"
 min={0}
 max={14}
 value={scheduleForm.daysBetweenRounds}
 onChange={(e) => setScheduleForm((f) => ({ ...f, daysBetweenRounds: e.target.value }))}
 className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-slate-900 text-[14px] font-mono focus:outline-none focus:ring-2 ${
   scheduleErrors.daysBetweenRounds ? "border-rose-400 focus:ring-rose-500" : "border-slate-300 focus:ring-[#0369a1]"
 }`}
 />
 {scheduleErrors.daysBetweenRounds && (
   <p className="mt-1 text-[13px] font-semibold text-rose-600">{scheduleErrors.daysBetweenRounds}</p>
 )}
 </label>
 <label className="block">
 <span className="text-[14px] font-bold text-slate-700 block mb-1">Giờ bắt đầu</span>
 <input
 type="number"
 min={0}
 max={23}
 value={scheduleForm.startHour}
 onChange={(e) => setScheduleForm((f) => ({ ...f, startHour: e.target.value }))}
 className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-slate-900 text-[14px] font-mono focus:outline-none focus:ring-2 ${
   scheduleErrors.startHour ? "border-rose-400 focus:ring-rose-500" : "border-slate-300 focus:ring-[#0369a1]"
 }`}
 />
 {scheduleErrors.startHour && (
   <p className="mt-1 text-[13px] font-semibold text-rose-600">{scheduleErrors.startHour}</p>
 )}
 </label>
 <label className="block">
 <span className="text-[14px] font-bold text-slate-700 block mb-1">Độ dài trận (phút)</span>
 <input
 type="number"
 min={30}
 max={240}
 step={15}
 value={scheduleForm.matchMinutes}
 onChange={(e) => setScheduleForm((f) => ({ ...f, matchMinutes: e.target.value }))}
 className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-slate-900 text-[14px] font-mono focus:outline-none focus:ring-2 ${
   scheduleErrors.matchMinutes ? "border-rose-400 focus:ring-rose-500" : "border-slate-300 focus:ring-[#0369a1]"
 }`}
 />
 {scheduleErrors.matchMinutes && (
   <p className="mt-1 text-[13px] font-semibold text-rose-600">{scheduleErrors.matchMinutes}</p>
 )}
 </label>
 </div>
 <button
 type="button"
 onClick={handleSchedule}
 disabled={scheduleBusy || !isScheduleValid}
 className="w-full px-3.5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] transition-colors flex items-center justify-center space-x-1.5 shadow-md active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {scheduleBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
 <span>{scheduleBusy ? "Đang xếp lịch…" : "Sinh lịch & lưu vào hệ thống"}</span>
 </button>
 <p className="hidden sm:block text-[14px] text-slate-500 leading-relaxed">
 Sân lấy từ <span className="font-bold text-slate-500">{selected?.pitchName || selected?.location || "Sân BTC"}</span> trong hồ sơ giải. Xếp lại sẽ ghi đè lịch cũ.
 </p>
 </div>
 )}

  {/* Duyệt lệ phí: đội PENDING chờ BTC xác nhận đã thu tiền (chỉ hiển thị cho quản lý) */}
  {canManage && pendingTeams.length > 0 && (
  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2">
  <div className="flex items-center justify-between">
    <p className="text-[14px] font-bold text-amber-800 tracking-wider">
      Chờ xác nhận lệ phí ({pendingTeams.length})
    </p>
    {!canManage && (
      <span className="text-[14px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded">
        Chờ BTC duyệt
      </span>
    )}
  </div>
  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
  {pendingTeams.map((t) => (
  <div key={t.teamName} className="flex items-center justify-between gap-2 text-[14px]">
    <span className="text-slate-800 font-bold truncate">
      {t.teamName}
      <span className="text-slate-600 font-medium"> • {t.captainPhone || "—"}</span>
    </span>
    {canManage ? (
      <button
        type="button"
        onClick={() => handleConfirmPayment(t.teamName)}
        disabled={confirmingTeam === t.teamName || (teamCap > 0 && teamCount >= teamCap)}
        title={teamCap > 0 && teamCount >= teamCap ? "Giải đã đủ " + teamCap + " đội — hãy tăng sức chứa trước khi duyệt thêm" : "Xác nhận đã thu lệ phí của đội này"}
        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold transition-colors active:scale-95 disabled:opacity-50"
      >
        {confirmingTeam === t.teamName ? "Đang duyệt…" : "Đã thu phí"}
      </button>
    ) : (
      <span className="shrink-0 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[14px] font-bold">
        Đang chờ cọc
      </span>
    )}
  </div>
  ))}
  </div>
  {canManage && teamCap > 0 && teamCount >= teamCap && (
    <p className="text-[14px] text-rose-600 font-semibold pt-1">
      Giải đã đủ {teamCap} đội. Hãy tăng sức chứa trước khi duyệt thêm.
    </p>
  )}
  </div>
  )}
 </div>
 </div>
 </div>

  {/* THANH ĐIỀU HƯỚNG CON (SUB-NAVBAR) DÀNH CHO CẦU THỦ & KHÁN GIẢ */}
  {selected && (() => {
    const isRoundRobin = selected?.format === "ROUND_ROBIN";
    const isKnockoutOnly =
      selected?.format === "KNOCKOUT" || selected?.format === "SINGLE_ELIMINATION";
    const isGroupFormat =
      selected?.format === "GROUP_STAGE" ||
      Boolean((bracket as any)?.groups?.length);

    return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-2 flex flex-wrap items-center gap-1.5">
      {/* 1. Nhánh Đấu / Bảng Đấu & Nhánh Đấu (Ẩn với giải Vòng Tròn) */}
      {!isRoundRobin && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("bracket"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "bracket"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>{isGroupFormat ? "Bảng Đấu & Nhánh Đấu" : "Nhánh Đấu"}</span>
        </button>
      )}

      {/* 1b. Lịch Đấu Từng Vòng (Thể thức Vòng Tròn) */}
      {isRoundRobin && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("rounds"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "rounds"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Lịch Thi Đấu ({allScheduledMatches.length})</span>
        </button>
      )}

      {/* 2. Lịch Thi Đấu & Kết Quả (Ẩn với Vòng Tròn để tránh trùng với Lịch Đấu Từng Vòng) */}
      {!isRoundRobin && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("schedule"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "schedule"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Lịch Thi Đấu ({allScheduledMatches.length})</span>
        </button>
      )}

      {/* 3. Bảng Xếp Hạng (Chỉ hiện cho Vòng Tròn / Chia Bảng, ẩn với Loại Trực Tiếp) */}
      {!isKnockoutOnly && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("standings"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "standings"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <ListOrdered className="w-4 h-4" />
          <span>Bảng Xếp Hạng</span>
        </button>
      )}

      {/* 4. Đội Bóng Của Tôi (Chỉ hiển thị khi đã đăng nhập với vai trò Cầu thủ / Đội trưởng) */}
      {Boolean(authUser) && !(authUser?.role === "OWNER" || authUser?.role === "ORGANIZER" || authUser?.role === "ADMIN") && (
      <button
        type="button"
        onClick={() => { setSelectedMatchDetail(null); setActiveTab("my_team"); }}
        className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
          activeTab === "my_team"
            ? "bg-[#0369a1] text-white shadow-xs"
            : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
        }`}
      >
        <Users className="w-4 h-4" />
        <span>Đội Bóng Của Tôi</span>
        {myTeam && (
          <span className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${
            myTeam.registrationStatus === "CONFIRMED"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-900"
          }`}>
            {myTeam.registrationStatus === "CONFIRMED" ? "Đã Duyệt" : "Chờ Phí"}
          </span>
        )}
      </button>
      )}

      {/* 5. Trao Đổi & Thảo Luận Giải Đấu (Chỉ hiển thị cho BTC hoặc Cầu thủ có đội tham gia) */}
      {canAccessTournamentChat && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("chat"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "chat"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Trao Đổi Giải Đấu</span>
          {myTeam && (
            <span className="text-[13px] px-1.5 py-0.2 bg-sky-100 text-sky-800 rounded font-semibold ml-0.5">
              Đội của bạn
            </span>
          )}
        </button>
      )}

      {/* 6. Điều Lệ & Thông Tin */}
      <button
        type="button"
        onClick={() => { setSelectedMatchDetail(null); setActiveTab("info"); }}
        className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
          activeTab === "info"
            ? "bg-[#0369a1] text-white shadow-xs"
            : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
        }`}
      >
        <Info className="w-4 h-4" />
        <span>Điều Lệ & Giải Thưởng</span>
      </button>

      {/* 6. Biên Bản & QR (Cho Ban Quản Lý / Trọng Tài) */}
      {canManage && (
        <button
          type="button"
          onClick={() => { setSelectedMatchDetail(null); setActiveTab("esheet"); }}
          className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 ${
            activeTab === "esheet"
              ? "bg-[#0369a1] text-white shadow-xs"
              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Biên Bản & QR</span>
        </button>
      )}
    </div>
    );
  })()}

  {/* Nhắc nhở nộp lệ phí 1 dòng nhẹ nhàng khi đang ở tab khác */}
  {myTeam && myTeam.registrationStatus === "PENDING_PAYMENT" && activeTab !== "my_team" && (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[13px] text-amber-900 shadow-2xs">
      <div className="flex items-center gap-2">
        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
        <span>Đội bóng <strong>{myTeam.teamName}</strong> của bạn đang chờ xác nhận lệ phí từ BTC.</span>
      </div>
      <button
        type="button"
        onClick={() => setActiveTab("my_team")}
        className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[12px] shrink-0 cursor-pointer transition-colors shadow-2xs self-start sm:self-auto"
      >
        Xem Chi Tiết Nộp Phí →
      </button>
    </div>
  )}

{/* Sân khấu Lễ Bốc Thăm (Hiển thị ngay trên đầu khi bấm Bốc Thăm) */}
      {selected && lottery !== null && (
        <DrawLotteryOverlay
          inline
          open={true}
          tournamentTitle={selected?.title}
          pairs={lottery.pairs}
          byes={lottery.byes}
          groups={lottery.groups}
          format={selected?.format}
          teams={selected?.teams}
          onDone={async () => {
            setLottery(null);
            const updated = await refreshTournamentInCache(selected.id);
            if (updated) {
              syncTournamentUpdate(updated);
            } else {
              const fullList = await fetchTournaments(true);
              setTournaments(fullList);
            }
            triggerToast("Nhánh đấu chính thức đã được lưu vào hệ thống");
          }}
        />
      )}

 {/* CHI TIẾT TRẬN ĐẤU (INLINE MOTIP FOTMOB / FLASHSCORE - ZERO MODAL) */}
      {selectedMatchDetail && selected ? (
        <TournamentMatchDetail
          match={selectedMatchDetail.match}
          roundName={selectedMatchDetail.roundName}
          tournament={selected}
          onBack={() => setSelectedMatchDetail(null)}
        />
      ) : (
        <>
          
          {/* TAB 4: ĐỘI BÓNG CỦA TÔI (DÀNH CHO CẦU THỦ / ĐỘI TRƯỞNG / KHÁN GIẢ) */}
          {!(authUser?.role === "OWNER" || authUser?.role === "ORGANIZER" || authUser?.role === "ADMIN") && activeTab === "my_team" && selected && (
            <div className="space-y-4 t-tab-enter">
              {/* 1. Lời mời tham gia giải (nếu email của Cầu thủ có trong danh sách mời và chưa đăng ký đội) */}
     {isInvited && !myTeam && !isClosed && (
       <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
         <div className="flex items-start gap-3.5">
           <div className="w-10 h-10 rounded-xl bg-[#0369a1] text-white flex items-center justify-center shrink-0 shadow-xs">
             <Mail className="w-5 h-5" />
           </div>
           <div className="space-y-1">
             <div className="flex items-center gap-2 flex-wrap">
               <span className="px-2.5 py-0.5 rounded-full bg-sky-200 text-sky-900 font-bold text-[13px]">
                 Thư Mời Thi Đấu
               </span>
               <span className="text-[13px] text-slate-600">
                 Gửi tới email: <strong className="text-slate-900">{authUser?.email}</strong>
               </span>
             </div>
             <h3 className="text-base sm:text-lg font-bold text-slate-900">
               Bạn đã nhận được thư mời tham gia giải “{selected?.title}”!
             </h3>
             <p className="text-[14px] text-slate-600 leading-relaxed">
               Ban Tổ Chức đã gửi lời mời chính thức tới bạn. Hãy đăng ký đội bóng để giữ chỗ thi đấu trước khi đủ suất ({teamCount}/{teamCap || "—"} đội đã tham gia).
             </p>
           </div>
         </div>
         <a
           href={`/tournaments/register?tournamentId=${selected?.id}`}
           className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] shadow-sm flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
         >
           <UserPlus className="w-4 h-4" />
           <span>Đăng Ký Đội Tham Gia</span>
         </a>
       </div>
     )}

     {/* 2. Trạng thái đội bóng của Cầu thủ: ĐANG CHỜ PHÊ DUYỆT LỆ PHÍ */}
     {myTeam && (myTeam.registrationStatus === "PENDING_PAYMENT" || (myTeam as any)?.status === "PENDING_PAYMENT") && (
       <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
         <div className="flex items-start gap-3.5">
           <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
             <Clock className="w-5 h-5" />
           </div>
           <div className="space-y-1">
             <div className="flex items-center gap-2 flex-wrap">
               <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-bold text-[13px]">
                 Chờ Xác Nhận Lệ Phí
               </span>
               <span className="text-[13px] text-slate-600">
                 Đội bóng: <strong className="text-slate-900">{myTeam.teamName}</strong>
               </span>
             </div>
             <h3 className="text-base sm:text-lg font-bold text-slate-900">
               Đơn đăng ký của đội “{myTeam.teamName}” đang chờ Ban Tổ Chức duyệt
             </h3>
             <p className="text-[14px] text-slate-600 leading-relaxed">
               Lệ phí tham gia: <strong className="text-amber-800 font-mono">{formatMoney(selected?.entryFee || 0)}</strong>.
               {selected.bankAccount ? (
                 <span>
                   {" "}Vui lòng chuyển khoản tới STK <strong>{selected.bankAccount}</strong> ({selected.bankCode || "Ngân hàng"} - {selected.accountName || "Ban Tổ Chức"}) với nội dung <strong>{myTeam.teamName}</strong> để được xác nhận vào nhánh đấu chính thức.
                 </span>
               ) : (
                 <span> Vui lòng liên hệ trực tiếp Ban Tổ Chức giải để hoàn tất thủ tục.</span>
               )}
             </p>
           </div>
         </div>
         <div className="flex flex-col sm:flex-row items-center gap-2 shrink-0">
           <div className="px-4 py-2 rounded-xl bg-amber-100 text-amber-900 border border-amber-200 text-[13px] font-bold shrink-0 text-center">
             Chờ BTC Xác Nhận
           </div>
           {(!selected.bracketJson || selected.bracketJson.trim() === "") && selected.status === "OPEN" && (
             <button
               type="button"
               onClick={() => setConfirmCancelMyTeam(true)}
               className="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
             >
               <Trash2 className="w-4 h-4" />
               <span>Rút Đơn / Hủy</span>
             </button>
           )}
         </div>
       </div>
     )}

     {/* 3. Trạng thái đội bóng của Cầu thủ: ĐÃ ĐƯỢC DUYỆT CHÍNH THỨC */}
     {myTeam && myTeam.registrationStatus !== "PENDING_PAYMENT" && (myTeam as any)?.status !== "PENDING_PAYMENT" && (
       <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 sm:p-5 space-y-3 shadow-xs">
         <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
           <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
               <Shield className="w-5 h-5" />
             </div>
             <div>
               <div className="flex items-center gap-2 flex-wrap">
                 <span className="px-2.5 py-0.5 rounded-full bg-emerald-200 text-emerald-900 font-bold text-[13px]">
                   Đã Xác Nhận Tham Gia
                 </span>
                 <span className="text-[13px] text-slate-600">
                   Đội trưởng: <strong className="text-slate-900">{myTeam.captainName || authUser?.fullName || "Bạn"}</strong>
                 </span>
               </div>
               <h3 className="text-base sm:text-lg font-bold text-slate-900">
                 Đội bóng “{myTeam.teamName}” đã sẵn sàng thi đấu tại giải
               </h3>
             </div>
           </div>

           <div className="flex items-center gap-2 shrink-0 flex-wrap">
             <button
               type="button"
               onClick={() => { setSelectedMatchDetail(null); setActiveTab("schedule"); }}
               className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] font-bold transition-colors shadow-xs cursor-pointer"
             >
               Xem Lịch Trận Của Đội
             </button>
             {(!selected.bracketJson || selected.bracketJson.trim() === "") && selected.status === "OPEN" && (
               <button
                 type="button"
                 onClick={() => setConfirmCancelMyTeam(true)}
                 className="px-3.5 py-2 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
               >
                 <Trash2 className="w-4 h-4" />
                 <span>Hủy Đăng Ký</span>
               </button>
             )}
           </div>
         </div>

         {/* Card tóm tắt trận đấu sắp tới của đội */}
         {myNextMatch && (
           <div className="p-3.5 rounded-lg bg-white border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[14px]">
             <div className="flex items-center gap-2.5 flex-wrap">
               <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold text-[13px] shrink-0">
                 {myNextMatch.roundTitle}
               </span>
               <span className="font-bold text-slate-900">
                 {myTeam.teamName} <span className="text-slate-400 font-normal">vs</span> {myNextMatch.opponentName}
               </span>
               {myNextMatch.isDone && (
                 <span className="font-mono font-bold text-sky-800 px-2 py-0.5 bg-sky-50 rounded">
                   Tỷ số: {myNextMatch.scoreA} - {myNextMatch.scoreB}
                 </span>
               )}
             </div>
             <div className="flex items-center gap-3 text-[13px] text-slate-600 flex-wrap">
               {myNextMatch.matchDate && (
                 <span className="flex items-center gap-1 font-medium">
                   <Calendar className="w-3.5 h-3.5 text-slate-500" />
                   {prettyDate(myNextMatch.matchDate)} {myNextMatch.timeSlot ? `(${myNextMatch.timeSlot})` : ""}
                 </span>
               )}
               <span className="font-medium text-slate-700">
                 📍 {myNextMatch.pitchName || selected?.pitchName || selected?.location || "Sân BTC"}
               </span>
             </div>
           </div>
         )}
       </div>
     )}

     {/* Khối xác nhận Hủy Đăng Ký Inline cho Đội Trưởng */}
     {myTeam && confirmCancelMyTeam && (
       <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 sm:p-5 space-y-2.5 animate-fade-in text-rose-950 shadow-xs">
         <div className="flex items-center gap-2 text-[13px] font-bold text-rose-800">
           <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
           <span>Xác nhận rút đơn và hủy đăng ký cho đội "{myTeam.teamName}"?</span>
         </div>
         <p className="text-[13px] text-slate-600">
           Suất tham gia của đội sẽ được hoàn trả cho giải đấu và bạn có thể đăng ký lại đội mới bất cứ lúc nào.
         </p>
         <div className="flex items-center gap-2 pt-1">
           <button
             type="button"
             disabled={cancellingMyTeam}
             onClick={handleCancelMyRegistration}
             className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] shadow-xs cursor-pointer transition-colors disabled:opacity-50"
           >
             {cancellingMyTeam ? "Đang Hủy..." : "Xác Nhận Hủy Đăng Ký"}
           </button>
           <button
             type="button"
             disabled={cancellingMyTeam}
             onClick={() => setConfirmCancelMyTeam(false)}
             className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[13px] cursor-pointer"
           >
             Không, Giữ Lại Đội
           </button>
         </div>
       </div>
     )}

     {/* 4. Trường hợp giải INVITE_ONLY và Cầu thủ KHÔNG có trong danh sách mời và chưa đăng ký */}
     {!isInvited && !myTeam && selected?.joinMode === "INVITE_ONLY" && !isClosed && (
       <div className="rounded-xl border border-slate-300 bg-slate-50 p-4 flex items-center gap-3 text-[13px] text-slate-600">
         <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 font-bold shrink-0">
           Giải Đấu Kín
         </span>
         <span>
           Giải đấu này áp dụng hình thức <strong>Mời riêng qua email</strong>. Chỉ các đội bóng nhận được thư mời trực tiếp từ Ban Tổ Chức mới có thể nộp đơn tham gia.
         </span>
       </div>
     )}

     {/* 5. DÀNH CHO KHÁN GIẢ / CẦU THỦ VÃNG LAI CHƯA THAM GIA GIẢI CÔNG KHAI */}
     {!isInvited && !myTeam && selected?.joinMode !== "INVITE_ONLY" && (
       <div className="space-y-3">
         {/* A. Giải đang mở đăng ký công khai -> Hiển thị Thẻ Kêu Gọi Nộp Đơn */}
         {!isClosed && teamCount < (selected?.totalTeams || teamCap || 16) && (
           <div className="rounded-2xl border border-sky-300 bg-sky-50/60 p-4 sm:p-5 shadow-xs space-y-3">
             <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
               <div className="flex items-start gap-3.5">
                 <div className="w-11 h-11 rounded-xl bg-[#0369a1] text-white flex items-center justify-center shrink-0 shadow-xs">
                   <Trophy className="w-5 h-5" />
                 </div>
                 <div className="space-y-1">
                   <div className="flex items-center gap-2 flex-wrap">
                     <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[13px] border border-emerald-200">
                       Đang Mở Đăng Ký Công Khai
                     </span>
                     <span className="text-[13px] text-slate-600 font-semibold">
                       Thể thức: <strong className="text-slate-900">{selected?.format === "ROUND_ROBIN" ? "Vòng Tròn Tính Điểm" : selected?.format === "GROUP_STAGE" ? "Chia Bảng & Loại Trực Tiếp" : "Cúp Loại Trực Tiếp (Knockout)"}</strong>
                     </span>
                   </div>
                   <h3 className="text-base sm:text-lg font-bold text-slate-900">
                     Giải Đấu “{selected?.title}” Đang Mở Đăng Ký Đội Thi Đấu
                   </h3>
                   <p className="text-[14px] text-slate-600 leading-relaxed">
                     Quy mô giải: <strong className="text-slate-900">{selected?.totalTeams || teamCap || "—"} đội</strong> • Quỹ giải thưởng: <strong className="text-amber-800 font-bold">{formatMoney(selected?.prizePool || 0)}</strong> • Lệ phí tham gia: <strong className="text-slate-900 font-bold">{formatMoney(selected?.entryFee || 0)}</strong>
                   </p>
                 </div>
               </div>

               <a
                 href={`/tournaments/register?tournamentId=${selected?.id}`}
                 className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[14px] shadow-sm flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
               >
                 <UserPlus className="w-4 h-4" />
                 <span>Nộp Hồ Sơ Đăng Ký Đội</span>
               </a>
             </div>

             {/* Thanh tiến độ lấp đầy suất giải */}
             <div className="pt-2 border-t border-sky-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
               <div className="flex items-center gap-2 flex-1 max-w-md">
                 <span className="text-slate-600 font-semibold shrink-0">
                   Tiến độ: <strong className="text-sky-900">{teamCount}/{selected?.totalTeams || teamCap || "—"} đội</strong>
                 </span>
                 <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                   <div
                     className="h-full bg-[#0369a1] rounded-full transition-colors"
                     style={{ width: `${Math.min(100, (teamCount / (selected?.totalTeams || teamCap || 1)) * 100)}%` }}
                   />
                 </div>
               </div>
               <span className="text-slate-500 font-medium">
                 Hạn chót nộp đơn: <strong>{prettyDate(selected.registrationDeadline) || "Trước ngày khai mạc"}</strong>
               </span>
             </div>
           </div>
         )}

         {/* B. Giải đã bế mạc và có đội Quán Quân -> Vinh Danh Nhà Vô Địch */}
         {isClosed && tournamentChampion && (
           <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
             <div className="flex items-center gap-3.5">
               <div className="w-12 h-12 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md">
                 <Trophy className="w-6 h-6 text-amber-100" />
               </div>
               <div>
                 <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-semibold text-[13px] border border-amber-300">
                   Giải Đấu Đã Bế Mạc
                 </span>
                 <h3 className="text-lg font-bold text-amber-950 mt-0.5">
                   Đội Vô Địch: {tournamentChampion}
                 </h3>
                 <p className="text-[13px] text-amber-900 font-medium">
                   Chúc mừng tân vương của giải đấu “{selected?.title}”!
                 </p>
               </div>
             </div>
             <div className="text-right sm:text-left">
               <span className="text-[13px] text-slate-600 block">Tổng quỹ thưởng giải</span>
               <span className="text-lg font-mono font-bold text-amber-800">{formatMoney(selected?.prizePool || 0)}</span>
             </div>
           </div>
         )}

         {/* C. Trạng thái rõ ràng khi người dùng chưa có đội và giải đã đủ suất / đang diễn ra */}
         {!myTeam && !isInvited && !isClosed && teamCount >= (selected?.totalTeams || teamCap || 16) && (
           <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-3 shadow-xs">
             <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
               <Users className="w-6 h-6" />
             </div>
             <h3 className="text-base sm:text-lg font-bold text-slate-900">
               Bạn chưa có đội tham gia giải đấu này
             </h3>
             <p className="text-[14px] text-slate-600 max-w-md mx-auto">
               {teamCap > 0 && teamCount >= teamCap
                 ? `Giải “${selected?.title}” đã đủ ${teamCount}/${teamCap} đội và đang diễn ra. Bạn vẫn có thể theo dõi lịch thi đấu và bảng xếp hạng.`
                 : `Bạn chưa đăng ký đội bóng vào giải “${selected?.title}”.`}
             </p>
             <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
               <button
                 type="button"
                 onClick={() => setActiveTab("schedule")}
                 className="px-4 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-[13px] cursor-pointer"
               >
                 Xem Lịch Thi Đấu ({allScheduledMatches.length})
               </button>
               {selected?.format !== "KNOCKOUT" && selected?.format !== "SINGLE_ELIMINATION" && (
                 <button
                   type="button"
                   onClick={() => setActiveTab("standings")}
                   className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-[13px] cursor-pointer"
                 >
                   Xem Bảng Xếp Hạng
                 </button>
               )}
             </div>
           </div>
         )}

         {/* D. Trận Cầu Tâm Điểm nếu giải đang thi đấu */}
         {guestSpotlightMatch && (!tournamentChampion || !isClosed) && (
           <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
             <div className="flex items-center gap-2.5 flex-wrap">
               <span className="px-2.5 py-1 rounded-lg bg-[#0369a1] text-white font-semibold text-[13px] shrink-0">
                 Trận Cầu Đáng Chú Ý
               </span>
               <div className="text-sm font-bold text-slate-900">
                 {guestSpotlightMatch.match.teamA?.name || "Chờ bốc"} <span className="text-slate-400">vs</span> {guestSpotlightMatch.match.teamB?.name || "Chờ bốc"}
               </div>
             </div>
             <div className="flex items-center gap-3 text-[13px] text-slate-600 flex-wrap">
               {guestSpotlightMatch.match.matchDate && (
                 <span className="flex items-center gap-1 font-semibold text-slate-700">
                   <Calendar className="w-3.5 h-3.5 text-sky-700" />
                   {prettyDate(guestSpotlightMatch.match.matchDate)} {guestSpotlightMatch.match.timeSlot ? `(${guestSpotlightMatch.match.timeSlot})` : ""}
                 </span>
               )}
               <button
                 type="button"
                 onClick={() => setActiveTab("schedule")}
                 className="px-3 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 font-bold text-slate-800 text-[13px] cursor-pointer"
               >
                 Xem Toàn Bộ Lịch Đấu ({allScheduledMatches.length} trận)
               </button>
             </div>
           </div>
         )}
       </div>
     )}
            </div>
          )}

          {/* TAB 0: THÔNG TIN TỔNG QUAN GIẢI ĐẤU */}
          {activeTab === "info" && selected && (
            <div className="bg-white p-4 sm:p-8 rounded-2xl border border-slate-200 space-y-6 shadow-sm">
              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#0369a1]/10 text-[#0369a1] flex items-center justify-center shrink-0 border border-[#0369a1]/20">
                    <Trophy className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-bold text-sky-800">
                        {sportLabel(selected.sportType)}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[13px] font-bold text-slate-600">
                        {formatLabel(selected.format)}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
                        ((selected?.teams ?? []).length >= (teamCap || 16))
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : "bg-sky-100 text-[#0369a1] border border-sky-300"
                      }`}>
                        {selected.status === "COMPLETED" ? "Đã kết thúc" : selected.status === "ONGOING" ? "Đang diễn ra" : ((selected?.teams ?? []).length >= (teamCap || 16)) ? "Đã đủ đội" : "Đang mở đăng ký"}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {selected.title}
                    </h3>
                    {selected.description && (
                      <p className="text-[13px] text-slate-600 max-w-3xl">
                        {selected.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        navigator.clipboard.writeText(`${window.location.origin}/giai-dau?tournamentId=${selected.id}`);
                        triggerToast("Đã sao chép liên kết chia sẻ giải đấu");
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Chia Sẻ Giải Đấu</span>
                  </button>
                </div>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Tổng Quỹ Thưởng</span>
                  <p className="text-lg font-bold font-mono text-sky-800">
                    {formatMoney(selected.prizePool ?? 0)}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Lệ Phí Tham Dự</span>
                  <p className="text-lg font-bold font-mono text-slate-900">
                    {formatMoney(selected.entryFee ?? 0)}/đội
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Quy Mô Đội Tuyển</span>
                  <p className="text-lg font-bold font-mono text-slate-900">
                    {(selected?.teams ?? []).length}/{teamCap || "—"} Đội
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Cụm Sân Đăng Cai</span>
                  <p className="text-[15px] leading-snug font-bold text-slate-900 line-clamp-2">
                    {selected.pitchName || selected.location || "Đà Nẵng"}
                  </p>
                </div>
              </div>

              {/* Timeline Lịch Trình */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Hạn nộp hồ sơ:</span>
                  <span className="text-[13px] font-bold text-slate-900 font-mono">
                    {formatDate(selected.registrationDeadline)}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Ngày khởi tranh:</span>
                  <span className="text-[13px] font-bold text-emerald-700 font-mono">
                    {formatDate(selected.startDate)}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Ngày bế mạc (dự kiến):</span>
                  <span className="text-[13px] font-bold text-slate-900 font-mono">
                    {formatDate(selected.endDate)}
                  </span>
                </div>
              </div>

              {/* Cơ Cấu Giải Thưởng & Điều Lệ Thi Đấu */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#0369a1]" />
                    <span>Cơ Cấu Giải Thưởng</span>
                  </h4>
                  {(() => {
                    const totalPrize = Number(selected.prizePool ?? 0);
                    if (totalPrize <= 0) {
                      return (
                        <p className="text-[13px] text-slate-600 leading-relaxed">
                          Giải đấu giao hữu phong trào — vinh danh nhà vô địch, vua phá lưới và cầu thủ xuất sắc nhất trên bảng vàng Turfzone.
                        </p>
                      );
                    }
                    const firstPrize = Math.round(totalPrize * 0.6);
                    const secondPrize = Math.round(totalPrize * 0.25);
                    const thirdAndSidePrize = Math.max(0, totalPrize - firstPrize - secondPrize);
                    return (
                      <div className="space-y-2 text-[13px]">
                        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-amber-200">
                          <span className="font-bold text-slate-800">Hạng Nhất (Vô địch)</span>
                          <span className="font-mono font-bold text-amber-700">{formatMoney(firstPrize)} + Cúp &amp; HCV</span>
                        </div>
                        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-200">
                          <span className="font-bold text-slate-800">Hạng Nhì (Á quân)</span>
                          <span className="font-mono font-bold text-slate-800">{formatMoney(secondPrize)} + HCB</span>
                        </div>
                        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-200">
                          <span className="font-bold text-slate-800">Hạng Ba &amp; Giải phụ (VPL, MVP)</span>
                          <span className="font-mono font-bold text-[#0369a1]">{formatMoney(thirdAndSidePrize)}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#0369a1]" />
                    <span>Điều Lệ Thi Đấu Cốt Lõi</span>
                  </h4>
                  <ul className="space-y-2 text-[13px] text-slate-700 leading-relaxed">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Quân số &amp; mặt sân:</strong> {sportLabel(selected.sportType)} (
                        {selected.sportType === "SAN_5" || selected.sportType === "FUTSAL"
                          ? "5 người/đội, không áp dụng luật việt vị"
                          : selected.sportType === "SAN_11"
                          ? "11 người/đội theo luật FIFA chuẩn"
                          : "7 người/đội, không áp dụng luật việt vị"}
                        ).
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Thể thức ({formatLabel(selected.format)}):</strong>{" "}
                        {selected.format === "KNOCKOUT"
                          ? "Đấu loại trực tiếp; nếu hòa sau 2 hiệp chính sẽ phân định bằng loạt sút luân lưu."
                          : "Tính điểm vòng tròn (Thắng 3đ, Hòa 1đ, Thua 0đ); xét lần lượt Điểm → Hiệu số → Đối đầu."}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Kỷ luật &amp; thay người:</strong> Có mặt trước giờ thi đấu 15 phút; 2 thẻ vàng trong trận = 1 thẻ đỏ gián tiếp; thay người theo danh sách đăng ký.
                      </span>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Danh sách đội tham gia */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0369a1]" />
                    <span>Danh Sách Đội Đã Đăng Ký ({(selected?.teams ?? []).length} đội)</span>
                  </h4>
                  <span className="text-[13px] text-slate-500">
                    Cập nhật thời gian thực
                  </span>
                </div>

                {(selected?.teams ?? []).length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300">
                    <p className="text-[13px] text-slate-500">Chưa có đội bóng nào ghi danh giải đấu này.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(selected?.teams ?? []).map((team, idx) => (
                      <div
                        key={team.id || idx}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-white border border-slate-300 text-slate-600 flex items-center justify-center font-bold text-[13px] shrink-0 font-mono">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 text-[13px] truncate">
                              {team.teamName || (team as any).name || "Đội bóng"}
                            </p>
                            <p className="text-[13px] text-slate-500 truncate">
                              {team.captainName ? `Đội trưởng: ${team.captainName}` : `Mã đội: #${team.id}`}
                            </p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[13px] font-bold shrink-0 ${
                          team.simulated || team.registrationStatus === "SIMULATED"
                            ? "bg-slate-200 text-slate-700"
                            : team.registrationStatus === "APPROVED" || Boolean((team as any).paid)
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}>
                          {team.simulated || team.registrationStatus === "SIMULATED"
                            ? "Thử nghiệm"
                            : team.registrationStatus === "APPROVED" || Boolean((team as any).paid)
                            ? "Đã duyệt"
                            : (selected.status === "COMPLETED" || selected.status === "ONGOING") ? "Đã tham dự" : "Chờ phí"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 1B: LỊCH THI ĐẤU TỪNG VÒNG ĐẤU CHO THỂ THỨC VÒNG TRÒN (ROUND_ROBIN) */}
          {activeTab === "rounds" && selected && (
            <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-4 sm:space-y-6 shadow-md animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                    <Layers className="w-5 h-5 text-[#0369a1]" />
                    <span>Lịch Thi Đấu Vòng Tròn Từng Lượt Trận</span>
                  </h2>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    Thể thức đá vòng tròn tính điểm ({bracket?.rounds?.length || 0} vòng đấu). Bấm chọn từng vòng để lọc lịch thi đấu và kết quả.
                  </p>
                </div>

                {/* THANH CHỌN TỪNG VÒNG ĐẤU DẠNG PILL */}
                {bracket?.rounds && bracket.rounds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedRoundFilter("ALL")}
                      className={`px-3 py-1.5 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
                        selectedRoundFilter === "ALL"
                          ? "bg-[#0369a1] text-white shadow-xs"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Tất Cả Các Vòng
                    </button>
                    {bracket.rounds.map((r, rIdx) => (
                      <button
                        key={rIdx}
                        type="button"
                        onClick={() => setSelectedRoundFilter(r.name || `Vòng ${rIdx + 1}`)}
                        className={`px-3 py-1.5 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
                          selectedRoundFilter === (r.name || `Vòng ${rIdx + 1}`)
                            ? "bg-[#0369a1] text-white shadow-xs"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {r.name || `Vòng ${rIdx + 1}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* DANH SÁCH CÁC CẶP ĐẤU THEO VÒNG */}
              {(!bracket?.rounds || bracket.rounds.length === 0) ? (
                <div className="py-12 text-center text-slate-500 text-sm font-medium bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  Ban tổ chức chưa tiến hành xếp lịch thi đấu vòng tròn.
                </div>
              ) : (
                <div className="space-y-6">
                  {bracket.rounds
                    .filter((r, rIdx) => selectedRoundFilter === "ALL" || selectedRoundFilter === (r.name || `Vòng ${rIdx + 1}`))
                    .map((round, rIdx) => (
                      <div key={rIdx} className="space-y-3">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#0369a1]" />
                          <h3 className="font-semibold text-slate-900 text-base">
                            {round.name || `Vòng ${rIdx + 1}`} ({round.matches?.length || 0} cặp đấu)
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {(round.matches || []).map((m: any, mIdx: number) => {
                            const isDone = m.status === "DONE";
                            const isLive = m.status === "IN_PROGRESS";
                            return (
                              <div
                                key={m.matchId || mIdx}
                                onClick={() => setSelectedMatchDetail({ match: m, roundName: round.name })}
                                className="p-4 rounded-2xl bg-slate-50 hover:bg-white border border-slate-200 hover:border-sky-300 transition-colors shadow-2xs space-y-2.5 cursor-pointer"
                              >
                                <div className="flex items-center justify-between text-[13px] text-slate-500 font-mono">
                                  <span>Trận #{m.matchId || (mIdx + 1)} • {m.timeSlot || "Chưa xếp giờ"}</span>
                                  <span className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${
                                    isDone ? "bg-emerald-100 text-emerald-800" : isLive ? "bg-rose-100 text-rose-700" : "bg-slate-200 text-slate-700"
                                  }`}>
                                    {isDone ? "Đã kết thúc" : isLive ? "Đang diễn ra" : "Chưa đấu"}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between gap-3 py-1">
                                  <div className="flex items-center gap-2 flex-1 min-w-0">
                                    <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-[13px] font-bold shrink-0">
                                      A
                                    </span>
                                    <span className="font-bold text-slate-900 text-sm truncate">
                                      {m.teamA?.name || "Đang chờ"}
                                    </span>
                                  </div>

                                  <div className="px-3 py-1 rounded-xl bg-white border border-slate-300 font-mono font-semibold text-base text-slate-900 shadow-2xs shrink-0">
                                    {isDone || isLive ? `${m.scoreA ?? 0} - ${m.scoreB ?? 0}` : "VS"}
                                  </div>

                                  <div className="flex items-center gap-2 flex-1 min-w-0 justify-end">
                                    <span className="font-bold text-slate-900 text-sm truncate text-right">
                                      {m.teamB?.name || "Đang chờ"}
                                    </span>
                                    <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-[13px] font-bold shrink-0">
                                      B
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between text-[12px] text-slate-500 pt-1 border-t border-slate-200/60">
                                  <span className="truncate">📍 {m.pitchName || selected.pitchName || "Sân bóng TurfZone"}</span>
                                  <span className="text-[#0369a1] font-bold hover:underline">Chi tiết & Biên bản →</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: TRAO ĐỔI GIẢI ĐẤU (CHAT GIẢI ĐẤU CỤ THỂ) - CHỈ CHO PHÉP THÀNH VIÊN VÀ BTC */}
          {activeTab === "chat" && selected && canAccessTournamentChat && (
            <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-4 shadow-md animate-fade-in">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0369a1] flex items-center justify-center border border-sky-200 shrink-0">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Kênh Trao Đổi Chính Thức: <span className="text-[#0369a1]">{selected.title}</span>
                    </h2>
                    <p className="text-[13px] text-slate-500">
                      Kênh nội bộ dành riêng cho Ban Tổ Chức và các Cầu Thủ/Đội Bóng tham gia tranh tài
                    </p>
                  </div>
                </div>
                {myTeam && (
                  <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[13px] font-bold">
                    Tư cách: {myTeam.teamName}
                  </span>
                )}
                {canManage && !myTeam && (
                  <span className="px-3 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[13px] font-bold">
                    Tư cách: Ban Tổ Chức
                  </span>
                )}
              </div>

              <CommunityChat
                user={authUser}
                channel={`tournament_${selected.id}`}
                channelName={`Giải: ${selected.title}`}
                channelDesc={`Kênh thảo luận nội bộ giải đấu ${selected.title}`}
              />
            </div>
          )}

          {/* TAB 1: BRACKET CANVAS (render ) */}
 {activeTab === "bracket" && (
 <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6 shadow-md overflow-x-auto">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="text-xl font-bold text-slate-900 flex items-center space-x-2">
 <Trophy className="w-5 h-5 text-emerald-500" />
 <span>Cây Nhánh Đấu {bracket ? `— ${bracket.rounds.length} vòng` : ""}</span>
 </h2>
 <span className="text-[14px] text-slate-500 font-medium">
 {bracket ? `Bốc thăm lúc ${bracket.drawnAt?.slice(0, 16).replace("T", " ")} • Hạt giống theo thứ tự đăng ký` : "Chưa có nhánh đấu"}
 </span>
 </div>

 {/* Nhắc nhở lịch thi đấu (Thân thiện theo Role) */}
 {bracket && scheduledCount === 0 && (
 <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-sky-400/50 bg-[#0369a1]/5 px-3 py-2.5">
 <p className="text-[14px] font-bold text-sky-700 ">
 <Calendar className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
 {canManage
   ? "Chưa có lịch thi đấu — bấm “Xếp lịch thi đấu” ở bảng điều hành để sinh ngày, giờ và sân cho từng trận."
   : "Ban Tổ Chức đang hoàn thiện lịch thi đấu chính thức cho giải. Các trận đấu sẽ sớm được cập nhật tại đây."}
 </p>
 </div>
 )}
 {bracket && scheduledCount > 0 && (
 <p className="text-[14px] font-bold text-sky-800 ">
 <CheckCircle2 className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
 Đã xếp lịch {scheduledCount} trận — ngày, khung giờ và sân lấy trực tiếp .
 </p>
 )}

 {/* Thanh Bộ Lọc Vòng Đấu (Stage Filter) */}
 {bracket && bracket.rounds && bracket.rounds.length > 0 && (
 <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
 <div className="flex flex-wrap items-center gap-2">
 <div className="flex items-center gap-1.5 px-2.5 py-1 text-[13px] font-bold text-slate-600">
 <Filter className="w-4 h-4 text-sky-700" />
 <span>Lọc vòng đấu:</span>
 </div>

 {/* Nút Tất Cả */}
 <button
 type="button"
 onClick={() => setSelectedRoundFilter("ALL")}
 className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
 selectedRoundFilter === "ALL"
 ? "bg-[#0369a1] text-white shadow-xs" : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
 }`}
 >
 <span>Tất Cả (Toàn Bộ Cây Nhánh)</span>
 <span className={`px-2 py-0.5 rounded-full text-[13px] font-mono font-bold ${
 selectedRoundFilter === "ALL" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
 }`}>
 {bracket.rounds.reduce((acc, r) => acc + (r.matches?.length ?? 0), 0)}
 </span>
 </button>

 {/* Các nút từng vòng */}
 {bracket.rounds.map((round, rIndex) => {
 const isSelected = selectedRoundFilter === String(rIndex);
 const isFinal = rIndex === bracket.rounds.length - 1;
 return (
 <button
 key={rIndex}
 type="button"
 onClick={() => setSelectedRoundFilter(String(rIndex))}
 className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
 isSelected ? "bg-[#0369a1] text-white shadow-xs" : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
 }`}
 >
 {isFinal && <Trophy className="w-3.5 h-3.5 text-amber-300" />}
 <span>{round.name}</span>
 <span className={`px-2 py-0.5 rounded-full text-[13px] font-mono font-bold ${
 isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
 }`}>
 {round.matches?.length ?? 0}
 </span>
 </button>
 );
 })}
 </div>

 {selectedRoundFilter === "ALL" && (
   <div className="flex items-center gap-1.5 p-1 bg-slate-100/90 rounded-xl border border-slate-200 shrink-0">
     <button
       type="button"
       onClick={() => setBracketViewMode("uefa")}
       className={`px-3 py-1.5 rounded-lg text-[13px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
         bracketViewMode === "uefa"
           ? "bg-[#0369a1] text-white shadow-xs"
           : "text-slate-600 hover:text-slate-900"
       }`}
       title="Sơ đồ cây nhánh đối xứng trung tâm chuẩn quốc tế"
     >
       <Trophy className="w-3.5 h-3.5" />
       <span>Nhánh Cúp Đối Xứng</span>
     </button>
     <button
       type="button"
       onClick={() => setBracketViewMode("tree")}
       className={`px-3 py-1.5 rounded-lg text-[13px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
         bracketViewMode === "tree" ? "bg-[#0369a1] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
       }`}
       title="Sơ đồ trải ngang từ trái qua phải truyền thống"
     >
       <ListOrdered className="w-3.5 h-3.5 text-slate-500" />
       <span>Dàn Ngang</span>
     </button>
   </div>
 )}
 </div>
 )}

 {!selected ? (
 <div className="p-4 sm:p-8 text-center">
 <Trophy className="w-8 h-8 text-slate-400 mx-auto" />
 <p className="mt-3 text-sm text-slate-500">Chưa có giải đấu nào .</p>
 </div>
   ) : !bracket ? (
    isClosed ? (
      <div className="p-6 sm:p-10 text-center bg-slate-50 rounded-2xl border border-slate-300 space-y-4">
        <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
          <Trophy className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[13px] font-bold">
            Giải Đấu Đã Kết Thúc
          </span>
          <h3 className="text-lg font-bold text-slate-900 mt-2">
            {selected?.title}
          </h3>
          <p className="text-sm text-slate-500 max-w-lg mx-auto">
            Giải đấu này đã hoàn tất và kết quả không lưu sơ đồ trực tuyến. Quý vị có thể tham khảo danh sách các đội tham gia bên dưới.
          </p>
        </div>

        {selected?.teams && selected.teams.length > 0 && (
          <div className="pt-4 border-t border-slate-200 max-w-xl mx-auto">
            <p className="text-[13px] font-bold text-slate-600 mb-2.5">
              Danh Sách Các Đội Tham Gia ({selected.teams.length} đội)
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {selected.teams.map((tm: any, idx: number) => (
                <span
                  key={idx}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-700 shadow-xs"
                >
                  {tm.teamName || tm.name || `Đội ${idx + 1}`}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    ) : (
  <div className="space-y-6">
    {/* Banner thông báo trạng thái */}
    <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-[#0369a1] text-white text-[14px] font-bold tracking-wide">
            Sơ Đồ Hạt Giống Dự Kiến
          </span>
          <span className="text-[14px] font-bold text-slate-500">
            {teamCount}/{teamCap || "—"} Đội Đã Ghi Danh
          </span>
        </div>
        <h3 className="text-base sm:text-lg font-bold text-slate-900">
          Cây Nhánh Đấu Giải “{selected?.title}”
        </h3>

      </div>

      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
        {canManage && selected?.joinMode === "INVITE_ONLY" && (
          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 font-bold text-[14px] shadow-sm transition-colors active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
            title="Giải có ràng buộc mời qua email — Gửi thư mời tham gia"
          >
            <Mail className="w-4 h-4 text-amber-700" />
            <span>Mời Email</span>
          </button>
        )}
        {canManage && (
          <button
            type="button"
            onClick={() => setConfirmDraw(true)}
            disabled={teamCount < 2 || drawBusy}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[14px] shadow-md transition-colors active:scale-95 disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>Bốc Thăm</span>
          </button>
        )}
        {!full && !myTeam && !isClosed && (
          <a
            href={`/tournaments/register?tournamentId=${selected?.id}`}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[14px] shadow-md transition-colors active:scale-95 flex items-center justify-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>+ Đăng Ký</span>
          </a>
        )}
        {myTeam && (
          <span className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl bg-sky-100 border border-sky-300 text-sky-900 font-bold text-[13px] flex items-center justify-center gap-1.5 shadow-2xs">
            <CheckCircle2 className="w-4 h-4 text-sky-700" />
            <span>Đã Đăng Ký ({myTeam.teamName})</span>
          </span>
        )}
      </div>
    </div>

    {/* Cây Sơ Đồ Nhánh Đấu Dự Kiến (Preview Bracket Tree) */}
    <div className="bg-slate-50/80 p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 overflow-x-auto">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[14px] font-bold text-slate-500 tracking-wider">
          Sơ Đồ Hạt Giống ({teamCap || Math.max(4, teamCount * 2)} Đội)
        </span>
        <span className="text-[14px] font-bold text-sky-700 bg-sky-100 px-2.5 py-1 rounded-md">
          Thể thức: {formatLabel(selected?.format)}
        </span>
      </div>

      {(() => {
        const capacity = teamCap > 0 ? teamCap : 8;
        const confirmedTeams = (selected?.teams ?? []).filter((t) => t.registrationStatus !== "PENDING_PAYMENT");
        const round1MatchesCount = Math.max(2, Math.floor(capacity / 2));
        const round1Matches = Array.from({ length: round1MatchesCount }, (_, idx) => {
          const teamA = confirmedTeams[idx * 2];
          const teamB = confirmedTeams[idx * 2 + 1];
          return {
            matchId: `R1-M${idx + 1}`,
            teamA: teamA ? teamA.teamName : `Hạt giống #${idx * 2 + 1} (Chờ đăng ký)`,
            teamB: teamB ? teamB.teamName : `Hạt giống #${idx * 2 + 2} (Chờ đăng ký)`,
            hasRealA: !!teamA,
            hasRealB: !!teamB,
          };
        });

        const round2Count = Math.max(1, Math.floor(round1MatchesCount / 2));
        const round2Matches = Array.from({ length: round2Count }, (_, idx) => ({
          matchId: round2Count === 1 ? "Chung Kết" : `BK-M${idx + 1}`,
          teamA: `Thắng R1-M${idx * 2 + 1}`,
          teamB: `Thắng R1-M${idx * 2 + 2}`,
        }));

        return (
          <div className="flex gap-4 sm:gap-8 items-start min-w-[650px] pb-2">
            {/* Vòng 1 */}
            <div className="flex-1 space-y-3">
              <div className="text-center text-[14px] font-semibold py-2 rounded-xl bg-slate-200/80 text-slate-700 border border-slate-300">
                Vòng Khởi Tranh ({round1MatchesCount} trận)
              </div>
              {round1Matches.map((m, mi) => (
                <div key={mi} className="p-3 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2 text-[14px]">
                  <div className="flex items-center justify-between text-[14px] font-mono text-slate-500 font-bold">
                    <span>{m.matchId}</span>
                    <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">Dự kiến</span>
                  </div>
                  <div className="space-y-1">
                    <div className={`p-2 rounded-lg flex items-center justify-between ${m.hasRealA ? "bg-sky-50 font-bold text-sky-900 border border-sky-200" : "bg-slate-50 text-slate-500 font-semibold"}`}>
                      <span className="truncate">{m.teamA}</span>
                      {m.hasRealA && <span className="text-[14px] bg-sky-200 text-sky-800 px-1.5 py-0.2 rounded font-bold">Đã nộp</span>}
                    </div>
                    <div className="text-center font-mono font-bold text-slate-300 text-[14px]">VS</div>
                    <div className={`p-2 rounded-lg flex items-center justify-between ${m.hasRealB ? "bg-sky-50 font-bold text-sky-900 border border-sky-200" : "bg-slate-50 text-slate-500 font-semibold"}`}>
                      <span className="truncate">{m.teamB}</span>
                      {m.hasRealB && <span className="text-[14px] bg-sky-200 text-sky-800 px-1.5 py-0.2 rounded font-bold">Đã nộp</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Vòng 2 / Bán kết */}
            <div className="flex-1 space-y-3 self-center">
              <div className="text-center text-[14px] font-semibold py-2 rounded-xl bg-sky-50 text-sky-950 border border-sky-200">
                {round2Count === 1 ? "Trận Chung Kết" : "Vòng Bán Kết"}
              </div>
              {round2Matches.map((m, mi) => (
                <div key={mi} className="p-3 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2 text-[14px]">
                  <div className="flex items-center justify-between text-[14px] font-mono text-[#0369a1] font-bold">
                    <span>{m.matchId}</span>
                    <span className="text-[#0369a1] bg-sky-50 px-2 py-0.5 rounded border border-sky-200">Tranh vé</span>
                  </div>
                  <div className="space-y-1 text-slate-500 font-semibold text-[14px]">
                    <div className="p-2 rounded-lg bg-slate-50 truncate">👑 {m.teamA}</div>
                    <div className="text-center font-mono font-bold text-slate-300">VS</div>
                    <div className="p-2 rounded-lg bg-slate-50 truncate">👑 {m.teamB}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Cúp Vô Địch */}
            <div className="w-48 text-center self-center space-y-3 p-4 rounded-2xl bg-amber-50/60 border border-amber-300 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center mx-auto shadow-md">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[14px] font-bold text-amber-900 tracking-wider">NGÔI VƯƠNG</span>
                <p className="text-base font-bold text-amber-700">Cup Vô Địch</p>
                <p className="text-[14px] font-bold text-slate-500 mt-1 font-mono">
                  {selected?.prizePool ? `Thưởng ${(selected?.prizePool).toLocaleString("vi-VN")}đ` : "Huy Chương Vàng"}
                </p>
              </div>
            </div>
          </div>
        );
      })()}
    </div>

    {/* Danh sách các đội đã ghi danh tham dự */}
    {(selected?.teams ?? []).length > 0 && (
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-700" />
            Danh Sách Đội Đã Ghi Danh ({selected?.teams?.length} đội)
          </h4>
          <span className="text-[14px] text-slate-500">
            Hạt giống xếp theo thời gian hoàn tất thủ tục
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          {selected?.teams?.map((tm, idx) => (
            <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-[14px]">
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 truncate block">
                  #{idx + 1} · {tm.teamName}
                </span>
                <span className="text-slate-500 text-[14px]">
                  HLV/Đội trưởng: {tm.captainName || "—"}
                </span>
              </div>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[14px] font-bold ${
                tm.registrationStatus === "PENDING_PAYMENT"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}>
                {tm.registrationStatus === "PENDING_PAYMENT" ? "Chờ duyệt phí" : "Chính thức"}
              </span>
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
    )
  ) : selectedRoundFilter !== "ALL" ? (
    /* CHẾ ĐỘ XEM THEO TỪNG VÒNG ĐẤU ĐƯỢC CHỌN (Tứ Kết, Bán Kết, Chung Kết...) */
    (() => {
      const roundIdx = Number(selectedRoundFilter);
      const curRound = bracket.rounds[roundIdx];
      if (!curRound) return null;
      const isFinalRound = roundIdx === bracket.rounds.length - 1;

      return (
        <div key={`filtered-${roundIdx}`} className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-sky-50/50 border border-sky-200">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-white text-[13px] font-bold ${
                  isFinalRound ? "bg-amber-600" : "bg-[#0369a1]"
                }`}>
                  {isFinalRound ? "Trận Chung Kết" : `Vòng Đấu #${roundIdx + 1}`}
                </span>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {curRound.name}
                </h3>
              </div>
              <p className="text-[13px] text-slate-600">
                Hiển thị danh sách {curRound.matches.length} trận đấu thuộc vòng này.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {roundIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRoundFilter(String(roundIdx - 1))}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-[13px] font-bold transition-colors cursor-pointer"
                >
                  ← {bracket.rounds[roundIdx - 1].name}
                </button>
              )}
              {!isFinalRound && (
                <button
                  type="button"
                  onClick={() => setSelectedRoundFilter(String(roundIdx + 1))}
                  className="px-3 py-1.5 rounded-xl bg-[#0369a1] text-white hover:bg-[#075985] text-[13px] font-bold transition-colors shadow-xs cursor-pointer"
                >
                  {bracket.rounds[roundIdx + 1].name} →
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedRoundFilter("ALL")}
                className="px-3 py-1.5 rounded-xl bg-white border border-sky-300 text-sky-800 hover:bg-sky-50 text-[13px] font-bold transition-colors cursor-pointer"
              >
                Xem Cây Nhánh Đầy Đủ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4">
            {curRound.matches.map((m, mi) => (
              <div key={m.matchId || mi} className="space-y-2">
                {renderMatch(m, mi, curRound.name)}
              </div>
            ))}
          </div>
        </div>
      );
    })()
  ) : bracketViewMode === "uefa" && selected ? (
    <UefaChampionsBracket
      bracket={bracket}
      tournament={selected}
      onSelectMatch={(m, roundName) => setSelectedMatchDetail({ match: m, roundName })}
      canManage={canManage}
      isClosed={isClosed}
      myTeam={myTeam}
      savingMatch={savingMatch}
      handleSaveScore={handleSaveScore}
      scores={scores}
      setScore={handleSetMatchScore}
      setConfirmUndo={(m) => setConfirmUndo(m)}
    />
  ) : (
    /* CHẾ ĐỘ XEM TOÀN BỘ CÂY NHÁNH ĐẤU KÈM ĐƯỜNG NỐI LIÊN KẾT (FULL CONNECTED TREE) */
    (() => {
      const finalRound = bracket.rounds[bracket.rounds.length - 1];
      const finalMatch = finalRound?.matches?.[0];
      const championName =
        finalMatch?.status === "DONE" && finalMatch?.winner ? finalMatch.winner : null;
      const baseMatchesCount = bracket.rounds[0]?.matches?.length || 1;
      const canvasMinHeight = Math.max(baseMatchesCount * 135, 500);

      return (
        <div
          key={bracket.drawnAt}
          className="pb-3 pt-1 overflow-x-auto select-none"
        >
          <div className="flex items-stretch min-w-max gap-0">
            {bracket.rounds.map((round, ri) => {
              const isFinal = ri === bracket.rounds.length - 1;
              const nextRound = !isFinal ? bracket.rounds[ri + 1] : null;

              return (
                <React.Fragment key={`round-group-${ri}`}>
                  {/* CỘT VÒNG ĐẤU */}
                  <div
                    className="min-w-[270px] sm:min-w-[300px] max-w-[330px] flex-1 flex flex-col animate-cascade-in"
                    style={{ minHeight: `${canvasMinHeight}px`, animationDelay: `${ri * 180}ms` }}
                  >
                    {/* Tiêu đề vòng đấu */}
                    <div
                      className={`text-center py-2.5 px-3 rounded-xl border mb-3 shrink-0 shadow-xs ${
                        isFinal
                          ? "text-amber-800 bg-amber-500/15 border-amber-300"
                          : "text-sky-800 bg-sky-50/70 border-sky-200"
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5 text-[13px] font-semibold">
                        {isFinal && <Trophy className="w-4 h-4 text-amber-600" />}
                        <span>{round.name}</span>
                      </div>
                      <span className="text-[13px] font-medium text-slate-500 block mt-0.5">
                        {round.matches.length} trận
                      </span>
                    </div>

                    {/* Danh sách các trận trong vòng (căn giữa theo chiều dọc) */}
                    <div className="flex-1 flex flex-col justify-around py-1 gap-4">
                      {(round.matches ?? []).map((m, mi) => (
                        <div key={m.matchId || mi} className="w-full relative">
                          {renderMatch(m, mi, round.name)}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* CỘT ĐƯỜNG NỐI LIÊN KẾT VÀO VÒNG TIẾP THEO (CONNECTORS) */}
                  {nextRound && (
                    <div
                      className="w-10 sm:w-14 shrink-0 flex flex-col justify-around py-1"
                      style={{ minHeight: `${canvasMinHeight}px` }}
                    >
                      {/* Khoảng trống trên cùng tương ứng với chiều cao header */}
                      <div className="h-[52px] mb-3 shrink-0" />

                      {/* Các nhánh nối tương ứng từng trận ở vòng sau */}
                      <div className="flex-1 flex flex-col justify-around">
                        {nextRound.matches.map((childMatch, pIndex) => {
                          const parentA = round.matches[2 * pIndex];
                          const parentB = round.matches[2 * pIndex + 1];

                          const topWinner = parentA?.status === "DONE" ? parentA.winner : null;
                          const bottomWinner = parentB?.status === "DONE" ? parentB.winner : null;

                          const topHighlighted = Boolean(
                            topWinner &&
                              (childMatch.teamA?.name === topWinner ||
                                childMatch.teamB?.name === topWinner)
                          );
                          const bottomHighlighted = Boolean(
                            bottomWinner &&
                              (childMatch.teamA?.name === bottomWinner ||
                                childMatch.teamB?.name === bottomWinner)
                          );
                          const hasBottom = Boolean(parentB);

                          return (
                            <div
                              key={`fork-${ri}-${pIndex}`}
                              className="flex-1 relative flex items-center justify-center my-0.5"
                            >
                              {hasBottom ? (
                                <svg
                                  className="w-full h-full overflow-visible"
                                  viewBox="0 0 40 100"
                                  preserveAspectRatio="none"
                                >
                                  {/* Nhánh từ trận trên rẽ xuống giữa */}
                                  <path
                                    d="M 0 25 L 20 25 Q 26 25 26 31 L 26 50"
                                    fill="none"
                                    stroke={topHighlighted ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={topHighlighted ? "3" : "2"}
                                  />
                                  {/* Nhánh từ trận dưới rẽ lên giữa */}
                                  <path
                                    d="M 0 75 L 20 75 Q 26 75 26 69 L 26 50"
                                    fill="none"
                                    stroke={bottomHighlighted ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={bottomHighlighted ? "3" : "2"}
                                  />
                                  {/* Nhánh gộp chung đi thẳng vào trận vòng sau */}
                                  <path
                                    d="M 26 50 L 40 50"
                                    fill="none"
                                    stroke={
                                      topHighlighted || bottomHighlighted
                                        ? "#0369a1"
                                        : "#cbd5e1"
                                    }
                                    strokeWidth={
                                      topHighlighted || bottomHighlighted ? "3" : "2"
                                    }
                                  />
                                  {/* Điểm giao nút (Junction Dot) */}
                                  <circle
                                    cx="26"
                                    cy="50"
                                    r={topHighlighted || bottomHighlighted ? "3.5" : "2.5"}
                                    fill={
                                      topHighlighted || bottomHighlighted
                                        ? "#0369a1"
                                        : "#94a3b8"
                                    }
                                  />
                                </svg>
                              ) : (
                                <svg
                                  className="w-full h-full overflow-visible"
                                  viewBox="0 0 40 100"
                                  preserveAspectRatio="none"
                                >
                                  <path
                                    d="M 0 50 L 40 50"
                                    fill="none"
                                    stroke={topHighlighted ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={topHighlighted ? "3" : "2"}
                                  />
                                  <circle
                                    cx="20"
                                    cy="50"
                                    r={topHighlighted ? "3.5" : "2.5"}
                                    fill={topHighlighted ? "#0369a1" : "#94a3b8"}
                                  />
                                </svg>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ĐƯỜNG NỐI TỪ CHUNG KẾT VÀO CÚP VÔ ĐỊCH */}
                  {isFinal && (
                    <div
                      className="w-10 sm:w-14 shrink-0 flex flex-col justify-around py-1"
                      style={{ minHeight: `${canvasMinHeight}px` }}
                    >
                      <div className="h-[52px] mb-3 shrink-0" />
                      <div className="flex-1 flex items-center justify-center">
                        <svg
                          className="w-full h-12 overflow-visible"
                          viewBox="0 0 40 40"
                          preserveAspectRatio="none"
                        >
                          <path
                            d="M 0 20 L 40 20"
                            fill="none"
                            stroke={championName ? "#d97706" : "#cbd5e1"}
                            strokeWidth={championName ? "3" : "2"}
                            strokeDasharray={championName ? undefined : "4 2"}
                          />
                          <circle
                            cx="20"
                            cy="20"
                            r={championName ? "4" : "2.5"}
                            fill={championName ? "#d97706" : "#94a3b8"}
                          />
                        </svg>
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* CỘT CÚP VÔ ĐỊCH (NGÔI VƯƠNG) */}
            <div
              className="w-52 sm:w-60 shrink-0 flex flex-col justify-center py-1"
              style={{ minHeight: `${canvasMinHeight}px` }}
            >
              <div className="h-[52px] mb-3 shrink-0" />
              <div className="flex-1 flex items-center justify-center">
                <div
                  className={`w-full p-4 sm:p-5 rounded-2xl border-2 text-center space-y-3 transition-colors ${
                    championName
                      ? "bg-amber-50/70 border-amber-400 shadow-md ring-4 ring-amber-100"
                      : "bg-white border-slate-200 shadow-xs"
                  }`}
                >
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto shadow-md ${
                      championName
                        ? "bg-amber-500 text-slate-950 ring-4 ring-amber-200"
                        : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    <Trophy className="w-7 h-7" />
                  </div>

                  <div>
                    <span className="text-[13px] font-bold text-amber-800 tracking-wider">
                      NGÔI VƯƠNG
                    </span>
                    <h4 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
                      {championName ? championName : "Cúp Vô Địch"}
                    </h4>

                    {championName ? (
                      <span className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[13px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Nhà Vô Địch
                      </span>
                    ) : (
                      <p className="text-[13px] font-bold text-slate-500 mt-1 font-mono">
                        {selected?.prizePool
                          ? `Thưởng ${(selected?.prizePool).toLocaleString("vi-VN")}đ`
                          : "Huy Chương Vàng"}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    })()
  )}
 </div>
 )}

 {/* TAB: LỊCH THI ĐẤU & KẾT QUẢ CHO CẦU THỦ */}
 {activeTab === "schedule" && (() => {
   const groupedMap = new Map<string, Array<{ match: BracketMatch; roundName: string }>>();
   for (const item of allScheduledMatches) {
     const rKey = item.roundName || "Chưa phân vòng";
     if (!groupedMap.has(rKey)) groupedMap.set(rKey, []);
     groupedMap.get(rKey)!.push(item);
   }
   const roundGroups = Array.from(groupedMap.entries());
   const effectiveFilter =
     selectedRoundFilter !== "ALL" && groupedMap.has(selectedRoundFilter)
       ? selectedRoundFilter
       : "ALL";
   const visibleGroups =
     effectiveFilter === "ALL"
       ? roundGroups
       : roundGroups.filter(([rName]) => rName === effectiveFilter);

   return (
     <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-4 shadow-sm t-tab-enter">
       <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
         <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
           <Calendar className="w-5 h-5 text-[#0369a1]" />
           <span>Lịch Thi Đấu & Kết Quả</span>
         </h3>
         <span className="text-[13px] font-semibold text-slate-500">
           Tổng cộng {allScheduledMatches.length} trận đấu
         </span>
       </div>

       {allScheduledMatches.length === 0 ? (
         <p className="text-[14px] text-slate-500 py-8 text-center">
           Ban Tổ Chức chưa công bố lịch thi đấu chính thức cho giải này.
         </p>
       ) : (
         <>
           {/* Chip lọc nhanh theo vòng đấu */}
           {roundGroups.length > 1 && (
             <div className="flex flex-wrap items-center gap-2">
               <button
                 type="button"
                 onClick={() => setSelectedRoundFilter("ALL")}
                 className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold border transition-colors cursor-pointer ${
                   effectiveFilter === "ALL"
                     ? "bg-[#0369a1] text-white border-[#0369a1]"
                     : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                 }`}
               >
                 Tất cả ({allScheduledMatches.length})
               </button>
               {roundGroups.map(([rName, items]) => (
                 <button
                   key={rName}
                   type="button"
                   onClick={() => setSelectedRoundFilter(rName)}
                   className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold border transition-colors cursor-pointer ${
                     effectiveFilter === rName
                       ? "bg-[#0369a1] text-white border-[#0369a1]"
                       : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                   }`}
                 >
                   {rName} ({items.length})
                 </button>
               ))}
             </div>
           )}

           {/* Danh sách nhóm theo từng vòng, lưới 2 cột gọn */}
           <div key={effectiveFilter} className="space-y-5 t-tab-enter">
             {visibleGroups.map(([rName, items]) => (
               <div key={rName} className="space-y-2.5">
                 <div className="flex items-center justify-between gap-2">
                   <h4 className="text-[14px] font-bold text-[#0369a1]">{rName}</h4>
                   <span className="text-[13px] text-slate-500">{items.length} trận</span>
                 </div>

                 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                   {items.map(({ match: m, roundName }) => {
                     const isDone = m.status === "DONE";
                     const isThisMyMatch = Boolean(
                       myTeam &&
                         (m.teamA?.name === myTeam.teamName ||
                           m.teamB?.name === myTeam.teamName)
                     );
                     const dateLabel = m.matchDate
                       ? m.matchDate.split("-").reverse().join("/")
                       : null;

                     return (
                       <button
                         key={m.matchId}
                         type="button"
                         onClick={() => setSelectedMatchDetail({ match: m, roundName })}
                         className={`text-left w-full p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2.5 ${
                           isThisMyMatch
                             ? "bg-sky-50/70 border-sky-300 ring-1 ring-[#0369a1]/40 hover:border-[#0369a1]"
                             : "bg-white border-slate-200 hover:border-[#0369a1]/60 hover:bg-slate-50/60"
                         }`}
                       >
                         {/* Dòng meta trên: mã trận + ngày/giờ */}
                         <div className="flex items-center justify-between gap-2 text-[13px]">
                           <div className="flex items-center gap-1.5 min-w-0">
                             <span className="font-mono font-semibold text-slate-600">
                               {m.matchId}
                             </span>
                             {isThisMyMatch && (
                               <span className="px-2 py-0.5 rounded bg-[#0369a1] text-white text-[13px] font-semibold">
                                 Trận của bạn
                               </span>
                             )}
                           </div>
                           <div className="flex items-center gap-1.5 text-slate-500 shrink-0 tabular-nums">
                             {isDone ? (
                               <span className="text-emerald-700 font-semibold">Hết giờ</span>
                             ) : dateLabel || m.timeSlot ? (
                               <>
                                 {dateLabel && <span className="font-semibold text-sky-800">{dateLabel}</span>}
                                 {m.timeSlot && <span className="font-mono text-slate-700">{m.timeSlot}</span>}
                               </>
                             ) : (
                               <span>Chưa xếp lịch</span>
                             )}
                           </div>
                         </div>

                         {/* Cặp đấu cân đối 3 cột */}
                         <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 text-[14px]">
                           <span
                             className={`text-right line-clamp-2 ${
                               isDone && m.winner === m.teamA?.name
                                 ? "font-bold text-[#0369a1]"
                                 : "font-semibold text-slate-900"
                             }`}
                           >
                             {m.teamA?.name || "Chờ xác định"}
                           </span>

                           {isDone ? (
                             <span className="px-2.5 py-0.5 rounded-lg bg-[#0369a1] text-white font-mono font-bold text-[14px] tabular-nums">
                               {m.scoreA} - {m.scoreB}
                             </span>
                           ) : (
                             <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 font-semibold text-[13px]">
                               vs
                             </span>
                           )}

                           <span
                             className={`text-left line-clamp-2 ${
                               isDone && m.winner === m.teamB?.name
                                 ? "font-bold text-[#0369a1]"
                                 : "font-semibold text-slate-900"
                             }`}
                           >
                             {m.teamB?.name || "Chờ xác định"}
                           </span>
                         </div>

                         {m.pitchName && (
                           <div className="text-[13px] text-slate-500 line-clamp-1 pt-1 border-t border-slate-100">
                             📍 {m.pitchName}
                           </div>
                         )}
                       </button>
                     );
                   })}
                 </div>
               </div>
             ))}
           </div>
         </>
       )}
     </div>
   );
 })()}

 {/* TAB 3: BXH TỪ ĐỘI ĐĂNG KÝ THẬT (xếp theo điểm, hiệu số, phong độ) */}
 {activeTab === "standings" && (
 <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-4 shadow-md">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="text-xl font-bold text-slate-900 flex items-center space-x-2">
 <ListOrdered className="w-5 h-5 text-emerald-500" />
 <span>Bảng Xếp Hạng {selected ? `— ${selected?.title}` : ""}</span>
 </h2>
 <span className="text-[14px] text-slate-600">
 Thắng = 3 điểm, Hòa = 1 điểm • Cập nhật tự động theo kết quả từng trận đấu
 </span>
 </div>

 <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
  <button
   type="button"
   onClick={() => setStandingsSubTab("teams")}
   className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold border transition-colors cursor-pointer ${
    standingsSubTab === "teams"
     ? "bg-[#0369a1] text-white border-[#0369a1]"
     : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
   }`}
  >
   Bảng Xếp Hạng Đội Bóng
  </button>
  <button
   type="button"
   onClick={() => {
    setStandingsSubTab("scorers");
    if (selected?.id) loadTopScorers(selected.id);
   }}
   className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold border transition-colors cursor-pointer ${
    standingsSubTab === "scorers"
     ? "bg-[#0369a1] text-white border-[#0369a1]"
     : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
   }`}
  >
   👑 Vua Phá Lưới & Kiến Tạo ({topScorers.length})
  </button>
 </div>

 {standingsSubTab === "teams" ? (
 tableRows.length === 0 ? (
 <div className="p-4 sm:p-8 text-center">
 <Users className="w-8 h-8 text-slate-400 mx-auto" />
 <p className="mt-3 text-sm text-slate-500">
 {selected ? "Giải chưa có đội nào ghi danh." : "Chưa chọn giải đấu."}
 </p>
 </div>
 ) : (
 <div className="overflow-x-auto -mx-1 px-1">
 <table className="w-full text-left border-collapse text-[14px] min-w-[720px]">
 <thead>
 <tr className="border-b border-slate-200 text-slate-500 font-bold text-[14px] tracking-wider">
 <th className="py-3 px-2 sm:px-4 sticky left-0 bg-white z-10">Hạng</th>
 <th className="py-3 px-2 sm:px-4">Tên Đội / CLB</th>
 <th className="py-3 px-2 sm:px-4 text-center">Trận</th>
 <th className="py-3 px-2 sm:px-4 text-center">Thắng</th>
 <th className="py-3 px-2 sm:px-4 text-center">Hòa</th>
 <th className="py-3 px-2 sm:px-4 text-center">Thua</th>
 <th className="py-3 px-2 sm:px-4 text-center">BT - BB</th>
 <th className="py-3 px-2 sm:px-4 text-center">HS</th>
 <th className="py-3 px-2 sm:px-4 text-center">Điểm</th>
 <th className="py-3 px-2 sm:px-4 text-right">Trạng Thái Tại Giải</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200 font-medium">
 {tableRows.map((row, idx) => (
 <tr key={row.team} className={`hover:bg-slate-100 transition-colors ${idx === 0 ? "bg-sky-50 text-slate-900 font-bold" : "text-slate-700 "}`}>
 <td className="py-3.5 px-2 sm:px-4 font-bold text-sky-700 sticky left-0 bg-white z-10">#{idx + 1}</td>
 <td className="py-3.5 px-2 sm:px-4 font-bold text-slate-900 ">
 {idx === 0 && "👑 "}{row.team}
 </td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono">{row.played}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono font-bold text-sky-700 ">{row.won}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono text-amber-600 ">{row.drawn}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono text-rose-600">{row.lost}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono text-slate-600">{row.gf} - {row.ga}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono font-semibold">{row.diff > 0 ? `+${row.diff}` : row.diff}</td>
 <td className="py-3.5 px-2 sm:px-4 text-center font-mono font-bold text-[#0369a1] text-base">{row.points}</td>
 <td className="py-3.5 px-2 sm:px-4 text-right">
 <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[13px] ${row.stageStatus.tone}`}>
 {row.stageStatus.label}
 </span>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )
 ) : (
  <div className="space-y-3">
   {topScorers.length === 0 ? (
    <div className="p-8 text-center space-y-2">
     <Trophy className="w-8 h-8 text-amber-500 mx-auto" />
     <p className="text-[14px] font-bold text-slate-700">
      Chưa có bàn thắng nào được ghi nhận trong giải đấu.
     </p>
     <p className="text-[13px] text-slate-500">
      Khi trọng tài hoặc ban tổ chức nhập tỷ số kèm danh sách cầu thủ ghi bàn, bảng xếp hạng Vua Phá Lưới sẽ tự động cập nhật tại đây.
     </p>
    </div>
   ) : (
    <div className="overflow-x-auto -mx-1 px-1">
     <table className="w-full text-left border-collapse text-[14px] min-w-[560px]">
      <thead>
       <tr className="border-b border-slate-200 text-slate-500 font-bold text-[13px]">
        <th className="py-2.5 px-3">Hạng</th>
        <th className="py-2.5 px-3">Cầu Thủ</th>
        <th className="py-2.5 px-3">Đội Bóng / CLB</th>
        <th className="py-2.5 px-3 text-center">Bàn Thắng</th>
        <th className="py-2.5 px-3 text-center">Kiến Tạo 👟</th>
        <th className="py-2.5 px-3 text-center">Tổng G+A</th>
       </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 font-medium">
       {topScorers.map((s, idx) => (
        <tr key={idx} className={idx === 0 ? "bg-amber-50/60 font-bold" : "hover:bg-slate-50"}>
         <td className="py-3 px-3 font-bold font-mono">
          {idx === 0 ? "#1" : idx === 1 ? "#2" : idx === 2 ? "#3" : `#${idx + 1}`}
         </td>
         <td className="py-3 px-3 font-bold text-slate-900">
          {idx === 0 && "👑 "}{s.playerName}
         </td>
         <td className="py-3 px-3 text-slate-700 font-semibold">{s.teamName}</td>
         <td className="py-3 px-3 text-center font-mono font-bold text-rose-600 text-base">
          {s.goals || 0}
         </td>
         <td className="py-3 px-3 text-center font-mono font-bold text-sky-700">
          {s.assists || 0}
         </td>
         <td className="py-3 px-3 text-center font-mono font-semibold text-slate-900">
          {(s.goals || 0) + (s.assists || 0)}
         </td>
        </tr>
       ))}
      </tbody>
     </table>
    </div>
   )}
  </div>
 )}
 </div>
 )}

 {/* TAB 4: BIÊN BẢN ĐIỆN TỬ — in thật từ dữ liệu trận  */}
 {activeTab === "esheet" && (
 <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-3 sm:space-y-6 shadow-md">
 <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 print:border-0 print:pb-0">
 <div>
 <h2 className="text-xl font-bold text-slate-900 flex items-center space-x-2">
 <FileText className="w-5 h-5 text-emerald-500" />
 <span>Biên Bản Trận Đấu — E-Scoresheet</span>
 </h2>
 <p className="text-[14px] text-slate-500 mt-1">
 Dữ liệu lấy trực tiếp từ bảng <span className="font-mono">tournaments</span> &amp;{" "}
 <span className="font-mono">match_results</span> 
 </p>
 </div>
 <div className="flex items-center gap-2">
 <CustomSelect
 value={sheetMatchId}
 onChange={(e) => setSheetMatchId(e.target.value)}
 aria-label="Chọn trận cho biên bản"
 className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-[14px] font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] max-w-[240px]"
 >
 {playableMatches.map((p) => (
 <option key={p.match.matchId} value={p.match.matchId}>
 {p.match.matchId} · {p.match.teamA?.name} vs {p.match.teamB?.name}
 </option>
 ))}
 </CustomSelect>
 <button
 onClick={() => window.print()}
 disabled={!sheetMatch}
 className="bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold px-4 py-2.5 rounded-xl shadow transition active:scale-95 disabled:opacity-40 print:hidden"
 >
 In / Lưu PDF
 </button>
 </div>
 </div>

 {!sheetMatch ? (
 <div className="p-10 text-center">
 <FileText className="w-8 h-8 text-slate-400 mx-auto" />
 <p className="mt-3 text-sm text-slate-500">
 Chưa có trận nào đủ 2 đội thật để lập biên bản. Bốc thăm giải trước đã.
 </p>
 </div>
 ) : (
 <div className="esheet-print bg-slate-50 p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-3 sm:space-y-5 text-[14px] print:bg-white print:border-0 print:p-0">
 {/* Header */}
 <div className="text-center space-y-1 pb-4 border-b border-slate-200 print:border-slate-400">
 <p className="text-[14px] font-bold text-slate-500">Cộng Hòa Xã Hội Chủ Nghĩa Việt Nam</p>
 <p className="text-[14px] font-bold text-slate-500">Độc lập – Tự do – Hạnh phúc</p>
 <h3 className="text-base font-bold text-slate-900">
 Biên Bản Trận Đấu — {selected ? sportLabel(selected?.sportType) : "Bóng Đá Sân 7 Phủi"}
 </h3>
 <p className="text-[14px] font-mono text-slate-500">
 Mã biên bản: {shortTournamentCode(selected?.title)}-{sheetMatch.matchId}-
 {(sheetMatch.matchDate ?? "").replace(/-/g, "") || "CHUALICH"}
 </p>
 </div>

 {/* Thông tin trận */}
 <div className="grid grid-cols-2 gap-x-6 gap-y-2">
 <div>
 <span className="text-slate-500">Giải đấu:</span>{" "}
 <span className="font-bold text-slate-900 ">{selected?.title ?? "—"}</span>
 </div>
 <div>
 <span className="text-slate-500">Thể thức:</span>{" "}
 <span className="font-bold text-slate-900 ">{formatLabel(selected?.format)}</span>
 </div>
 <div>
 <span className="text-slate-500">Vòng đấu:</span>{" "}
 <span className="font-bold text-slate-900 ">
 {sheetRound || "—"} ({sheetMatch.matchId})
 </span>
 </div>
 <div>
 <span className="text-slate-500">Thời gian:</span>{" "}
 <span className="font-bold text-slate-900 ">
 {sheetMatch.matchDate ? prettyDate(sheetMatch.matchDate) : "Chưa xếp lịch"}
 {sheetMatch.timeSlot ? ` · ${sheetMatch.timeSlot}` : ""}
 </span>
 </div>
 <div>
 <span className="text-slate-500">Địa điểm:</span>{" "}
 <span className="font-bold text-slate-900 ">
 {sheetMatch.pitchName ?? selected?.pitchName ?? selected?.location ?? "Chưa xếp sân"}
 </span>
 </div>
 <div>
 <span className="text-slate-500">Trạng thái:</span>{" "}
 <span className="font-bold text-slate-900 ">
 {sheetMatch.status === "DONE" ? "Đã thi đấu xong" : "Chưa nhập kết quả"}
 </span>
 </div>
 </div>

 {/* Bảng tỷ số */}
 <div className="overflow-x-auto">
 <table className="w-full border border-slate-300 text-left">
 <thead>
 <tr className="bg-slate-100 text-[14px] text-slate-600 ">
 <th className="py-2 px-3 font-bold">Đội</th>
 <th className="py-2 px-3 font-bold">Trọng tài</th>
 <th className="py-2 px-3 font-bold text-center">Phong độ (T-H-B)</th>
 <th className="py-2 px-3 font-bold text-center">Bàn thắng</th>
 <th className="py-2 px-3 font-bold text-center">Kết quả</th>
 </tr>
 </thead>
 <tbody className="font-mono">
 {[sheetMatch.teamA, sheetMatch.teamB].map((team, i) => (
 <tr key={i} className="border-t border-slate-200 ">
 <td className="py-2.5 px-3 font-bold font-sans text-slate-900 ">
 {team?.name}
 </td>
 <td className="py-2.5 px-3 text-slate-500">—</td>
 <td className="py-2.5 px-3 text-center">{team?.record ?? team?.form ?? "—"}</td>
 <td className="py-2.5 px-3 text-center font-bold text-base">
 {i === 0 ? (sheetMatch.scoreA ?? 0) : (sheetMatch.scoreB ?? 0)}
 </td>
 <td className="py-2.5 px-3 text-center font-bold text-[14px]">
 {sheetMatch.status !== "DONE"
 ? "Chưa có"
 : sheetMatch.winner === team?.name
 ? "Thắng"
 : !sheetMatch.winner
 ? "Hòa"
 : "Thua"}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>

 {/* Ghi chú kết quả & biên bản trận đấu */}
 <div className="space-y-2 pt-2 border-t border-slate-200 print:border-slate-300">
  <h4 className="font-bold text-slate-800 text-[14px]">
   Kết Quả &amp; Xác Nhận Trận Đấu
  </h4>
  {sheetMatch.status === "DONE" ? (
   <div className="p-3 bg-white rounded-lg border border-slate-200 text-[13px] text-slate-700 space-y-1">
    <p>
      Kết quả chính thức: <strong className="font-bold text-slate-900">{sheetMatch.teamA?.name} ({sheetMatch.scoreA ?? 0}) - ({sheetMatch.scoreB ?? 0}) {sheetMatch.teamB?.name}</strong>
    </p>
    <p className="text-slate-500">
      Đội chiến thắng: <strong className="text-emerald-700 font-bold">{sheetMatch.winner ?? "Hòa trận"}</strong>
    </p>
   </div>
  ) : (
   <p className="text-[13px] text-slate-500 font-semibold">
    Trận đấu chưa nhập kết quả chính thức. Tổ trọng tài và ban tổ chức sẽ ghi nhận tỷ số trực tiếp sau khi trận đấu khép lại.
   </p>
  )}
 </div>

 {/* Chữ ký xác nhận */}
 <div className="grid grid-cols-3 gap-4 pt-6 text-center text-[13px] text-slate-700">
  <div className="space-y-8">
   <div className="font-bold">ĐẠI DIỆN ĐỘI A</div>
   <div className="not-text-slate-400 font-mono text-[13px]">(Ký & ghi rõ họ tên)</div>
  </div>
  <div className="space-y-8">
   <div className="font-bold">ĐẠI DIỆN ĐỘI B</div>
   <div className="not-text-slate-400 font-mono text-[13px]">(Ký & ghi rõ họ tên)</div>
  </div>
  <div className="space-y-8">
   <div className="font-bold">TRỌNG TÀI CHÍNH</div>
   <div className="not-text-slate-400 font-mono text-[13px]">(Ký & ghi rõ họ tên)</div>
  </div>
 </div>

 {/* Ghi chú trung thực */}
 <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 print:border-slate-400">
 <div className="flex items-center gap-2">
 <CheckCircle2
 className={`w-5 h-5 ${sheetMatch.status === "DONE" ? "text-emerald-500" : "text-slate-500"}`}
 />
 <span className="font-bold text-slate-900 ">
 {sheetMatch.status === "DONE"
 ? "Kết quả đã được BTC nhập và lưu lịch sử ."
 : "Chưa có kết quả — biên bản chỉ mang tính dự thảo."}
 </span>
 </div>
 <span className="font-mono text-slate-500">
 In lúc {typeof window !== "undefined" ? new Date().toLocaleDateString("vi-VN") : ""} • Người lập: BTC
 </span>
 </div>
 </div>
 )}
 </div>
 )}

      </>
      )}

      {/* POPUP MODAL MỜI CẦU THỦ QUA EMAIL */}
      <TournamentInviteModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        tournament={selected}
        tournaments={tournaments}
        onInviteSuccess={async () => {
          const list = await fetchTournaments(true);
          setTournaments(list);
        }}
      />
    </div>
 );
}

