"use client";
import CustomSelect from "@/components/CustomSelect";
import { triggerRouteLoading } from "@/components/GlobalRouteTransition";

import TournamentInviteModal from "./TournamentInviteModal";
import DrawLotteryOverlay from "./DrawLotteryOverlay";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { todayLocalPlus } from "@/lib/dateUtils";
import Link from "next/link";
import { API_BASE_URL, apiRequest, fetchWithTimeout } from '@/lib/api';
import { getMyPitchesApi, getAllPitchesApi, type PitchModel } from '@/lib/pitchService';
import { pitchTypeLabel } from '@/lib/pitchLabels';
import { useSiteConfig } from '@/components/SiteConfigContext';

function formatSubPitchBadge(rawSub: string, hostTypes: string[] = []): string {
  const clean = (rawSub || "").trim();
  if (!clean) return "";
  if (clean.includes(" · ")) {
    const [code, ...rest] = clean.split(" · ");
    const label = pitchTypeLabel(rest.join(" · ").trim());
    return `${code.trim()} · ${label}`;
  }
  if (/^P\d+/i.test(clean)) return clean;
  const idx = hostTypes.findIndex((t) => t.trim().toLowerCase() === clean.toLowerCase());
  const code = idx >= 0 ? `P${idx + 1}` : "P1";
  return `${code} · ${pitchTypeLabel(clean)}`;
}
import {
  confirmedCount,
  sportLabel,
  formatLabel,
  formatMoney,
  formatDate,
  createTournament,
  updateTournament,
  fetchTournamentFinance,
  fillSimulatedTeams,
  clearSimulatedTeams,
  drawTournamentBracket,
  simulateTournamentResults,
  generateTournamentSchedule,
  undoMatchResult,
postponeOrRescheduleMatch,
  confirmTeamPayment,
  refreshTournamentInCache,
  fetchTournaments,
  subscribeTournaments,
  type TournamentFinance,
} from "@/lib/tournamentService";
import FormDots from "./FormDots";
import BusinessContacts from "./BusinessContacts";
import CommunityChat from "./CommunityChat";
import {
  getPendingTeams, approveTeam, rejectTeam, addManualTeam,
  fetchJoinAccess, setJoinAccess, addTournamentInvite, removeTournamentInvite,
  getReferees, addReferee, removeReferee,
  updateTournamentStatus, updateTeamRoster, updateSingleMatchSchedule, broadcastTournamentAnnouncement,
  withdrawTournamentTeam, replaceTournamentTeam, forfeitTournamentTeam,
  type PendingTeam, type RefereeInfo
} from "@/lib/organizerService";
import {
 Mail,
  Copy, Check, Send, CreditCard, ExternalLink, Clock, UserCheck,
 Trophy,
  Share2,
 ShieldCheck, MessageCircle,
 Cpu,
 Activity,
 Users,
 Video,
 CheckCircle2,
 ChevronRight,
  ChevronLeft,
 Download,
 Plus,
 RefreshCw,
 Lock, Unlock,
 Award,
 Radio,
 Sparkles,
 Filter,
 X,
 Pencil,
 Wallet,
 Users2, UserPlus,
 AlertCircle,
 Calendar,
 Megaphone,
 FileText,
 RotateCcw,
  Info, Search, Layers, MapPin, ChevronDown, Zap
} from "lucide-react";

interface TournamentOrganizerPortalProps {
  initialTournamentId?: number | string | null;
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
  onOpenBracket?: (tournamentId: string) => void;
 /** Người đang điều hành — dùng cho kênh liên lạc B2B với chủ sân. */
 user?: any;
 /** Mở cuộc trò chuyện riêng với chủ sân. */
 onStartDm?: (partnerEmail: string, partnerName: string) => void;
  /** Mở phòng chat riêng của giải đấu (tab Cộng đồng > Chat Giải Đấu). */
  onOpenTournamentChat?: () => void;
}

