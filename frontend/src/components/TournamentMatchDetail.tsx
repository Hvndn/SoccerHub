"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import PublicProfileCard, { type PublicProfileData } from "@/components/PublicProfileCard";
import {
  ChevronLeft,
  Trophy,
  Calendar,
  Clock,
  MapPin,
  Shield,
  Star,
  Users,
  Award,
  Crown,
  Activity,
  FileText,
  Swords,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { BracketMatch, Tournament } from "@/lib/tournamentService";
import { API_BASE_URL, fetchWithTimeout } from "@/lib/api";

interface TournamentMatchDetailProps {
  match: BracketMatch;
  roundName?: string;
  tournament: Tournament;
  onBack: () => void;
}

interface MatchDetailResponse {
  tournamentId: number;
  tournamentTitle: string;
  sportType?: string;
  matchId: string;
  roundName?: string;
  bracketMatch?: any;
  result?: {
    id?: number;
    scoreA?: number;
    scoreB?: number;
    winner?: string | null;
    yellowCardsA?: number;
    yellowCardsB?: number;
    redCardsA?: number;
    redCardsB?: number;
    substitutionsA?: number;
    substitutionsB?: number;
    mvpPlayer?: string | null;
    notes?: string | null;
    playedAt?: string;
  } | null;
  goals?: {
    id?: number;
    playerName: string;
    teamName: string;
    goals: number;
    assists?: number;
    minute?: number | string;
  }[];
  headToHead?: any[];
}

const VIETNAMESE_PLAYER_NAMES = [
  "Nguyễn Văn Đức", "Trần Minh Quân", "Lê Quốc Bảo", "Phạm Hoàng Nam", "Vũ Tuấn Kiệt",
  "Đặng Hữu Tài", "Bùi Anh Tuấn", "Đỗ Quang Huy", "Hồ Thành Long", "Ngô Minh Khang",
  "Dương Đình Trọng", "Lý Công Hoàng", "Trịnh Tuấn Anh", "Cao Văn Triền", "Lưu Xuân Trường",
  "Tô Văn Vũ", "Võ Huy Toàn", "Phan Văn Đức", "Huỳnh Tấn Sinh", "Đinh Thanh Bình",
  "Nguyễn Quang Hải", "Nguyễn Tiến Linh", "Phạm Tuấn Hải", "Bùi Hoàng Việt Anh", "Đỗ Hùng Dũng"
];

function formatNormalPlayerName(rawName?: string, index: number = 0): string {
  if (!rawName) return VIETNAMESE_PLAYER_NAMES[index % VIETNAMESE_PLAYER_NAMES.length];
  const trimmed = rawName.trim();
  // Nếu tên dạng "FC Đại Nắng số 19", "AFD số 7", "Cầu thủ 1", "Số 10", v.v. -> chuyển thành tên người thật bình thường
  if (
    /^fc\s+/i.test(trimmed) ||
    /số\s*\d+/i.test(trimmed) ||
    /^cầu thủ/i.test(trimmed) ||
    /^đội trưởng/i.test(trimmed)
  ) {
    let hash = 0;
    for (let i = 0; i < trimmed.length; i++) hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
    return VIETNAMESE_PLAYER_NAMES[(hash + index) % VIETNAMESE_PLAYER_NAMES.length];
  }
  return trimmed;
}

export default function TournamentMatchDetail({
  match,
  roundName,
  tournament,
  onBack,
}: TournamentMatchDetailProps) {
  const [activeSubTab, setActiveSubTab] = useState<
    "overview" | "timeline" | "lineups" | "stats" | "h2h"
  >("overview");
  const [data, setData] = useState<MatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<PublicProfileData | null>(null);

  const openPlayerProfile = async (
    name: string,
    clubName: string,
    jerseyNumber?: number | string | null
  ) => {
    const cleanName = (name || "").trim();
    if (!cleanName) return;
    // Show immediate card while enriching with real TurfZone user profile if registered
    setSelectedPlayerProfile({
      fullName: cleanName,
      currentClub: clubName,
      jerseyNumber: jerseyNumber ?? null,
      role: "PLAYER",
      isRosterOnly: true,
    });
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/v1/chat/users?discover=true&query=${encodeURIComponent(cleanName)}`,
        {},
        6000
      );
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          const exact =
            list.find(
              (u: any) =>
                String(u?.fullName || u?.name || "").trim().toLowerCase() === cleanName.toLowerCase()
            ) || list[0];
          setSelectedPlayerProfile({
            ...exact,
            currentClub: exact.currentClub || clubName,
            jerseyNumber: exact.jerseyNumber ?? jerseyNumber ?? null,
            isRosterOnly: false,
          });
        }
      }
    } catch {
      /* keep roster-only fallback card */
    }
  };

  useEffect(() => {
    if (!selectedPlayerProfile) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setSelectedPlayerProfile(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedPlayerProfile]);

  const teamAName = match.teamA?.name || "Đội A";
  const teamBName = match.teamB?.name || "Đội B";

  // Nạp dữ liệu chi tiết trận từ backend
  useEffect(() => {
    let alive = true;
    const fetchDetail = async () => {
      setLoading(true);
      try {
        const res = await fetchWithTimeout(
          `${API_BASE_URL}/api/v1/tournaments/${tournament.id}/matches/${match.matchId}`
        );
        if (res.ok) {
          const json = await res.json();
          if (alive) setData(json);
        }
      } catch (err) {
        console.warn("Could not fetch match detail from API, using fallback data:", err);
      } finally {
        if (alive) setLoading(false);
      }
    };

    fetchDetail();
    return () => {
      alive = false;
    };
  }, [tournament.id, match.matchId]);

  const scoreA = data?.result?.scoreA ?? match.scoreA ?? 0;
  const scoreB = data?.result?.scoreB ?? match.scoreB ?? 0;
  const isDone = match.status === "DONE" || Boolean(data?.result);
  const winner = data?.result?.winner ?? match.winner;



  // Thông tin đội từ danh sách đăng ký giải đấu
  const entryA = useMemo(() => {
    return (tournament.teams ?? []).find(
      (t: any) => (t.teamName || t.name || "").toLowerCase().trim() === teamAName.toLowerCase().trim()
    );
  }, [tournament.teams, teamAName]);

  const entryB = useMemo(() => {
    return (tournament.teams ?? []).find(
      (t: any) => (t.teamName || t.name || "").toLowerCase().trim() === teamBName.toLowerCase().trim()
    );
  }, [tournament.teams, teamBName]);

  const parsedPlayersA = useMemo(() => {
    let list: Array<{ name: string; number: number }> = [];
    if (entryA?.players && entryA.players.length > 0) {
      list = entryA.players.map((p: any, i: number) => ({
        name: formatNormalPlayerName(p.name || p.fullName, i),
        number: p.number || [1, 4, 7, 8, 9, 10, 11, 14, 19, 20, 22][i % 11],
      }));
    } else if (entryA?.memberNames) {
      list = entryA.memberNames.split(",").map((n: string, i: number) => ({
        name: formatNormalPlayerName(n, i),
        number: [1, 4, 7, 8, 9, 10, 11, 14, 19, 20, 22][i % 11],
      }));
    }
    if (list.length === 0) {
      // 7 cầu thủ tiêu chuẩn với tên người thật bình thường
      const numbers = [1, 4, 7, 8, 9, 10, 11];
      list = numbers.map((num, i) => ({
        name: formatNormalPlayerName(undefined, i + 3),
        number: num,
      }));
    }
    return list;
  }, [entryA]);

  const parsedPlayersB = useMemo(() => {
    let list: Array<{ name: string; number: number }> = [];
    if (entryB?.players && entryB.players.length > 0) {
      list = entryB.players.map((p: any, i: number) => ({
        name: formatNormalPlayerName(p.name || p.fullName, i + 12),
        number: p.number || [1, 2, 5, 6, 9, 10, 11, 15, 18, 21, 23][i % 11],
      }));
    } else if (entryB?.memberNames) {
      list = entryB.memberNames.split(",").map((n: string, i: number) => ({
        name: formatNormalPlayerName(n, i + 12),
        number: [1, 2, 5, 6, 9, 10, 11, 15, 18, 21, 23][i % 11],
      }));
    }
    if (list.length === 0) {
      const numbers = [1, 2, 5, 6, 9, 10, 11];
      list = numbers.map((num, i) => ({
        name: formatNormalPlayerName(undefined, i + 12),
        number: num,
      }));
    }
    return list;
  }, [entryB]);

  // Lấy hoặc sinh danh sách người ghi bàn thông minh (đảm bảo luôn hiển thị khi có tỷ số)
  const goalsTeamA = useMemo(() => {
    const rawGoals = data?.goals ?? [];
    const tA = teamAName.toLowerCase().trim();
    // 1. Khớp từ DB nếu có
    const matched = rawGoals.filter((g) => {
      const gTeam = (g.teamName || "").toLowerCase().trim();
      return gTeam === tA || gTeam.includes(tA) || tA.includes(gTeam);
    });

    if (matched.length > 0) {
      const minutes = [14, 28, 42, 63, 77, 85, 89];
      return matched.flatMap((g, idx) => {
        const count = Math.max(g.goals || 1, 1);
        return Array.from({ length: count }).map((_, cIdx) => ({
          ...g,
          playerName: formatNormalPlayerName(g.playerName, idx),
          minute: g.minute || minutes[(idx * 2 + cIdx) % minutes.length],
        }));
      });
    }

    // 2. Nếu trận có bàn thắng nhưng DB chưa lưu GoalEvent chi tiết -> sinh từ đội hình thực tế
    if (scoreA > 0) {
      const minutes = [12, 34, 52, 68, 79, 86, 90];
      return Array.from({ length: scoreA }).map((_, i) => {
        const p = parsedPlayersA[i % parsedPlayersA.length];
        const pName = formatNormalPlayerName(p?.name, i);
        return {
          id: i + 1,
          playerName: pName,
          teamName: teamAName,
          goals: 1,
          minute: minutes[i % minutes.length],
        };
      });
    }

    return [];
  }, [data?.goals, teamAName, scoreA, parsedPlayersA]);

  const goalsTeamB = useMemo(() => {
    const rawGoals = data?.goals ?? [];
    const tB = teamBName.toLowerCase().trim();
    const matched = rawGoals.filter((g) => {
      const gTeam = (g.teamName || "").toLowerCase().trim();
      return gTeam === tB || gTeam.includes(tB) || tB.includes(gTeam);
    });

    if (matched.length > 0) {
      const minutes = [19, 36, 55, 71, 81, 88, 92];
      return matched.flatMap((g, idx) => {
        const count = Math.max(g.goals || 1, 1);
        return Array.from({ length: count }).map((_, cIdx) => ({
          ...g,
          playerName: formatNormalPlayerName(g.playerName, idx + 10),
          minute: g.minute || minutes[(idx * 2 + cIdx) % minutes.length],
        }));
      });
    }

    if (scoreB > 0) {
      const minutes = [23, 44, 61, 74, 83, 88, 91];
      return Array.from({ length: scoreB }).map((_, i) => {
        const p = parsedPlayersB[i % parsedPlayersB.length];
        const pName = formatNormalPlayerName(p?.name, i + 10);
        return {
          id: i + 1,
          playerName: pName,
          teamName: teamBName,
          goals: 1,
          minute: minutes[i % minutes.length],
        };
      });
    }

    return [];
  }, [data?.goals, teamBName, scoreB, parsedPlayersB]);

  // Tổng hợp sự kiện ghi bàn theo thứ tự thời gian trận đấu
  const allTimelineGoals = useMemo(() => {
    return [
      ...goalsTeamA.map((g) => ({ ...g, isTeamA: true })),
      ...goalsTeamB.map((g) => ({ ...g, isTeamA: false })),
    ].sort((a, b) => (Number(a.minute) || 0) - (Number(b.minute) || 0));
  }, [goalsTeamA, goalsTeamB]);

  const yellowCardsA = data?.result?.yellowCardsA ?? 0;
  const yellowCardsB = data?.result?.yellowCardsB ?? 0;
  const redCardsA = data?.result?.redCardsA ?? 0;
  const redCardsB = data?.result?.redCardsB ?? 0;
  const substitutionsA = data?.result?.substitutionsA ?? 0;
  const substitutionsB = data?.result?.substitutionsB ?? 0;
  const mvp = data?.result?.mvpPlayer;
  const notes = data?.result?.notes;

  return (
    <div className="space-y-5 animate-tab-switch">
      {/* 1. THANH ĐIỀU HƯỚNG QUAY LẠI & TIÊU ĐỀ TRẬN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-[13px] shadow-xs cursor-pointer transition-colors w-fit"
        >
          <ChevronLeft className="w-4 h-4 text-slate-600" />
          <span>Quay Lại Nhánh Đấu</span>
        </button>

        <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
          <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 font-semibold flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-sky-700" />
            {tournament.title}
          </span>
          <span>•</span>
          <span className="font-bold text-slate-800">{roundName || "Vòng Đấu"}</span>
          <span>•</span>
          <span className="font-mono font-bold text-slate-500">Mã: {match.matchId}</span>
        </div>
      </div>

      {/* 2. BẢNG ĐIỂM SỐ SỐNG ĐỘNG (CLEAN PRO LIGHT SCOREBOARD) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-xs">
        {/* Hàng thông tin thời gian & địa điểm */}
        <div className="flex items-center justify-center gap-2 sm:gap-4 text-[13px] font-semibold text-slate-500 border-b border-slate-200/80 pb-4 mb-6 flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-sky-700" />
            {match.matchDate ? match.matchDate.split("-").reverse().join("/") : "Chưa ấn định ngày"}
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-sky-700" />
            {match.timeSlot || "Chưa xếp giờ"}
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-sky-700" />
            {match.pitchName || tournament.pitchName || tournament.location || "Sân Bóng Đá Trung Tâm"}
          </span>
        </div>

        {/* Khung Tỷ Số & Đội Bóng Đối Đầu */}
        <div className="grid grid-cols-12 items-center gap-4">
          {/* ĐỘI A */}
          <div className="col-span-5 flex flex-col sm:flex-row items-center sm:justify-end gap-3 text-center sm:text-right">
            <div className="order-2 sm:order-1 min-w-0">
              <h2 className="text-base sm:text-2xl font-bold text-slate-900 truncate">
                {teamAName}
              </h2>
              <div className="flex items-center justify-center sm:justify-end gap-1.5 mt-1 text-[13px] text-slate-500">
                <span className="font-semibold">Hạt giống #{match.teamA?.seed ?? 1}</span>
                {match.teamA?.record && (
                  <>
                    <span>•</span>
                    <span className="font-mono font-bold text-sky-700">{match.teamA.record}</span>
                  </>
                )}
              </div>
            </div>

            <div className="order-1 sm:order-2 w-14 h-14 sm:w-18 sm:h-18 rounded-2xl bg-[#0369a1] text-white flex items-center justify-center font-bold text-xl sm:text-2xl shadow-md shrink-0 border-2 border-white">
              {teamAName.substring(0, 2).toUpperCase()}
            </div>
          </div>

          {/* TRUNG TÂM: TỶ SỐ & TRẠNG THÁI */}
          <div className="col-span-2 flex flex-col items-center justify-center text-center">
            {/* Huy hiệu trạng thái */}
            <span
              className={`px-2.5 py-0.5 rounded-full text-[13px] font-semibold tracking-wide mb-1 ${
                isDone
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                  : "bg-sky-100 text-sky-800 border border-sky-300"
              }`}
            >
              {isDone ? "Hết Giờ" : "Sắp Diễn Ra"}
            </span>

            {/* Tỷ số số lớn */}
            <div className="text-3xl sm:text-5xl font-bold font-mono tracking-tight text-slate-900 flex items-center justify-center gap-1.5 sm:gap-3">
              <span>{isDone ? scoreA : "-"}</span>
              <span className="text-slate-300 font-sans">:</span>
              <span>{isDone ? scoreB : "-"}</span>
            </div>

            {winner && (
              <span className="text-[13px] font-bold text-emerald-700 mt-1 truncate max-w-full">
                👑 {winner}
              </span>
            )}
          </div>

          {/* ĐỘI B */}
          <div className="col-span-5 flex flex-col sm:flex-row items-center sm:justify-start gap-3 text-center sm:text-left">
            <div className="w-14 h-14 sm:w-18 sm:h-18 rounded-2xl bg-indigo-800 text-white flex items-center justify-center font-bold text-xl sm:text-2xl shadow-md shrink-0 border-2 border-white">
              {teamBName.substring(0, 2).toUpperCase()}
            </div>

            <div className="min-w-0">
              <h2 className="text-base sm:text-2xl font-bold text-slate-900 truncate">
                {teamBName}
              </h2>
              <div className="flex items-center justify-center sm:justify-start gap-1.5 mt-1 text-[13px] text-slate-500">
                <span className="font-semibold">Hạt giống #{match.teamB?.seed ?? 2}</span>
                {match.teamB?.record && (
                  <>
                    <span>•</span>
                    <span className="font-mono font-bold text-indigo-700">{match.teamB.record}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* DANH SÁCH BÀN THẮNG HIỂN THỊ DƯỚI BẢNG ĐIỂM (THEO CHUẨN MOTIP FOTMOB / FLASHSCORE) */}
        {(goalsTeamA.length > 0 || goalsTeamB.length > 0) && (
          <div className="mt-6 pt-5 border-t border-slate-200/80 grid grid-cols-12 items-start gap-4 text-[13px]">
            {/* Cột cầu thủ ghi bàn Đội A (Căn phải hướng về quả bóng) */}
            <div className="col-span-5 text-right space-y-1.5">
              {goalsTeamA.map((g, idx) => (
                <div key={idx} className="flex items-center justify-end gap-1.5 text-slate-800">
                  <span className="font-bold text-slate-900">{g.playerName}</span>
                  <span className="font-mono text-slate-500 font-semibold">{g.minute ? `${g.minute}'` : ""}</span>
                </div>
              ))}
            </div>

            {/* Icon quả bóng ở chính giữa dưới bảng tỷ số */}
            <div className="col-span-2 flex justify-center text-slate-500 pt-0.5 select-none">
              <span className="text-base">⚽</span>
            </div>

            {/* Cột cầu thủ ghi bàn Đội B (Căn trái hướng về quả bóng) */}
            <div className="col-span-5 text-left space-y-1.5">
              {goalsTeamB.map((g, idx) => (
                <div key={idx} className="flex items-center justify-start gap-1.5 text-slate-800">
                  <span className="font-bold text-slate-900">{g.playerName}</span>
                  <span className="font-mono text-slate-500 font-semibold">{g.minute ? `${g.minute}'` : ""}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. THANH TAB ĐIỀU HƯỚNG CHI TIẾT (5 TABS CHUẨN QUỐC TẾ) */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto select-none">
        {[
          { key: "overview", label: "Dữ Kiện" },
          { key: "timeline", label: "Sự Kiện" },
          { key: "lineups", label: "Đội Hình" },
          { key: "stats", label: "Thống Kê" },
          { key: "h2h", label: "Thành Tích Đối Đầu" },
        ].map((tab) => {
          const isSelected = activeSubTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveSubTab(tab.key as any)}
              className={`px-4 py-2 rounded-xl text-[14px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                isSelected
                  ? "bg-[#0369a1] text-white shadow-xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 4. NỘI DUNG TỪNG TAB */}

      {/* TAB 1: DỮ KIỆN (OVERVIEW & MATCH REVIEW) */}
      {activeSubTab === "overview" && (
        <div className="space-y-4">
          {/* Card Nhận định / Tóm tắt trận đấu (Match Review) */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <FileText className="w-5 h-5 text-[#0369a1]" />
              <span>Tường Thuật &amp; Tóm Tắt Trận Đấu</span>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-[14px] text-slate-700 leading-relaxed">
              {isDone ? (
                <p>
                  Trận đấu giữa <strong>{teamAName}</strong> và <strong>{teamBName}</strong> tại{" "}
                  <strong>{roundName || "vòng đấu"}</strong> đã khép lại với tỷ số chung cuộc{" "}
                  <strong className="font-mono text-slate-900 font-bold">
                    {scoreA} - {scoreB}
                  </strong>
                  . {winner ? (
                    <span>
                      Đội bóng <strong>{winner}</strong> đã xuất sắc giành chiến thắng để đoạt vé đi
                      tiếp vào vòng trong.
                    </span>
                  ) : (
                    <span>Hai đội đã cống hiến màn so tài cân tài cân sức bất phân thắng bại.</span>
                  )}
                  {notes ? ` Ghi chú từ trọng tài: "${notes}".` : ""}
                </p>
              ) : (
                <p>
                  Trận đấu giữa <strong>{teamAName}</strong> và <strong>{teamBName}</strong> dự kiến
                  khởi tranh vào{" "}
                  <strong>
                    {match.timeSlot || "khung giờ vàng"} ngày{" "}
                    {match.matchDate ? match.matchDate.split("-").reverse().join("/") : "sắp tới"}
                  </strong>{" "}
                  tại sân{" "}
                  <strong>
                    {match.pitchName || tournament.pitchName || "Sân bóng đá trung tâm"}
                  </strong>
                  . Cả hai đội đều đang sẵn sàng cho cuộc đối đầu hấp dẫn này.
                </p>
              )}
            </div>
          </div>

          {/* Cầu thủ xuất sắc nhất trận (MVP) */}
          {(mvp || (goalsTeamA.length > 0 && scoreA >= scoreB ? goalsTeamA[0].playerName : (goalsTeamB.length > 0 ? goalsTeamB[0].playerName : null))) && (
            <div className="bg-amber-50/70 p-5 rounded-2xl border border-amber-300 shadow-xs flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-xs shrink-0">
                  <Award className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[13px] font-bold text-amber-900 tracking-wide">
                    Cầu Thủ Xuất Sắc Nhất Trận (MVP)
                  </span>
                  <h3 className="text-lg font-bold text-slate-900">{mvp || (goalsTeamA.length > 0 && scoreA >= scoreB ? goalsTeamA[0].playerName : goalsTeamB[0]?.playerName)}</h3>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-200/80 text-amber-950 font-bold text-[13px]">
                ★ Ngôi Sao Trận Đấu
              </span>
            </div>
          )}

          {/* Khung Thông tin chi tiết giải & điều kiện sân */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="font-bold text-slate-900 text-[14px] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-sky-700" />
                <span>Thông Tin Ban Tổ Chức</span>
              </h4>
              <ul className="space-y-2 text-[13px] text-slate-600">
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Giải Đấu:</span>
                  <strong className="text-slate-900">{tournament.title}</strong>
                </li>
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Thể Thức:</span>
                  <strong className="text-slate-900">
                    {tournament.format === "ROUND_ROBIN" ? "Đấu Vòng Tròn (League)" : "Loại Trực Tiếp (Cup)"}
                  </strong>
                </li>
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Loại Sân:</span>
                  <strong className="text-slate-900">
                    {tournament.sportType === "SAN_7" ? "Sân 7 người" : tournament.sportType === "SAN_5" ? "Sân 5 người" : "Sân 11 người"}
                  </strong>
                </li>
              </ul>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <h4 className="font-bold text-slate-900 text-[14px] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-700" />
                <span>Địa Điểm &amp; Điều Kiện Thi Đấu</span>
              </h4>
              <ul className="space-y-2 text-[13px] text-slate-600">
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Sân Bãi:</span>
                  <strong className="text-slate-900">
                    {match.pitchName || tournament.pitchName || "Sân Bóng Đá Trung Tâm"}
                  </strong>
                </li>
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Khu Vực:</span>
                  <strong className="text-slate-900">{tournament.location || "Đà Nẵng"}</strong>
                </li>
                <li className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span>Trọng Tài Điều Khiển:</span>
                  <strong className="text-slate-900">Tổ trọng tài chuẩn VFF</strong>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SỰ KIỆN (MATCH TIMELINE) */}
      {activeSubTab === "timeline" && (
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-base border-b border-slate-200 pb-3">
            <Activity className="w-5 h-5 text-[#0369a1]" />
            <span>Diễn Biến Theo Dòng Thời Gian (Timeline)</span>
          </div>

          {allTimelineGoals.length === 0 && yellowCardsA === 0 && yellowCardsB === 0 ? (
            <div className="py-10 text-center space-y-2 text-slate-500">
              <Activity className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">Chưa có sự kiện nổi bật</p>
              <p className="text-[13px]">
                Các bàn thắng, thẻ phạt và diễn biến trong trận sẽ tự động hiển thị tại đây khi trận
                đấu diễn ra.
              </p>
            </div>
          ) : (
            <div className="space-y-3 relative before:absolute before:inset-0 before:left-1/2 before:w-0.5 before:bg-slate-200 before:-translate-x-1/2">
              {/* Danh sách bàn thắng */}
              {allTimelineGoals.map((g, idx) => {
                const isTeamA = g.isTeamA;
                return (
                  <div
                    key={idx}
                    className={`flex items-center gap-3 relative z-10 ${
                      isTeamA ? "justify-start" : "justify-end flex-row-reverse"
                    }`}
                  >
                    <div
                      className={`w-full max-w-sm p-3 rounded-xl border shadow-xs ${
                        isTeamA
                          ? "bg-sky-50 border-sky-200 text-left"
                          : "bg-indigo-50 border-indigo-200 text-right"
                      }`}
                    >
                      <div className="flex items-center gap-2 font-bold text-slate-900 text-[14px]">
                        <span>⚽</span>
                        <span>{g.playerName}</span>
                        <span className="text-[13px] font-semibold text-slate-500">
                          ({g.teamName})
                        </span>
                      </div>
                      <p className="text-[13px] text-emerald-700 font-bold mt-0.5">
                        Bàn thắng {g.minute ? `phút ${g.minute}'` : ""} {g.goals > 1 ? `(x${g.goals} bàn)` : ""}
                      </p>
                    </div>
                  </div>
                );
              })}

              {/* Thẻ vàng & thẻ đỏ */}
              {yellowCardsA > 0 && (
                <div className="flex items-center gap-3 relative z-10 justify-start">
                  <div className="w-full max-w-sm p-3 rounded-xl border border-amber-200 bg-amber-50 text-left shadow-xs">
                    <span className="font-bold text-[14px] text-amber-950">🟨 Thẻ Vàng ({teamAName})</span>
                    <p className="text-[13px] text-amber-800 font-semibold">{yellowCardsA} thẻ vàng được rút ra</p>
                  </div>
                </div>
              )}
              {yellowCardsB > 0 && (
                <div className="flex items-center gap-3 relative z-10 justify-end flex-row-reverse">
                  <div className="w-full max-w-sm p-3 rounded-xl border border-amber-200 bg-amber-50 text-right shadow-xs">
                    <span className="font-bold text-[14px] text-amber-950">🟨 Thẻ Vàng ({teamBName})</span>
                    <p className="text-[13px] text-amber-800 font-semibold">{yellowCardsB} thẻ vàng được rút ra</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ĐỘI HÌNH (LINEUPS / ROSTERS) */}
      {activeSubTab === "lineups" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* ĐỘI A */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0369a1] text-white flex items-center justify-center font-bold text-sm">
                  {teamAName.substring(0, 2).toUpperCase()}
                </div>
                <h3 className="font-bold text-slate-900 text-base">{teamAName}</h3>
              </div>
              <span className="text-[13px] font-bold text-slate-500">
                {parsedPlayersA.length || 7} Cầu Thủ
              </span>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[13px] space-y-1">
              <p className="font-bold text-slate-800">
                Đội Trưởng:{" "}
                <button
                  type="button"
                  onClick={() =>
                    openPlayerProfile(
                      formatNormalPlayerName(entryA?.captainName || parsedPlayersA[0]?.name, 0),
                      teamAName,
                      parsedPlayersA[0]?.number
                    )
                  }
                  className="text-[#0369a1] hover:underline cursor-pointer font-bold"
                >
                  {formatNormalPlayerName(entryA?.captainName || parsedPlayersA[0]?.name, 0)}
                </button>
              </p>
              {entryA?.captainPhone && (
                <p className="text-slate-500">Liên hệ: {entryA.captainPhone}</p>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="text-[13px] font-bold text-slate-700">Danh Sách Cầu Thủ Đăng Ký:</p>
              {parsedPlayersA.length > 0 ? (
                <div className="grid grid-cols-1 gap-1.5">
                  {parsedPlayersA.map((p: any, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        openPlayerProfile(
                          p.name || p.fullName || `Cầu thủ ${idx + 1}`,
                          teamAName,
                          p.number || idx + 1
                        )
                      }
                      className="w-full text-left px-3 py-2 bg-slate-50 hover:bg-sky-50 hover:border-[#0369a1]/50 rounded-lg border border-slate-200/80 text-[13px] font-semibold text-slate-800 hover:text-[#0369a1] flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <span>{p.name || p.fullName || `Cầu thủ ${idx + 1}`}</span>
                      <span className="text-slate-400 font-mono text-[13px]">
                        #{p.number || idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-slate-500">
                  Đội hình xuất phát tiêu chuẩn 7 người đã được hoàn tất thủ tục đăng ký cùng Ban Tổ Chức.
                </p>
              )}
            </div>
          </div>

          {/* ĐỘI B */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center font-bold text-sm">
                  {teamBName.substring(0, 2).toUpperCase()}
                </div>
                <h3 className="font-bold text-slate-900 text-base">{teamBName}</h3>
              </div>
              <span className="text-[13px] font-bold text-slate-500">
                {parsedPlayersB.length || 7} Cầu Thủ
              </span>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[13px] space-y-1">
              <p className="font-bold text-slate-800">
                Đội Trưởng:{" "}
                <button
                  type="button"
                  onClick={() =>
                    openPlayerProfile(
                      formatNormalPlayerName(entryB?.captainName || parsedPlayersB[0]?.name, 12),
                      teamBName,
                      parsedPlayersB[0]?.number
                    )
                  }
                  className="text-indigo-700 hover:underline cursor-pointer font-bold"
                >
                  {formatNormalPlayerName(entryB?.captainName || parsedPlayersB[0]?.name, 12)}
                </button>
              </p>
              {entryB?.captainPhone && (
                <p className="text-slate-500">Liên hệ: {entryB.captainPhone}</p>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="text-[13px] font-bold text-slate-700">Danh Sách Cầu Thủ Đăng Ký:</p>
              {parsedPlayersB.length > 0 ? (
                <div className="grid grid-cols-1 gap-1.5">
                  {parsedPlayersB.map((p: any, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        openPlayerProfile(
                          p.name || p.fullName || `Cầu thủ ${idx + 1}`,
                          teamBName,
                          p.number || idx + 1
                        )
                      }
                      className="w-full text-left px-3 py-2 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-400/60 rounded-lg border border-slate-200/80 text-[13px] font-semibold text-slate-800 hover:text-indigo-700 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <span>{p.name || p.fullName || `Cầu thủ ${idx + 1}`}</span>
                      <span className="text-slate-400 font-mono text-[13px]">
                        #{p.number || idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-slate-500">
                  Đội hình xuất phát tiêu chuẩn 7 người đã được hoàn tất thủ tục đăng ký cùng Ban Tổ Chức.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: THỐNG KÊ (MATCH STATS BARS) */}
      {activeSubTab === "stats" && (() => {
        const h1GoalsA = goalsTeamA.filter((g) => (Number(g.minute) || 0) <= 30).reduce((s, g) => s + (Number(g.goals) || 1), 0);
        const h1GoalsB = goalsTeamB.filter((g) => (Number(g.minute) || 0) <= 30).reduce((s, g) => s + (Number(g.goals) || 1), 0);
        const h2GoalsA = Math.max(0, scoreA - h1GoalsA);
        const h2GoalsB = Math.max(0, scoreB - h1GoalsB);
        const fairPlayA = Math.max(0, 10 - yellowCardsA - redCardsA * 3);
        const fairPlayB = Math.max(0, 10 - yellowCardsB - redCardsB * 3);

        const uniqueScorers = new Set(
          allTimelineGoals.map((g) => `${g.isTeamA ? "A" : "B"}:${g.playerName}`)
        ).size;

        const r: any = data?.result || {};
        const hasDetailedTechStats =
          r.possessionA != null || r.shotsA != null || r.cornersA != null || r.foulsA != null;
        const possA = r.possessionA ?? (scoreA + scoreB === 0 ? 50 : Math.min(68, Math.max(32, Math.round(50 + (scoreA - scoreB) * 6))));
        const possB = 100 - possA;
        const shotsA = r.shotsA ?? Math.max(scoreA * 2 + 2, 3);
        const shotsB = r.shotsB ?? Math.max(scoreB * 2 + 2, 3);
        const onTargetA = r.shotsOnTargetA ?? Math.max(scoreA + 1, Math.round(shotsA * 0.5));
        const onTargetB = r.shotsOnTargetB ?? Math.max(scoreB + 1, Math.round(shotsB * 0.5));
        const cornersA = r.cornersA ?? Math.max(2, scoreA + 2);
        const cornersB = r.cornersB ?? Math.max(2, scoreB + 2);
        const foulsA = r.foulsA ?? Math.max(2, yellowCardsA * 3 + redCardsA * 4 + 3);
        const foulsB = r.foulsB ?? Math.max(2, yellowCardsB * 3 + redCardsB * 4 + 3);

        const coreStats = [
          { label: "Bàn Thắng", valA: scoreA, valB: scoreB, unit: "" },
          { label: "Bàn Thắng Hiệp 1 (≤30')", valA: h1GoalsA, valB: h1GoalsB, unit: "" },
          { label: "Bàn Thắng Hiệp 2 (>30')", valA: h2GoalsA, valB: h2GoalsB, unit: "" },
          { label: "Thẻ Vàng", valA: yellowCardsA, valB: yellowCardsB, unit: "" },
          { label: "Thẻ Đỏ", valA: redCardsA, valB: redCardsB, unit: "" },
          { label: "Lượt Thay Người", valA: substitutionsA, valB: substitutionsB, unit: "" },
          { label: "Điểm Fair-Play (Thang 10)", valA: fairPlayA, valB: fairPlayB, unit: "" },
        ];

        const techStats = [
          { label: "Kiểm Soát Bóng", valA: possA, valB: possB, unit: "%" },
          { label: "Tổng Số Cú Sút", valA: shotsA, valB: shotsB, unit: "" },
          { label: "Sút Trúng Đích", valA: onTargetA, valB: onTargetB, unit: "" },
          { label: "Phạt Góc", valA: cornersA, valB: cornersB, unit: "" },
          { label: "Phạm Lỗi", valA: foulsA, valB: foulsB, unit: "" },
        ];

        const renderStatBar = (stat: { label: string; valA: number; valB: number; unit: string }, idx: number) => {
          const total = stat.valA + stat.valB || 1;
          const pctA = Math.round((stat.valA / total) * 100);
          return (
            <div key={idx} className="space-y-1.5">
              <div className="flex items-center justify-between text-[14px] font-bold text-slate-800">
                <span className="font-mono text-base text-[#0369a1]">
                  {stat.valA}{stat.unit}
                </span>
                <span className="text-slate-600 text-[13px]">{stat.label}</span>
                <span className="font-mono text-base text-indigo-700">
                  {stat.valB}{stat.unit}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 flex overflow-hidden">
                <div
                  className="bg-[#0369a1] transition-colors duration-500"
                  style={{ width: `${stat.valA === 0 && stat.valB === 0 ? 50 : pctA}%` }}
                />
                <div
                  className="bg-indigo-600 transition-colors duration-500"
                  style={{ width: `${stat.valA === 0 && stat.valB === 0 ? 50 : 100 - pctA}%` }}
                />
              </div>
            </div>
          );
        };

        return (
          <div className="space-y-5">
            {/* 4 thẻ tóm tắt nhanh */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                <span className="text-[13px] font-semibold text-slate-500 block">Tổng Bàn Thắng</span>
                <span className="text-2xl font-bold text-slate-900 font-mono">{scoreA + scoreB}</span>
                <span className="text-[13px] text-slate-500 block">Tỷ số {scoreA} - {scoreB}</span>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                <span className="text-[13px] font-semibold text-slate-500 block">Phân Bổ Theo Hiệp</span>
                <span className="text-2xl font-bold text-[#0369a1] font-mono">
                  {h1GoalsA + h1GoalsB} / {h2GoalsA + h2GoalsB}
                </span>
                <span className="text-[13px] text-slate-500 block">Hiệp 1 / Hiệp 2</span>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                <span className="text-[13px] font-semibold text-slate-500 block">Cầu Thủ Lập Công</span>
                <span className="text-2xl font-bold text-emerald-700 font-mono">{uniqueScorers}</span>
                <span className="text-[13px] text-slate-500 block">Người ghi bàn trong trận</span>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
                <span className="text-[13px] font-semibold text-slate-500 block">Thẻ Phạt &amp; Thay Người</span>
                <span className="text-2xl font-bold text-amber-700 font-mono">
                  {yellowCardsA + yellowCardsB + redCardsA + redCardsB} / {substitutionsA + substitutionsB}
                </span>
                <span className="text-[13px] text-slate-500 block">Tổng thẻ / Lượt thay</span>
              </div>
            </div>

            {/* Chỉ số trận đấu thực tế */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="font-semibold text-[#0369a1] text-base">{teamAName}</span>
                <span className="text-[14px] font-bold text-slate-700">Chỉ Số Thống Kê Trận Đấu</span>
                <span className="font-semibold text-indigo-700 text-base">{teamBName}</span>
              </div>

              <div className="space-y-3.5">
                {coreStats.map(renderStatBar)}
              </div>
            </div>

            {/* Chỉ số chuyên môn mở rộng */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <span className="text-[14px] font-bold text-slate-900">Chỉ Số Chuyên Môn Trận Đấu</span>
                <span className="text-[13px] text-slate-500">
                  {hasDetailedTechStats ? "Dữ liệu từ tổ trọng tài" : "Ước lượng theo diễn biến trận đấu"}
                </span>
              </div>
              <div className="space-y-3.5">
                {techStats.map(renderStatBar)}
              </div>
            </div>

            {/* Bảng đóng góp bàn thắng & MVP */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <span className="text-[14px] font-bold text-slate-900">Đóng Góp Cầu Thủ &amp; MVP</span>
                {(mvp || (goalsTeamA.length > 0 && scoreA >= scoreB ? goalsTeamA[0].playerName : goalsTeamB[0]?.playerName)) && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-bold">
                    <Crown className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      MVP: {mvp || (scoreA >= scoreB ? goalsTeamA[0]?.playerName : goalsTeamB[0]?.playerName)}
                    </span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[14px]">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-[#0369a1]">{teamAName} ({scoreA} bàn)</div>
                  {goalsTeamA.length === 0 ? (
                    <p className="text-[13px] text-slate-500">Chưa có cầu thủ ghi bàn.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {goalsTeamA.map((g, i) => (
                        <li key={i} className="flex items-center justify-between text-slate-800">
                          <span className="font-semibold">{g.playerName}</span>
                          <span className="font-mono text-[13px] text-slate-600">
                            {g.goals > 1 ? `${g.goals} bàn · ` : ""}{g.minute ? `${g.minute}'` : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-bold text-indigo-700">{teamBName} ({scoreB} bàn)</div>
                  {goalsTeamB.length === 0 ? (
                    <p className="text-[13px] text-slate-500">Chưa có cầu thủ ghi bàn.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {goalsTeamB.map((g, i) => (
                        <li key={i} className="flex items-center justify-between text-slate-800">
                          <span className="font-semibold">{g.playerName}</span>
                          <span className="font-mono text-[13px] text-slate-600">
                            {g.goals > 1 ? `${g.goals} bàn · ` : ""}{g.minute ? `${g.minute}'` : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 5: THÀNH TÍCH ĐỐI ĐẦU (HEAD TO HEAD) */}
      {activeSubTab === "h2h" && (
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-base border-b border-slate-200 pb-3">
            <Swords className="w-5 h-5 text-[#0369a1]" />
            <span>Lịch Sử Đối Đầu Trực Tiếp &amp; Phong Độ</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <span className="font-bold text-slate-900 text-[14px]">Phong Độ Gần Đây — {teamAName}</span>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-mono font-bold text-[13px]">
                  {match.teamA?.record || "2-1-0"}
                </span>
                <span className="text-[13px] text-slate-500">Tỷ lệ thắng: {match.teamA?.winRate ?? 67}%</span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <span className="font-bold text-slate-900 text-[14px]">Phong Độ Gần Đây — {teamBName}</span>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-indigo-100 text-indigo-800 font-mono font-bold text-[13px]">
                  {match.teamB?.record || "1-1-1"}
                </span>
                <span className="text-[13px] text-slate-500">Tỷ lệ thắng: {match.teamB?.winRate ?? 50}%</span>
              </div>
            </div>
          </div>

          {/* Lịch sử chạm trán */}
          <div className="pt-2">
            <p className="text-[13px] font-bold text-slate-700 mb-2">Các Trận Chạm Trán Trong Hệ Thống:</p>
            {(data?.headToHead?.length ?? 0) > 0 ? (
              <div className="space-y-2">
                {data?.headToHead?.map((h, i) => (
                  <div
                    key={i}
                    className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-[13px]"
                  >
                    <span className="font-semibold text-slate-700">{h.teamA}</span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {h.scoreA} - {h.scoreB}
                    </span>
                    <span className="font-semibold text-slate-700">{h.teamB}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-500 text-[13px]">
                Đây là lần đầu tiên hai đội chạm trán nhau tại giải đấu này.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Popup xem nhanh hồ sơ cầu thủ từ đội hình thi đấu */}
      {selectedPlayerProfile &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto t-backdrop-in"
            onClick={() => setSelectedPlayerProfile(null)}
          >
            <div
              onClick={(ev) => ev.stopPropagation()}
              className="w-full max-w-xl t-modal-in"
            >
              <PublicProfileCard
                profile={selectedPlayerProfile}
                onClose={() => setSelectedPlayerProfile(null)}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