export default function TournamentOrganizerPortal({
  onBackToHome,
  onNavigateTab,
  onOpenBracket,
  initialTournamentId,
  user,
  onStartDm,
  onOpenTournamentChat
}: TournamentOrganizerPortalProps) {
 const { config: siteConfig } = useSiteConfig();
 // Sport Filter State
 const [selectedSport, setSelectedSport] = useState<string>("all");
 const [showInlineChat, setShowInlineChat] = useState<boolean>(false);

 // Bộ lọc chi tiết giải đấu
  const [filterSearch, setFilterSearch] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [filterFormat, setFilterFormat] = useState<string>("ALL");
  const [filterSport, setFilterSport] = useState<string>("ALL");
  const [ownerScope, setOwnerScope] = useState<"mine" | "delegated" | "all">("mine");
  const [tournamentPage, setTournamentPage] = useState<number>(1);
  const TOURNAMENTS_PER_PAGE = 6;

  const isFilterActive =
    filterSearch.trim().length > 0 ||
    filterStatus !== "ALL" ||
    filterFormat !== "ALL" ||
    filterSport !== "ALL";

  const handleResetFilters = () => {
    setFilterSearch("");
    setFilterStatus("ALL");
    setFilterFormat("ALL");
    setFilterSport("ALL");
  };

  // Pitch selection by role (OWNER vs ORGANIZER/ADMIN)
 const [pitches, setPitches] = useState<PitchModel[]>([]);
 const [loadingPitches, setLoadingPitches] = useState(false);
 const isOwner = user?.role === "OWNER";

 useEffect(() => {
 let isMounted = true;
 setLoadingPitches(true);
 const fetcher = isOwner ? getMyPitchesApi() : getAllPitchesApi();
 fetcher
 .then((list) => {
 if (isMounted) setPitches(Array.isArray(list) ? list : []);
 })
 .catch((err) => console.error("Lỗi nạp danh sách sân cho portal:", err))
 .finally(() => {
 if (isMounted) setLoadingPitches(false);
 });
 return () => {
 isMounted = false;
 };
 }, [isOwner]);

 // Thông báo tương tác trong trang (không dùng alert để giữ đúng nghiệp vụ)
 const [varNotice, setVarNotice] = useState<string | null>(null);
 const [isDrawingBracket, setIsDrawingBracket] = useState(false);
 const [simulatingBusy, setSimulatingBusy] = useState(false);
 const [preferredGroupSize, setPreferredGroupSize] = useState<3 | 4 | null>(null);
 const [lotteryData, setLotteryData] = useState<{
   pairs: { matchId: string; teamA: string; teamB: string }[];
   byes: string[];
   groups?: any[];
 } | null>(null);

 // Giải BTC đang thao tác. Mặc định lấy giải đầu tiên đã bốc thăm (nếu chưa chọn
 // tay) để các bảng BXH / lịch / tài chính vẫn có dữ liệu ngay khi vào trang.
 const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);

 // Active Tab for Tables/Logs
 const [bottomTab, setBottomTab] = useState<"teams" | "bracket" | "schedule" | "var_logs" | "info" | "referees" | "invites" | "broadcast" | "finance" | "edit">("teams");
 const [showMoreTabs, setShowMoreTabs] = useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [inviteCustomNote, setInviteCustomNote] = useState("Ban Tổ Chức trân trọng kính mời bạn và đội bóng tham gia tranh tài tại giải đấu. Nhấp vào liên kết để nộp hồ sơ đăng ký");

 // Real Database Tournaments (danh sách thật từ backend)
 const [dbTournaments, setDbTournaments] = useState<any[]>([]);
 const [loadingDb, setLoadingDb] = useState(false);

 // Fetch real tournaments from backend
 // Dùng CHUNG cache của tournamentService (không tự gọi API riêng) để tránh tải
 // trùng toàn bộ danh sách giải mỗi lần mở tab / sau mỗi thao tác.
 const fetchDbTournaments = async () => {
 try {
 setLoadingDb(true);
 const data = await fetchTournaments();
 setDbTournaments(data);
 } catch (e) {
 console.error("Lỗi tải giải đấu:", e);
 } finally {
 setLoadingDb(false);
 }
 };

 React.useEffect(() => {
    fetchDbTournaments();
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const tid = p.get("tournamentId");
      if (tid && !isNaN(Number(tid))) {
        setSelectedTournamentId(Number(tid));
      }
    }
    const unsubscribe = subscribeTournaments((list) => setDbTournaments(list));
    return unsubscribe;
  }, []);

  React.useEffect(() => {
    if (initialTournamentId && !isNaN(Number(initialTournamentId))) {
      setSelectedTournamentId(Number(initialTournamentId));
    }
  }, [initialTournamentId]);

 // Danh sách giải hiển thị — ADMIN & ORGANIZER (BTC) quản lý toàn bộ giải;
 // OWNER có thể xem tất cả giải ở chế độ chỉ đọc (tab "Tất cả giải"), quyền sửa khóa chặt ở isMyTournament / Backend.
 const visibleDbTournaments = useMemo(() => {
   if (!user) return [];
   const role = String(user.role || "").toUpperCase();
   if (role === "ADMIN" || role === "ORGANIZER" || role === "OWNER") return dbTournaments;
   const myId = user.id != null ? Number(user.id) : null;
   const myEmail = (user.email || "").trim().toLowerCase();
   return dbTournaments.filter((t: any) => {
     const orgId = t?.organizerId != null ? Number(t.organizerId) : null;
     const orgEmail = (t?.organizerEmail || "").trim().toLowerCase();
     const delId = t?.delegatedOwnerId != null ? Number(t.delegatedOwnerId) : null;
     const delEmail = (t?.delegatedOwnerEmail || "").trim().toLowerCase();
     if (myId !== null && (orgId === myId || delId === myId)) return true;
     if (myEmail && (orgEmail === myEmail || delEmail === myEmail)) return true;
     return false;
   });
 }, [dbTournaments, user]);

 const tournaments = useMemo(
 () =>
 visibleDbTournaments.map((t: any) => {
 const teams = t.teams ?? [];
 const cap = t.totalTeams ?? 0;
 const confirmed = confirmedCount(t);
 const pending = Math.max(0, teams.length - confirmed);
 const progress = cap ? Math.min(100, Math.round((confirmed / cap) * 100)) : 0;
 const st = t.status ?? "OPEN";
 const orgId = t?.organizerId != null ? Number(t.organizerId) : null;
 const orgEmail = (t?.organizerEmail || "").trim().toLowerCase();
 const delId = t?.delegatedOwnerId != null ? Number(t.delegatedOwnerId) : null;
 const delEmail = (t?.delegatedOwnerEmail || "").trim().toLowerCase();
 const myId = user?.id != null ? Number(user.id) : null;
 const myEmail = (user?.email || "").trim().toLowerCase();
 const isHostedByMe =
   (myId !== null && orgId === myId) || (Boolean(myEmail) && orgEmail === myEmail);
 const isDelegatedToMe =
   !isHostedByMe &&
   ((myId !== null && delId === myId) || (Boolean(myEmail) && delEmail === myEmail));
 return {
 id: String(t.id),
 sport: t.sportType ?? "SAN_7",
 format: t.format,
 sportName: sportLabel(t.sportType),
 formatName: formatLabel(t.format),
 isHostedByMe,
 isDelegatedToMe,
 teamsCount: teams.length,
 pendingCount: pending,
 cap,
 confirmedCount: confirmed,
 prizeFormatted: formatMoney(t.prizePool ?? 0),
 rawStatus: st,
 sportBadge: `${sportLabel(t.sportType)} • ${
 st === "ONGOING" ? "Đang diễn ra" : st === "COMPLETED" ? "Đã kết thúc" : "Đang mở"
 }`,
 title: t.title,
 subtitle: `${confirmed}${cap ? `/${cap}` : ""} đội • ${formatLabel(t.format)} • Thưởng ${formatMoney(
 t.prizePool ?? 0
 )}`,
 progress,
 status: st === "ONGOING" ? "live" : st === "COMPLETED" ? "done" : "active",
 courts: t.pitchName || t.location || "Chưa chọn sân",
 hasBracket: !!t.bracketJson,
 };
 }),
 [visibleDbTournaments, user]
 );

 const myHostedCount = useMemo(
   () => tournaments.filter((t: any) => t.isHostedByMe).length,
   [tournaments]
 );
 const delegatedCount = useMemo(
   () => tournaments.filter((t: any) => t.isDelegatedToMe).length,
   [tournaments]
 );

 const SPORT_FILTERS = [
 { id: "all", label: "Tất Cả Thể Thức" },
 { id: "SAN_7", label: "Bóng Đá Sân 7" },
 { id: "SAN_5", label: "Bóng Đá Sân 5" },
 { id: "SAN_11", label: "Bóng Đá Sân 11" },
 { id: "FUTSAL", label: "Futsal Trong Nhà" },
 ];

 const countBySportFilter = (id: string) =>
 id === "all" ? tournaments.length : tournaments.filter((t: any) => t.sport === id).length;

 // Giải dùng làm nguồn cho BXH / kết quả / lịch: giải đầu tiên đã bốc thăm .
  const activeTournamentId = useMemo(() => {
   return selectedTournamentId ? Number(selectedTournamentId) : null;
 }, [selectedTournamentId]);

 const activeTournament = useMemo(() => {
   const found = dbTournaments.find((t: any) => t.id === activeTournamentId) ?? null;
   if (!found) return null;
   return {
     ...found,
     hasBracket: Boolean(found.bracketJson),
   };
 }, [dbTournaments, activeTournamentId]);

  const bracketCopy =
    activeTournament?.format === "GROUP_STAGE"
      ? {
          tabLabel: "Bảng Đấu & Nhánh Đấu",
          heading: "Bảng Đấu & Nhánh Đấu Hiện Tại",
          emptyTitle: "Giải đấu này chưa tiến hành bốc thăm chia bảng",
          emptyDesc:
            "Vui lòng duyệt tối thiểu 2 đội bóng tham gia tại mục “Duyệt Đội & Đăng Ký” để tiến hành bốc thăm chia bảng đấu tự động.",
          drawBtn: "Bốc Thăm Chia Bảng Ngay",
        }
      : activeTournament?.format === "ROUND_ROBIN"
      ? {
          tabLabel: "Bảng Xếp Hạng & Lượt Đấu",
          heading: "Lượt Đấu Vòng Tròn Hiện Tại",
          emptyTitle: "Giải đấu này chưa tiến hành bốc thăm xếp lịch",
          emptyDesc:
            "Vui lòng duyệt tối thiểu 2 đội bóng tham gia tại mục “Duyệt Đội & Đăng Ký” để tiến hành bốc thăm xếp lịch vòng tròn tự động.",
          drawBtn: "Bốc Thăm Xếp Lịch Ngay",
        }
      : {
          tabLabel: "Cặp Đấu Loại Trực Tiếp",
          heading: "Sơ Đồ Cặp Đấu Hiện Tại",
          emptyTitle: "Giải đấu này chưa tiến hành bốc thăm cặp đấu",
          emptyDesc:
            "Vui lòng duyệt tối thiểu 2 đội bóng tham gia tại mục “Duyệt Đội & Đăng Ký” để tiến hành bốc thăm xếp cặp loại trực tiếp tự động.",
          drawBtn: "Bốc Thăm Cặp Đấu Ngay",
        };

  /** Kiểm tra quyền sở hữu / ủy quyền giải đấu */
  const isMyTournament = useMemo(() => {
    if (!activeTournament) return true;
    const role = String(user?.role || "").toUpperCase();
    if (role === "ADMIN" || role === "ORGANIZER") return true;
    const myId = user?.id != null ? Number(user.id) : null;
    const myEmail = (user?.email || "").trim().toLowerCase();
    const isCreator =
      (myId !== null && activeTournament.organizerId != null && Number(activeTournament.organizerId) === myId) ||
      (Boolean(myEmail) && String(activeTournament.organizerEmail || "").trim().toLowerCase() === myEmail);
    const isDelegated =
      (myId !== null && activeTournament.delegatedOwnerId != null && Number(activeTournament.delegatedOwnerId) === myId) ||
      (Boolean(myEmail) && String(activeTournament.delegatedOwnerEmail || "").trim().toLowerCase() === myEmail);
    return isCreator || isDelegated;
  }, [activeTournament, user]);

  const kpiStats = useMemo(() => {
    const totalTournaments = dbTournaments.length;
    const ongoing = dbTournaments.filter((t: any) => t.status === "ONGOING").length;
    const open = dbTournaments.filter((t: any) => (t.status ?? "OPEN") === "OPEN").length;
    const totalTeams = dbTournaments.reduce((acc, t: any) => acc + (t.teams?.length || 0), 0);
    const totalPrize = dbTournaments.reduce((acc, t: any) => acc + Number(t.prizePool || 0), 0);
    const pendingTeamsCount = dbTournaments.reduce((acc, t: any) => {
      const p = (t.teams ?? []).filter((tm: any) => tm.registrationStatus === "PENDING_PAYMENT").length;
      return acc + p;
    }, 0);
    return { totalTournaments, ongoing, open, totalTeams, totalPrize, pendingTeamsCount };
  }, [dbTournaments]);

  // --- Duyệt đội đăng ký ---
  const [pendingTeams, setPendingTeams] = useState<PendingTeam[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingBusy, setPendingBusy] = useState(false);

  const loadPendingTeams = async (tid: number) => {
    setPendingLoading(true);
    setPendingFor(tid);
    try { setPendingTeams(await getPendingTeams(tid)); }
    catch { setPendingTeams([]); }
    finally { setPendingLoading(false); }
  };

  // Lưu ID giải đang mở panel thay vì boolean, vì panel nằm TRONG TỪNG card:
  // nếu dùng boolean chung thì bấm "Duyệt đội" ở giải B sẽ mở panel của cả giải A
  // (và hiển thị nhầm dữ liệu của B).
  const [pendingOpenFor, setPendingOpenFor] = useState<number | null>(null);
  // Giải mà pendingTeams/referees đang nạp — dùng để chỉ hiện badge cho đúng card.
  const [pendingFor, setPendingFor] = useState<number | null>(null);
  const [refFor, setRefFor] = useState<number | null>(null);

  const togglePending = (tid: number) => {
    setPendingOpenFor((cur) => {
      if (cur === tid) return null; // đang mở đúng giải này -> đóng lại
      loadPendingTeams(tid);
      return tid;
    });
  };

  const handleApprove = async (tid: number, name: string) => {
    setPendingBusy(true);
    try {
      await approveTeam(tid, name);
      await loadPendingTeams(tid);
      fetchDbTournaments();
    } catch { /* toast đã hiện */ }
    finally { setPendingBusy(false); }
  };

  const handleReject = async (tid: number, name: string) => {
    setPendingBusy(true);
    try {
      await rejectTeam(tid, name);
      await loadPendingTeams(tid);
      fetchDbTournaments();
    } catch { /* toast đã hiện */ }
    finally { setPendingBusy(false); }
  };

  const [confirmingTeamFee, setConfirmingTeamFee] = useState<string | null>(null);

  const handleConfirmTeamFee = async (tid: number, teamName: string) => {
    setConfirmingTeamFee(teamName);
    try {
      const res = await confirmTeamPayment(tid, teamName);
      await refreshTournamentInCache(tid);
      await fetchDbTournaments();
      setVarNotice(`${res.message || `Đã xác nhận thu lệ phí cho đội ${teamName}.`}`);
    } catch (err: any) {
      setVarNotice(`${err?.message || "Xác nhận lệ phí thất bại."}`);
    } finally {
      setConfirmingTeamFee(null);
    }
  };

  const [bracketStage, setBracketStage] = useState<"GROUPS" | "KNOCKOUT">("GROUPS");
  const [selectedBracketGroup, setSelectedBracketGroup] = useState<string>("ALL");
  const [knockoutViewMode, setKnockoutViewMode] = useState<"TREE" | "RESULTS">("TREE");
  const [selectedBracketMatchId, setSelectedBracketMatchId] = useState<string | null>(null);
  const [aiSeedingEnabled, setAiSeedingEnabled] = useState<boolean>(true);
  const [seedingCriteria, setSeedingCriteria] = useState<"AI_COMBINED" | "ELO" | "FORM" | "ACHIEVEMENT">("AI_COMBINED");

  useEffect(() => {
    setSelectedBracketGroup("ALL");
    setSelectedBracketMatchId(null);
  }, [activeTournamentId]);

  // Tự động phân bổ các bảng đấu theo quy mô giải (chỉ áp dụng cho thể thức Chia Bảng GROUP_STAGE)
  const tournamentGroups = useMemo(() => {
    if (!activeTournament || activeTournament.format !== "GROUP_STAGE") return [];

    // Ưu tiên dữ liệu bảng thật từ bracketJson nếu đã bốc thăm
    let parsedBracket: any = null;
    if (activeTournament.bracketJson) {
      try {
        parsedBracket = typeof activeTournament.bracketJson === "string"
          ? JSON.parse(activeTournament.bracketJson)
          : activeTournament.bracketJson;
      } catch {
        parsedBracket = null;
      }
    }

    if (Array.isArray(parsedBracket?.groups) && parsedBracket.groups.length > 0) {
      const groupRounds = (parsedBracket.rounds || []).filter(
        (r: any) => r?.groupStage || String(r?.name || "").startsWith("Vòng Bảng")
      );
      const groupMatches = groupRounds.flatMap((r: any) => r?.matches || []);

      return parsedBracket.groups.map((g: any) => {
        const gName = g.name || "Bảng A";
        const gTeamNames: string[] = Array.isArray(g.teams)
          ? g.teams
              .map((x: any) => (typeof x === "string" ? x : String(x?.name || x?.teamName || "")))
              .filter(Boolean)
          : [];
        const statsMap: Record<string, { played: number; won: number; drawn: number; lost: number; gf: number; ga: number }> = {};
        gTeamNames.forEach((tn) => {
          statsMap[tn] = { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 };
        });

        groupMatches.forEach((m: any) => {
          if (m?.groupName !== gName || m?.status !== "DONE") return;
          const nA = m?.teamA?.name;
          const nB = m?.teamB?.name;
          if (!nA || !nB) return;
          const sA = Number(m.scoreA ?? 0);
          const sB = Number(m.scoreB ?? 0);
          if (!statsMap[nA]) statsMap[nA] = { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 };
          if (!statsMap[nB]) statsMap[nB] = { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 };
          statsMap[nA].played += 1;
          statsMap[nB].played += 1;
          statsMap[nA].gf += sA;
          statsMap[nA].ga += sB;
          statsMap[nB].gf += sB;
          statsMap[nB].ga += sA;
          if (sA > sB) {
            statsMap[nA].won += 1;
            statsMap[nB].lost += 1;
          } else if (sB > sA) {
            statsMap[nB].won += 1;
            statsMap[nA].lost += 1;
          } else {
            statsMap[nA].drawn += 1;
            statsMap[nB].drawn += 1;
          }
        });

        const rankedTeams = gTeamNames
          .map((teamName, rankIdx) => {
            const st = statsMap[teamName] || { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 };
            const gd = st.gf - st.ga;
            const points = st.won * 3 + st.drawn;
            return {
              teamName,
              played: st.played,
              won: st.won,
              drawn: st.drawn,
              lost: st.lost,
              gf: st.gf,
              ga: st.ga,
              gd,
              points,
              seed: rankIdx + 1,
              isAdvanced: false,
            };
          })
          .sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf);

        const hasAnyDone = rankedTeams.some((tm) => tm.played > 0);
        if (hasAnyDone) {
          rankedTeams.forEach((tm, idx) => {
            tm.isAdvanced = idx < 2;
          });
        }

        return {
          name: gName,
          teams: rankedTeams,
        };
      });
    }

    const allTeams = (activeTournament.teams || []).filter(
      (t: any) => t.registrationStatus === "CONFIRMED" || t.registrationStatus === "SIMULATED" || Boolean(t.simulated)
    );
    const count = allTeams.length;
    if (count < 2) return [];

    const numGroups = count >= 32 ? 8 : count >= 12 ? 4 : 2;
    const groupNames = ["A", "B", "C", "D", "E", "F", "G", "H"].slice(0, numGroups);

    return groupNames.map((letter, gIdx) => {
      const gTeams = allTeams.filter((_: any, idx: number) => idx % numGroups === gIdx);
      const rankedTeams = gTeams.map((t: any, rankIdx: number) => ({
        teamName: t.teamName || t.name || `Đội ${rankIdx + 1}`,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        points: 0,
        seed: rankIdx + 1,
        isAdvanced: false,
      }));

      return {
        name: `Bảng ${letter}`,
        teams: rankedTeams,
      };
    });
  }, [activeTournament]);

  // Điều chỉnh stage tự động khi đổi giải
  useEffect(() => {
    if (tournamentGroups.length === 0) {
      setBracketStage("KNOCKOUT");
    } else {
      setBracketStage("GROUPS");
    }
  }, [activeTournamentId, tournamentGroups.length]);

  const previewSeededTeams = useMemo(() => {
    if (!activeTournament) return [];
    const eligible = (activeTournament.teams || []).filter(
      (t: any) => t.registrationStatus !== "PENDING_PAYMENT"
    );
    if (eligible.length === 0) return [];

    const parseRec = (rec?: string | null) => {
      const parts = String(rec || "0-0-0").split("-").map((x) => Number(x.replace(/\D/g, "")) || 0);
      return { w: parts[0] || 0, d: parts[1] || 0, l: parts[2] || 0 };
    };
    const formPts = (form?: string | null) =>
      String(form || "")
        .toUpperCase()
        .slice(0, 5)
        .split("")
        .reduce((acc, ch) => acc + (ch === "W" ? 3 : ch === "D" ? 1 : 0), 0);

    const mapped = eligible.map((t: any, idx: number) => {
      const name = t.teamName || t.name || `Đội ${idx + 1}`;
      const rec = parseRec(t.record);
      const played = Number(t.played ?? rec.w + rec.d + rec.l);
      const winRate = Number(t.winRate ?? (played > 0 ? Math.round((rec.w * 100) / played) : 50));
      const elo = Number(t.eloRating ?? 1200 + (rec.w - rec.l) * 25 + (t.simulated ? 0 : 15));
      const fPts = formPts(t.form);
      const combined = elo + (played > 0 ? (winRate - 50) * 1.5 : 0) + fPts * 4 + rec.w * 5;

      let sortScore = combined;
      if (seedingCriteria === "ELO") sortScore = elo;
      else if (seedingCriteria === "FORM") sortScore = fPts * 100 + (played > 0 ? winRate : 0);
      else if (seedingCriteria === "ACHIEVEMENT") sortScore = rec.w * 100 + (played > 0 ? winRate : 0) + played * 2;

      return {
        name,
        elo,
        winRate,
        played,
        wins: rec.w,
        record: t.record || `${rec.w}-${rec.d}-${rec.l}`,
        form: t.form || "",
        formPoints: fPts,
        combinedScore: Math.round(combined),
        sortScore,
      };
    });

    if (aiSeedingEnabled) {
      mapped.sort((a: any, b: any) => b.sortScore - a.sortScore || b.elo - a.elo || a.name.localeCompare(b.name));
    }

    const n = mapped.length;
    const potCount = n >= 8 ? 4 : n >= 4 ? 2 : 1;
    const potSize = Math.max(1, Math.ceil(n / potCount));

    return mapped.map((item: any, idx: number) => ({
      ...item,
      seed: idx + 1,
      pot: Math.min(potCount, Math.floor(idx / potSize) + 1),
    }));
  }, [activeTournament, aiSeedingEnabled, seedingCriteria]);

  // --- Trọng tài ---
  const [referees, setReferees] = useState<RefereeInfo[]>([]);
  const [refOpen, setRefOpen] = useState<number | null>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [refBusy, setRefBusy] = useState(false);
  const [refName, setRefName] = useState("");
  const [refPhone, setRefPhone] = useState("");
  const [refEmail, setRefEmail] = useState("");
  const [refNotes, setRefNotes] = useState("Trọng tài chính");

  const loadReferees = async (tid: number) => {
    setRefLoading(true);
    setRefFor(tid);
    try { setReferees(await getReferees(tid)); }
    catch { setReferees([]); }
    finally { setRefLoading(false); }
  };

  useEffect(() => {
    if (activeTournamentId) {
      if (isMyTournament) {
        loadPendingTeams(Number(activeTournamentId));
      } else {
        setPendingTeams([]);
      }
      loadReferees(Number(activeTournamentId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTournamentId, isMyTournament]);

  const toggleReferees = (tid: number) => {
    setRefOpen((cur) => {
      if (cur === tid) return null; // đang mở đúng giải này -> đóng lại
      loadReferees(tid);
      return tid;
    });
  };

  const handleAddReferee = async (tid: number) => {
    if (refName.trim().length < 2) {
      setVarNotice("Tên trọng tài cần tối thiểu 2 ký tự.");
      return;
    }
    setRefBusy(true);
    try {
      await addReferee(tid, {
        name: refName.trim(),
        phone: refPhone.trim() || undefined,
        email: refEmail.trim() || undefined,
        notes: refNotes.trim() || undefined,
      });
      setRefName(""); setRefPhone(""); setRefEmail(""); setRefNotes("Trọng tài chính");
      await loadReferees(tid);
      setVarNotice("Đã thêm trọng tài vào tổ điều hành giải.");
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không thêm được trọng tài."));
    }
    finally { setRefBusy(false); }
  };

  const handleRemoveReferee = async (tid: number, id: number) => {
    setRefBusy(true);
    try {
      await removeReferee(tid, id);
      await loadReferees(tid);
      setVarNotice("Đã gỡ trọng tài khỏi giải.");
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không xóa được trọng tài."));
    }
    finally { setRefBusy(false); }
  };

  // --- Quản lý Danh sách Cầu thủ (Roster) của từng đội ---
  const [editingRosterTeam, setEditingRosterTeam] = useState<string | null>(null);
  const [rosterCaptainName, setRosterCaptainName] = useState("");
  const [rosterCaptainPhone, setRosterCaptainPhone] = useState("");
  const [rosterMemberNames, setRosterMemberNames] = useState("");
  const [savingRoster, setSavingRoster] = useState(false);

  const handleOpenRosterEdit = (tm: any) => {
    if (editingRosterTeam === tm.teamName) {
      setEditingRosterTeam(null);
      return;
    }
    setEditingRosterTeam(tm.teamName);
    setRosterCaptainName(tm.captainName || "");
    setRosterCaptainPhone(tm.captainPhone || "");
    setRosterMemberNames(tm.memberNames || "");
  };

  const handleSaveRoster = async (teamName: string) => {
    if (!activeTournamentId) return;
    setSavingRoster(true);
    try {
      const res = await updateTeamRoster(Number(activeTournamentId), teamName, {
        captainName: rosterCaptainName,
        captainPhone: rosterCaptainPhone,
        memberNames: rosterMemberNames,
      });
      await refreshTournamentInCache(Number(activeTournamentId));
      await fetchDbTournaments();
      setEditingRosterTeam(null);
      setVarNotice("" + (res.message || `Đã cập nhật danh sách cầu thủ đội ${teamName}.`));
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không cập nhật được danh sách cầu thủ."));
    } finally {
      setSavingRoster(false);
    }
  };

  // --- Rút đội trước bốc thăm / Thế chỗ / Xử thua 0-3 sau bốc thăm (Inline) ---
  const [replacingTeamName, setReplacingTeamName] = useState<string | null>(null);
  const [replaceNewName, setReplaceNewName] = useState("");
  const [replaceCaptainName, setReplaceCaptainName] = useState("");
  const [replaceCaptainPhone, setReplaceCaptainPhone] = useState("");
  const [confirmingTeamAction, setConfirmingTeamAction] = useState<{ teamName: string; type: "withdraw" | "forfeit" } | null>(null);
  const [teamActionBusy, setTeamActionBusy] = useState(false);

  const handleOpenReplaceTeam = (tm: any) => {
    if (replacingTeamName === tm.teamName) {
      setReplacingTeamName(null);
      return;
    }
    setConfirmingTeamAction(null);
    setEditingRosterTeam(null);
    setReplacingTeamName(tm.teamName);
    setReplaceNewName("");
    setReplaceCaptainName("");
    setReplaceCaptainPhone("");
  };

  const handleSubmitReplaceTeam = async (oldTeamName: string) => {
    if (!activeTournamentId || !replaceNewName.trim()) {
      setVarNotice("Vui lòng nhập tên đội thế chỗ mới.");
      return;
    }
    setTeamActionBusy(true);
    try {
      const res = await replaceTournamentTeam(Number(activeTournamentId), {
        oldTeamName,
        newTeamName: replaceNewName.trim(),
        captainName: replaceCaptainName.trim() || undefined,
        captainPhone: replaceCaptainPhone.trim() || undefined,
      });
      await refreshTournamentInCache(Number(activeTournamentId));
      await fetchDbTournaments();
      setReplacingTeamName(null);
      setVarNotice("" + res.message);
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không thể thế chỗ đội."));
    } finally {
      setTeamActionBusy(false);
    }
  };

  const handleConfirmTeamAction = async () => {
    if (!activeTournamentId || !confirmingTeamAction) return;
    setTeamActionBusy(true);
    try {
      const res = confirmingTeamAction.type === "withdraw"
        ? await withdrawTournamentTeam(Number(activeTournamentId), confirmingTeamAction.teamName)
        : await forfeitTournamentTeam(Number(activeTournamentId), confirmingTeamAction.teamName);
      await refreshTournamentInCache(Number(activeTournamentId));
      await fetchDbTournaments();
      setConfirmingTeamAction(null);
      setVarNotice("" + res.message);
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Thao tác thất bại."));
    } finally {
      setTeamActionBusy(false);
    }
  };

  // --- Bộ Xếp Lịch Tự Động & Sửa Lịch Từng Trận ---
  const [scheduleConfig, setScheduleConfig] = useState({
    startDate: todayLocalPlus(1),
    matchesPerDay: 2,
    startHour: 17,
    matchMinutes: 90,
    daysBetweenRounds: 2,
  });
  const [schedulingBusy, setSchedulingBusy] = useState(false);
  const [scheduleGroupFilter, setScheduleGroupFilter] = useState<string>("ALL");
  const [selectedSubPitches, setSelectedSubPitches] = useState<string[]>([]);
  const [editingMatchScheduleId, setEditingMatchScheduleId] = useState<string | null>(null);
  const [matchEditForm, setMatchEditForm] = useState({
    matchDate: "",
    timeSlot: "",
    pitchName: "",
    refereeName: "",
  });

  const handleAutoGenerateSchedule = async () => {
    if (!activeTournamentId) return;
    setSchedulingBusy(true);
    try {
      const res = await generateTournamentSchedule(Number(activeTournamentId), {
        startDate: scheduleConfig.startDate || activeTournament?.startDate || todayLocalPlus(1),
        matchesPerDay: Number(scheduleConfig.matchesPerDay) || 2,
        startHour: Number(scheduleConfig.startHour) || 17,
        matchMinutes: Number(scheduleConfig.matchMinutes) || 90,
        daysBetweenRounds: Number(scheduleConfig.daysBetweenRounds) ?? 2,
        subPitches: selectedSubPitches.length > 0 ? selectedSubPitches : undefined,
      });
      await fetchDbTournaments();
      setVarNotice("" + (res.message || "Đã xếp lịch thi đấu tự động thành công"));
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Xếp lịch tự động thất bại."));
    } finally {
      setSchedulingBusy(false);
    }
  };

  const handleOpenMatchScheduleEdit = (m: any) => {
    if (editingMatchScheduleId === m.matchId) {
      setEditingMatchScheduleId(null);
      return;
    }
    setEditingMatchScheduleId(m.matchId);
    setMatchEditForm({
      matchDate: m.matchDate || activeTournament?.startDate || todayLocalPlus(1),
      timeSlot: m.timeSlot || "17:30 - 19:00",
      pitchName: m.pitchName || activeTournament?.pitchName || "Sân 1",
      refereeName: m.refereeName || (referees[0]?.name ?? ""),
    });
  };

  const [postponeReasonInput, setPostponeReasonInput] = useState("");

const handlePostponeMatch = async (matchId: string) => {
  if (!activeTournamentId) return;
  setSchedulingBusy(true);
  try {
    const res = await postponeOrRescheduleMatch(Number(activeTournamentId), matchId, {
      action: "POSTPONE",
      reason: postponeReasonInput.trim() || "Tạm hoãn theo quyết định Ban Tổ Chức",
    });
    await refreshTournamentInCache(Number(activeTournamentId));
    await fetchDbTournaments();
    setEditingMatchScheduleId(null);
    setPostponeReasonInput("");
    setVarNotice("" + (res.message || `Đã tạm hoãn trận ${matchId}.`));
  } catch (err: any) {
    setVarNotice("" + (err?.message || "Không tạm hoãn được trận đấu."));
  } finally {
    setSchedulingBusy(false);
  }
};

const handleSaveSingleMatchSchedule = async (matchId: string) => {
    if (!activeTournamentId) return;
    setSchedulingBusy(true);
    try {
      const res = await updateSingleMatchSchedule(Number(activeTournamentId), matchId, matchEditForm);
const subParts = matchEditForm.pitchName ? matchEditForm.pitchName.split(" - ") : [];
const subPitch = subParts.length > 1 ? subParts[subParts.length - 1].trim() : matchEditForm.pitchName;
await postponeOrRescheduleMatch(Number(activeTournamentId), matchId, {
  action: "RESCHEDULE",
  matchDate: matchEditForm.matchDate,
  timeSlot: matchEditForm.timeSlot,
  subPitch,
  reason: postponeReasonInput.trim() || undefined,
}).catch(() => null);
setPostponeReasonInput("");
      await refreshTournamentInCache(Number(activeTournamentId));
      await fetchDbTournaments();
      setEditingMatchScheduleId(null);
      setVarNotice("" + (res.message || `Đã cập nhật lịch trận ${matchId}.`));
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không lưu được lịch trận đấu."));
    } finally {
      setSchedulingBusy(false);
    }
  };

  // --- Phát Thông Báo Điều Hành Giải (Broadcast) ---
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastContent, setBroadcastContent] = useState("");
  const [broadcastSendEmail, setBroadcastSendEmail] = useState(true);
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  const handleSendBroadcast = async () => {
    if (!activeTournamentId) return;
    if (!broadcastTitle.trim() || !broadcastContent.trim()) {
      setVarNotice("Vui lòng nhập tiêu đề và nội dung thông báo.");
      return;
    }
    setBroadcastBusy(true);
    try {
      const res = await broadcastTournamentAnnouncement(Number(activeTournamentId), {
        title: broadcastTitle.trim(),
        content: broadcastContent.trim(),
        sendEmail: broadcastSendEmail,
      });
      setBroadcastTitle("");
      setBroadcastContent("");
      setVarNotice("" + (res.message || "Đã phát thông báo tới toàn bộ đội bóng"));
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không gửi được thông báo."));
    } finally {
      setBroadcastBusy(false);
    }
  };

  // --- Đổi Trạng Thái Giải Đấu & Xuất CSV Báo Cáo ---
  const [statusBusy, setStatusBusy] = useState(false);
  const handleSwitchTournamentStatus = async (newStatus: "OPEN" | "ONGOING" | "COMPLETED") => {
    if (!activeTournamentId) return;
    setStatusBusy(true);
    try {
      const res = await updateTournamentStatus(Number(activeTournamentId), newStatus);
      await refreshTournamentInCache(Number(activeTournamentId));
      await fetchDbTournaments();
      setVarNotice("" + (res.message || "Đã cập nhật trạng thái giải đấu."));
    } catch (err: any) {
      setVarNotice("" + (err?.message || "Không đổi được trạng thái giải."));
    } finally {
      setStatusBusy(false);
    }
  };

  const handleExportTournamentCsv = () => {
    if (!activeTournament) return;
    const lines: string[] = [];
    lines.push(`"BÁO CÁO ĐIỀU HÀNH GIẢI ĐẤU - ${activeTournament.title}"`);
    lines.push(`"Môn thi đấu","${sportLabel(activeTournament.sportType)}","Thể thức","${formatLabel(activeTournament.format)}"`);
    lines.push(`"Cụm sân","${activeTournament.pitchName || activeTournament.location || "Đà Nẵng"}","Trạng thái","${activeTournament.status || "OPEN"}"`);
    lines.push(`"Lệ phí/đội","${activeTournament.entryFee || 0}","Quỹ thưởng","${activeTournament.prizePool || 0}"`);
    lines.push("");
    lines.push(`"1. DANH SÁCH ĐỘI BÓNG THAM GIA (${(activeTournament.teams || []).length} đội)"`);
    lines.push(`"STT","Tên Đội","Đội Trưởng","Số Điện Thoại","Quân Số","Trạng Thái Lệ Phí","Danh Sách Cầu Thủ"`);
    (activeTournament.teams || []).forEach((tm: any, idx: number) => {
      lines.push(
        `"${idx + 1}","${tm.teamName || ""}","${tm.captainName || ""}","${tm.captainPhone || ""}","${tm.memberCount || 12}","${tm.registrationStatus || "CONFIRMED"}","${(tm.memberNames || "").replace(/"/g, '""')}"`
      );
    });
    lines.push("");
    lines.push(`"2. LỊCH THI ĐẤU & KẾT QUẢ (${scheduledMatches.length} trận)"`);
    lines.push(`"Mã Trận","Đội A","Tỷ Số","Đội B","Ngày Thi Đấu","Khung Giờ","Sân","Trọng Tài"`);
    scheduledMatches.forEach((m: any) => {
      const done = doneMatches.find((d: any) => d.matchId === m.matchId);
      const scoreStr = done ? `${done.scoreA} - ${done.scoreB}` : "Chưa đá";
      lines.push(
        `"${m.matchId}","${m.teamA}","${scoreStr}","${m.teamB}","${m.matchDate || "Chưa xếp"}","${m.timeSlot || ""}","${m.pitchName || ""}","${m.refereeName || ""}"`
      );
    });

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-giai-${activeTournament.id}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setVarNotice("Đã xuất file báo cáo giải đấu (.CSV) thành công");
  };

  const handleExportTournamentPdf = async () => {
    if (!activeTournament) return;
    try {
      const { jsPDF } = await import("jspdf");
      const toAscii = (s: string) =>
        (s || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/Đ/g, "D");

      const doc = new jsPDF({ unit: "mm", format: "a4" });
      let y = 18;
      const addLine = (text: string, size = 11, bold = false) => {
        if (y > 275) {
          doc.addPage();
          y = 18;
        }
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(size);
        const lines = doc.splitTextToSize(toAscii(text), 175);
        doc.text(lines, 16, y);
        y += lines.length * (size * 0.45) + 2;
      };

      addLine("TURFZONE - DIEU LE & LICH THI DAU CHINH THUC", 15, true);
      addLine(`Giai dau: ${activeTournament.title}`, 12, true);
      addLine(
        `Bo mon: ${sportLabel(activeTournament.sportType)} | The thuc: ${formatLabel(activeTournament.format)} | Quy mo: ${activeTournament.totalTeams || 8} doi`,
        10.5
      );
      addLine(
        `Cum san: ${activeTournament.pitchName || activeTournament.location || "Da Nang"} | Le phi: ${formatMoney(activeTournament.entryFee ?? 0)} | Quy thuong: ${formatMoney(activeTournament.prizePool ?? 0)}`,
        10.5
      );
      y += 3;
      addLine(`1. DANH SACH DOI BONG THAM GIA (${(activeTournament.teams || []).length} doi)`, 12, true);
      (activeTournament.teams || []).forEach((tm: any, idx: number) => {
        addLine(
          `${idx + 1}. ${tm.teamName || "Doi"} - Doi truong: ${tm.captainName || "-"} (${tm.captainPhone || "-"}) - ${tm.memberCount || 12} cau thu`,
          10
        );
      });

      y += 3;
      addLine(`2. LICH THI DAU & KET QUA (${scheduledMatches.length} tran)`, 12, true);
      if (scheduledMatches.length === 0) {
        addLine("Chua xep lich thi dau chinh thuc.", 10);
      } else {
        scheduledMatches.forEach((m: any) => {
          const done = doneMatches.find((d: any) => d.matchId === m.matchId);
          const scoreStr = done ? `${done.scoreA} - ${done.scoreB}` : "vs";
          addLine(
            `[${m.matchId}] ${m.teamA} ${scoreStr} ${m.teamB} | ${m.matchDate || "TBD"} ${m.timeSlot || ""} | ${m.pitchName || ""}`,
            10
          );
        });
      }

      doc.save(`dieu-le-giai-${activeTournament.id}.pdf`);
      setVarNotice("Đã xuất tệp Điều lệ & Lịch thi đấu chính thức (.PDF) thành công");
    } catch (err) {
      console.error("PDF export error:", err);
      setVarNotice("Không thể xuất tệp PDF lúc này.");
    }
  };

 // 
  const handleCreateRandomTournament = async () => {
    try {
      const now = new Date();
  // Dung helper local (VN UTC+7). toISOString() tra ve ngay hom truoc neu sau 17:00.
  const startDate = todayLocalPlus(7);
  const endDate = todayLocalPlus(30);

      const res = await createTournament({
        title: 'Giải Test ' + new Date().toLocaleDateString('vi-VN') + ' ' + now.toLocaleTimeString('vi-VN', {hour: '2-digit', minute:'2-digit'}),
        description: 'Giải đấu tự động tạo để test bốc thăm và giả lập kết quả',
        sportType: 'SAN_7',
        format: 'KNOCKOUT',
        pitchName: 'Cụm Sân Test Turfzone',
        location: 'Đà Nẵng',
        totalTeams: 16,
        prizePool: 50000000,
        entryFee: 2000000,
        startDate,
        endDate,
        registrationDeadline: startDate,
        status: 'OPEN',
      });

      const newTournamentId = res?.id;
      if (!newTournamentId) throw new Error('Không lấy được ID giải mới');

      await fillSimulatedTeams(newTournamentId);
      // fill-teams reset bracketJson -> phai boc tham that moi co nhanh dau
      await drawTournamentBracket(newTournamentId);

// Chọn luôn giải vừa tạo để BTC thấy ngay nhánh đấu vừa bốc.
setSelectedTournamentId(Number(newTournamentId));
await fetchDbTournaments();
setVarNotice('Đã tạo giải test và bốc thăm thành công.');

      onOpenBracket?.(String(newTournamentId));

    } catch (err: any) {
      console.error('Tạo giải test thất bại:', err);
      setVarNotice('Tạo giải test thất bại: ' + (err?.message || 'Lỗi không xác định'));
    }
  };

  // ---- QUẢN LÝ MỜI EMAIL & TRẠNG THÁI ----
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteModalTourney, setInviteModalTourney] = useState<any | null>(null);

  // Thêm đội thủ công (BTC nhập tay, không qua form đăng ký của cầu thủ)
  // Quyền tham gia giải: ai cũng tham gia / chỉ mời qua email
 const [joinMode, setJoinMode] = useState<"PUBLIC" | "INVITE_ONLY">("PUBLIC");
 const [inviteEmails, setInviteEmails] = useState<string[]>([]);
 const [inviteInput, setInviteInput] = useState("");
 const [accessBusy, setAccessBusy] = useState(false);

 /**
  * Nạp cấu hình quyền tham gia khi đổi giải.
  *
  * <p>accessSeq chống race: nếu người dùng bấm nút đổi quyền TRONG LÚC request GET
  * đang bay, response cũ (PUBLIC) sẽ ghi đè lựa chọn mới. Mỗi thao tác tăng seq,
  * response nào có seq cũ hơn sẽ bị bỏ qua.</p>
  */
 const accessSeq = React.useRef(0);
 const loadJoinAccess = useCallback(async (tid: number) => {
  const seq = ++accessSeq.current;
  try {
   const acc = await fetchJoinAccess(tid);
   if (seq !== accessSeq.current) return;
   setJoinMode(acc.joinMode);
   setInviteEmails(acc.invitedEmails);
  } catch {
   if (seq !== accessSeq.current) return;
   setJoinMode("PUBLIC");
   setInviteEmails([]);
  }
 }, []);

 useEffect(() => {
  const tid = Number(activeTournament?.id);
  if (tid) loadJoinAccess(tid);
 }, [activeTournament?.id, loadJoinAccess]);

 /** Lưu quyền tham gia (kèm danh sách email mời hiện tại). */
 const handleSaveAccess = async (mode: "PUBLIC" | "INVITE_ONLY") => {
  const tid = Number(activeTournament?.id);
  if (!tid) return;
  setAccessBusy(true);
  try {
   accessSeq.current++; // vô hiệu hoá response GET đang bay
   const res = await setJoinAccess(tid, mode, mode === "INVITE_ONLY" ? inviteEmails : []);
   setJoinMode(res.joinMode);
   setInviteEmails(res.invitedEmails);
   setVarNotice("" + (res.message || "Đã lưu quyền tham gia."));
   await fetchDbTournaments();
  } catch (err: any) {
   setVarNotice("" + (err?.message || "Không lưu được quyền tham gia."));
  } finally {
   setAccessBusy(false);
  }
 };

 /** Thêm 1 email vào danh sách mời. */
 const handleAddInvite = async () => {
  const tid = Number(activeTournament?.id);
  const email = inviteInput.trim().toLowerCase();
  if (!tid || !email) return;
  setAccessBusy(true);
  try {
   accessSeq.current++;
   const res = await addTournamentInvite(tid, email);
   setJoinMode(res.joinMode);
   setInviteEmails(res.invitedEmails);
   setInviteInput("");
   setVarNotice("" + (res.message || "Đã thêm email mời."));
   await fetchDbTournaments();
  } catch (err: any) {
   setVarNotice("" + (err?.message || "Không thêm được email mời."));
  } finally {
   setAccessBusy(false);
  }
 };

 /** Gỡ 1 email khỏi danh sách mời. */
 const handleRemoveInvite = async (email: string) => {
  const tid = Number(activeTournament?.id);
  if (!tid) return;
  setAccessBusy(true);
  try {
   accessSeq.current++;
   const res = await removeTournamentInvite(tid, email);
   setInviteEmails(res.invitedEmails);
   setVarNotice("" + (res.message || "Đã gỡ email mời."));
  } catch (err: any) {
   setVarNotice("" + (err?.message || "Không gỡ được email mời."));
  } finally {
   setAccessBusy(false);
  }
 };
 const [showAddTeamForm, setShowAddTeamForm] = useState(false); // form inline, KHÔNG popup
 const [addingTeam, setAddingTeam] = useState(false);
 const [addTeamForm, setAddTeamForm] = useState({
  teamName: "",
  captainName: "",
  captainPhone: "",
  captainEmail: "",
  memberCount: 12,
 });
 const [repLookupContact, setRepLookupContact] = useState("");
 const [lookingUpClub, setLookingUpClub] = useState(false);
 const [repLookupResult, setRepLookupResult] = useState<{
  checked: boolean;
  found: boolean;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  clubs: Array<{ id: number; name: string; area?: string; phone?: string; memberCount: number; memberNames: string[] }>;
 }>({ checked: false, found: false, clubs: [] });
 const [manualRoster, setManualRoster] = useState<string[]>([]);
 const [extraPlayerInput, setExtraPlayerInput] = useState("");

 const handleLookupRepClubs = async () => {
  const q = (repLookupContact || addTeamForm.captainPhone || addTeamForm.captainEmail).trim();
  if (!q) return;
  setLookingUpClub(true);
  try {
   const data = await apiRequest<any>(`/api/v1/clubs/lookup?contact=${encodeURIComponent(q)}`);
   setRepLookupResult({
    checked: true,
    found: Boolean(data?.found),
    userName: data?.userName || "",
    userEmail: data?.userEmail || "",
    userPhone: data?.userPhone || "",
    clubs: Array.isArray(data?.clubs) ? data.clubs : [],
   });
   if (data?.found) {
    setAddTeamForm((prev) => ({
     ...prev,
     captainName: prev.captainName || data.userName || "",
     captainPhone: prev.captainPhone || data.userPhone || "",
     captainEmail: prev.captainEmail || data.userEmail || "",
    }));
   }
  } catch {
   setRepLookupResult({ checked: true, found: false, clubs: [] });
  } finally {
   setLookingUpClub(false);
  }
 };

 const handleSelectRepClub = (club: { name: string; phone?: string; memberNames: string[] }) => {
  const members = Array.isArray(club.memberNames) ? club.memberNames : [];
  setManualRoster(members);
  setAddTeamForm((prev) => ({
   ...prev,
   teamName: club.name || prev.teamName,
   captainPhone: prev.captainPhone || club.phone || "",
   memberCount: members.length >= 5 ? members.length : prev.memberCount,
  }));
 };

 const handleAddExtraManualPlayer = () => {
  const name = extraPlayerInput.trim();
  if (!name) return;
  setManualRoster((prev) => {
   if (prev.some((p) => p.toLowerCase() === name.toLowerCase())) return prev;
   const next = [...prev, name];
   setAddTeamForm((f) => ({ ...f, memberCount: Math.max(f.memberCount, next.length) }));
   return next;
  });
  setExtraPlayerInput("");
 };

 const manualTeamErrors = useMemo(() => {
   const errs: Record<string, string> = {};
   const name = addTeamForm.teamName.trim();
   if (!name) {
     errs.teamName = 'Vui lòng nhập tên đội bóng.';
   } else if (name.length < 3) {
     errs.teamName = 'Tên đội phải có ít nhất 3 ký tự.';
   } else if (activeTournament?.teams?.some((t: any) => (t?.name || t?.teamName || '').trim().toLowerCase() === name.toLowerCase())) {
     errs.teamName = `Đội "${name}" đã có trong danh sách thi đấu.`;
   } else if (pendingTeams?.some((t: any) => (t?.teamName || '').trim().toLowerCase() === name.toLowerCase())) {
     errs.teamName = `Đội "${name}" đang chờ duyệt hồ sơ.`;
   }

   const phone = addTeamForm.captainPhone.trim();
   if (phone && !/^0[0-9]{9}$/.test(phone)) {
     errs.captainPhone = 'Số ĐT phải gồm 10 chữ số (VD: 0909…).';
   }

   const members = Number(addTeamForm.memberCount);
   if (!Number.isInteger(members) || members < 5 || members > 25) {
     errs.memberCount = 'Quân số phải từ 5 - 25 người.';
   }

   const currentCount = activeTournament?.teams?.length || 0;
   const maxCount = activeTournament?.totalTeams || 0;
   if (maxCount > 0 && currentCount >= maxCount) {
     errs.quota = `Giải đã đủ ${maxCount}/${maxCount} đội, không thể thêm mới.`;
   }

   return errs;
 }, [addTeamForm, activeTournament, pendingTeams]);

 const isManualTeamValid = Object.keys(manualTeamErrors).length === 0;

 /** Gửi yêu cầu thêm đội thủ công vào giải đang chọn. */
 const handleCopyInviteLink = () => {
    if (!activeTournament?.id) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const link = `${origin}/tournaments/register?tournamentId=${activeTournament.id}`;
    navigator.clipboard.writeText(link);
    setCopiedInviteLink(true);
    setTimeout(() => setCopiedInviteLink(false), 2500);
  };

  const handleAddManualTeam = async () => {

  const tid = Number(activeTournament?.id);
  if (!tid) {
   setVarNotice("Hãy chọn giải đấu trước khi thêm đội.");
   return;
  }
  if (!isManualTeamValid) {
   const firstErr = Object.values(manualTeamErrors)[0] || "Thông tin đội bóng chưa hợp lệ.";
   setVarNotice("" + firstErr);
   return;
  }
  setAddingTeam(true);
  try {
   const res = await addManualTeam(tid, {
    teamName: addTeamForm.teamName.trim(),
    captainName: addTeamForm.captainName.trim() || undefined,
    captainPhone: addTeamForm.captainPhone.trim() || undefined,
    captainEmail: addTeamForm.captainEmail.trim() || undefined,
    memberCount: Number(addTeamForm.memberCount) || 12,
    memberNames: manualRoster.length > 0 ? manualRoster.join(", ") : undefined,
   });
   setVarNotice("" + (res?.message || "Đã thêm đội vào giải."));
   setAddTeamForm({ teamName: "", captainName: "", captainPhone: "", captainEmail: "", memberCount: 12 });
   setManualRoster([]);
   setRepLookupContact("");
   setRepLookupResult({ checked: false, found: false, clubs: [] });
   setShowAddTeamForm(false);
   await fetchDbTournaments();
   await loadPendingTeams(tid);
  } catch (err: any) {
   setVarNotice("" + (err?.message || "Không thêm được đội. Vui lòng thử lại."));
  } finally {
   setAddingTeam(false);
  }
 };
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    sportType: 'SAN_7',
    format: 'KNOCKOUT',
    pitchName: '',
    location: '',
    totalTeams: 8,
    prizePool: 0,
    entryFee: 0,
    startDate: '',
    endDate: '',
    registrationDeadline: '',
    bankCode: '',
    bankAccount: '',
    accountName: '',
  });

  /** Mở modal sửa và nạp dữ liệu giải đang chọn vào form. */
  const openEditModal = (t: any) => {
    if (!t) return;
    setEditForm({
      title: t.title ?? '',
      description: t.description ?? '',
      sportType: t.sportType ?? 'SAN_7',
      format: t.format ?? 'KNOCKOUT',
      pitchName: t.pitchName ?? '',
      location: t.location ?? '',
      totalTeams: t.totalTeams ?? 8,
      prizePool: t.prizePool ?? 0,
      entryFee: t.entryFee ?? 0,
      startDate: t.startDate ?? '',
      endDate: t.endDate ?? '',
      registrationDeadline: t.registrationDeadline ?? '',
      bankCode: t.bankCode ?? '',
      bankAccount: t.bankAccount ?? '',
      accountName: t.accountName ?? '',
    });
    setSelectedTournamentId(Number(t.id));
    setBottomTab('edit');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = activeTournament;
    if (!t?.id) return;
    if (!editForm.title.trim()) {
      setVarNotice("Tên giải không được để trống.");
      return;
    }
    if ((Number(editForm.totalTeams) || 0) < 2) {
      setVarNotice("Quy mô giải tối thiểu là 2 đội.");
      return;
    }
    if (Number(editForm.entryFee) < 0 || Number(editForm.prizePool) < 0) {
      setVarNotice("Lệ phí và tiền thưởng không được là số âm.");
      return;
    }
    if (editForm.startDate && editForm.endDate && editForm.endDate < editForm.startDate) {
      setVarNotice("Ngày kết thúc giải không được nhỏ hơn ngày khai mạc.");
      return;
    }
    if (editForm.registrationDeadline && editForm.startDate && editForm.registrationDeadline > editForm.startDate) {
      setVarNotice("Hạn chót đăng ký không được muộn hơn ngày khai mạc.");
      return;
    }
    setSavingEdit(true);
    try {
      // Chỉ gửi field người dùng thực sự sửa — backend giữ nguyên phần còn lại.
      await updateTournament(Number(t.id), {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        sportType: editForm.sportType,
        format: editForm.format,
        pitchName: editForm.pitchName.trim(),
        location: editForm.location.trim(),
        totalTeams: Number(editForm.totalTeams) || 2,
        prizePool: Number(editForm.prizePool) || 0,
        entryFee: Number(editForm.entryFee) || 0,
        startDate: editForm.startDate || null,
        endDate: editForm.endDate || null,
        registrationDeadline: editForm.registrationDeadline || null,
        bankCode: editForm.bankCode.trim(),
        bankAccount: editForm.bankAccount.trim(),
        accountName: editForm.accountName.trim(),
      });
      await fetchDbTournaments();
      setBottomTab('teams');
      setVarNotice('Đã lưu thông tin giải đấu.');
    } catch (err: any) {
      setVarNotice('' + (err?.message || 'Không lưu được thông tin giải.'));
    } finally {
      setSavingEdit(false);
    }
  };

  // ---- THỐNG KÊ TÀI CHÍNH GIẢI ----
  const [finance, setFinance] = useState<TournamentFinance | null>(null);
  const [financeLoading, setFinanceLoading] = useState(false);

  const loadFinance = useCallback(async (tournamentId?: number | string | null) => {
    const id = Number(tournamentId);
    if (!id) {
      setFinance(null);
      return;
    }
    setFinanceLoading(true);
    try {
      setFinance(await fetchTournamentFinance(id));
    } catch (err: any) {
      // Không chặn trang: chỉ hiện thông báo nhỏ, các tab khác vẫn dùng được.
      setFinance(null);
      setVarNotice('' + (err?.message || 'Không tải được thống kê tài chính.'));
    } finally {
      setFinanceLoading(false);
    }
  }, []);

  // Tự nạp thống kê tài chính khi chọn giải khác (hoặc sau khi vừa sửa xong).
  useEffect(() => {
    loadFinance(activeTournamentId);
  }, [activeTournamentId, loadFinance]);

// Nhánh đấu parse từ bracketJson (nguồn thật, không cần gọi API thêm).
  const activeBracket = useMemo(() => {
 if (!activeTournament?.bracketJson) return null;
 try {
 const p = JSON.parse(activeTournament.bracketJson);
 return p && Array.isArray(p.rounds) ? p : null;
 } catch {
 return null;
 }
 }, [activeTournament]);

 const doneMatches = useMemo(() => {
 if (!activeBracket) return [];
 return activeBracket.rounds
 .flatMap((r: any) => (r.matches ?? []).map((m: any) => ({ ...m, roundName: r.name })))
 .filter((m: any) => m.status === "DONE" && m.teamA && m.teamB)
 .map((m: any) => ({
 matchId: m.matchId,
 roundName: m.roundName || "Vòng đấu",
 teamA: m.teamA.name,
 teamB: m.teamB.name,
 scoreA: m.scoreA ?? 0,
 scoreB: m.scoreB ?? 0,
 winner: m.winner,
 scorers: Array.isArray(m.scorers) ? m.scorers : [],
 matchDate: m.matchDate,
 timeSlot: m.timeSlot || (m.startTime && m.endTime ? `${m.startTime} - ${m.endTime}` : ""),
 pitchName: m.pitchName || "",
 subPitch: m.subPitch || "",
 refereeName: m.refereeName || "",
 mvpPlayer: m.mvpPlayer || "",
 notes: m.notes || "",
 yellowCardsA: m.yellowCardsA ?? 0,
 yellowCardsB: m.yellowCardsB ?? 0,
 redCardsA: m.redCardsA ?? 0,
 redCardsB: m.redCardsB ?? 0,
 }));
 }, [activeBracket]);

 const [expandedDoneMatchId, setExpandedDoneMatchId] = useState<string | null>(null);

 const scheduledMatches = useMemo(() => {
 if (!activeBracket) return [];
 return activeBracket.rounds
 .flatMap((r: any) => (r.matches ?? []).map((m: any) => ({ ...m, roundName: r.name })))
 .filter((m: any) => m.status !== "BYE" && m.teamA && m.teamB)
 .map((m: any) => {
   const gMatch = typeof m.matchId === "string" ? m.matchId.match(/^G([A-H])-/) : null;
   const inferredGroup = m.groupName || (gMatch ? `Bảng ${gMatch[1]}` : (activeBracket?.groups?.length ? "Vòng Loại Trực Tiếp" : ""));
   return {
     matchId: m.matchId,
     roundName: m.roundName,
     groupName: inferredGroup,
     status: m.status,
     teamA: m.teamA.name,
     teamB: m.teamB.name,
     scoreA: m.scoreA ?? 0,
     scoreB: m.scoreB ?? 0,
     winner: m.winner,
     scorers: Array.isArray(m.scorers) ? m.scorers : [],
     matchDate: m.matchDate,
     timeSlot: m.timeSlot,
     pitchName: m.pitchName,
     refereeName: m.refereeName,
   };
 })
 .sort((a: any, b: any) => (a.matchDate ?? "").localeCompare(b.matchDate ?? ""));
 }, [activeBracket]);

 const scheduleGroupOptions = useMemo(() => {
   const set = new Set<string>();
   scheduledMatches.forEach((m: any) => {
     if (m.groupName) set.add(m.groupName);
   });
   return Array.from(set).sort((a, b) => {
     if (a === "Vòng Loại Trực Tiếp") return 1;
     if (b === "Vòng Loại Trực Tiếp") return -1;
     return a.localeCompare(b, "vi");
   });
 }, [scheduledMatches]);

 const filteredScheduledMatches = useMemo(() => {
   if (scheduleGroupFilter === "ALL") return scheduledMatches;
   return scheduledMatches.filter((m: any) => m.groupName === scheduleGroupFilter);
 }, [scheduledMatches, scheduleGroupFilter]);

 // BXH tính từ các trận DONE (thắng 3đ, hòa 1đ; xếp điểm → hiệu số → tỷ lệ thắng)
 const standings = useMemo(() => {
 if (!activeTournament) return [];
 const base = new Map<string, any>();
 for (const t of activeTournament.teams ?? []) {
 base.set(t.teamName, {
 team: t.teamName,
 winRate: t.winRate ?? 0,
 form: t.form ?? "",
 record: t.record ?? "0-0-0",
 played: 0,
 won: 0,
 drawn: 0,
 lost: 0,
 gf: 0,
 ga: 0,
 });
 }
 for (const m of doneMatches) {
 const a = base.get(m.teamA);
 const b = base.get(m.teamB);
 if (a) { a.played++; a.gf += m.scoreA; a.ga += m.scoreB; }
 if (b) { b.played++; b.gf += m.scoreB; b.ga += m.scoreA; }
 if (m.scoreA === m.scoreB) {
 if (a) a.drawn++;
 if (b) b.drawn++;
 } else if (m.scoreA > m.scoreB) {
 if (a) a.won++;
 if (b) b.lost++;
 } else {
 if (b) b.won++;
 if (a) a.lost++;
 }
 }
 return Array.from(base.values())
 .map((r: any) => ({ ...r, points: r.won * 3 + r.drawn, diff: r.gf - r.ga }))
 .sort((x: any, y: any) => y.points - x.points || y.diff - x.diff || (y.winRate ?? 0) - (x.winRate ?? 0));
 }, [activeTournament, doneMatches]);

 // Vua phá lưới đọc từ bảng goal_events của giải
 const [topScorers, setTopScorers] = useState<any[]>([]);
 const loadTopScorers = useCallback((tid?: number | null) => {
 if (!tid) { setTopScorers([]); return; }
 fetchWithTimeout(`${API_BASE_URL}/api/v1/tournaments/${tid}/scorers`)
 .then((r) => (r.ok ? r.json() : []))
 .then((d) => { if (Array.isArray(d)) setTopScorers(d.slice(0, 10)); })
 .catch(() => { setTopScorers([]); });
 }, []);

 useEffect(() => {
 loadTopScorers(activeTournamentId);
 }, [activeTournamentId, loadTopScorers]);

 // --- Bảng điều khiển trọng tài: chọn 1 trận thật để nhập tỷ số & biên bản ---
  const umpireMatches = useMemo(() => {
    if (!activeBracket) return [] as any[];
    return activeBracket.rounds
      .flatMap((r: any) => (r.matches ?? []).map((m: any) => ({ ...m, roundName: r.name })))
      .filter((m: any) => {
        if (!m.teamA || !m.teamB || m.status === "BYE") return false;
        const nA = String(m.teamA.name || "");
        const nB = String(m.teamB.name || "");
        const isPlaceholderA = m.teamA.tbd || nA.startsWith("Thắng ") || nA.startsWith("Nhất ") || nA.startsWith("Nhì ");
        const isPlaceholderB = m.teamB.tbd || nB.startsWith("Thắng ") || nB.startsWith("Nhất ") || nB.startsWith("Nhì ");
        return !isPlaceholderA && !isPlaceholderB;
      });
  }, [activeBracket]);

 const [umpireMatchId, setUmpireMatchId] = useState<string>("");
 const [umpireScoreA, setUmpireScoreA] = useState(0);
 const [umpireScoreB, setUmpireScoreB] = useState(0);
 const [rowScores, setRowScores] = useState<Record<string, { a: number; b: number }>>({});
 const [scoreRoundFilter, setScoreRoundFilter] = useState<string>("ALL");
 const [scorePage, setScorePage] = useState<number>(1);
 const [umpireBusy, setUmpireBusy] = useState(false);
 const [umpireMsg, setUmpireMsg] = useState<string | null>(null);

 // Biên bản chi tiết trận đấu (Thẻ phạt, MVP, Cầu thủ ghi bàn)
 const [showMatchSheet, setShowMatchSheet] = useState(false);
 const [yellowCardsA, setYellowCardsA] = useState(0);
 const [yellowCardsB, setYellowCardsB] = useState(0);
 const [redCardsA, setRedCardsA] = useState(0);
 const [redCardsB, setRedCardsB] = useState(0);
 const [mvpPlayer, setMvpPlayer] = useState("");
 const [matchNotes, setMatchNotes] = useState("");
 const [scorerRows, setScorerRows] = useState<{ playerName: string; teamName: string; goals: number; assists: number }[]>([]);
 const [newScorerTeam, setNewScorerTeam] = useState<"A" | "B">("A");
 const [newScorerName, setNewScorerName] = useState("");
 const [newScorerGoals, setNewScorerGoals] = useState(1);
 const [newScorerAssists, setNewScorerAssists] = useState(0);

 useEffect(() => {
 if (!umpireMatches.length) { setUmpireMatchId(""); return; }
 if (!umpireMatches.some((m: any) => m.matchId === umpireMatchId)) {
 const first = umpireMatches.find((m: any) => m.status === "SCHEDULED") ?? umpireMatches[0];
 setUmpireMatchId(first.matchId);
 }
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [umpireMatches]);

 const umpireMatch = useMemo(
 () => umpireMatches.find((m: any) => m.matchId === umpireMatchId) ?? null,
 [umpireMatches, umpireMatchId]
 );

 // Danh sách cầu thủ gợi ý cho đội A và đội B của trận đang chọn
 const umpireRosterOptions = useMemo(() => {
 if (!activeTournament || !umpireMatch) return { A: [] as string[], B: [] as string[] };
 const findRoster = (tName: string) => {
 const entry = (activeTournament.teams ?? []).find((t: any) => t.teamName === tName);
 if (!entry?.memberNames) return [];
 return String(entry.memberNames)
 .split(",")
 .map((s) => s.trim())
 .filter(Boolean);
 };
 return {
 A: findRoster(umpireMatch.teamA?.name),
 B: findRoster(umpireMatch.teamB?.name),
 };
 }, [activeTournament, umpireMatch]);

 useEffect(() => {
 setUmpireScoreA(umpireMatch?.scoreA ?? 0);
 setUmpireScoreB(umpireMatch?.scoreB ?? 0);
 setYellowCardsA(0);
 setYellowCardsB(0);
 setRedCardsA(0);
 setRedCardsB(0);
 setMvpPlayer("");
 setMatchNotes("");
 setScorerRows([]);
 setNewScorerName("");
 setUmpireMsg(null);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [umpireMatchId]);

 const handleAddScorerRow = () => {
 if (!umpireMatch || !newScorerName.trim()) return;
 const teamName = newScorerTeam === "A" ? umpireMatch.teamA.name : umpireMatch.teamB.name;
 setScorerRows((prev) => [
 ...prev,
 {
 playerName: newScorerName.trim(),
 teamName,
 goals: Math.max(0, Number(newScorerGoals) || 0),
 assists: Math.max(0, Number(newScorerAssists) || 0),
 },
 ]);
 setNewScorerName("");
 setNewScorerGoals(1);
 setNewScorerAssists(0);
 };

 const handleRemoveScorerRow = (idx: number) => {
 setScorerRows((prev) => prev.filter((_, i) => i !== idx));
 };

 const handleUndoMatch = async (matchIdToUndo: string) => {
 if (!activeTournamentId) return;
 setUmpireBusy(true);
 try {
 const res = await undoMatchResult(Number(activeTournamentId), matchIdToUndo);
 await fetchDbTournaments();
 loadTopScorers(activeTournamentId);
 setUmpireMsg(`${res.message}`);
 setVarNotice(`${res.message}`);
 } catch (e: any) {
 setUmpireMsg(`${e?.message || "Không thể huỷ kết quả trận này."}`);
 } finally {
 setUmpireBusy(false);
 }
 };

  const saveUmpireScore = async (overrideMatch?: any, overrideScoreA?: number, overrideScoreB?: number) => {
  const targetMatch = overrideMatch || umpireMatch;
  if (!activeTournamentId || !targetMatch) return;
  const sA = overrideScoreA !== undefined ? overrideScoreA : umpireScoreA;
  const sB = overrideScoreB !== undefined ? overrideScoreB : umpireScoreB;
  const isLeague = activeTournament?.format === "ROUND_ROBIN";
  const isGroupStageMatch =
    String(targetMatch.matchId || "").startsWith("G") ||
    String(targetMatch.roundName || "").startsWith("Vòng Bảng");
  if (sA === sB && !isLeague && !isGroupStageMatch) {
  setUmpireMsg("Vòng loại trực tiếp cần phân thắng bại, không nhận hòa.");
  return;
  }
 if (targetMatch.status === "DONE") {
 setUmpireMsg("Trận này đã có kết quả. Bấm nút “Huỷ Kết Quả & Mở Lại Trận” để nhập lại.");
 return;
 }
 if (scorerRows.length > 0 && targetMatch.matchId === umpireMatchId) {
   const sumA = scorerRows
     .filter((s) => s.teamName === targetMatch.teamA?.name)
     .reduce((acc, s) => acc + (Number(s.goals) || 0), 0);
   const sumB = scorerRows
     .filter((s) => s.teamName === targetMatch.teamB?.name)
     .reduce((acc, s) => acc + (Number(s.goals) || 0), 0);
   if (sumA > sA || sumB > sB) {
     setUmpireMsg(
       `Tổng bàn cầu thủ ghi bàn (${targetMatch.teamA?.name}: ${sumA}, ${targetMatch.teamB?.name}: ${sumB}) không được vượt quá tỷ số (${sA}-${sB}).`
     );
     return;
   }
 }
 try {
 setUmpireBusy(true);
 const useSheet = showMatchSheet && targetMatch.matchId === umpireMatchId;
 const body = await apiRequest<any>(`/api/v1/tournaments/${activeTournamentId}/matches`, {
 method: "POST",
 body: JSON.stringify({
 matchId: targetMatch.matchId,
 scoreA: sA,
 scoreB: sB,
 yellowCardsA: useSheet ? yellowCardsA : 0,
 yellowCardsB: useSheet ? yellowCardsB : 0,
 redCardsA: useSheet ? redCardsA : 0,
 redCardsB: useSheet ? redCardsB : 0,
 mvpPlayer: useSheet ? mvpPlayer.trim() || undefined : undefined,
 notes: useSheet ? matchNotes.trim() || undefined : undefined,
 scorers: useSheet && scorerRows.length > 0 ? scorerRows : undefined,
 }),
 });
 const formNote = (body?.formChanges ?? []).map((c: any) => `${c.team} ${c.after?.record ?? ""}`).join(" • ");
 setUmpireMsg(`${body?.message ?? "Đã lưu kết quả."}${formNote ? ` | Phong độ: ${formNote}` : ""}`);
 setScorerRows([]);
 await fetchDbTournaments();
 loadTopScorers(activeTournamentId);
 } catch (e: any) {
 setUmpireMsg(e?.message || "Không gọi được máy chủ. Kiểm tra kết nối rồi thử lại.");
 } finally {
 setUmpireBusy(false);
 }
 };

  const filteredTournaments = useMemo(() => {
    return tournaments.filter((t: any) => {
      // 0. Phạm vi quản lý dành riêng cho Chủ sân (OWNER)
      if (isOwner) {
        if (ownerScope === "mine" && !t.isHostedByMe) return false;
        if (ownerScope === "delegated" && !t.isDelegatedToMe) return false;
      }
      // 1. Từ khóa tìm kiếm
      const q = filterSearch.trim().toLowerCase();
      if (q) {
        const title = (t.title || "").toLowerCase();
        const court = (t.courts || "").toLowerCase();
        if (!title.includes(q) && !court.includes(q)) return false;
      }
      // 2. Trạng thái (dùng rawStatus đã map ở dòng 208, fallback theo t.status)
      if (filterStatus !== "ALL") {
        const rawSt = (
          t.rawStatus ||
          (t.status === "live" ? "ONGOING" : t.status === "finished" ? "COMPLETED" : "OPEN")
        ).toUpperCase();
        if (filterStatus === "OPEN" && rawSt !== "OPEN") return false;
        if (filterStatus === "ONGOING" && rawSt !== "ONGOING") return false;
        if (filterStatus === "COMPLETED" && rawSt !== "COMPLETED" && rawSt !== "FINISHED") return false;
      }
      // 3. Thể thức
      if (filterFormat !== "ALL") {
        if (t.format !== filterFormat) return false;
      }
      // 4. Môn thi đấu / Quy mô sân
      if (filterSport !== "ALL") {
        if (t.sport !== filterSport) return false;
      }
      return true;
    });
  }, [tournaments, isOwner, ownerScope, filterSearch, filterStatus, filterFormat, filterSport]);

  useEffect(() => {
    setTournamentPage(1);
  }, [ownerScope, filterSearch, filterStatus, filterFormat, filterSport]);

  const totalTournamentPages = Math.max(1, Math.ceil(filteredTournaments.length / TOURNAMENTS_PER_PAGE));
  const safeTournamentPage = Math.min(tournamentPage, totalTournamentPages);
  const paginatedTournaments = useMemo(() => {
    const start = (safeTournamentPage - 1) * TOURNAMENTS_PER_PAGE;
    return filteredTournaments.slice(start, start + TOURNAMENTS_PER_PAGE);
  }, [filteredTournaments, safeTournamentPage]);


 return (
 <div className="space-y-4 sm:space-y-8 animate-fade-in pb-16">
  {!activeTournament ? (
    <div className="space-y-4 sm:space-y-6 animate-fade-in">
 {/* HEADER BAR (EXECUTIVE SPORT HUB - ĐÃ LƯỢC BỎ 4 HỘP KPI THEO YÊU CẦU) */}
    <div className="bg-white text-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-slate-200/90 shadow-xs relative overflow-hidden space-y-3 sm:space-y-4">
      {/* 1. MOBILE COMPACT HEADER (< sm) */}
      <div className="sm:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#0369a1] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 truncate">
                Quản Lý Giải Đấu
              </h1>
              <p className="text-[12px] text-slate-500 font-medium">
                {loadingDb ? "Đang tải…" : `${tournaments.length} giải đang quản lý`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={fetchDbTournaments}
              disabled={loadingDb}
              title="Tải lại dữ liệu giải đấu"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDb ? "animate-spin text-[#0369a1]" : ""}`} />
            </button>

            {(user?.role === "OWNER" || user?.role === "ADMIN" || siteConfig.roles.ORGANIZER.canCreateTournament) && (
            <Link
              href="/tournaments/new"
              className="px-3 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold flex items-center gap-1 shadow-xs cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>Tạo Giải Mới</span>
            </Link>
            )}
          </div>
        </div>
      </div>

      {/* 2. DESKTOP FULL HEADER (>= sm) */}
      <div className="hidden sm:flex sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Quản Lý Giải Đấu
          </h1>
          <p className="text-[13px] text-slate-500 mt-1">
            {loadingDb ? "Đang tải danh sách giải..." : `${tournaments.length} giải đang quản lý · Bốc thăm, duyệt đội và điều hành kết quả.`}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={fetchDbTournaments}
            disabled={loadingDb}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingDb ? "animate-spin text-[#0369a1]" : "text-slate-500"}`} />
            <span>Tải Lại</span>
          </button>

          {(user?.role === "OWNER" || user?.role === "ADMIN" || siteConfig.roles.ORGANIZER.canCreateTournament) && (
          <Link
            href="/tournaments/new"
            className="px-4 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#0284c7] text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Tạo Giải Mới</span>
          </Link>
          )}
        </div>
      </div>

      {varNotice && (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 animate-fade-in text-[13px]">
          <AlertCircle className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          <p className="font-bold text-sky-900 flex-1">{varNotice}</p>
          <button
            type="button"
            onClick={() => setVarNotice(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>

    {/* ĐẶC QUYỀN BTC: Kênh liên hệ & thuê sân B2B trực tiếp với các Chủ sân đối tác */}
    {user?.role === "ORGANIZER" && (
      <BusinessContacts viewerRole="ORGANIZER" onStartDm={onStartDm} />
    )}

    {/* THANH BỘ LỌC CHI TIẾT GIẢI ĐẤU (SMART FILTER STRIP) */}
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4 space-y-3">
      {/* Tách riêng giải do Chủ sân tổ chức vs giải được BTC ủy quyền */}
      {isOwner && (
        <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setOwnerScope("mine")}
            className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
              ownerScope === "mine"
                ? "bg-[#0369a1] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Giải tôi tổ chức ({myHostedCount})
          </button>
          <button
            type="button"
            onClick={() => setOwnerScope("delegated")}
            className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
              ownerScope === "delegated"
                ? "bg-[#0369a1] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Giải được ủy quyền ({delegatedCount})
          </button>
          <button
            type="button"
            onClick={() => setOwnerScope("all")}
            className={`px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
              ownerScope === "all"
                ? "bg-[#0369a1] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Tất cả giải ({tournaments.length})
          </button>
        </div>
      )}
      {/* Hàng 1: Quick Status Tabs Pills + Bộ đếm kết quả */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "Tất Cả Trạng Thái" },
            { id: "OPEN", label: "Đang Mở Đăng Ký" },
            { id: "ONGOING", label: "Đang Diễn Ra" },
            { id: "COMPLETED", label: "Đã Kết Thúc" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-[13px] font-bold transition-colors shrink-0 cursor-pointer ${
                filterStatus === tab.id
                  ? "bg-[#0369a1] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[13px] shrink-0 self-end sm:self-auto">
          <span className="text-slate-500 font-medium">
            Hiển thị <strong className="text-slate-900 font-bold">{filteredTournaments.length}</strong> / {tournaments.length} giải
          </span>
          {isFilterActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-[13px] font-bold text-[#0369a1] hover:text-[#075985] hover:underline cursor-pointer ml-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </button>
          )}
        </div>
      </div>

      {/* Hàng 2: Ô tìm kiếm + 2 Dropdown thể thức và môn sân */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
        {/* 1. Ô tìm kiếm từ khóa */}
        <div className="lg:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
            placeholder="Tìm theo tên giải đấu, cụm sân tổ chức"
            className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[13px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0369a1] focus:bg-white transition-colors"
          />
          {filterSearch && (
            <button
              type="button"
              onClick={() => setFilterSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* 2. Lọc thể thức */}
        <div className="lg:col-span-3">
          <CustomSelect
            value={filterFormat}
            onChange={(e) => setFilterFormat(e.target.value)}
            aria-label="Lọc theo thể thức"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[13px] font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0369a1] cursor-pointer"
          >
            <option value="ALL">Tất cả thể thức thi đấu</option>
            <option value="KNOCKOUT">Loại trực tiếp</option>
            <option value="GROUP_STAGE">Chia bảng &amp; Loại trực tiếp</option>
            <option value="ROUND_ROBIN">Vòng tròn tính điểm</option>
          </CustomSelect>
        </div>

        {/* 3. Lọc môn / sân */}
        <div className="lg:col-span-3">
          <CustomSelect
            value={filterSport}
            onChange={(e) => setFilterSport(e.target.value)}
            aria-label="Lọc theo thể thức sân"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[13px] font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0369a1] cursor-pointer"
          >
            <option value="ALL">Tất cả quy mô sân</option>
            <option value="SAN_7">Bóng Đá Sân 7</option>
            <option value="SAN_5">Bóng Đá Sân 5</option>
            <option value="SAN_11">Bóng Đá Sân 11</option>
            <option value="FUTSAL">Futsal Trong Nhà</option>
          </CustomSelect>
        </div>
      </div>
    </div>

    {/* FOOTBALL TOURNAMENT BENTO CAROUSEL CARDS (BENTO TOURNAMENT CARD 2.0) */}
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
      {loadingDb && filteredTournaments.length === 0 ? (
        [0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl p-5 border border-slate-200/90 bg-white space-y-3.5 shadow-xs">
            <div className="skeleton-shimmer h-5 w-2/3 rounded-lg" />
            <div className="skeleton-shimmer h-12 w-full rounded-xl" />
            <div className="skeleton-shimmer h-3 w-1/2 rounded-lg" />
            <div className="skeleton-shimmer h-2 w-full rounded-full" />
          </div>
        ))
      ) : filteredTournaments.length === 0 ? (
        <div className="md:col-span-3 rounded-2xl p-8 sm:p-12 text-center border border-dashed border-slate-300 bg-white space-y-3">
          <Trophy className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-700">
            {(isOwner && ownerScope === "mine" && myHostedCount === 0) || (!isOwner && tournaments.length === 0)
              ? "Bạn chưa tổ chức giải đấu nào."
              : "Không tìm thấy giải đấu phù hợp với bộ lọc hiện tại."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {(isOwner && ownerScope === "mine" && myHostedCount === 0) || (!isOwner && tournaments.length === 0) ? (
              <>
                <Link
                  href="/tournaments/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0369a1] text-white text-[13px] font-bold hover:bg-[#075985] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo Giải Mới</span>
                </Link>
                {delegatedCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setOwnerScope("delegated")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <span>Xem giải được ủy quyền ({delegatedCount})</span>
                  </button>
                ) : tournaments.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setOwnerScope("all")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <span>Xem tất cả giải ({tournaments.length})</span>
                  </button>
                ) : null}
              </>
            ) : (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-50 text-[#0369a1] text-[13px] font-bold hover:bg-sky-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        paginatedTournaments.map((t: any) => {
          const isSelected = String(t.id) === String(activeTournamentId);
          return (
            <div
              key={t.id}
              className={`rounded-2xl sm:rounded-3xl p-4 sm:p-5 border transition-colors duration-200 relative overflow-hidden flex flex-col justify-between shadow-xs cursor-pointer group hover:border-[#0369a1] hover:shadow-md ${
                isSelected
                  ? "border-[#0369a1] ring-2 ring-[#0369a1]/20 bg-sky-50/20"
                  : "bg-white border-slate-200/90 hover:border-slate-300"
              }`}
              onClick={() => {
                triggerRouteLoading(`Đang mở giải ${t.title}…`);
                window.setTimeout(() => {
                  setSelectedTournamentId(Number(t.id));
                  setBottomTab("teams");
                }, 220);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  triggerRouteLoading(`Đang mở giải ${t.title}…`);
                  window.setTimeout(() => {
                    setSelectedTournamentId(Number(t.id));
                    setBottomTab("teams");
                  }, 220);
                }
              }}
            >
              {isSelected && (
                <div className="absolute top-0 right-0 z-20">
                  <span className="inline-flex items-center gap-1 rounded-bl-2xl bg-[#0369a1] px-3 py-1 text-[12px] font-bold text-white shadow-xs">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đang chọn
                  </span>
                </div>
              )}

              <div className="space-y-3 relative z-10">
                {/* Hàng 1: Badge Trạng Thái + Cụm Sân */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold shrink-0 whitespace-nowrap ${
                    t.status === "live"
                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                      : t.rawStatus === "OPEN" || t.status === "active"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-slate-100 text-slate-600 border border-slate-200"
                  }`}>
                    {t.status === "live" ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                        <span>Trực Tiếp</span>
                      </>
                    ) : t.rawStatus === "OPEN" || t.status === "active" ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>Đang Mở Đăng Ký</span>
                      </>
                    ) : (
                      <span>Đã Kết Thúc</span>
                    )}
                  </span>

                  <div className="flex items-center gap-1 text-[13px] font-semibold text-slate-500 min-w-0 flex-1 justify-end" title={t.courts}>
                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span className="truncate">{t.courts}</span>
                  </div>
                </div>

                {/* Hàng 2: Tên giải đấu & Meta phẳng */}
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-slate-900 group-hover:text-[#0369a1] transition-colors leading-snug line-clamp-2">
                    {t.title}
                  </h3>
                  <p className="text-[13px] font-medium text-slate-500 mt-1">
                    {t.sportName || "Bóng Đá"} · {t.formatName || "Loại trực tiếp"}
                  </p>
                </div>

                {/* Hàng 3: Thông số gọn & thanh tiến độ (không đóng hộp lồng, không lặp) */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="text-slate-500 tabular-nums">
                      Đã duyệt: <strong className="font-mono text-slate-900">{t.confirmedCount ?? 0}{t.cap ? `/${t.cap}` : ""} đội</strong>
                      {t.pendingCount > 0 && (
                        <span className="ml-1 text-[12px] font-semibold text-amber-700">(+{t.pendingCount} chờ)</span>
                      )}
                    </span>
                    <span className="text-slate-500 tabular-nums truncate">
                      Thưởng: <strong className="font-mono text-[#0369a1]">{t.prizeFormatted || "0đ"}</strong>
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-colors duration-500 rounded-full ${
                        t.progress >= 100 ? "bg-emerald-500" : "bg-[#0369a1]"
                      }`}
                      style={{ width: `${Math.min(100, t.progress)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Hàng 5 (Footer): Trạng thái chia nhánh + Nút điều hành */}
              <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-[13px] relative z-10">
                <span className={`font-bold flex items-center gap-1 ${
                  t.hasBracket ? "text-emerald-700" : "text-amber-700"
                }`}>
                  {t.hasBracket ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Đã bốc thăm</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-4 h-4 text-amber-500" />
                      <span>Chưa chia nhánh</span>
                    </>
                  )}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerRouteLoading(`Đang mở giải ${t.title}…`);
                    window.setTimeout(() => {
                      setSelectedTournamentId(Number(t.id));
                      setBottomTab("teams");
                    }, 220);
                  }}
                  className="px-3.5 py-1.5 rounded-xl text-[13px] font-bold bg-[#0369a1] hover:bg-[#0284c7] text-white transition-colors cursor-pointer shadow-xs flex items-center gap-1 group-hover:translate-x-0.5"
                  title="Vào xem và điều hành giải đấu"
                >
                  <span>Điều Hành</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>

    {filteredTournaments.length > TOURNAMENTS_PER_PAGE && (
      <div className="mt-4 px-4 py-3 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <span className="text-slate-600 font-medium">
          Hiển thị{" "}
          <strong className="text-slate-900">
            {(safeTournamentPage - 1) * TOURNAMENTS_PER_PAGE + 1}–
            {Math.min(safeTournamentPage * TOURNAMENTS_PER_PAGE, filteredTournaments.length)}
          </strong>{" "}
          / {filteredTournaments.length} giải đấu
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={safeTournamentPage <= 1}
            onClick={() => setTournamentPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[13px] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            Trước
          </button>
          {Array.from({ length: totalTournamentPages }, (_, i) => i + 1).map((pageNum) => (
            <button
              key={pageNum}
              type="button"
              onClick={() => setTournamentPage(pageNum)}
              className={`w-8 h-8 rounded-lg font-bold text-[13px] cursor-pointer transition-colors ${
                pageNum === safeTournamentPage
                  ? "bg-[#0369a1] text-white shadow-xs"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {pageNum}
            </button>
          ))}
          <button
            type="button"
            disabled={safeTournamentPage >= totalTournamentPages}
            onClick={() => setTournamentPage((p) => Math.min(totalTournamentPages, p + 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[13px] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            Sau
          </button>
        </div>
      </div>
    )}

    </div>
  ) : (
    /* CHI TIẾT ĐIỀU HÀNH GIẢI ĐẤU (HIỂN THỊ TRỰC TIẾP TẠI ĐẦU TRANG) */
    activeTournament && (
      <div id="organizer-workspace" className="space-y-4 sm:space-y-6 animate-fade-in">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                triggerRouteLoading("Đang quay lại danh sách giải đấu…");
                window.setTimeout(() => setSelectedTournamentId(null), 220);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-[13px] shadow-xs cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" />
              <span>Quay Lại Danh Sách Giải Đấu</span>
            </button>
            <span className="text-[13px] font-bold text-slate-500">
              Đang điều hành: <strong className="text-[#0369a1]">{activeTournament.title}</strong>
            </span>
          </div>

          {/* OWNERSHIP GUARD BANNER */}
{activeTournament && (
  <div className={`p-3 sm:p-4 rounded-xl border flex items-center justify-between gap-3 text-[13px] ${
    isMyTournament
      ? "bg-sky-50/70 border-sky-200 text-sky-900"
      : "bg-slate-100 border-slate-300 text-slate-700"
  }`}>
    <div className="flex items-center gap-2 flex-wrap">
      <span className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
        isMyTournament ? "bg-[#0369a1] text-white" : "bg-slate-200 text-slate-700"
      }`}>
        {isMyTournament ? "👑 Giải Của Bạn" : "👁️ Chế Độ Xem (BTC Khác)"}
      </span>
      <span className="font-bold text-slate-900">{activeTournament.title}</span>
      <span className="text-slate-500">•</span>
      <span className="text-slate-600">
        {isMyTournament
          ? user?.role === "ORGANIZER" || user?.role === "ADMIN"
            ? "Đặc quyền Ban Tổ Chức Chuyên Nghiệp: Quản lý đa sân, Tổ Trọng Tài, Mời Email, Thông Báo BTC & Tài Chính Giải."
            : "Chế độ Chủ Sân (Giải nội bộ tại sân nhà): Duyệt đội, bốc thăm chia nhánh và cập nhật lịch/tỷ số trực tiếp."
          : `Giải đấu này do ${activeTournament.organizerEmail || "Ban Tổ Chức đối tác"} tạo. Các thao tác sửa đổi đã được bảo vệ an toàn.`}
      </span>
    </div>
  </div>
)}

{varNotice && (
  <div className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-[13px] animate-fade-in ${
    varNotice.startsWith("❌")
      ? "bg-rose-50 border-rose-200 text-rose-900"
      : "bg-sky-50 border-sky-200 text-sky-900"
  }`}>
    <div className="flex items-start gap-2.5">
      <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${
        varNotice.startsWith("❌") ? "text-rose-600" : "text-[#0369a1]"
      }`} />
      <span className="font-bold">{varNotice}</span>
    </div>
    <button
      type="button"
      onClick={() => setVarNotice(null)}
      className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
      title="Đóng thông báo"
    >
      <X className="w-4 h-4" />
    </button>
  </div>
)}

 {/* MAIN WORKSPACE: TOURNAMENT MANAGEMENT CONSOLE WITH TABS NAVBAR */}
 <div className="w-full space-y-4 sm:space-y-8">
 <div id="organizer-console">
 <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-8 shadow-sm space-y-3 sm:space-y-6">
 {/* TABS HEADER (LINH HOẠT THEO TRẠNG THÁI GIẢI ĐẤU & PHÂN QUYỀN BTC/CHỦ SÂN) */}
 {(() => {
   const tStatus = activeTournament?.status || "OPEN";
   const hasDrawn = Boolean(activeBracket || activeTournament?.hasBracket);
   const isCompleted = tStatus === "COMPLETED";
   const isOngoing = tStatus === "ONGOING" || (tStatus === "OPEN" && hasDrawn);
   const isInviteOnly = joinMode === "INVITE_ONLY";
   const isProOrganizer = user?.role === "ORGANIZER" || user?.role === "ADMIN";

   const orgTabs = siteConfig.roles.ORGANIZER.organizerTabs;
   const allTabs = [
     { id: "teams", label: "Duyệt Đội & Đăng Ký", badge: pendingTeams.length > 0 ? pendingTeams.length : null, visible: orgTabs.teams },
     { id: "bracket", label: bracketCopy.tabLabel, badge: hasDrawn ? null : "Chưa bốc", visible: orgTabs.bracket },
     { id: "schedule", label: "Lịch Thi Đấu", badge: null, visible: orgTabs.schedule },
     { id: "var_logs", label: "Kết Quả & Ghi Bàn", badge: null, visible: orgTabs.varLogs },
     { id: "info", label: "Thông Tin Giải Đấu", badge: null, visible: true },
     { id: "referees", label: "Tổ Trọng Tài", badge: referees.length > 0 ? referees.length : null, visible: isProOrganizer && orgTabs.referees },
     { id: "invites", label: "Mời Giải Qua Email", badge: isInviteOnly ? inviteEmails.length : null, visible: isProOrganizer && !isCompleted && (isInviteOnly || tStatus === "OPEN") },
     { id: "broadcast", label: "Thông Báo BTC", badge: null, visible: isProOrganizer && orgTabs.broadcast },
     { id: "finance", label: "Tài Chính Giải", badge: null, visible: isProOrganizer && orgTabs.finance },
   ].filter((t) => t.visible);

   const primaryIds = isCompleted
     ? (isProOrganizer ? ["var_logs", "bracket", "finance", "info"] : ["var_logs", "bracket", "info"])
     : isOngoing
     ? (isProOrganizer ? ["bracket", "schedule", "var_logs", "referees", "broadcast"] : ["bracket", "schedule", "var_logs", "teams", "info"])
     : isProOrganizer && isInviteOnly
     ? ["teams", "invites", "bracket", "finance", "info"]
     : isProOrganizer
     ? ["teams", "bracket", "finance", "info"]
     : ["teams", "bracket", "schedule", "info"];

   const primaryTabs = primaryIds
     .map((id) => allTabs.find((t) => t.id === id))
     .filter((t): t is NonNullable<typeof t> => Boolean(t));
   const moreTabs = allTabs.filter((t) => !primaryIds.includes(t.id));
   const activeMoreTab = moreTabs.find((t) => t.id === bottomTab);

   const stageLabel = isCompleted
     ? "Đã kết thúc"
     : isOngoing
     ? "Đang thi đấu"
     : "Đang mở đăng ký";
   const stageColor = isCompleted
     ? "bg-slate-100 text-slate-700 border-slate-200"
     : isOngoing
     ? "bg-emerald-50 text-emerald-700 border-emerald-200"
     : "bg-sky-50 text-[#0369a1] border-sky-200";

   return (
     <div className="space-y-2.5 border-b border-slate-200 pb-4">
       <div className="flex flex-wrap items-center justify-between gap-2.5">
         <div className="flex items-center gap-1.5 flex-wrap p-1.5 rounded-2xl bg-slate-100/90 border border-slate-200/80">
           {primaryTabs.map((tab) => (
             <button
               key={tab.id}
               type="button"
               onClick={() => {
                 setBottomTab(tab.id as any);
                 setShowMoreTabs(false);
               }}
               className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                 bottomTab === tab.id
                   ? "bg-white text-[#0369a1] shadow-xs font-semibold"
                   : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
               }`}
             >
               <span>{tab.label}</span>
               {tab.badge !== null && tab.badge !== undefined && (
                 <span className={`px-1.5 py-0.5 rounded-full text-[13px] font-bold ${
                   bottomTab === tab.id ? "bg-sky-50 text-[#0369a1]" : "bg-sky-100 text-[#0369a1]"
                 }`}>
                   {tab.badge}
                 </span>
               )}
             </button>
           ))}

           {moreTabs.length > 0 && (
             <button
               type="button"
               onClick={() => setShowMoreTabs((prev) => !prev)}
               className={`px-3.5 py-2 rounded-xl text-[13px] font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                 activeMoreTab || showMoreTabs
                   ? "bg-white text-[#0369a1] shadow-xs font-semibold"
                   : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
               }`}
             >
               <span>{activeMoreTab ? `Khác: ${activeMoreTab.label}` : `Mở rộng (${moreTabs.length})`}</span>
               <ChevronDown className={`w-4 h-4 transition-transform ${showMoreTabs ? "rotate-180" : ""}`} />
             </button>
           )}
         </div>

         <div className="flex items-center gap-2.5 shrink-0">
           <span className={`px-2.5 py-1 rounded-full text-[13px] font-bold border ${stageColor}`}>
             {stageLabel}
           </span>
           <button
             type="button"
             onClick={fetchDbTournaments}
             disabled={loadingDb}
             className="text-[14px] font-bold text-[#0369a1] hover:underline flex items-center space-x-1 shrink-0 disabled:opacity-50 cursor-pointer"
           >
             <RefreshCw className={`w-3.5 h-3.5 ${loadingDb ? "animate-spin" : ""}`} />
             <span>{loadingDb ? "Đang tải…" : "Tải lại"}</span>
           </button>
         </div>
       </div>

       {/* Menu phụ hiển thị INLINE ngay dưới thanh tab (Zero-Modal) */}
       {showMoreTabs && moreTabs.length > 0 && (
         <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200 animate-fade-in">
           <span className="text-[13px] font-bold text-slate-500 px-2">Chức năng bổ sung:</span>
           {moreTabs.map((tab) => (
             <button
               key={tab.id}
               type="button"
               onClick={() => {
                 setBottomTab(tab.id as any);
                 setShowMoreTabs(false);
               }}
               className={`px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                 bottomTab === tab.id
                   ? "bg-[#0369a1] text-white shadow-xs"
                   : "bg-white text-slate-700 border border-slate-200 hover:border-[#0369a1] hover:text-[#0369a1]"
               }`}
             >
               <span>{tab.label}</span>
               {tab.badge !== null && tab.badge !== undefined && (
                 <span className={`px-1.5 py-0.5 rounded-full text-[13px] font-bold ${
                   bottomTab === tab.id ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"
                 }`}>
                   {tab.badge}
                 </span>
               )}
             </button>
           ))}
         </div>
       )}
     </div>
   );
 })()}

 <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
  {isMyTournament && activeTournament?.joinMode === "INVITE_ONLY" && (
                    <button
                      type="button"
                      onClick={() => {
                        setInviteModalTourney(activeTournament);
                        setShowInviteModal(true);
                      }}
                      disabled={!activeTournament}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[13px] font-semibold transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                      title="Giải có ràng buộc mời qua email — Gửi thư mời tham gia"
                    >
                      <Mail className="w-3.5 h-3.5 text-amber-700" />
                      <span>Mời Email</span>
                    </button>
                  )}
  {(user?.role === "ORGANIZER" || user?.role === "ADMIN") && (
    <button
      type="button"
      onClick={handleExportTournamentPdf}
      disabled={!activeTournament}
      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[13px] font-bold transition-colors active:scale-95 disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
      title="Đặc quyền BTC: Xuất Điều lệ & Lịch thi đấu chính thức ra tệp PDF"
    >
      <FileText className="w-3.5 h-3.5 text-amber-700" />
      <span>Xuất Điều Lệ (.PDF)</span>
    </button>
  )}
  <button
    type="button"
    onClick={handleExportTournamentCsv}
    disabled={!activeTournament}
    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[13px] font-bold transition-colors active:scale-95 disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
  >
    <Download className="w-3.5 h-3.5 text-[#0369a1]" />
    <span>Xuất Báo Cáo (.CSV)</span>
  </button>
  {isMyTournament && (
                  <button
  type="button"
  onClick={() => openEditModal(activeTournament)}
  disabled={!activeTournament}
  className="px-3.5 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
  >
  <Pencil className="w-3.5 h-3.5" />
  <span>Sửa Giải</span>
  </button>
  )}
 </div>


 {/* Bảng Xếp Hạng & Vua Phá Lưới công khai đã chuyển sang trang Giải Đấu & BXH (tournaments) để tránh lặp chức năng */}

          {/* ================= TAB 1: SƠ ĐỒ NHÁNH ĐẤU (BRACKET) ================= */}
          {bottomTab === "bracket" && activeTournament && (
            <div className="space-y-4 t-tab-enter">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-2 border-b border-slate-100">
                <div className="min-w-0">
                  <span className="text-[14px] font-bold text-[#0b4f6c]">
                    {bracketCopy.heading}
                  </span>
                  <h3 className="text-xl font-bold text-slate-900 tracking-tight truncate">
                    {activeTournament ? activeTournament.title : "Chưa chọn giải nào"}
                  </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {activeTournament && (
                    <span className="px-3 py-1 rounded-full bg-slate-100 text-[13px] font-bold text-slate-600 border border-slate-200 shrink-0">
                      Thể thức: {formatLabel(activeTournament.format)}
                    </span>
                  )}
                  {(activeBracket as any)?.aiSeeding?.enabled && (
                    <span
                      className="px-3 py-1 rounded-full bg-sky-50 text-[#0369a1] border border-sky-200 text-[13px] font-bold shrink-0 inline-flex items-center gap-1"
                      title={(activeBracket as any).aiSeeding.summary || "Đã phân nhóm hạt giống bằng AI theo ELO & phong độ"}
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>
                        AI Hạt Giống
                        {(activeBracket as any).aiSeeding.balanceScore
                          ? ` · Cân bằng ${(activeBracket as any).aiSeeding.balanceScore}%`
                          : ""}
                      </span>
                    </span>
                  )}

                  {activeBracket && !lotteryData && (
                    <button
                      type="button"
                      onClick={() => {
                        const r1 = activeBracket?.rounds?.[0]?.matches ?? [];
                        const pairs = r1
                          .filter((m: any) => m.status === "SCHEDULED" && m.teamA && m.teamB)
                          .map((m: any) => ({
                            matchId: m.matchId,
                            teamA: typeof m.teamA === "string" ? m.teamA : m.teamA?.name ?? "Đội A",
                            teamB: typeof m.teamB === "string" ? m.teamB : m.teamB?.name ?? "Đội B"
                          }));
                        const byes = r1
                          .filter((m: any) => m.status === "BYE" && m.bye)
                          .map((m: any) => typeof m.bye === "string" ? m.bye : m.bye?.name ?? "Đội Bye");
                        const groups = activeBracket?.groups ?? undefined;
                        if (pairs.length > 0 || byes.length > 0 || (groups && groups.length > 0)) {
                          setLotteryData({ pairs, byes, groups });
                        } else {
                          setVarNotice("Không tìm thấy cặp đấu vòng 1 để trình chiếu lại lễ bốc thăm.");
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[13px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                      title="Mở lại sân khấu lễ bốc thăm với rổ bóng xoay pha lê và nhạc hiệu"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>Xem Lại Lễ Bốc Thăm</span>
                    </button>
                  )}

                  {activeBracket && !lotteryData && (activeTournament?.status || "").toUpperCase() !== "COMPLETED" && (
                    <>
                      <button
                        type="button"
                        disabled={simulatingBusy}
                        onClick={async () => {
                          setSimulatingBusy(true);
                          try {
                            const res = await simulateTournamentResults(Number(activeTournament.id), true);
                            await fetchDbTournaments();
                            setVarNotice("" + (res.message || "Đã giả lập xong vòng tiếp theo"));
                          } catch (err: any) {
                            setVarNotice("" + (err?.message || "Không thể giả lập vòng tiếp theo."));
                          } finally {
                            setSimulatingBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0369a1] border border-sky-200 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{simulatingBusy ? "Đang giả lập..." : "Giả lập vòng tiếp"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={simulatingBusy}
                        onClick={async () => {
                          setSimulatingBusy(true);
                          try {
                            const res = await simulateTournamentResults(Number(activeTournament.id), false);
                            await fetchDbTournaments();
                            setVarNotice("" + (res.message || "Đã giả lập hoàn thành cả giải đấu"));
                          } catch (err: any) {
                            setVarNotice("" + (err?.message || "Không thể giả lập cả giải."));
                          } finally {
                            setSimulatingBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shadow-xs"
                      >
                        <Trophy className="w-3.5 h-3.5 text-amber-300" />
                        <span>Giả lập cả giải</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Thông báo kết quả/cảnh báo hiển thị ngay tại chỗ trong tab Nhánh Đấu */}
              {varNotice && (
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-[13px] ${
                  varNotice.startsWith("❌")
                    ? "bg-rose-50 border-rose-200 text-rose-900"
                    : "bg-sky-50 border-sky-200 text-sky-900"
                }`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle className={`w-4 h-4 shrink-0 ${
                      varNotice.startsWith("❌") ? "text-rose-600" : "text-[#0369a1]"
                    }`} />
                    <span className="font-bold">{varNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVarNotice(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                    title="Đóng thông báo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* SÂN KHẤU LỄ BỐC THĂM INLINE */}
              {lotteryData ? (
                <div id="draw-lottery-stage" className="animate-fade-in">
                  <DrawLotteryOverlay
                    inline
                    open={true}
                    tournamentTitle={activeTournament.title}
                    pairs={lotteryData.pairs}
                    byes={lotteryData.byes}
                    groups={lotteryData.groups}
                    format={activeTournament.format}
                    teams={activeTournament.teams}
                    seededTeams={previewSeededTeams}
                    onDone={async () => {
                      setLotteryData(null);
                      await fetchDbTournaments();
                      setVarNotice("Lễ bốc thăm đã hoàn tất thành công và lưu vào hệ thống");
                    }}
                  />
                </div>
              ) : !activeBracket ? (
                <div className="p-6 sm:p-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-sky-100 text-[#0369a1] mx-auto flex items-center justify-center">
                    <Trophy className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-slate-800">
                      {bracketCopy.emptyTitle}
                    </h4>
                    <p className="text-[13px] text-slate-500 max-w-lg mx-auto">
                      {confirmedCount(activeTournament) >= 2 && confirmedCount(activeTournament) < (activeTournament.totalTeams || 8)
                        ? `Hiện có ${confirmedCount(activeTournament)}/${activeTournament.totalTeams || 8} đội. Bạn vẫn có thể bốc thăm ngay: hệ thống tự động xếp suất miễn (BYE) cho hạt giống hoặc chia lượt nghỉ vòng tròn tối ưu.`
                        : bracketCopy.emptyDesc}
                    </p>
                  </div>

                  <div className="max-w-5xl mx-auto p-3.5 sm:p-4 rounded-xl bg-white border border-slate-200 space-y-3 text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-slate-700 flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-[#0369a1]" />
                        <span>Cách xác định hạt giống:</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAiSeedingEnabled(true)}
                          className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                            aiSeedingEnabled
                              ? "bg-[#0369a1] text-white border-[#0369a1]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Phân Nhóm Hạt Giống
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiSeedingEnabled(false)}
                          className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                            !aiSeedingEnabled
                              ? "bg-[#0369a1] text-white border-[#0369a1]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Theo Thứ Tự Đăng Ký
                        </button>
                      </div>
                    </div>

                    {aiSeedingEnabled && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                        {[
                          { id: "AI_COMBINED" as const, label: "Tổng hợp AI (ELO + Phong độ + Thành tích)" },
                          { id: "ELO" as const, label: "Theo Điểm ELO" },
                          { id: "FORM" as const, label: "Theo Phong Độ Gần Đây" },
                          { id: "ACHIEVEMENT" as const, label: "Theo Thành Tích Giải" },
                        ].map((crit) => (
                          <button
                            key={crit.id}
                            type="button"
                            onClick={() => setSeedingCriteria(crit.id)}
                            className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                              seedingCriteria === crit.id
                                ? "bg-sky-50 text-[#0369a1] border-[#0369a1]"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {crit.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {previewSeededTeams.length >= 2 && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-slate-800">
                            Bảng xếp hạt giống dự kiến ({previewSeededTeams.length}/{activeTournament.totalTeams || previewSeededTeams.length} đội)
                          </span>
                          {previewSeededTeams.length >= (activeTournament.totalTeams || 2) && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[13px] font-bold">
                              Đã đủ đội sẵn sàng bốc thăm
                            </span>
                          )}
                        </div>
                        {(() => {
                          const potNums = Array.from(new Set(previewSeededTeams.map((x: any) => x.pot))).sort((a: number, b: number) => a - b);
                          return (
                            <div
                              className={`grid grid-cols-1 gap-2.5 ${
                                potNums.length >= 4
                                  ? "sm:grid-cols-2 lg:grid-cols-4"
                                  : potNums.length === 2
                                  ? "sm:grid-cols-2"
                                  : ""
                              }`}
                            >
                              {potNums.map((pNum: number) => {
                                const groupTeams = previewSeededTeams.filter((x: any) => x.pot === pNum);
                                return (
                                  <div
                                    key={pNum}
                                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                                      <span className="text-[13px] font-bold text-[#0369a1]">
                                        {pNum === 1 && potNums.length > 1 ? `Nhóm ${pNum} (Hạt giống)` : `Nhóm ${pNum}`}
                                      </span>
                                      <span className="text-[13px] font-semibold text-slate-500">
                                        {groupTeams.length} đội
                                      </span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {groupTeams.map((st: any) => (
                                        <div
                                          key={st.name}
                                          className="p-2 rounded-lg bg-white border border-slate-200/90 space-y-0.5"
                                        >
                                          <div className="flex items-center justify-between gap-1.5">
                                            <span className="text-[13px] font-bold text-slate-900 truncate">
                                              <span className="font-mono text-[#0369a1] mr-1">#{st.seed}</span>
                                              {st.name}
                                            </span>
                                            <span className="font-mono text-[13px] font-bold text-slate-700 shrink-0">
                                              {st.elo}
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between gap-1 text-[13px] text-slate-500 font-mono">
                                            <span>{st.form ? st.form : "Chưa đá"}</span>
                                            <span>{st.record} ({st.winRate}%)</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {activeTournament.format === "GROUP_STAGE" && (
                    <div className="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 space-y-2 text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-slate-700">Quy mô mỗi bảng đấu:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { val: null as null, label: "Tự động" },
                            { val: 3 as const, label: "Bảng 3 đội" },
                            { val: 4 as const, label: "Bảng 4 đội" },
                          ].map((opt) => (
                            <button
                              key={String(opt.val)}
                              type="button"
                              onClick={() => setPreferredGroupSize(opt.val)}
                              className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                                preferredGroupSize === opt.val
                                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {(() => {
                        const n = confirmedCount(activeTournament);
                        const numG = preferredGroupSize
                          ? Math.max(n >= 4 ? 2 : 1, Math.min(8, Math.round(n / preferredGroupSize)))
                          : n >= 24 ? 8 : n >= 12 ? 4 : n >= 4 ? 2 : 1;
                        return (
                          <p className="text-[13px] text-slate-500">
                            Dự kiến: <strong className="text-[#0369a1]">{n} đội → {numG} bảng</strong> (~{Math.max(1, Math.round(n / numG))} đội/bảng)
                          </p>
                        );
                      })()}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    {siteConfig.roles.ORGANIZER.canDrawBracket ? (
                    <button
                      type="button"
                      disabled={isDrawingBracket}
                      onClick={async () => {
                        setIsDrawingBracket(true);
                        try {
                          const res = await drawTournamentBracket(
                            Number(activeTournament.id),
                            {
                              ...(activeTournament.format === "GROUP_STAGE" ? { groupSize: preferredGroupSize } : {}),
                              aiSeeding: aiSeedingEnabled,
                              seedingCriteria,
                            }
                          );
                          await fetchDbTournaments();
                          const r1 = res.bracket?.rounds?.[0]?.matches ?? [];
                          const pairs = r1
                            .filter((m: any) => m.status === "SCHEDULED" && m.teamA && m.teamB)
                            .map((m: any) => ({
                              matchId: m.matchId,
                              teamA: typeof m.teamA === "string" ? m.teamA : m.teamA?.name ?? "Đội A",
                              teamB: typeof m.teamB === "string" ? m.teamB : m.teamB?.name ?? "Đội B"
                            }));
                          const byes = r1
                            .filter((m: any) => m.status === "BYE" && m.bye)
                            .map((m: any) => typeof m.bye === "string" ? m.bye : m.bye?.name ?? "Đội Bye");
                          setLotteryData({ pairs, byes, groups: res.bracket?.groups });
                          setVarNotice("Đang diễn ra Lễ Bốc Thăm chia cặp đấu chính thức");
                        } catch (err: any) {
                          setVarNotice("" + (err?.message || "Chưa đủ đội xác nhận để bốc thăm. Hãy duyệt thêm đội ở tab Duyệt Đội."));
                        } finally {
                          setIsDrawingBracket(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isDrawingBracket ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Đang Bốc Thăm...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>{bracketCopy.drawBtn}</span>
                        </>
                      )}
                    </button>
                    ) : (
                      <span className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-semibold">
                        Ban Quản Trị đang tạm khoá quyền bốc thăm
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setBottomTab("teams")}
                      className="px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Users2 className="w-4 h-4 text-slate-600" />
                      <span>Quản Lý & Duyệt Đội ({confirmedCount(activeTournament)}/{activeTournament.totalTeams ?? "—"} Đội)</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {tournamentGroups.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-slate-100 rounded-xl border border-slate-200">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-slate-600" />
                        <span className="text-[13px] font-bold text-slate-800">
                          Giai Đoạn Giải Đấu:
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 p-1 bg-white rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setBracketStage("GROUPS")}
                          className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                            bracketStage === "GROUPS"
                              ? "bg-[#0369a1] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                          }`}
                        >
                          Giai Đoạn 1: Vòng Bảng ({tournamentGroups.length} Bảng)
                        </button>
                        <button
                          type="button"
                          onClick={() => setBracketStage("KNOCKOUT")}
                          className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                            bracketStage === "KNOCKOUT"
                              ? "bg-[#0369a1] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                          }`}
                        >
                          Giai Đoạn 2: Nhánh Knock-out
                        </button>
                      </div>
                    </div>
                  )}

                  {bracketStage === "GROUPS" && tournamentGroups.length > 0 ? (
                    <div className="space-y-4">
                      {/* Bộ chọn bảng đấu inline */}
                      <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[13px] font-bold text-slate-600 mr-1">Chọn bảng xem:</span>
                        <button
                          type="button"
                          onClick={() => setSelectedBracketGroup("ALL")}
                          className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                            selectedBracketGroup === "ALL"
                              ? "bg-[#0369a1] text-white border-[#0369a1]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Tất cả ({tournamentGroups.length} bảng)
                        </button>
                        {tournamentGroups.map((g: any) => {
                          const isActive = selectedBracketGroup === g.name;
                          return (
                            <button
                              key={g.name}
                              type="button"
                              onClick={() => setSelectedBracketGroup(g.name)}
                              className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                                isActive
                                  ? "bg-[#0369a1] text-white border-[#0369a1]"
                                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                              }`}
                            >
                              {g.name}
                            </button>
                          );
                        })}
                      </div>

                      <div className={`grid grid-cols-1 ${selectedBracketGroup === "ALL" ? "md:grid-cols-2" : ""} gap-4`}>
                        {tournamentGroups
                          .filter((g: any) => selectedBracketGroup === "ALL" || g.name === selectedBracketGroup)
                          .map((g, gi) => (
                          <div key={gi} className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                            <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                              <span className="font-bold text-[14px] text-slate-900 flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-[#0369a1]" />
                                {g.name}
                              </span>
                              <span className="text-[12px] font-semibold text-slate-500">
                                Top 2 vào Vòng Loại Trực Tiếp
                              </span>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[13px]">
                                <thead className="bg-slate-50/50 text-slate-500 font-semibold border-b border-slate-100">
                                  <tr>
                                    <th className="py-2 px-3"># Đội bóng</th>
                                    <th className="py-2 px-2 text-center">Trận</th>
                                    <th className="py-2 px-2 text-center">T - H - B</th>
                                    <th className="py-2 px-2 text-center">HS</th>
                                    <th className="py-2 px-3 text-right">Điểm</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {g.teams.map((tm, tmi) => (
                                    <tr key={tmi} className={tm.isAdvanced ? "bg-emerald-50/40" : ""}>
                                      <td className="py-2.5 px-3 font-semibold text-slate-900 flex items-center gap-1.5">
                                        <span className="w-4 text-center font-mono text-[12px] text-slate-400">{tmi + 1}</span>
                                        <span className="truncate max-w-[140px]">{tm.teamName}</span>
                                        {tm.isAdvanced && (
                                          <span className="text-[13px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold shrink-0">
                                            Đi tiếp
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-2 text-center text-slate-600">{tm.played}</td>
                                      <td className="py-2.5 px-2 text-center text-slate-600">{tm.won}-{tm.drawn}-{tm.lost}</td>
                                      <td className="py-2.5 px-2 text-center font-mono text-slate-600">{tm.gd > 0 ? `+${tm.gd}` : tm.gd}</td>
                                      <td className="py-2.5 px-3 text-right font-bold text-sky-900">{tm.points}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]">
                        <div className="flex items-center gap-2 text-sky-900 font-medium">
                          <Trophy className="w-4 h-4 text-sky-700 shrink-0" />
                          <span>Các đội nhất và nhì bảng đấu sẽ trực tiếp tiến vào vòng đấu loại trực tiếp Knock-out.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBracketStage("KNOCKOUT")}
                          className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold shrink-0 cursor-pointer shadow-xs transition-colors"
                        >
                          Xem Nhánh Đấu Knock-out →
                        </button>
                      </div>
                    </div>
                  ) : (() => {
                    const knockoutRounds = tournamentGroups.length > 0
                      ? activeBracket.rounds.filter((r: any) => !r.groupStage && !String(r.name || "").startsWith("Vòng Bảng"))
                      : activeBracket.rounds;
                    const roundsToRender = knockoutRounds.length > 0 ? knockoutRounds : activeBracket.rounds;
                    const firstRoundCount = Math.max(1, roundsToRender[0]?.matches?.length || 1);
                    const treeMinHeight = firstRoundCount >= 2 ? firstRoundCount * 156 : 160;
                    const hostPitch = pitches.find(
                      (p: any) => p?.name && activeTournament?.pitchName && p.name.trim().toLowerCase() === activeTournament.pitchName.trim().toLowerCase()
                    );
                    const hostTypes: string[] = Array.isArray(hostPitch?.pitchTypes) ? hostPitch.pitchTypes : [];

                    // Tu dong giai ma "Thang TK1", "Thang BK1"... sang ten doi thang that neu tran truoc da co winner
                    const matchWinnerMap: Record<string, string> = {};
                    const resolveTeamDisplay = (rawName?: string | null): string => {
                      let cur = String(rawName || "?").trim();
                      for (let hop = 0; hop < 4; hop++) {
                        if (!cur.startsWith("Thắng ")) break;
                        const refId = cur.slice("Thắng ".length).trim();
                        const resolved = matchWinnerMap[refId];
                        if (!resolved || resolved === cur) break;
                        cur = resolved;
                      }
                      return cur;
                    };
                    roundsToRender.forEach((rr: any) => {
                      (rr.matches || []).forEach((mm: any) => {
                        if (mm?.matchId && mm?.winner) {
                          matchWinnerMap[String(mm.matchId).trim()] = resolveTeamDisplay(mm.winner);
                        }
                      });
                    });

                    let selectedBracketMatch: { match: any; roundName: string } | null = null;
                    if (selectedBracketMatchId) {
                      for (const rr of roundsToRender) {
                        const found = (rr.matches || []).find((mm: any) => mm?.matchId === selectedBracketMatchId);
                        if (found) {
                          selectedBracketMatch = { match: found, roundName: rr.name || "Vòng loại trực tiếp" };
                          break;
                        }
                      }
                    }

                    return (
                    <div className="bg-slate-50 p-4 sm:p-6 rounded-2xl border border-slate-200 space-y-4">
                      {/* Thanh chuyển chế độ hiển thị Knock-out */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-bold text-slate-800">
                            Hiển thị vòng loại trực tiếp
                          </span>
                          <span className="text-[13px] text-slate-500">
                            · Bấm vào trận đấu để xem chi tiết
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
                          <button
                            type="button"
                            onClick={() => setKnockoutViewMode("TREE")}
                            className={`px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                              knockoutViewMode === "TREE"
                                ? "bg-[#0369a1] text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                            }`}
                          >
                            Cây Nhánh Đấu
                          </button>
                          <button
                            type="button"
                            onClick={() => setKnockoutViewMode("RESULTS")}
                            className={`px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                              knockoutViewMode === "RESULTS"
                                ? "bg-[#0369a1] text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                            }`}
                          >
                            Bảng Kết Quả
                          </button>
                        </div>
                      </div>

                      {selectedBracketMatch && (() => {
                        const dm = selectedBracketMatch.match;
                        const dispA = resolveTeamDisplay(dm.teamA?.name);
                        const dispB = resolveTeamDisplay(dm.teamB?.name);
                        const dmWinner = dm.winner ? resolveTeamDisplay(dm.winner) : null;
                        const isPlaceholderName = (n: string) =>
                          !n || n === "?" || n.startsWith("Thắng ") || n.startsWith("Nhất ") || n.startsWith("Nhì ");
                        const canEnterScore =
                          siteConfig.roles.ORGANIZER.canEditScore &&
                          dm.status !== "DONE" &&
                          dm.status !== "BYE" &&
                          !isPlaceholderName(dispA) &&
                          !isPlaceholderName(dispB);
                        const parts = String(dm.pitchName || "").split(" - ");
                        const subRaw = dm.subPitch || (parts.length > 1 ? parts[parts.length - 1] : "");
                        const subLabel = subRaw ? formatSubPitchBadge(subRaw, hostTypes) : "";
                        const mainPitch = parts.length > 1 ? parts.slice(0, -1).join(" - ") : dm.pitchName;
                        const scorers: any[] = Array.isArray(dm.scorers) ? dm.scorers : [];
                        const scorersA = scorers.filter((s: any) => s?.team === "A" || s?.teamName === dm.teamA?.name || s?.teamName === dispA);
                        const scorersB = scorers.filter((s: any) => s?.team === "B" || s?.teamName === dm.teamB?.name || s?.teamName === dispB);
                        const yellowCards: any[] = Array.isArray(dm.yellowCards) ? dm.yellowCards : [];
                        const redCards: any[] = Array.isArray(dm.redCards) ? dm.redCards : [];
                        const hasEvents = scorers.length > 0 || yellowCards.length > 0 || redCards.length > 0 || Boolean(dm.mvp) || Boolean(dm.note || dm.notes);

                        return (
                          <div className="rounded-2xl border border-[#0369a1]/30 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-mono text-[13px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                  {dm.matchId}
                                </span>
                                <span className="text-[14px] font-bold text-slate-900">
                                  {selectedBracketMatch.roundName}
                                </span>
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md text-[13px] font-bold ${
                                    dm.status === "DONE"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : dm.status === "LIVE"
                                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {dm.status === "DONE" ? "Đã kết thúc" : dm.status === "LIVE" ? "Đang đá" : "Chờ thi đấu"}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {canEnterScore && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUmpireMatchId(dm.matchId);
                                      setBottomTab("var_logs");
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors cursor-pointer"
                                  >
                                    Nhập tỷ số
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedBracketMatchId(null)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[13px] font-bold transition-colors cursor-pointer"
                                >
                                  Đóng
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[13px] text-slate-600 bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
                              <div>
                                <span className="text-slate-500">Ngày & Giờ: </span>
                                <span className="font-semibold text-slate-800">
                                  {dm.matchDate || "Chưa xếp ngày"}{dm.timeSlot ? ` · ${dm.timeSlot}` : ""}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">Sân thi đấu: </span>
                                <span className="font-semibold text-slate-800">
                                  {mainPitch || "Chưa gán sân"}{subLabel ? ` (${subLabel})` : ""}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">Trọng tài: </span>
                                <span className="font-semibold text-slate-800">
                                  {dm.refereeName || "Chưa phân công"}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-right">
                                <div className={`text-[15px] font-bold ${dmWinner === dispA ? "text-[#0369a1]" : "text-slate-900"}`}>
                                  {dispA}
                                </div>
                                {dmWinner === dispA && (
                                  <span className="text-[13px] font-semibold text-emerald-700">Đội thắng</span>
                                )}
                              </div>
                              <div className="px-4 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-[18px] font-bold text-slate-900 whitespace-nowrap">
                                {dm.status === "DONE" || dm.status === "LIVE" ? `${dm.scoreA ?? 0} - ${dm.scoreB ?? 0}` : "- : -"}
                              </div>
                              <div className="text-left">
                                <div className={`text-[15px] font-bold ${dmWinner === dispB ? "text-[#0369a1]" : "text-slate-900"}`}>
                                  {dispB}
                                </div>
                                {dmWinner === dispB && (
                                  <span className="text-[13px] font-semibold text-emerald-700">Đội thắng</span>
                                )}
                              </div>
                            </div>

                            {hasEvents ? (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
                                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                  <div className="font-bold text-slate-800">Cầu thủ ghi bàn</div>
                                  {scorers.length === 0 ? (
                                    <div className="text-slate-500">Không có ghi nhận bàn thắng chi tiết.</div>
                                  ) : (
                                    <div className="space-y-1 text-slate-700">
                                      {scorersA.length > 0 && (
                                        <div>
                                          <span className="font-semibold text-slate-900">{dispA}: </span>
                                          {scorersA.map((s: any) => `${s.playerName || s.name || "Cầu thủ"}${s.minute ? ` (${s.minute}')` : ""}`).join(", ")}
                                        </div>
                                      )}
                                      {scorersB.length > 0 && (
                                        <div>
                                          <span className="font-semibold text-slate-900">{dispB}: </span>
                                          {scorersB.map((s: any) => `${s.playerName || s.name || "Cầu thủ"}${s.minute ? ` (${s.minute}')` : ""}`).join(", ")}
                                        </div>
                                      )}
                                      {scorersA.length === 0 && scorersB.length === 0 && (
                                        <div>
                                          {scorers.map((s: any) => `${s.playerName || s.name || "Cầu thủ"}${s.minute ? ` (${s.minute}')` : ""}`).join(", ")}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                                  <div className="font-bold text-slate-800">Thẻ phạt, MVP & Ghi chú</div>
                                  {yellowCards.length > 0 && (
                                    <div className="text-amber-700">
                                      Thẻ vàng: {yellowCards.map((c: any) => `${c.playerName || c.name || c}${c.minute ? ` (${c.minute}')` : ""}`).join(", ")}
                                    </div>
                                  )}
                                  {redCards.length > 0 && (
                                    <div className="text-rose-700">
                                      Thẻ đỏ: {redCards.map((c: any) => `${c.playerName || c.name || c}${c.minute ? ` (${c.minute}')` : ""}`).join(", ")}
                                    </div>
                                  )}
                                  {dm.mvp && (
                                    <div className="text-emerald-700 font-semibold">
                                      Cầu thủ xuất sắc (MVP): {dm.mvp}
                                    </div>
                                  )}
                                  {(dm.note || dm.notes) && (
                                    <div className="text-slate-600">
                                      Ghi chú: {dm.note || dm.notes}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="text-[13px] text-slate-500">
                                {dm.status === "DONE"
                                  ? "Chưa ghi nhận chi tiết bàn thắng / thẻ phạt cho trận này."
                                  : "Trận đấu chưa diễn ra hoặc đang chờ cập nhật kết quả."}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {knockoutViewMode === "RESULTS" ? (
                        <div className="space-y-4">
                          {roundsToRender.map((r: any, ri: number) => (
                            <div key={ri} className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                              <div className={`px-4 py-2.5 border-b flex items-center justify-between ${
                                ri === roundsToRender.length - 1 ? "bg-amber-50/70 border-amber-200" : "bg-slate-50 border-slate-200"
                              }`}>
                                <span className={`text-[14px] font-bold ${
                                  ri === roundsToRender.length - 1 ? "text-amber-800" : "text-slate-900"
                                }`}>
                                  {r.name} ({r.matches.length} trận)
                                </span>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-[13px]">
                                  <thead className="bg-slate-50/60 text-slate-600 font-semibold border-b border-slate-100">
                                    <tr>
                                      <th className="py-2.5 px-4 w-24">Mã trận</th>
                                      <th className="py-2.5 px-4">Cặp đấu & Tỷ số</th>
                                      <th className="py-2.5 px-4 whitespace-nowrap">Ngày & Giờ</th>
                                      <th className="py-2.5 px-4 whitespace-nowrap">Sân con</th>
                                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Trạng thái</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {r.matches.map((m: any) => {
                                      if (m.status === "BYE" && m.bye) {
                                        return (
                                          <tr key={m.matchId} className="bg-amber-50/40">
                                            <td className="py-3 px-4 font-mono font-bold text-slate-500">{m.matchId}</td>
                                            <td className="py-3 px-4 font-bold text-amber-900" colSpan={3}>{m.bye.name}</td>
                                            <td className="py-3 px-4 text-right">
                                              <span className="inline-flex px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold">
                                                Miễn vòng
                                              </span>
                                            </td>
                                          </tr>
                                        );
                                      }
                                      const winner = m.winner ? resolveTeamDisplay(m.winner) : null;
                                      const nameA = resolveTeamDisplay(m.teamA?.name);
                                      const nameB = resolveTeamDisplay(m.teamB?.name);
                                      const shortDate = m.matchDate ? m.matchDate.split("-").slice(1).reverse().join("/") : "";
                                      const shortTime = m.timeSlot ? m.timeSlot.trim() : "";
                                      const parts = m.pitchName ? String(m.pitchName).split(" - ") : [];
                                      const subRaw = m.subPitch || (parts.length > 1 ? parts[parts.length - 1] : "");
                                      const subLabel = subRaw ? formatSubPitchBadge(subRaw, hostTypes) : "";
                                      const hasScore = m.status === "DONE" || m.status === "LIVE";
                                      return (
                                        <tr key={m.matchId} className="hover:bg-slate-50/70">
                                          <td className="py-3 px-4 font-mono font-bold text-slate-600">{m.matchId}</td>
                                          <td className="py-3 px-4">
                                            <div className="flex flex-wrap items-center gap-2 text-[14px]">
                                              <span className={winner === nameA ? "font-bold text-[#0369a1]" : m.teamA?.tbd && nameA.startsWith("Thắng ") ? "text-slate-500" : "font-semibold text-slate-800"}>
                                                {nameA}
                                              </span>
                                              <span className="px-2 py-0.5 rounded bg-slate-100 font-mono font-bold text-slate-900 text-[13px]">
                                                {hasScore ? `${m.scoreA ?? 0} - ${m.scoreB ?? 0}` : "vs"}
                                              </span>
                                              <span className={winner === nameB ? "font-bold text-[#0369a1]" : m.teamB?.tbd && nameB.startsWith("Thắng ") ? "text-slate-500" : "font-semibold text-slate-800"}>
                                                {nameB}
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                                            {shortDate || shortTime ? `${shortDate}${shortDate && shortTime ? " · " : ""}${shortTime}` : "Chưa xếp lịch"}
                                          </td>
                                          <td className="py-3 px-4 whitespace-nowrap">
                                            {subLabel ? (
                                              <span className="inline-flex px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] border border-sky-200 font-bold">
                                                {subLabel}
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                          <td className="py-3 px-4 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end gap-2">
                                              <span className={`inline-flex px-2.5 py-0.5 rounded-md font-bold ${
                                                m.status === "DONE"
                                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                  : m.status === "LIVE"
                                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                                  : "bg-slate-100 text-slate-600"
                                              }`}>
                                                {m.status === "DONE" ? "Đã kết thúc" : m.status === "LIVE" ? "Đang đá" : "Chờ thi đấu"}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => setSelectedBracketMatchId((prev) => (prev === m.matchId ? null : m.matchId))}
                                                className={`px-2.5 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                                                  selectedBracketMatchId === m.matchId
                                                    ? "bg-[#0369a1] text-white"
                                                    : "bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-[#0369a1]"
                                                }`}
                                              >
                                                {selectedBracketMatchId === m.matchId ? "Đang xem" : "Chi tiết"}
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="overflow-x-auto no-scrollbar pb-2">
                          <div className="flex gap-8 items-stretch min-w-max">
                            {roundsToRender.map((r: any, ri: number) => {
                              const nextRound = roundsToRender[ri + 1];
                              const hasConnectorToNext =
                                Boolean(nextRound) &&
                                r.matches.length >= 2 &&
                                nextRound.matches.length * 2 === r.matches.length;
                              return (
                                <div key={ri} className="w-[260px] shrink-0 flex flex-col">
                                  <div
                                    className={`text-[14px] font-bold text-center border-b pb-2 mb-4 ${
                                      ri === roundsToRender.length - 1
                                        ? "text-amber-700 border-amber-300"
                                        : "text-slate-700 border-slate-200"
                                    }`}
                                  >
                                    {r.name} ({r.matches.length})
                                  </div>

                                  <div
                                    className="flex-1 flex flex-col justify-around gap-4"
                                    style={{ minHeight: `${treeMinHeight}px` }}
                                  >
                                    {r.matches.map((m: any, mi: number) => {
                                      if (m.status === "BYE" && m.bye) {
                                        return (
                                          <div
                                            key={m.matchId}
                                            className="bg-amber-50 p-3 rounded-xl border border-amber-300 text-[14px] flex items-center justify-between"
                                          >
                                            <span className="font-bold text-amber-900 truncate">{m.bye.name}</span>
                                            <span className="text-[13px] font-bold text-amber-700 shrink-0">Miễn vòng</span>
                                          </div>
                                        );
                                      }
                                      const winner = m.winner ? resolveTeamDisplay(m.winner) : null;
                                      const shortDate = m.matchDate
                                        ? m.matchDate.split("-").slice(1).reverse().join("/")
                                        : "";
                                      const shortTime = m.timeSlot ? m.timeSlot.split("-")[0].trim() : "";
                                      const isTopOfPair = mi % 2 === 0;
                                      return (
                                        <div key={m.matchId} className="relative flex items-center">
                                          <div
                                            role="button"
                                            tabIndex={0}
                                            title="Bấm để xem chi tiết trận đấu"
                                            onClick={() => setSelectedBracketMatchId((prev) => (prev === m.matchId ? null : m.matchId))}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                setSelectedBracketMatchId((prev) => (prev === m.matchId ? null : m.matchId));
                                              }
                                            }}
                                            className={`w-full bg-white p-3.5 rounded-xl border text-[14px] space-y-2 shadow-xs cursor-pointer transition-colors hover:border-[#0369a1] hover:shadow-md ${
                                              selectedBracketMatchId === m.matchId
                                                ? "border-[#0369a1] ring-2 ring-[#0369a1]/25"
                                                : m.status === "DONE"
                                                ? "border-sky-300"
                                                : "border-slate-200"
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                                              <span className="font-mono text-[13px] font-bold text-slate-500 shrink-0">{m.matchId}</span>
                                              {(shortDate || shortTime) && (
                                                <span className="font-mono text-[13px] font-semibold text-[#0369a1] whitespace-nowrap">
                                                  {shortDate}{shortDate && shortTime ? " · " : ""}{shortTime}
                                                </span>
                                              )}
                                            </div>
                                            {[m.teamA, m.teamB].map((t: any, i: number) => {
                                              const dispName = resolveTeamDisplay(t?.name);
                                              const isStillPlaceholder = dispName.startsWith("Thắng ") || dispName.startsWith("Nhất ") || dispName.startsWith("Nhì ");
                                              return (
                                              <div
                                                key={i}
                                                className={`flex items-center justify-between gap-2 ${
                                                  winner === dispName
                                                    ? "font-bold text-[#0369a1]"
                                                    : winner && winner !== dispName
                                                    ? "text-slate-400"
                                                    : isStillPlaceholder
                                                    ? "text-slate-500"
                                                    : "text-slate-800 font-bold"
                                                }`}
                                              >
                                                <span className="truncate">{dispName}</span>
                                                <span className="font-mono font-bold shrink-0">
                                                  {m.status === "DONE" || m.status === "LIVE" ? (i === 0 ? m.scoreA : m.scoreB) : "-"}
                                                </span>
                                              </div>
                                              );
                                            })}
                                            {m.status !== "DONE" && m.pitchName && (() => {
                                              const parts = String(m.pitchName).split(" - ");
                                              const subRaw = m.subPitch || (parts.length > 1 ? parts[parts.length - 1] : "");
                                              const subLabel = subRaw ? formatSubPitchBadge(subRaw, hostTypes) : "";
                                              const mainPitch = parts.length > 1 ? parts.slice(0, -1).join(" - ") : m.pitchName;
                                              return (
                                                <div className="flex items-center justify-between gap-1.5 text-[13px] text-slate-500 pt-0.5">
                                                  <span className="truncate">{mainPitch}</span>
                                                  {subLabel && (
                                                    <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] border border-sky-200 font-bold shrink-0">
                                                      {subLabel}
                                                    </span>
                                                  )}
                                                </div>
                                              );
                                            })()}
                                          </div>

                                          {/* Đường nối nhánh đấu sang vòng kế tiếp */}
                                          {hasConnectorToNext && (
                                            <div
                                              aria-hidden="true"
                                              className={`pointer-events-none absolute -right-4 w-4 border-slate-300 ${
                                                isTopOfPair
                                                  ? "top-1/2 h-[calc(50%+36px)] border-t-2 border-r-2 rounded-tr-lg"
                                                  : "bottom-1/2 h-[calc(50%+36px)] border-b-2 border-r-2 rounded-br-lg"
                                              }`}
                                            />
                                          )}
                                          {ri > 0 && roundsToRender[ri - 1]?.matches?.length === r.matches.length * 2 && (
                                            <div
                                              aria-hidden="true"
                                              className="pointer-events-none absolute -left-4 top-1/2 w-4 border-t-2 border-slate-300"
                                            />
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 0: TỔNG QUAN & THÔNG TIN GIẢI ĐẤU ================= */}
          {bottomTab === "info" && activeTournament && (
            <div className="space-y-6 t-tab-enter">
              {/* Hero Banner / Header Thông Tin */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#0369a1]/10 text-[#0369a1] flex items-center justify-center shrink-0 border border-[#0369a1]/20">
                    <Trophy className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-bold text-sky-800">
                        {sportLabel(activeTournament.sportType)}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="text-[13px] font-bold text-slate-600">
                        {formatLabel(activeTournament.format)}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
                        (confirmedCount(activeTournament) >= (activeTournament.totalTeams ?? 16))
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : "bg-sky-100 text-[#0369a1] border border-sky-300"
                      }`}>
                        {(confirmedCount(activeTournament) >= (activeTournament.totalTeams ?? 16)) ? "Đã đủ đội" : "Đang mở đăng ký"}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {activeTournament.title}
                    </h3>
                    {activeTournament.description && (
                      <p className="text-[13px] text-slate-600 max-w-3xl">
                        {activeTournament.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Quick Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="px-3.5 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Sao Chép Link Đăng Ký</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(activeTournament)}
                    className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-700 text-[13px] font-bold border border-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Sửa Thông Tin</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowInlineChat((v) => !v)}
                    className={`px-3.5 py-2 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer border ${
                      showInlineChat
                        ? "bg-[#0369a1] text-white border-[#0369a1]"
                        : "bg-sky-50 hover:bg-sky-100 border-sky-300 text-[#0369a1]"
                    }`}
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{showInlineChat ? "Đóng Chat Giải" : "💬 Chat Giải Này"}</span>
                  </button>
                </div>
              </div>

              {/* Khung Chat Nội Bộ Giải Đấu (Inline cho Chủ Sân & Ban Tổ Chức) */}
              {showInlineChat && activeTournament && (
                <div className="p-4 rounded-xl bg-slate-50 border border-sky-200 space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                    <div>
                      <h3 className="text-[14px] font-bold text-slate-900 flex items-center gap-1.5">
                        <MessageCircle className="w-4 h-4 text-[#0369a1]" />
                        <span>Kênh Trao Đổi Nội Bộ: {activeTournament.title}</span>
                      </h3>
                      <p className="text-[13px] text-slate-500">
                        Trao đổi trực tiếp với các Đội Trưởng và Cầu Thủ tham gia giải đấu này
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-sky-100 text-sky-900 text-[13px] font-bold">
                      {user?.role === "OWNER" ? "Chủ Sân / BTC" : "Ban Tổ Chức"}
                    </span>
                  </div>
                  <div className="h-[420px] overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <CommunityChat
                      user={user}
                      channel={`tournament_${activeTournament.id}`}
                      channelName={`Giải: ${activeTournament.title}`}
                      channelDesc={`Kênh thảo luận nội bộ giải đấu ${activeTournament.title}`}
                    />
                  </div>
                </div>
              )}

              {/* Section: Tiến độ đăng ký & Bộ chuyển trạng thái vận hành */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Tiến độ đăng ký */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-slate-600 font-bold">Tiến độ tuyển quân:</span>
                    <span className="font-bold text-slate-900 font-mono text-sm">
                      {confirmedCount(activeTournament)}/{activeTournament.totalTeams ?? "—"} đội
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-colors duration-300"
                      style={{
                        width: `${
                          activeTournament.totalTeams
                            ? Math.min(100, Math.round((confirmedCount(activeTournament) / activeTournament.totalTeams) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[13px] text-slate-500">
                    <span>Tỷ lệ lấp đầy: {activeTournament.totalTeams ? Math.round((confirmedCount(activeTournament) / activeTournament.totalTeams) * 100) : 0}%</span>
                    <span className="font-bold text-emerald-700">
                      {(confirmedCount(activeTournament) >= (activeTournament.totalTeams ?? 16)) ? "Chốt danh sách" : "Tiếp tục nhận đơn"}
                    </span>
                  </div>
                </div>

                {/* Chuyển trạng thái vận hành giải — đồng bộ với badge trên thanh điều hướng */}
                {(() => {
                  const rawSt = (activeTournament.status || "OPEN").toUpperCase();
                  const effectiveSt = rawSt === "COMPLETED" || rawSt === "FINISHED"
                    ? "COMPLETED"
                    : rawSt === "ONGOING" || Boolean(activeBracket)
                    ? "ONGOING"
                    : "OPEN";
                  const stLabel = effectiveSt === "COMPLETED"
                    ? "Đã kết thúc"
                    : effectiveSt === "ONGOING"
                    ? "Đang diễn ra"
                    : "Đang mở đăng ký";
                  return (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-slate-700">Trạng thái vận hành giải đấu:</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold border ${
                          effectiveSt === "COMPLETED"
                            ? "bg-slate-100 text-slate-700 border-slate-200"
                            : effectiveSt === "ONGOING"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-sky-50 text-[#0369a1] border-sky-200"
                        }`}>
                          {stLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { code: "OPEN", label: "Mở đăng ký" },
                          { code: "ONGOING", label: "Đang diễn ra" },
                          { code: "COMPLETED", label: "Đã kết thúc" },
                        ].map((st) => {
                          const isCurrent = effectiveSt === st.code;
                          const lockOpenAfterDraw = st.code === "OPEN" && Boolean(activeBracket);
                          return (
                            <button
                              key={st.code}
                              type="button"
                              disabled={statusBusy || isCurrent || lockOpenAfterDraw}
                              onClick={() => handleSwitchTournamentStatus(st.code as "OPEN" | "ONGOING" | "COMPLETED")}
                              title={lockOpenAfterDraw ? "Giải đã bốc thăm chia nhánh, không thể quay lại mở đăng ký" : undefined}
                              className={`py-2 px-2.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer border text-center disabled:cursor-not-allowed ${
                                isCurrent
                                  ? "bg-[#0369a1] text-white border-[#0369a1] shadow-xs"
                                  : lockOpenAfterDraw
                                  ? "bg-slate-100 text-slate-400 border-slate-200"
                                  : "bg-white hover:bg-slate-100 text-slate-700 border-slate-300"
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section: Thông số chi tiết giải đấu (KPI Cards Grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Lệ phí tham gia</span>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {formatMoney(activeTournament.entryFee ?? 0)}/đội
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Tổng quỹ thưởng</span>
                  <p className="text-base font-bold font-mono text-sky-800">
                    {formatMoney(activeTournament.prizePool ?? 0)}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Cụm sân đăng cai</span>
                  <p className="text-base font-bold text-slate-900 truncate">
                    {activeTournament.pitchName ?? activeTournament.location ?? "Chưa xếp sân"}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[13px] text-slate-500 font-medium">Ban Tổ Chức</span>
                  <p className="text-base font-bold text-slate-900 truncate">
                    {activeTournament.organizerEmail || "Ban Tổ Chức đối tác"}
                  </p>
                </div>
              </div>

              {/* Section: Timeline Lịch trình */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Hạn nộp hồ sơ đăng ký:</span>
                  <span className="text-[13px] font-bold text-slate-900 font-mono">
                    {formatDate(activeTournament.registrationDeadline)}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Ngày khai mạc (Khởi tranh):</span>
                  <span className="text-[13px] font-bold text-emerald-700 font-mono">
                    {formatDate(activeTournament.startDate)}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[13px] text-slate-600 font-medium">Ngày bế mạc (Dự kiến):</span>
                  <span className="text-[13px] font-bold text-slate-900 font-mono">
                    {formatDate(activeTournament.endDate)}
                  </span>
                </div>
              </div>
            </div>
          )}
          {/* ================= TAB 1: DUYỆT ĐỘI & ĐĂNG KÝ ================= */}
  {bottomTab === "teams" && activeTournament && (
  <div className="space-y-5 t-tab-enter">
    {/* Header & Quick stats */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-md bg-[#0369a1]/10 text-[#0369a1] flex items-center justify-center font-bold">
          <Users2 className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-[14px] font-bold text-slate-900">
            Quản Lý &amp; Duyệt Đội ({confirmedCount(activeTournament)}/{activeTournament.totalTeams ?? "—"} đội)
          </h4>
          <p className="text-[13px] text-slate-500">
            {activeTournament.format === "GROUP_STAGE"
              ? "Thể thức Chia bảng & Knockout — nên đủ 8, 12 hoặc 16 đội để chia bảng đều."
              : activeTournament.format === "ROUND_ROBIN"
              ? "Thể thức Vòng tròn tính điểm — tối thiểu 3 đội để xếp lịch đá lượt."
              : "Thể thức Loại trực tiếp — bốc thăm tự động theo nhánh (ưu tiên 4, 8, 16 đội)."}
          </p>
        </div>
      </div>

      {isMyTournament && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowAddTeamForm(true)}
          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>+ Thêm Đội Thủ Công</span>
        </button>
      </div>
      )}
    </div>

    {/* Popup Thêm Đội Thủ Công (portal lên body, z-[120]) */}
    {isMyTournament &&
      showAddTeamForm &&
      typeof document !== "undefined" &&
      createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto t-backdrop-in"
          onClick={() => setShowAddTeamForm(false)}
        >
          <div
            onClick={(ev) => ev.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden t-modal-in"
          >
            <div className="shrink-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-emerald-600" />
                  <span>Thêm Đội Thủ Công</span>
                </h3>
                <p className="text-[13px] text-slate-500 mt-0.5">
                  Đội được thêm tay sẽ tự động đánh dấu đã hoàn thành lệ phí
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddTeamForm(false)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-emerald-50/30">
        {manualTeamErrors.quota && (
          <div className="p-2.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[13px] font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{manualTeamErrors.quota}</span>
          </div>
        )}

        {/* Bước 1: Kiểm tra CLB của người đại diện theo SĐT / Email */}
        <div className="p-3 rounded-lg bg-white border border-emerald-200 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-slate-800">Kiểm tra CLB của người đại diện:</span>
            <input
              type="text"
              value={repLookupContact}
              onChange={(e) => setRepLookupContact(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleLookupRepClubs();
                }
              }}
              placeholder="Nhập SĐT hoặc Email người đại diện"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={handleLookupRepClubs}
              disabled={lookingUpClub}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[13px] font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {lookingUpClub ? "Đang tìm..." : "Kiểm Tra CLB"}
            </button>
          </div>
          {repLookupResult.checked && (
            <div className="text-[13px]">
              {!repLookupResult.found ? (
                <p className="text-slate-600">Chưa tìm thấy tài khoản khớp SĐT/Email này. Bạn vẫn có thể nhập tay thông tin bên dưới.</p>
              ) : repLookupResult.clubs.length === 0 ? (
                <p className="text-amber-800 font-semibold">
                  Tài khoản {repLookupResult.userName || repLookupResult.userEmail} hiện chưa có CLB nào. Bạn có thể nhập tay thông tin đội bên dưới.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <p className="font-bold text-emerald-800">
                    Tìm thấy {repLookupResult.clubs.length} CLB của {repLookupResult.userName || repLookupResult.userEmail} — bấm để chọn nhanh:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {repLookupResult.clubs.map((clb) => (
                      <button
                        key={clb.id}
                        type="button"
                        onClick={() => handleSelectRepClub(clb)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-bold text-[13px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>{clb.name}</span>
                        <span className="text-emerald-700 font-normal">({clb.memberCount} thành viên)</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <input
              type="text"
              value={addTeamForm.teamName}
              onChange={(e) => setAddTeamForm({ ...addTeamForm, teamName: e.target.value })}
              placeholder="Tên Đội Bóng (FC) *"
              className={`w-full px-3 py-2 rounded-lg border bg-white text-[13px] text-slate-900 font-bold focus:outline-none focus:ring-2 ${
                manualTeamErrors.teamName && addTeamForm.teamName ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300 focus:ring-emerald-500'
              }`}
            />
            {manualTeamErrors.teamName && addTeamForm.teamName && (
              <p className="mt-1 text-[13px] font-semibold text-rose-600 leading-tight">
                {manualTeamErrors.teamName}
              </p>
            )}
          </div>
          <div>
            <input
              type="text"
              value={addTeamForm.captainName}
              onChange={(e) => setAddTeamForm({ ...addTeamForm, captainName: e.target.value })}
              placeholder="Họ tên người liên hệ / đội trưởng"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <input
              type="tel"
              value={addTeamForm.captainPhone}
              onChange={(e) => setAddTeamForm({ ...addTeamForm, captainPhone: e.target.value })}
              placeholder="Số ĐT / Zalo (10 số)"
              className={`w-full px-3 py-2 rounded-lg border bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 ${
                manualTeamErrors.captainPhone && addTeamForm.captainPhone ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300 focus:ring-emerald-500'
              }`}
            />
            {manualTeamErrors.captainPhone && addTeamForm.captainPhone && (
              <p className="mt-1 text-[13px] font-semibold text-rose-600 leading-tight">
                {manualTeamErrors.captainPhone}
              </p>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={25}
                value={addTeamForm.memberCount}
                onChange={(e) => setAddTeamForm({ ...addTeamForm, memberCount: Number(e.target.value) })}
                placeholder="Quân số (5-25)"
                className={`w-24 px-3 py-2 rounded-lg border bg-white text-[13px] text-slate-900 focus:outline-none focus:ring-2 ${
                  manualTeamErrors.memberCount ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300 focus:ring-emerald-500'
                }`}
              />
              <button
                type="button"
                onClick={handleAddManualTeam}
                disabled={addingTeam || !isManualTeamValid}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1 cursor-pointer"
              >
                {addingTeam ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Lưu Đội</span>
              </button>
            </div>
            {manualTeamErrors.memberCount && (
              <p className="mt-1 text-[13px] font-semibold text-rose-600 leading-tight">
                {manualTeamErrors.memberCount}
              </p>
            )}
          </div>
        </div>

        {/* Danh sách cầu thủ (từ CLB + Thêm cầu thủ ngoài) */}
        <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-slate-800">
              Danh sách cầu thủ dự giải ({manualRoster.length} người — có thể thêm cầu thủ ngoài):
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={extraPlayerInput}
              onChange={(e) => setExtraPlayerInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddExtraManualPlayer();
                }
              }}
              placeholder="Nhập tên cầu thủ ngoài / tăng cường"
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              onClick={handleAddExtraManualPlayer}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[13px] font-bold cursor-pointer"
            >
              + Thêm Cầu Thủ Ngoài
            </button>
          </div>
          {manualRoster.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {manualRoster.map((playerName, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-800 text-[13px] font-semibold"
                >
                  <span>{playerName}</span>
                  <button
                    type="button"
                    onClick={() => setManualRoster((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer ml-0.5"
                    title="Xóa cầu thủ"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
            </div>
          </div>
        </div>,
        document.body
      )}

    {/* Tóm tắt gọn khi cả 2 mục chờ duyệt & chờ lệ phí đều trống */}
    {!pendingLoading &&
      pendingTeams.length === 0 &&
      (activeTournament.teams ?? []).filter((z: any) => z.registrationStatus === "PENDING_PAYMENT").length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[13px] text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Chờ duyệt hồ sơ: <strong className="text-slate-900">0</strong></span>
            <span>Chờ xác nhận lệ phí: <strong className="text-slate-900">0</strong></span>
            <span>Lệ phí: <strong className="text-slate-900">{formatMoney(activeTournament.entryFee ?? 0)}/đội</strong></span>
          </div>
          {isMyTournament && (
            <button
              type="button"
              onClick={() => loadPendingTeams(Number(activeTournament.id))}
              className="text-[13px] text-[#0369a1] hover:underline flex items-center gap-1 font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Làm mới</span>
            </button>
          )}
        </div>
      )}

    {/* PHÂN MỤC 1: ĐỘI ĐĂNG KÝ MỚI CHỜ DUYỆT HỒ SƠ (chỉ bung khi đang tải hoặc có đội chờ) */}
    {(pendingLoading || pendingTeams.length > 0) && (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-600" />
          <h5 className="text-[14px] font-bold text-slate-900">
            1. Đội Đăng Ký Chờ Duyệt Hồ Sơ
          </h5>
          <span className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${
            pendingTeams.length > 0 ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600"
          }`}>
            {pendingTeams.length} đội
          </span>
        </div>
        <button
          type="button"
          onClick={() => loadPendingTeams(Number(activeTournament.id))}
          disabled={pendingLoading}
          className="text-[13px] text-sky-700 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${pendingLoading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {pendingLoading ? (
        <div className="p-4 text-center text-[13px] text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
          Đang nạp danh sách đội chờ duyệt…
        </div>
      ) : pendingTeams.length === 0 ? (
        <p className="text-[13px] text-slate-500 px-1">
          Không có hồ sơ nào đang chờ duyệt.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pendingTeams.map((pt) => (
            <div
              key={pt.teamName}
              className="p-3.5 rounded-lg border border-amber-300 bg-amber-50/50 flex flex-col justify-between gap-3 shadow-2xs"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h6 className="text-[14px] font-bold text-slate-900 truncate">{pt.teamName}</h6>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-800 text-[12px] font-bold shrink-0">
                    Chờ duyệt đơn
                  </span>
                </div>
                <p className="text-[13px] text-slate-600">
                  Đại diện: <strong>{pt.captainName}</strong> • {pt.memberCount || 12} cầu thủ
                </p>
                <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-slate-500">
                  {pt.captainPhone && (
                    <a href={`tel:${pt.captainPhone}`} className="text-sky-700 hover:underline flex items-center gap-1">
                      <span>📞 {pt.captainPhone}</span>
                    </a>
                  )}
                  {pt.captainEmail && <span>✉️ {pt.captainEmail}</span>}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-amber-200/60">
                <button
                  type="button"
                  onClick={() => handleApprove(Number(activeTournament.id), pt.teamName)}
                  disabled={pendingBusy}
                  className="flex-1 py-1.5 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Duyệt Vào Giải</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(Number(activeTournament.id), pt.teamName)}
                  disabled={pendingBusy}
                  className="py-1.5 px-3 rounded-md border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-[13px] font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Từ Chối</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
    )}

    {/* PHÂN MỤC 2: ĐỘI CHỜ XÁC NHẬN LỆ PHÍ (chỉ bung khi có đội chờ) */}
    {(activeTournament.teams ?? []).filter((z: any) => z.registrationStatus === "PENDING_PAYMENT").length > 0 && (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-sky-700" />
          <h5 className="text-[14px] font-bold text-slate-900">
            2. Đội Chờ Xác Nhận Thu Lệ Phí
          </h5>
          <span className="px-2 py-0.5 rounded-full text-[12px] font-bold bg-sky-100 text-sky-800">
            {(activeTournament.teams ?? []).filter((z: any) => z.registrationStatus === "PENDING_PAYMENT").length} đội
          </span>
        </div>
        <span className="text-[13px] text-slate-500 font-semibold">
          Lệ phí: {formatMoney(activeTournament.entryFee ?? 0)}/đội
        </span>
      </div>

      {(activeTournament.teams ?? []).filter((z: any) => z.registrationStatus === "PENDING_PAYMENT").length === 0 ? (
        <p className="text-[13px] text-slate-500 px-1">
          Không có đội nào đang chờ xác nhận lệ phí.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(activeTournament.teams ?? [])
            .filter((z: any) => z.registrationStatus === "PENDING_PAYMENT")
            .map((tm: any) => (
              <div
                key={tm.teamName}
                className="p-3.5 rounded-lg border border-sky-300 bg-sky-50/50 flex flex-col justify-between gap-3 shadow-2xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h6 className="text-[14px] font-bold text-slate-900 truncate">{tm.teamName}</h6>
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-800 text-[12px] font-bold shrink-0">
                      Chờ đóng phí
                    </span>
                  </div>
                  <p className="text-[13px] text-slate-600">
                    Đại diện: <strong>{tm.captainName || "—"}</strong> • {tm.memberCount || 12} cầu thủ
                  </p>
                  <p className="text-[13px] text-slate-500">
                    SĐT: {tm.captainPhone ? <a href={`tel:${tm.captainPhone}`} className="text-sky-700 hover:underline">{tm.captainPhone}</a> : "—"}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-sky-200">
                  <button
                    type="button"
                    onClick={() => handleConfirmTeamFee(activeTournament.id, tm.teamName)}
                    disabled={confirmingTeamFee === tm.teamName}
                    className="flex-1 py-1.5 px-3 rounded-md bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {confirmingTeamFee === tm.teamName ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Xác Nhận Đã Thu Phí</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(activeTournament.id, tm.teamName)}
                    disabled={pendingBusy}
                    className="py-1.5 px-3 rounded-md border border-slate-300 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[13px] font-bold transition-colors cursor-pointer"
                  >
                    Huỷ
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
    )}

    {/* PHÂN MỤC 3: DANH SÁCH ĐỘI ĐÃ VÀO GIẢI CHÍNH THỨC */}
    <div className="space-y-2.5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-emerald-600" />
          <h5 className="text-[14px] font-bold text-slate-900">
            3. Danh Sách Đội Đã Vào Giải Chính Thức (Sẵn Sàng Bốc Thăm)
          </h5>
          <span className="px-2 py-0.5 rounded-full text-[12px] font-bold bg-emerald-100 text-emerald-800">
            {(activeTournament.teams ?? []).filter((z: any) => z.registrationStatus !== "PENDING_PAYMENT").length} đội
          </span>
        </div>
        <div className="flex items-center gap-2">
          {(() => {
            const cap = activeTournament.totalTeams || 8;
            const confirmedTeams = (activeTournament.teams ?? []).filter((z: any) => z.registrationStatus !== "PENDING_PAYMENT");
            const manualCount = confirmedTeams.filter((z: any) => !z.simulated).length;
            const simCount = confirmedTeams.filter((z: any) => !!z.simulated).length;
            const remaining = Math.max(0, cap - confirmedTeams.length);

            return (
              <>
                {!isMyTournament ? (
                  <span className="text-[13px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                    Chỉ xem
                  </span>
                ) : remaining > 0 ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await fillSimulatedTeams(Number(activeTournament.id), remaining);
                      await fetchDbTournaments();
                      setVarNotice(`Đã bổ sung ${remaining} đội ngẫu nhiên cho đủ ${cap} đội theo yêu cầu. Giữ nguyên ${manualCount} đội thủ công của bạn!`);
                    }}
                    className="text-[13px] font-bold px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                    title={`Thêm đúng ${remaining} đội ngẫu nhiên cho đủ ${cap} đội quy mô giải. Giữ nguyên 100% các đội thủ công đã nhập.`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Điền Ngẫu Nhiên ({remaining} đội còn lại)</span>
                  </button>
                ) : (
                  <span className="text-[13px] font-bold px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>Đã đủ {cap} đội</span>
                  </span>
                )}

                {simCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await clearSimulatedTeams(Number(activeTournament.id));
                      await fetchDbTournaments();
                      setVarNotice(`Đã dọn dẹp các đội ngẫu nhiên, giữ lại ${manualCount} đội thủ công.`);
                    }}
                    className="text-[13px] font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
                    title="Xoá các đội ngẫu nhiên giả lập, giữ nguyên các đội thủ công bạn đã tạo"
                  >
                    Dọn Đội Ngẫu Nhiên
                  </button>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {(activeTournament.teams ?? []).filter((z: any) => z.registrationStatus !== "PENDING_PAYMENT").length === 0 ? (
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-center text-[13px] text-slate-500">
          Chưa có đội nào được xác nhận chính thức. Hãy duyệt các đội đăng ký ở mục 1 hoặc thêm đội thủ công ở trên.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(activeTournament.teams ?? [])
            .filter((z: any) => z.registrationStatus !== "PENDING_PAYMENT")
            .map((tm: any, idx: number) => {
              const isEditingThisTeam = editingRosterTeam === tm.teamName;
              const isReplacingThisTeam = replacingTeamName === tm.teamName;
              const isConfirmingAction = confirmingTeamAction?.teamName === tm.teamName;
              const hasBracket = !!activeBracket;
              const isForfeited = tm.registrationStatus === "FORFEITED";
              return (
                <div
                  key={tm.teamName}
                  className={`p-3.5 rounded-lg border flex flex-col gap-2.5 shadow-2xs ${
                    isForfeited ? "border-rose-200 bg-rose-50/40" : "border-slate-300 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold text-[13px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-[14px] font-bold truncate ${isForfeited ? "text-rose-700 line-through" : "text-slate-900"}`}>
                          {tm.teamName}
                        </p>
                        <p className="text-[13px] text-slate-500 truncate">
                          {tm.captainName ? `${tm.captainName} · ` : ""}{tm.memberCount || 12} cầu thủ
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenRosterEdit(tm)}
                        className="px-2.5 py-1 rounded text-[13px] font-bold bg-sky-50 hover:bg-sky-100 text-[#0369a1] border border-sky-200 cursor-pointer transition-colors"
                      >
                        {isEditingThisTeam ? "Đóng" : "Cầu thủ"}
                      </button>
                      {isForfeited ? (
                        <span className="px-2 py-0.5 rounded text-[13px] font-bold bg-rose-100 text-rose-700">
                          Bỏ cuộc (0-3)
                        </span>
                      ) : tm.simulated ? (
                        <span className="px-2 py-0.5 rounded text-[13px] font-bold bg-slate-100 text-slate-600">
                          Ngẫu nhiên
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[13px] font-bold bg-emerald-100 text-emerald-800">
                          Thủ công
                        </span>
                      )}

                      {!isMyTournament ? null : !hasBracket ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReplacingTeamName(null);
                            setEditingRosterTeam(null);
                            setConfirmingTeamAction(
                              isConfirmingAction && confirmingTeamAction?.type === "withdraw"
                                ? null
                                : { teamName: tm.teamName, type: "withdraw" }
                            );
                          }}
                          className="px-2.5 py-1 rounded text-[13px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer transition-colors"
                          title="Rút đội khỏi giải trước khi bốc thăm"
                        >
                          Rút đội
                        </button>
                      ) : !isForfeited ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenReplaceTeam(tm)}
                            className="px-2.5 py-1 rounded text-[13px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer transition-colors"
                            title="Thế chỗ đội mới vào đúng vị trí nhánh đấu hiện tại"
                          >
                            {isReplacingThisTeam ? "Đóng" : "Thế chỗ"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplacingTeamName(null);
                              setEditingRosterTeam(null);
                              setConfirmingTeamAction(
                                isConfirmingAction && confirmingTeamAction?.type === "forfeit"
                                  ? null
                                  : { teamName: tm.teamName, type: "forfeit" }
                              );
                            }}
                            className="px-2.5 py-1 rounded text-[13px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer transition-colors"
                            title="Xử thua 0-3 các trận chưa đá của đội này"
                          >
                            Bỏ cuộc 0-3
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {/* Xác nhận inline Rút đội / Bỏ cuộc 0-3 */}
                  {isConfirmingAction && confirmingTeamAction && (
                    <div className="pt-2.5 border-t border-rose-200 bg-rose-50/70 p-3 rounded-lg flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-rose-900">
                        {confirmingTeamAction.type === "withdraw"
                          ? `Xác nhận rút "${tm.teamName}" khỏi giải? Slot trống sẽ mở lại để nhận đội mới.`
                          : `Xử thua 0-3 toàn bộ trận chưa đá của "${tm.teamName}" và đẩy đối thủ đi tiếp?`}
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmingTeamAction(null)}
                          disabled={teamActionBusy}
                          className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[13px] font-bold cursor-pointer"
                        >
                          Huỷ
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmTeamAction}
                          disabled={teamActionBusy}
                          className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {teamActionBusy ? "Đang xử lý..." : "Xác nhận"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Form inline Thế chỗ đội giữ nguyên vị trí nhánh đấu */}
                  {isReplacingThisTeam && (
                    <div className="pt-2.5 border-t border-amber-200 space-y-2.5 bg-amber-50/60 p-3 rounded-lg">
                      <p className="text-[13px] font-bold text-amber-900">
                        Thế chỗ cho "{tm.teamName}" (giữ nguyên vị trí nhánh đấu & lịch thi đấu)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={replaceNewName}
                          onChange={(e) => setReplaceNewName(e.target.value)}
                          placeholder="Tên đội mới *"
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                        />
                        <input
                          type="text"
                          value={replaceCaptainName}
                          onChange={(e) => setReplaceCaptainName(e.target.value)}
                          placeholder="Tên đội trưởng"
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                        />
                        <input
                          type="text"
                          value={replaceCaptainPhone}
                          onChange={(e) => setReplaceCaptainPhone(e.target.value)}
                          placeholder="SĐT liên hệ"
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReplacingTeamName(null)}
                          className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[13px] font-bold cursor-pointer"
                        >
                          Huỷ
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSubmitReplaceTeam(tm.teamName)}
                          disabled={teamActionBusy}
                          className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {teamActionBusy ? "Đang lưu..." : "Lưu Đội Thế Chỗ"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Form Inline sửa danh sách cầu thủ của đội */}
                  {isEditingThisTeam && (
                    <div className="pt-2.5 border-t border-slate-200 space-y-2.5 bg-slate-50 p-3 rounded-lg">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[13px] font-bold text-slate-700 block mb-1">Đội trưởng</label>
                          <input
                            type="text"
                            value={rosterCaptainName}
                            onChange={(e) => setRosterCaptainName(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="text-[13px] font-bold text-slate-700 block mb-1">SĐT liên hệ</label>
                          <input
                            type="text"
                            value={rosterCaptainPhone}
                            onChange={(e) => setRosterCaptainPhone(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[13px] font-bold text-slate-700 block mb-1">
                          Danh sách cầu thủ (phân tách bằng dấu phẩy):
                        </label>
                        <textarea
                          rows={2}
                          value={rosterMemberNames}
                          onChange={(e) => setRosterMemberNames(e.target.value)}
                          placeholder="VD: Nguyễn Văn A, Trần Văn B, Lê Hoàng C"
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[13px] text-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingRosterTeam(null)}
                          className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[13px] font-bold cursor-pointer"
                        >
                          Huỷ
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveRoster(tm.teamName)}
                          disabled={savingRoster}
                          className="px-3 py-1 rounded bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingRoster ? "Đang lưu..." : "Lưu Danh Sách"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  </div>
)}

{/* ================= TAB 2: MỜI GIẢI QUA EMAIL ================= */}
{bottomTab === "invites" && activeTournament && (
  <div className="space-y-5 t-tab-enter">
    {/* Header Tab */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-md bg-amber-500/10 text-amber-700 flex items-center justify-center font-bold">
          <Mail className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-[14px] font-bold text-slate-900">
            Quyền Tham Gia & Mời Đội Qua Email ({activeTournament.title})
          </h4>
          <p className="text-[13px] text-slate-500">
            Cấu hình mở công khai hoặc giới hạn giải kín, gửi thư mời và cấp quyền nộp đơn cho các đội
          </p>
        </div>
      </div>
    </div>

    {/* Khối 1: Chọn Chế Độ Tham Gia */}
    <div className="space-y-2.5">
      <label className="text-[13px] font-bold text-slate-700 block">
        Chọn Thể Thức Tham Gia Giải Đấu:
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleSaveAccess("PUBLIC")}
          disabled={accessBusy || joinMode === "PUBLIC"}
          className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
            joinMode === "PUBLIC"
              ? "border-emerald-500 bg-emerald-50/70 shadow-xs"
              : "border-slate-300 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <Unlock className={`w-4 h-4 ${joinMode === "PUBLIC" ? "text-emerald-700" : "text-slate-400"}`} />
            <span className="text-[14px] font-bold text-slate-900">Công Khai (Mở Tự Do)</span>
          </div>
          <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
            Mọi cầu thủ và đội bóng trên nền tảng đều có thể xem thông tin và nộp đơn đăng ký tham gia giải.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSaveAccess("INVITE_ONLY")}
          disabled={accessBusy || joinMode === "INVITE_ONLY"}
          className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
            joinMode === "INVITE_ONLY"
              ? "border-amber-500 bg-amber-50/70 shadow-xs"
              : "border-slate-300 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <Lock className={`w-4 h-4 ${joinMode === "INVITE_ONLY" ? "text-amber-800" : "text-slate-400"}`} />
            <span className="text-[14px] font-bold text-slate-900">Giải Kín (Chỉ Mời Qua Email)</span>
          </div>
          <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
            Chỉ những email được Ban Tổ Chức thêm vào danh sách bên dưới mới có quyền nộp đơn đăng ký.
          </p>
        </button>
      </div>
    </div>

    {/* Khối 2: Tiện ích Sao Chép Link Đăng Ký Trực Tiếp */}
    <div className="p-3.5 rounded-lg border border-slate-300 bg-white space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-slate-800 flex items-center gap-1.5">
          <ExternalLink className="w-4 h-4 text-[#0369a1]" />
          Đường Dẫn Đăng Ký Trực Tiếp Cho Đội Bóng:
        </span>
        <span className="text-[12px] text-slate-500">Gửi qua Zalo/Facebook cho đội trưởng</span>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="text"
          readOnly
          value={`${typeof window !== "undefined" ? window.location.origin : ""}/tournaments/register?tournamentId=${activeTournament.id}`}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-mono text-[13px] text-slate-700 outline-none"
        />
        <button
          type="button"
          onClick={handleCopyInviteLink}
          className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
        >
          {copiedInviteLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copiedInviteLink ? "Đã Sao Chép" : "Sao Chép Link"}</span>
        </button>
      </div>
    </div>

    {/* Khối 3: Gửi Thư Mời Email & Quản Lý Danh Sách Mời */}
    <div className="space-y-3">
      <div className="border border-slate-300 bg-white rounded-lg p-4 space-y-3">
        <h5 className="text-[14px] font-bold text-slate-900 flex items-center gap-1.5">
          <Send className="w-4 h-4 text-amber-700" />
          Gửi Thư Mời Mới Qua Email
        </h5>
        <div className="space-y-2">
          <div>
            <label className="text-[13px] font-bold text-slate-700 block mb-1">
              Địa chỉ email đội bóng / đội trưởng:
            </label>
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="Nhập email (ví dụ: fc1@gmail.com, captain2@gmail.com... phân tách bằng dấu phẩy)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-mono text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
            />
            <span className="text-[12px] text-slate-500 mt-0.5 block">
              * Có thể nhập nhiều email cùng lúc, phân tách bằng dấu phẩy (,) hoặc khoảng trắng.
            </span>
          </div>

          <div>
            <label className="text-[13px] font-bold text-slate-700 block mb-1">
              Lời nhắn gửi kèm trong thư mời:
            </label>
            <textarea
              rows={2}
              value={inviteCustomNote}
              onChange={(e) => setInviteCustomNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1]"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={handleAddInvite}
              disabled={accessBusy || !inviteInput.trim()}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[13px] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shadow-xs"
            >
              {accessBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Gửi Thư Mời Email</span>
            </button>
          </div>
        </div>
      </div>

      {/* Danh sách email đã được cấp quyền mời */}
      <div className="space-y-2">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <span className="text-[14px] font-bold text-slate-900 flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-sky-700" />
            Danh Sách Email Đã Được Cấp Quyền Tham Gia ({inviteEmails.length})
          </span>
          {joinMode === "INVITE_ONLY" && (
            <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
              Đang áp dụng giải kín
            </span>
          )}
        </div>

        {inviteEmails.length === 0 ? (
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-900 text-[13px] leading-relaxed">
            Chưa có email nào trong danh sách mời. Khi giải ở chế độ <strong>“Chỉ mời qua email”</strong>, đội bóng cần đăng nhập đúng một email trong danh sách này để được nộp đơn.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {inviteEmails.map((em) => (
              <div
                key={em}
                className="p-2.5 rounded-lg border border-slate-300 bg-white flex items-center justify-between gap-2 shadow-2xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono text-[13px] font-bold text-slate-900 truncate" title={em}>
                    {em}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveInvite(em)}
                  disabled={accessBusy}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                  title={`Gỡ lời mời ${em}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  </div>
)}


{/* TAB CONTENT: TỔ TRỌNG TÀI */}
 {bottomTab === "referees" && (
 <div className="space-y-4 t-tab-enter">
 {!activeTournament ? (
 <p className="text-sm text-slate-500 py-4 text-center">Vui lòng chọn một giải đấu để quản lý tổ trọng tài.</p>
 ) : (
 <>
 <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
 <div className="flex items-center justify-between">
 <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
 <ShieldCheck className="w-4 h-4 text-[#0369a1]" />
 Thêm Trọng Tài / Giám Sát Mới
 </h4>
 <span className="text-[13px] font-bold text-slate-500">
 Hiện có: {referees.length} người
 </span>
 </div>
 <form
 onSubmit={(e) => {
 e.preventDefault();
 handleAddReferee(Number(activeTournament.id));
 }}
 className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
 >
 <input
 type="text"
 required
 value={refName}
 onChange={(e) => setRefName(e.target.value)}
 placeholder="Họ tên trọng tài *"
 className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-bold text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 <input
 type="text"
 value={refPhone}
 onChange={(e) => setRefPhone(e.target.value)}
 placeholder="Số điện thoại"
 className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 <input
 type="email"
 value={refEmail}
 onChange={(e) => setRefEmail(e.target.value)}
 placeholder="Email liên hệ"
 className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 <CustomSelect
 value={refNotes}
 onChange={(e) => setRefNotes(e.target.value)}
 className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-bold text-slate-800 focus:outline-none focus:border-[#0369a1] cursor-pointer"
 >
 <option value="Trọng tài chính">Trọng tài chính</option>
 <option value="Trọng tài biên">Trọng tài biên</option>
 <option value="Trọng tài bàn / Giám sát">Trọng tài bàn / Giám sát</option>
 <option value="Tổ Y tế / Hậu cần">Tổ Y tế / Hậu cần</option>
 </CustomSelect>
 <button
 type="submit"
 disabled={refBusy || !refName.trim()}
 className="px-4 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
 >
 <UserPlus className="w-4 h-4" />
 <span>{refBusy ? "Đang thêm..." : "Thêm Trọng Tài"}</span>
 </button>
 </form>
 </div>

 {refLoading ? (
 <p className="text-[13px] text-slate-500 py-4 text-center">Đang tải danh sách trọng tài...</p>
 ) : referees.length === 0 ? (
 <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-[13px] text-slate-500">
 Chưa có trọng tài nào trong giải này. Hãy thêm trọng tài ở khung trên để phân công bắt chính các trận đấu.
 </div>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
 {referees.map((ref) => (
 <div
 key={ref.id}
 className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3"
 >
 <div className="min-w-0 space-y-0.5">
 <div className="flex items-center gap-2 flex-wrap">
 <p className="text-[14px] font-bold text-slate-900">{ref.name}</p>
 {ref.notes && (
 <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[13px] font-bold">
 {ref.notes}
 </span>
 )}
 </div>
 <p className="text-[13px] text-slate-500 font-mono">
 {ref.phone || "Chưa có SĐT"} {ref.email ? `· ${ref.email}` : ""}
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleRemoveReferee(Number(activeTournament.id), ref.id)}
 disabled={refBusy}
 className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 text-[13px] font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1"
 >
 <X className="w-3.5 h-3.5" />
 <span>Xoá</span>
 </button>
 </div>
 ))}
 </div>
 )}
 </>
 )}
 </div>
 )}

 {/* TAB CONTENT: THÔNG BÁO BAN TỔ CHỨC (BROADCAST) */}
 {bottomTab === "broadcast" && (
 <div className="space-y-4 t-tab-enter">
 {!activeTournament ? (
 <p className="text-sm text-slate-500 py-4 text-center">Vui lòng chọn một giải đấu để gửi thông báo.</p>
 ) : (
 <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
 <div>
 <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
 <Megaphone className="w-4 h-4 text-[#0369a1]" />
 Phát Thông Báo Toàn Giải: {activeTournament.title}
 </h4>
 <p className="text-[13px] text-slate-500 mt-0.5">
 Gửi thông báo trực tiếp lên chuông ứng dụng và Email cho tất cả đội trưởng & cầu thủ tham gia giải.
 </p>
 </div>

 <div className="space-y-1.5">
 <span className="text-[13px] font-bold text-slate-600 block">Chọn mẫu thông báo nhanh:</span>
 <div className="flex flex-wrap gap-2">
 {[
 {
 label: "Mời họp kỹ thuật & Bốc thăm",
 title: `[BTC ${activeTournament.title}] Thông báo họp kỹ thuật & bốc thăm chia nhánh`,
 content: `Ban Tổ Chức trân trọng kính mời Đội trưởng các đội bóng tham dự buổi họp kỹ thuật và bốc thăm chia nhánh giải ${activeTournament.title} tại ${activeTournament.pitchName || "sân thi đấu"}. Vui lòng có mặt đúng giờ để xác nhận danh sách cầu thủ.`,
 },
 {
 label: "Đã công bố Lịch thi đấu",
 title: `[BTC ${activeTournament.title}] Chính thức công bố Lịch thi đấu & Tổ trọng tài`,
 content: `Lịch thi đấu chính thức của giải ${activeTournament.title} đã được cập nhật trên hệ thống. Đề nghị các đội bóng kiểm tra giờ bóng lăn, cụm sân và có mặt trước trận đấu tối thiểu 15 phút để làm thủ tục.`,
 },
 {
 label: "Tạm hoãn / Đổi giờ do thời tiết",
 title: `[KHẨN - ${activeTournament.title}] Thông báo điều chỉnh giờ thi đấu do thời tiết`,
 content: `Do điều kiện thời tiết không thuận lợi, Ban Tổ Chức xin thông báo tạm hoãn và điều chỉnh khung giờ các lượt trận hôm nay tại ${activeTournament.pitchName || "cụm sân"}. Lịch đá bù đã được cập nhật trực tiếp trên bảng nhánh đấu.`,
 },
 ].map((tpl) => (
 <button
 key={tpl.label}
 type="button"
 onClick={() => {
 setBroadcastTitle(tpl.title);
 setBroadcastContent(tpl.content);
 }}
 className="px-3 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 hover:border-sky-300 text-slate-700 hover:text-sky-800 text-[13px] font-bold transition-colors cursor-pointer"
 >
 + {tpl.label}
 </button>
 ))}
 </div>
 </div>

 <form
 onSubmit={(e) => {
 e.preventDefault();
 handleSendBroadcast();
 }}
 className="space-y-3"
 >
 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-700 block">Tiêu đề thông báo *</label>
 <input
 type="text"
 required
 value={broadcastTitle}
 onChange={(e) => setBroadcastTitle(e.target.value)}
 placeholder="VD: Thông báo lịch họp kỹ thuật & công bố nhánh đấu"
 className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-[14px] font-bold text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>

 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-700 block">Nội dung chi tiết *</label>
 <textarea
 rows={4}
 required
 value={broadcastContent}
 onChange={(e) => setBroadcastContent(e.target.value)}
 placeholder="Nhập nội dung thông báo gửi tới các đội trưởng và cầu thủ"
 className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-[14px] text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>

 <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
 <label className="inline-flex items-center gap-2 text-[13px] font-bold text-slate-700 cursor-pointer">
 <input
 type="checkbox"
 checked={broadcastSendEmail}
 onChange={(e) => setBroadcastSendEmail(e.target.checked)}
 className="w-4 h-4 rounded accent-[#0369a1]"
 />
 <span>Đồng thời gửi Email cho các cầu thủ đã được mời tham gia giải</span>
 </label>

 <button
 type="submit"
 disabled={!siteConfig.roles.ORGANIZER.canBroadcast || broadcastBusy || !broadcastTitle.trim() || !broadcastContent.trim()}
 className="px-5 py-2.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-2"
 >
 <Megaphone className="w-4 h-4" />
 <span>
   {!siteConfig.roles.ORGANIZER.canBroadcast
     ? "Đang tạm khoá phát thông báo"
     : broadcastBusy
     ? "Đang phát thông báo..."
     : "Phát Thông Báo Ngay"}
 </span>
 </button>
 </div>
 </form>
 </div>
 )}
 </div>
 )}

{/* TAB CONTENT: KẾT QUẢ & VUA PHÁ LƯỚI (đọc từ goal_events) */}
 {bottomTab === "var_logs" && (
 <div className="space-y-5 t-tab-enter">
 {/* KHỐI NHẬP KẾT QUẢ THỦ CÔNG INLINE */}
 {(activeTournament?.status || "").toUpperCase() !== "COMPLETED" && (
   <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
     <div className="flex flex-wrap items-center justify-between gap-2">
       <div>
         <h4 className="text-[15px] font-bold text-slate-900">
           Nhập Kết Quả Trận Đấu Thủ Công
         </h4>
         <p className="text-[13px] text-slate-500">
           Chọn trận đấu đang chờ, nhập tỷ số và lưu trực tiếp để cập nhật nhánh đấu & bảng xếp hạng.
         </p>
       </div>
       <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[13px] font-bold text-slate-700">
         {umpireMatches.filter((m: any) => m.status !== "DONE").length} trận chờ nhập
       </span>
     </div>

     {(() => {
       const pendingScoreMatches = umpireMatches.filter((m: any) => m.status !== "DONE");
       if (pendingScoreMatches.length === 0) {
         return (
           <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-[13px] text-slate-600">
             {activeBracket
               ? "Hiện không có trận đấu nào đang chờ nhập tỷ số (tất cả trận đã có cặp đều đã hoàn tất hoặc chưa xác định đủ 2 đội ở vòng sau)."
               : "Giải đấu chưa bốc thăm chia nhánh nên chưa có trận đấu để nhập kết quả."}
           </div>
         );
       }

       const roundOptions: string[] = Array.from(
         new Set<string>(pendingScoreMatches.map((m: any) => String(m.roundName || "Vòng đấu")))
       );
       const activeFilter =
         scoreRoundFilter === "ALL" || roundOptions.includes(scoreRoundFilter)
           ? scoreRoundFilter
           : "ALL";
       const filteredMatches =
         activeFilter === "ALL"
           ? pendingScoreMatches
           : pendingScoreMatches.filter((m: any) => String(m.roundName || "Vòng đấu") === activeFilter);

       const pageSize = 6;
       const totalPages = Math.max(1, Math.ceil(filteredMatches.length / pageSize));
       const safePage = Math.min(scorePage, totalPages);
       const visibleMatches = filteredMatches.slice((safePage - 1) * pageSize, safePage * pageSize);

       return (
         <div className="space-y-3">
           {/* Hàng lọc ngắn gọn theo vòng đấu */}
           <div className="flex flex-wrap items-center gap-1.5">
             <button
               type="button"
               onClick={() => { setScoreRoundFilter("ALL"); setScorePage(1); }}
               className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                 activeFilter === "ALL"
                   ? "bg-[#0369a1] text-white border-[#0369a1]"
                   : "bg-white text-slate-700 border-slate-200 hover:bg-sky-50"
               }`}
             >
               Tất cả ({pendingScoreMatches.length})
             </button>
             {roundOptions.map((rName) => {
               const cnt = pendingScoreMatches.filter((m: any) => String(m.roundName || "Vòng đấu") === rName).length;
               const isSel = activeFilter === rName;
               return (
                 <button
                   key={rName}
                   type="button"
                   onClick={() => { setScoreRoundFilter(rName); setScorePage(1); }}
                   className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                     isSel
                       ? "bg-[#0369a1] text-white border-[#0369a1]"
                       : "bg-white text-slate-700 border-slate-200 hover:bg-sky-50"
                   }`}
                 >
                   {rName} ({cnt})
                 </button>
               );
             })}
           </div>

           {umpireMsg && (
             <p className="text-[13px] font-bold text-[#0369a1] bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
               {umpireMsg}
             </p>
           )}

           {/* Danh sách nhập tỷ số từng dòng gọn gàng */}
           <div className="space-y-2">
             {visibleMatches.map((pm: any) => {
               const sc = rowScores[pm.matchId] ?? { a: pm.scoreA ?? 0, b: pm.scoreB ?? 0 };
               const isSheetOpen = showMatchSheet && umpireMatchId === pm.matchId;
               const shortDate = pm.matchDate ? pm.matchDate.split("-").slice(1).reverse().join("/") : "Chưa xếp lịch";
               return (
                 <div key={pm.matchId} className="rounded-xl bg-white border border-slate-200 p-3 space-y-2.5">
                   <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                     <div className="flex items-center gap-2 text-[13px] shrink-0">
                       <span className="font-mono font-bold text-[#0369a1]">{pm.matchId}</span>
                       <span className="text-slate-400">·</span>
                       <span className="text-slate-600 font-medium">{shortDate}</span>
                     </div>

                     <div className="flex-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 min-w-0">
                       <div className="flex items-center justify-end gap-2 min-w-0">
                         <span className="text-[14px] font-bold text-slate-900 truncate text-right">
                           {pm.teamA?.name}
                         </span>
                         <input
                           type="number"
                           min={0}
                           value={sc.a}
                           onChange={(e) => {
                             const v = Math.max(0, Number(e.target.value) || 0);
                             setRowScores((prev) => ({ ...prev, [pm.matchId]: { a: v, b: sc.b } }));
                           }}
                           className="w-14 px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-center font-mono text-[14px] font-bold text-slate-900 shrink-0"
                         />
                       </div>

                       <span className="font-mono text-[13px] font-bold text-slate-400">-</span>

                       <div className="flex items-center justify-start gap-2 min-w-0">
                         <input
                           type="number"
                           min={0}
                           value={sc.b}
                           onChange={(e) => {
                             const v = Math.max(0, Number(e.target.value) || 0);
                             setRowScores((prev) => ({ ...prev, [pm.matchId]: { a: sc.a, b: v } }));
                           }}
                           className="w-14 px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 text-center font-mono text-[14px] font-bold text-slate-900 shrink-0"
                         />
                         <span className="text-[14px] font-bold text-slate-900 truncate">
                           {pm.teamB?.name}
                         </span>
                       </div>
                     </div>

                     <div className="flex items-center justify-end gap-2 shrink-0">
                       <button
                         type="button"
                         onClick={() => {
                           if (isSheetOpen) {
                             setShowMatchSheet(false);
                           } else {
                             setUmpireMatchId(pm.matchId);
                             setShowMatchSheet(true);
                           }
                         }}
                         className={`px-2.5 py-1.5 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${
                           isSheetOpen
                             ? "bg-sky-50 text-[#0369a1] border-sky-300"
                             : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                         }`}
                       >
                         {isSheetOpen ? "Ẩn biên bản" : "+ Biên bản"}
                       </button>
                       <button
                         type="button"
                         disabled={umpireBusy}
                         onClick={async () => {
                           setUmpireMatchId(pm.matchId);
                           await saveUmpireScore(pm, sc.a, sc.b);
                         }}
                         className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold cursor-pointer transition-colors disabled:opacity-50"
                       >
                         {umpireBusy && umpireMatchId === pm.matchId ? "Đang lưu..." : "Lưu KQ"}
                       </button>
                     </div>
                   </div>

                   {isSheetOpen && (
                     <div className="pt-3 border-t border-slate-100 space-y-3">
                       <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                         <label className="text-[13px] text-slate-600 space-y-1">
                           <span className="block font-semibold">Thẻ vàng {pm.teamA?.name}</span>
                           <input type="number" min={0} value={yellowCardsA} onChange={(e) => setYellowCardsA(Math.max(0, Number(e.target.value) || 0))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[13px]" />
                         </label>
                         <label className="text-[13px] text-slate-600 space-y-1">
                           <span className="block font-semibold">Thẻ vàng {pm.teamB?.name}</span>
                           <input type="number" min={0} value={yellowCardsB} onChange={(e) => setYellowCardsB(Math.max(0, Number(e.target.value) || 0))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[13px]" />
                         </label>
                         <label className="text-[13px] text-slate-600 space-y-1">
                           <span className="block font-semibold">Cầu thủ xuất sắc (MVP)</span>
                           <input type="text" value={mvpPlayer} onChange={(e) => setMvpPlayer(e.target.value)} placeholder="Tên cầu thủ" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[13px]" />
                         </label>
                         <label className="text-[13px] text-slate-600 space-y-1">
                           <span className="block font-semibold">Ghi chú trọng tài</span>
                           <input type="text" value={matchNotes} onChange={(e) => setMatchNotes(e.target.value)} placeholder="Ví dụ: Đá luân lưu 4-3" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[13px]" />
                         </label>
                       </div>

                       <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                         <p className="text-[13px] font-bold text-slate-700">Cầu thủ ghi bàn / Kiến tạo</p>
                         <div className="flex flex-wrap items-center gap-2">
                           <CustomSelect
                             value={newScorerTeam}
                             onChange={(e) => setNewScorerTeam(e.target.value as "A" | "B")}
                             className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px] font-semibold"
                           >
                             <option value="A">{pm.teamA?.name}</option>
                             <option value="B">{pm.teamB?.name}</option>
                           </CustomSelect>
                           <input
                             type="text"
                             value={newScorerName}
                             onChange={(e) => setNewScorerName(e.target.value)}
                             list="umpire-roster-datalist"
                             placeholder="Tên cầu thủ ghi bàn"
                             className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px]"
                           />
                           <datalist id="umpire-roster-datalist">
                             {(newScorerTeam === "A" ? umpireRosterOptions.A : umpireRosterOptions.B).map((pName) => (
                               <option key={pName} value={pName} />
                             ))}
                           </datalist>
                           <input
                             type="number"
                             min={0}
                             value={newScorerGoals}
                             onChange={(e) => setNewScorerGoals(Math.max(0, Number(e.target.value) || 0))}
                             className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-center text-[13px]"
                             title="Số bàn thắng"
                           />
                           <span className="text-[13px] text-slate-500">bàn</span>
                           <button
                             type="button"
                             onClick={handleAddScorerRow}
                             className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[13px] font-bold cursor-pointer"
                           >
                             + Thêm
                           </button>
                         </div>
                         {scorerRows.length > 0 && (
                           <div className="flex flex-wrap gap-1.5 pt-1">
                             {scorerRows.map((sr, sIdx) => (
                               <span
                                 key={sIdx}
                                 className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[13px] font-semibold text-slate-700"
                               >
                                 <span>{sr.playerName} ({sr.teamName}): {sr.goals}⚽</span>
                                 <button
                                   type="button"
                                   onClick={() => handleRemoveScorerRow(sIdx)}
                                   className="text-rose-600 font-bold cursor-pointer"
                                 >
                                   ×
                                 </button>
                               </span>
                             ))}
                           </div>
                         )}
                       </div>
                     </div>
                   )}
                 </div>
               );
             })}
           </div>

           {totalPages > 1 && (
             <div className="flex items-center justify-between pt-1 text-[13px]">
               <span className="text-slate-500 font-medium">
                 Trang {safePage}/{totalPages} ({filteredMatches.length} trận)
               </span>
               <div className="flex items-center gap-1.5">
                 <button
                   type="button"
                   disabled={safePage <= 1}
                   onClick={() => setScorePage((p) => Math.max(1, p - 1))}
                   className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                 >
                   Trước
                 </button>
                 <button
                   type="button"
                   disabled={safePage >= totalPages}
                   onClick={() => setScorePage((p) => Math.min(totalPages, p + 1))}
                   className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                 >
                   Sau
                 </button>
               </div>
             </div>
           )}
         </div>
       );
     })()}
   </div>
 )}

 <div>
 <p className="text-[14px] font-bold text-slate-500 mb-2">
 Kết quả đã ghi nhận ({doneMatches.length})
 </p>
 {doneMatches.length === 0 ? (
 <p className="text-[14px] text-slate-500">Chưa có trận nào kết thúc.</p>
 ) : (
 <div className="space-y-2">
 {doneMatches.map((m: any) => {
 const isExpanded = expandedDoneMatchId === m.matchId;
 const scorersA = (m.scorers || []).filter((s: any) => s.teamName === m.teamA);
 const scorersB = (m.scorers || []).filter((s: any) => s.teamName === m.teamB);
 const hostPitch = pitches.find(
   (p: any) => p?.name && activeTournament?.pitchName && p.name.trim().toLowerCase() === activeTournament.pitchName.trim().toLowerCase()
 );
 const hostTypes: string[] = Array.isArray(hostPitch?.pitchTypes) ? hostPitch.pitchTypes : [];
 const pParts = m.pitchName ? String(m.pitchName).split(" - ") : [];
 const subRaw = m.subPitch || (pParts.length > 1 ? pParts[pParts.length - 1] : "");
 const subLabel = subRaw ? formatSubPitchBadge(subRaw, hostTypes) : "";
 return (
 <div
 key={m.matchId}
 className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-[14px]"
 >
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="font-mono text-slate-500 shrink-0">{m.matchId}</span>
 <span className="font-bold text-slate-800 truncate">
 {m.teamA} <span className="font-mono text-sky-700 px-1.5 py-0.5 rounded bg-sky-100">{m.scoreA} - {m.scoreB}</span> {m.teamB}
 </span>
 {m.mvpPlayer && (
 <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[13px] font-bold">
 MVP: {m.mvpPlayer}
 </span>
 )}
 </div>
 <div className="flex items-center gap-2 shrink-0">
 <span className="font-mono text-slate-500 text-[13px]">
 {m.matchDate ? m.matchDate.split("-").reverse().join("/") : "—"}
 </span>
 <button
 type="button"
 onClick={() => setExpandedDoneMatchId(isExpanded ? null : m.matchId)}
 className={`px-2.5 py-1 rounded-lg border text-[13px] font-bold transition-colors cursor-pointer ${
 isExpanded
   ? "bg-[#0369a1] text-white border-[#0369a1]"
   : "bg-white hover:bg-sky-50 text-[#0369a1] border-sky-200"
 }`}
 >
 {isExpanded ? "Ẩn chi tiết" : "Chi tiết"}
 </button>
 <button
 type="button"
 onClick={() => handleUndoMatch(m.matchId)}
 disabled={umpireBusy}
 className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-1"
 >
 <RotateCcw className="w-3.5 h-3.5" />
 <span>Huỷ KQ</span>
 </button>
 </div>
 </div>

 {isExpanded && (
   <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3 text-[13px]">
     <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 text-slate-600">
       <div className="flex flex-wrap items-center gap-2">
         <span className="font-bold text-[#0369a1]">{m.roundName}</span>
         <span>·</span>
         <span>{m.matchDate ? m.matchDate.split("-").reverse().join("/") : "Chưa xếp ngày"}</span>
         {m.timeSlot && <span>· {m.timeSlot}</span>}
       </div>
       <div className="flex flex-wrap items-center gap-2">
         {subLabel && (
           <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] border border-sky-200 font-bold">
             {subLabel}
           </span>
         )}
         {m.refereeName && (
           <span className="text-slate-700 font-semibold">
             Trọng tài: {m.refereeName}
           </span>
         )}
       </div>
     </div>

     <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
       <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
         <p className="font-bold text-slate-900">
           {m.teamA} ({m.scoreA} bàn)
         </p>
         {scorersA.length > 0 ? (
           <ul className="space-y-0.5 text-slate-700">
             {scorersA.map((s: any, idx: number) => (
               <li key={idx}>
                 <strong>{s.playerName}</strong> ({s.goals} bàn{s.assists > 0 ? `, ${s.assists} kiến tạo` : ""})
               </li>
             ))}
           </ul>
         ) : (
           <p className="text-slate-500">Chưa ghi nhận cầu thủ ghi bàn.</p>
         )}
         {(m.yellowCardsA > 0 || m.redCardsA > 0) && (
           <p className="text-slate-600 pt-1">
             Thẻ phạt: {m.yellowCardsA > 0 ? `${m.yellowCardsA} thẻ vàng` : ""} {m.redCardsA > 0 ? `${m.redCardsA} thẻ đỏ` : ""}
           </p>
         )}
       </div>

       <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
         <p className="font-bold text-slate-900">
           {m.teamB} ({m.scoreB} bàn)
         </p>
         {scorersB.length > 0 ? (
           <ul className="space-y-0.5 text-slate-700">
             {scorersB.map((s: any, idx: number) => (
               <li key={idx}>
                 <strong>{s.playerName}</strong> ({s.goals} bàn{s.assists > 0 ? `, ${s.assists} kiến tạo` : ""})
               </li>
             ))}
           </ul>
         ) : (
           <p className="text-slate-500">Chưa ghi nhận cầu thủ ghi bàn.</p>
         )}
         {(m.yellowCardsB > 0 || m.redCardsB > 0) && (
           <p className="text-slate-600 pt-1">
             Thẻ phạt: {m.yellowCardsB > 0 ? `${m.yellowCardsB} thẻ vàng` : ""} {m.redCardsB > 0 ? `${m.redCardsB} thẻ đỏ` : ""}
           </p>
         )}
       </div>
     </div>

     {(m.mvpPlayer || m.notes || m.winner) && (
       <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-slate-700">
         <div className="flex flex-wrap items-center gap-3">
           <span>
             Kết quả: <strong className="text-[#0369a1]">{m.winner ? `${m.winner} thắng` : "Hòa"}</strong>
           </span>
           {m.mvpPlayer && (
             <span>
               Cầu thủ xuất sắc: <strong className="text-amber-700">{m.mvpPlayer}</strong>
             </span>
           )}
         </div>
         {m.notes && <span className="text-slate-600">Ghi chú: {m.notes}</span>}
       </div>
     )}
   </div>
 )}
 </div>
 );
 })}
 </div>
 )}
 </div>

 <div>
 <p className="text-[14px] font-bold text-slate-500 mb-2">
 Vua phá lưới giải ({topScorers.length})
 </p>
 {topScorers.length === 0 ? (
 <p className="text-[14px] text-slate-500">
 Chưa có dữ liệu cầu thủ ghi bàn. Khi nhập kết quả ở nhánh đấu, danh sách ghi bàn sẽ hiển thị tại đây.
 </p>
 ) : (
 <div className="space-y-2">
 {topScorers.map((s: any, idx: number) => (
 <div
 key={`${s.playerName}-${s.teamName}`}
 className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-[14px]"
 >
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="w-6 h-6 rounded-full bg-[#0369a1] text-white font-bold text-[14px] flex items-center justify-center shrink-0">
 {idx + 1}
 </span>
 <div className="min-w-0">
 <p className="font-bold text-slate-900 truncate">{s.playerName}</p>
 <p className="text-[14px] text-slate-500 truncate">{s.teamName}</p>
 </div>
 </div>
 <div className="flex items-center gap-2 font-mono shrink-0">
 <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">
 {s.goals}</span>
 {s.assists > 0 && (
 <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-bold">
 {s.assists}👟
 </span>
 )}
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 )}

 {/* ================= TAB 6: SỬA THÔNG TIN GIẢI ĐẤU (INLINE) ================= */}
{bottomTab === "edit" && activeTournament && (
  <div className="space-y-4 t-tab-enter">
    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-[#0369a1]/10 text-[#0369a1] flex items-center justify-center font-bold">
          <Pencil className="w-4 h-4" />
        </div>
        <div>
          <h4 className="text-[14px] font-bold text-slate-900">
            Sửa Thông Tin Giải: {activeTournament.title}
          </h4>
          <p className="text-[13px] text-slate-500">
            Cập nhật tên giải, môn, thể thức, số đội, lệ phí và thông tin sân thi đấu
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setBottomTab("teams")}
        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-bold transition-colors cursor-pointer"
      >
        Đóng / Về Duyệt Đội
      </button>
    </div>

    <form onSubmit={handleSaveEdit} className="px-5 sm:px-6 py-4 space-y-3.5">
 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Tên giải <span className="text-rose-500">*</span></label>
 <input
 type="text"
 value={editForm.title}
 onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
 required
 placeholder="VD: Giải Giao Hữu Mùa Xu"
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Môn thi đấu</label>
 <CustomSelect
 value={editForm.sportType}
 onChange={(e) => setEditForm((f) => ({ ...f, sportType: e.target.value }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm cursor-pointer"
 >
 <option value="SAN_7">Bóng Đá Sân 7</option>
 <option value="SAN_5">Bóng Đá Sân 5</option>
 <option value="SAN_11">Bóng Đá Sân 11</option>
 <option value="FUTSAL">Futsal Trong Nhà</option>
 </CustomSelect>
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Thể thức giải</label>
 <CustomSelect
 value={editForm.format}
 disabled={Boolean(activeBracket)}
 onChange={(e) => setEditForm((f) => ({ ...f, format: e.target.value }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
 >
 <option value="KNOCKOUT">Loại trực tiếp</option>
 <option value="GROUP_STAGE">Chia bảng &amp; Loại trực tiếp</option>
 <option value="ROUND_ROBIN">Đấu vòng tròn</option>
 </CustomSelect>
 {activeBracket && (
   <p className="text-[13px] text-amber-700 font-medium">
     Giải đã bốc thăm chia nhánh nên không thể đổi thể thức.
   </p>
 )}
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Số đội tối đa</label>
 <input
 type="number"
 min={2}
 max={128}
 value={editForm.totalTeams}
 onChange={(e) => setEditForm((f) => ({ ...f, totalTeams: Number(e.target.value) }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Đã đăng ký</label>
 <div className="w-full p-3 rounded-xl bg-slate-100 border border-slate-200 text-sm font-mono font-bold text-slate-600">
 {activeTournament?.teams?.length ?? 0} đội
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Tiền thưởng (VNĐ)</label>
 <input
 type="number"
 min={0}
 step={100000}
 value={editForm.prizePool}
 onChange={(e) => setEditForm((f) => ({ ...f, prizePool: Number(e.target.value) }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Lệ phí mỗi đội (VNĐ)</label>
 <input
 type="number"
 min={0}
 step={100000}
 value={editForm.entryFee}
 onChange={(e) => setEditForm((f) => ({ ...f, entryFee: Number(e.target.value) }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Ngày mở giải</label>
 <input
 type="date"
 value={editForm.startDate ?? ""}
 onChange={(e) => setEditForm((f) => ({ ...f, startDate: e.target.value }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Ngày kết thúc</label>
 <input
 type="date"
 value={editForm.endDate ?? ""}
 onChange={(e) => setEditForm((f) => ({ ...f, endDate: e.target.value }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Hạn đăng ký</label>
 <input
 type="date"
 value={editForm.registrationDeadline ?? ""}
 onChange={(e) => setEditForm((f) => ({ ...f, registrationDeadline: e.target.value }))}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>

 <div className="space-y-1.5">
 <div className="flex items-center justify-between">
 <label className="font-semibold text-slate-800 text-sm">Sân thi đấu</label>
 {isOwner && (
 <span className="text-[14px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
 Sân của bạn ({pitches.length})
 </span>
 )}
 </div>
 {pitches.length > 0 ? (
 <CustomSelect
 value={editForm.pitchName}
 onChange={(e) => {
 const val = e.target.value;
 const selectedPitch = pitches.find((p) => p.name === val);
 setEditForm((f) => ({
 ...f,
 pitchName: val,
 location: selectedPitch ? (selectedPitch.area || selectedPitch.address || f.location) : f.location,
 }));
 }}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 >
 <option value="">-- Chọn cụm sân thi đấu --</option>
 {pitches.map((p) => (
 <option key={p.id} value={p.name}>
 {p.name} {p.area ? `(${p.area})` : p.address ? `(${p.address})` : ""}
 </option>
 ))}
 </CustomSelect>
 ) : (
 <input
 type="text"
 value={editForm.pitchName}
 onChange={(e) => setEditForm((f) => ({ ...f, pitchName: e.target.value }))}
 placeholder={loadingPitches ? "Đang tải danh sách sân..." : "VD: Cụm Sân Turfzone Đà Nẵng"}
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 )}
 {isOwner && pitches.length === 0 && !loadingPitches && (
 <p className="text-[14px] text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200">
 Bạn chưa đăng ký cụm sân nào. Vui lòng tạo sân tại Quản Lý Sân
 </p>
 )}
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Địa điểm</label>
 <input
 type="text"
 value={editForm.location}
 onChange={(e) => setEditForm((f) => ({ ...f, location: e.target.value }))}
 placeholder="VD: Đà Nẵng"
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm"
 />
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="font-semibold text-slate-800 text-sm">Mô tả giải đấu</label>
 <textarea
 value={editForm.description}
 onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
 rows={3}
 placeholder="Luật chơi, điều kiện thi, đồ đạo"
 className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-sm resize-y"
 />
 </div>

 <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
 <p className="text-[14px] font-semibold text-slate-600">
 Tài khoản nhận lệ phí (hiển thị cho đội khi đăng ký)
 </p>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <input
 type="text"
 value={editForm.bankCode}
 onChange={(e) => setEditForm((f) => ({ ...f, bankCode: e.target.value }))}
 placeholder="Mã ngân hàng"
 className="w-full p-2.5 rounded-xl border border-slate-200 bg-white font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-[14px]"
 />
 <input
 type="text"
 value={editForm.bankAccount}
 onChange={(e) => setEditForm((f) => ({ ...f, bankAccount: e.target.value }))}
 placeholder="Số tài khoản"
 className="w-full p-2.5 rounded-xl border border-slate-200 bg-white font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-[14px]"
 />
 <input
 type="text"
 value={editForm.accountName}
 onChange={(e) => setEditForm((f) => ({ ...f, accountName: e.target.value }))}
 placeholder="Chủ tài khoản"
 className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0369a1] text-[14px]"
 />
 </div>
 </div>

 <div className="flex gap-3 pt-1">
 <button
 type="button"
 onClick={() => setBottomTab("teams")}
 className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-colors"
 >
 Huỷ Bỏ
 </button>
 <button
 type="submit"
 disabled={savingEdit || !editForm.title.trim()}
 className="flex-1 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-semibold text-sm shadow-md transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center"
 >
 {savingEdit ? "Đang lưu…" : "Lưu Thay Đổi"}
 </button>
 </div>
 </form>
  </div>
)}

{/* TAB CONTENT: THỐNG KÊ TÀI CHÍNH GIẢI (BTC) */}
 {bottomTab === "finance" && (
 <div className="space-y-4 t-tab-enter">
 {!activeTournament ? (
 <p className="text-sm text-slate-500 py-4 sm:py-6 text-center">
 Chưa chọn giải để xem thống kê tài chính.
 </p>
 ) : financeLoading && !finance ? (
 <p className="text-sm text-slate-500 py-4 sm:py-6 text-center">Đang tải số liệu…</p>
 ) : !finance ? (
 <p className="text-sm text-slate-500 py-4 sm:py-6 text-center">
 Chưa tải được thống kê tài chính của giải này.
 </p>
 ) : (
 <>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
 {[
 { label: "Tổng lệ phí đã thu", value: finance.totalCollected, hint: `${finance.confirmedTeams} đội đã chuyển khoản`, tone: "text-emerald-600", icon: Wallet },
 { label: "Đang chờ chuyển khoản", value: finance.totalAwaiting, hint: `${finance.pendingTeams} đội chờ duyệt`, tone: "text-amber-600", icon: Users2 },
 { label: "Tiền thưởng dự kiến", value: finance.prizePool, hint: finance.prizeToPay > 0 ? "Đã tới hạn trao" : "Trao khi kết thúc giải", tone: "text-sky-700", icon: Award },
 { label: "Tiền còn lại dự kiến", value: finance.netAfterPrize, hint: "Sau khi chi giải thưởng", tone: "text-[#0b4f6c]", icon: Sparkles },
 ].map((card) => {
 const Icon = card.icon;
 return (
 <div key={card.label} className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
 <div className="flex items-center gap-1.5 text-slate-500">
 <Icon className="w-3.5 h-3.5 shrink-0" />
 <span className="text-[14px] font-bold tracking-wide">{card.label}</span>
 </div>
 <p className={`text-base sm:text-lg font-bold ${card.tone}`}>
 {formatMoney(card.value)}
 </p>
 <p className="text-[14px] text-slate-500">{card.hint}</p>
 </div>
 );
 })}
 </div>

 <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
 <Users2 className="w-4 h-4 text-[#0369a1]" />
 Quy mô giải đấu
 </h4>
 <span className="text-[14px] font-mono text-slate-500">
 {finance.totalTeams}/{finance.capacity || "∞"} đội · {finance.fillPercent}%
 </span>
 </div>
 <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
 <div
 className="h-full bg-[#0369a1] rounded-full transition-colors"
 style={{ width: `${Math.max(2, finance.fillPercent)}%` }}
 />
 </div>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[14px]">
 <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
 <span className="block text-slate-500 text-[14px] font-bold">Đã xác nhận</span>
 <strong className="text-emerald-700 font-bold">{finance.confirmedTeams}</strong>
 </div>
 <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
 <span className="block text-slate-500 text-[14px] font-bold">Chờ duyệt</span>
 <strong className="text-amber-700 font-bold">{finance.pendingTeams}</strong>
 </div>
 <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
 <span className="block text-slate-500 text-[14px] font-bold">Đội giả lập</span>
 <strong className="text-slate-700 font-bold">{finance.simulatedTeams}</strong>
 </div>
 <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
 <span className="block text-slate-500 text-[14px] font-bold">Lệ phí/đội</span>
 <strong className="text-sky-700 font-bold">{formatMoney(finance.entryFee)}</strong>
 </div>
 </div>
 <p className="text-[14px] text-slate-500 leading-relaxed">
 Đội do nút “Giả lập đội” sinh ra là dữ liệu thử nghiệm nên không tính vào doanh thu thực tế.
 </p>
 </div>
 </>
 )}
 </div>
 )}

 {/* TAB CONTENT: LỊCH THI ĐẤU THẬT */}
 {bottomTab === "schedule" && (
 <div className="space-y-4 t-tab-enter">
 {!activeBracket ? (
 <p className="text-sm text-slate-500 py-4 text-center">
 Giải đấu chưa bốc thăm chia nhánh. Hãy bốc thăm nhánh đấu ở mục "Duyệt Đội & Đăng Ký" trước khi xếp lịch thi đấu.
 </p>
 ) : (
 <>
 {/* Bộ xếp lịch tự động inline */}
 <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h4 className="text-[14px] font-bold text-slate-900 flex items-center gap-2">
 <Calendar className="w-4 h-4 text-[#0369a1]" />
 Bộ Xếp Lịch Thi Đấu Tự Động
 </h4>
 <p className="text-[13px] text-slate-500">
 Tự động phân bổ ngày thi đấu, ca giờ và xoay vòng sân con trống (tránh trùng lịch đặt sân)
 </p>
 </div>
 </div>

 {(() => {
   const hostPitchForSubs = pitches.find(
     (p: any) => p?.name && activeTournament?.pitchName && p.name.trim().toLowerCase() === activeTournament.pitchName.trim().toLowerCase()
   );
   const hostTypes: string[] = Array.isArray(hostPitchForSubs?.pitchTypes) ? hostPitchForSubs.pitchTypes : [];
   const hostSubPitches: string[] = hostTypes.map((sp, idx) =>
     /^P\d+/i.test(sp.trim()) ? sp.trim() : `P${idx + 1} · ${sp.trim()}`
   );
   if (hostSubPitches.length === 0) return null;
   const activeSubs = selectedSubPitches.length > 0 ? selectedSubPitches : hostSubPitches;
   return (
     <div className="p-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center gap-2">
       <span className="text-[13px] font-bold text-slate-700 mr-1">Sân con áp dụng:</span>
       {hostSubPitches.map((sp) => {
         const checked = activeSubs.includes(sp);
         return (
           <button
             key={sp}
             type="button"
             onClick={() => {
               const base = selectedSubPitches.length > 0 ? selectedSubPitches : hostSubPitches;
               const next = checked ? base.filter((x) => x !== sp) : [...base, sp];
               if (next.length > 0) setSelectedSubPitches(next);
             }}
             className={`px-2.5 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
               checked
                 ? "bg-sky-50 text-[#0369a1] border-sky-300"
                 : "bg-slate-50 text-slate-500 border-slate-200"
             }`}
           >
             {checked ? "✓ " : ""}{formatSubPitchBadge(sp, hostTypes)}
           </button>
         );
       })}
     </div>
   );
 })()}

 <form
 onSubmit={(e) => {
 e.preventDefault();
 handleAutoGenerateSchedule();
 }}
 className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1"
 >
 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-600 block">Ngày bắt đầu</label>
 <input
 type="date"
 value={scheduleConfig.startDate || activeTournament?.startDate || ""}
 onChange={(e) => setScheduleConfig((c) => ({ ...c, startDate: e.target.value }))}
 className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-mono font-bold text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>
 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-600 block">Số trận / ngày</label>
 <input
 type="number"
 min={1}
 max={12}
 value={scheduleConfig.matchesPerDay}
 onChange={(e) => setScheduleConfig((c) => ({ ...c, matchesPerDay: Number(e.target.value) || 2 }))}
 className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>
 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-600 block">Giờ bóng lăn (0-23h)</label>
 <input
 type="number"
 min={6}
 max={22}
 value={scheduleConfig.startHour}
 onChange={(e) => setScheduleConfig((c) => ({ ...c, startHour: Number(e.target.value) || 17 }))}
 className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>
 <div className="space-y-1">
 <label className="text-[13px] font-bold text-slate-600 block">Thời lượng (phút/trận)</label>
 <input
 type="number"
 min={30}
 max={150}
 step={15}
 value={scheduleConfig.matchMinutes}
 onChange={(e) => setScheduleConfig((c) => ({ ...c, matchMinutes: Number(e.target.value) || 90 }))}
 className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900 focus:outline-none focus:border-[#0369a1]"
 />
 </div>
 <div className="flex items-end">
 <button
 type="submit"
 disabled={schedulingBusy}
 className="w-full py-2 px-4 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
 >
 <Calendar className="w-4 h-4" />
 <span>{schedulingBusy ? "Đang xếp lịch..." : "Tự Động Xếp Lịch"}</span>
 </button>
 </div>
 </form>
 </div>

 {/* Bộ lọc chọn bảng đấu nếu giải chia bảng */}
 {scheduleGroupOptions.length > 0 && (
   <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-white border border-slate-200">
     <span className="text-[13px] font-bold text-slate-600 mr-1">Lọc theo bảng:</span>
     <button
       type="button"
       onClick={() => setScheduleGroupFilter("ALL")}
       className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
         scheduleGroupFilter === "ALL"
           ? "bg-[#0369a1] text-white border-[#0369a1]"
           : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
       }`}
     >
       Tất cả ({scheduledMatches.length})
     </button>
     {scheduleGroupOptions.map((gName) => {
       const cnt = scheduledMatches.filter((m: any) => m.groupName === gName).length;
       const isActive = scheduleGroupFilter === gName;
       return (
         <button
           key={gName}
           type="button"
           onClick={() => setScheduleGroupFilter(gName)}
           className={`px-3 py-1 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
             isActive
               ? "bg-[#0369a1] text-white border-[#0369a1]"
               : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
           }`}
         >
           {gName} ({cnt})
         </button>
       );
     })}
   </div>
 )}

 {/* Danh sách lịch thi đấu dạng bảng cột cố định thẳng hàng, tối giản badge */}
 <div className="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100">
 <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 text-[13px] font-bold text-slate-500">
   <div className="col-span-2">Bảng / Trận</div>
   <div className="col-span-4">Cặp Đấu</div>
   <div className="col-span-2">Ngày &amp; Giờ</div>
   <div className="col-span-2">Sân Con</div>
   <div className="col-span-2 text-right">Thao Tác</div>
 </div>
 {filteredScheduledMatches.map((m: any) => {
   const hostPitch = pitches.find(
     (p: any) => p?.name && activeTournament?.pitchName && p.name.trim().toLowerCase() === activeTournament.pitchName.trim().toLowerCase()
   );
   const hostTypes: string[] = Array.isArray(hostPitch?.pitchTypes) ? hostPitch.pitchTypes : [];
   const parts = String(m.pitchName || "").split(" - ");
   const subRaw = m.subPitch || (parts.length > 1 ? parts[parts.length - 1] : "");
   const subLabel = subRaw ? formatSubPitchBadge(subRaw, hostTypes) : (m.pitchName ? "P1 · Sân chính" : "Chưa xếp sân");
   const shortDate = m.matchDate ? m.matchDate.split("-").slice(1).reverse().join("/") : "";
   return (
 <div
 key={m.matchId}
 className="px-4 py-3 space-y-2.5 text-[14px] hover:bg-slate-50/70 transition-colors"
 >
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:gap-3 items-center">
   {/* Cột 1: Bảng & Mã trận */}
   <div className="lg:col-span-2 flex lg:flex-col items-center lg:items-start gap-2 lg:gap-0.5 min-w-0">
     {m.groupName && (
       <span className="text-[13px] font-bold text-[#0369a1] truncate">{m.groupName}</span>
     )}
     <span className="font-mono text-[13px] text-slate-500 truncate">
       {m.matchId}{m.roundName && !m.groupName ? ` · ${m.roundName}` : ""}
     </span>
   </div>

   {/* Cột 2: Cặp đấu */}
   <div className="lg:col-span-4 flex items-center gap-2 min-w-0 flex-wrap">
     <span className="font-bold text-slate-900 truncate">{m.teamA}</span>
     {m.status === "DONE" ? (
       <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono font-bold text-[13px] shrink-0">
         {m.scoreA} - {m.scoreB}
       </span>
     ) : (
       <span className="text-slate-400 font-semibold text-[13px] shrink-0">vs</span>
     )}
     <span className="font-bold text-slate-900 truncate">{m.teamB}</span>
{m.status === "POSTPONED" && (
  <span
    className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[13px] shrink-0"
    title={m.postponeReason || "Trận đấu tạm hoãn"}
  >
    Tạm hoãn
  </span>
)}
   </div>

   {/* Cột 3: Ngày & Giờ */}
   <div className="lg:col-span-2 text-[13px] font-mono text-slate-700 whitespace-nowrap">
     {shortDate ? `${shortDate} · ${m.timeSlot || "Chờ giờ"}` : (m.timeSlot || "Chưa xếp lịch")}
   </div>

   {/* Cột 4: Sân con & Trọng tài */}
   <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5 min-w-0">
     <span className="px-2.5 py-0.5 rounded-md bg-sky-50 text-[#0369a1] border border-sky-200 font-bold text-[13px] shrink-0">
       {subLabel}
     </span>
     {m.refereeName && (
       <span className="text-[13px] text-slate-600 truncate" title={`Trọng tài: ${m.refereeName}`}>
         · TT {m.refereeName}
       </span>
     )}
   </div>

   {/* Cột 5: Thao tác */}
   <div className="lg:col-span-2 flex lg:justify-end">
     <button
       type="button"
       onClick={() => handleOpenMatchScheduleEdit(m)}
       className="px-3 py-1.5 rounded-lg bg-white hover:bg-sky-50 text-slate-700 hover:text-[#0369a1] border border-slate-300 text-[13px] font-bold transition-colors cursor-pointer"
     >
       {editingMatchScheduleId === m.matchId ? "Đóng" : m.status === "POSTPONED" ? "Dời lịch bù" : "Chỉnh lịch"}
     </button>
   </div>
 </div>

 {m.status === "DONE" && Array.isArray(m.scorers) && m.scorers.length > 0 && (
 <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-[13px] text-slate-700">
 <span className="font-bold text-emerald-700">Ghi bàn:</span>
 {m.scorers.map((sc: any, idx: number) => (
 <span key={idx} className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-800">
 <strong>{sc.playerName}</strong> ({sc.teamName}){sc.goals > 1 ? ` ×${sc.goals}` : ""}
 </span>
 ))}
 </div>
 )}

 {editingMatchScheduleId === m.matchId && (
 <div className="p-3 rounded-lg bg-slate-50 border border-sky-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2.5">
 <input
 type="date"
 value={matchEditForm.matchDate}
 onChange={(e) => setMatchEditForm((f) => ({ ...f, matchDate: e.target.value }))}
 className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900"
 />
 <input
 type="text"
 value={matchEditForm.timeSlot}
 onChange={(e) => setMatchEditForm((f) => ({ ...f, timeSlot: e.target.value }))}
 placeholder="Khung giờ (VD: 19:00-20:30)"
 className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] font-mono text-slate-900"
 />
 <input
 type="text"
 list="tournament-subpitches-list"
 value={matchEditForm.pitchName}
 onChange={(e) => setMatchEditForm((f) => ({ ...f, pitchName: e.target.value }))}
 placeholder="Sân con (VD: Sân A1)"
 className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900"
 />
 <datalist id="tournament-subpitches-list">
   {(pitches.find(
     (p: any) => p?.name && activeTournament?.pitchName && p.name.trim().toLowerCase() === activeTournament.pitchName.trim().toLowerCase()
   )?.pitchTypes ?? []).map((sp: string) => (
     <option key={sp} value={`${activeTournament?.pitchName} - ${sp}`} />
   ))}
 </datalist>
 <input
 type="text"
 list="tournament-referees-list"
 value={matchEditForm.refereeName}
 onChange={(e) => setMatchEditForm((f) => ({ ...f, refereeName: e.target.value }))}
 placeholder="Trọng tài bắt chính"
 className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900"
 />
 <datalist id="tournament-referees-list">
 {referees.map((r) => (
 <option key={r.id} value={r.name} />
 ))}
 </datalist>
 <button
 type="button"
 onClick={() => handleSaveSingleMatchSchedule(m.matchId)}
 disabled={schedulingBusy}
 className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-colors cursor-pointer"
 >
 {schedulingBusy ? "Đang lưu..." : "Lưu Lịch Trận"}
 </button>
 {m.status !== "DONE" && m.status !== "BYE" && (
   <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center gap-2 pt-2 border-t border-sky-100">
     <input
       type="text"
       value={postponeReasonInput}
       onChange={(e) => setPostponeReasonInput(e.target.value)}
       placeholder="Lý do tạm hoãn / dời lịch (VD: Mưa lớn, sự cố sân...)"
       className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-[13px] text-slate-900"
     />
     {m.status !== "POSTPONED" && (
       <button
         type="button"
         onClick={() => handlePostponeMatch(m.matchId)}
         disabled={schedulingBusy}
         className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-300 text-[13px] font-bold transition-colors cursor-pointer"
       >
         Tạm hoãn trận
       </button>
     )}
   </div>
 )}
 </div>
 )}
 </div>
 );
 })}
 </div>
 </>
 )}
 </div>
 )}

 </div>

 </div>

        </div>
      </div>
    )
  )}

      {/* POPUP MODAL MỜI CẦU THỦ QUA EMAIL NỔI BẬT KHÔNG BỊ TRÔI XUỐNG DƯỚI */}
      <TournamentInviteModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        tournament={inviteModalTourney || activeTournament}
        tournaments={dbTournaments}
        onInviteSuccess={async () => {
          await fetchDbTournaments();
          if (activeTournamentId) loadJoinAccess(Number(activeTournamentId));
        }}
      />
    </div>
 );
}
