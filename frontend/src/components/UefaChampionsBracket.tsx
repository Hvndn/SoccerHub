"use client";

import React, { useMemo } from "react";
import {
  Trophy,
  Calendar,
  ChevronRight,
  Check,
  RefreshCw,
  Award,
} from "lucide-react";
import type {
  Tournament,
  TournamentBracketData,
  BracketMatch,
} from "@/lib/tournamentService";

interface UefaChampionsBracketProps {
  bracket: TournamentBracketData;
  tournament: Tournament;
  onSelectMatch: (match: BracketMatch, roundName?: string) => void;
  canManage?: boolean;
  isClosed?: boolean;
  myTeam?: any;
  savingMatch?: string | null;
  handleSaveScore?: (match: BracketMatch) => void;
  scores?: Record<string, { a: string; b: string }>;
  setScore?: (matchId: string, side: "a" | "b", val: string) => void;
  setConfirmUndo?: (match: BracketMatch) => void;
}

export default function UefaChampionsBracket({
  bracket,
  tournament,
  onSelectMatch,
  canManage = false,
  isClosed = false,
  myTeam,
  savingMatch,
  handleSaveScore,
  scores = {},
  setScore,
  setConfirmUndo,
}: UefaChampionsBracketProps) {
  // Tách riêng các vòng Vòng Bảng (không nối cây SVG) và các vòng Knockout (cây đối xứng)
  const { groupRounds, knockoutRounds, hasBestRunnerUp } = useMemo(() => {
    const all = bracket.rounds || [];
    const gRounds: typeof all = [];
    const kRounds: typeof all = [];
    let bestRunner = false;
    for (const r of all) {
      const isGrp =
        Boolean((r as any).groupStage) ||
        String(r.name || "").startsWith("Vòng Bảng");
      if (isGrp) {
        gRounds.push(r);
      } else {
        kRounds.push(r);
        for (const m of r.matches || []) {
          if (
            String(m.teamA?.name || "").includes("Nhì Xuất Sắc") ||
            String(m.teamB?.name || "").includes("Nhì Xuất Sắc")
          ) {
            bestRunner = true;
          }
        }
      }
    }
    return {
      groupRounds: gRounds,
      knockoutRounds: kRounds,
      hasBestRunnerUp: bestRunner,
    };
  }, [bracket.rounds]);

  // Gom các trận vòng bảng theo từng bảng (Bảng A, B, C...) nếu có groupName
  const matchesByGroup = useMemo(() => {
    const map = new Map<string, Array<{ match: BracketMatch; roundName: string }>>();
    for (const r of groupRounds) {
      for (const m of r.matches || []) {
        const gKey = String((m as any).groupName || r.name || "Vòng Bảng");
        if (!map.has(gKey)) map.set(gKey, []);
        map.get(gKey)!.push({ match: m, roundName: r.name });
      }
    }
    return Array.from(map.entries());
  }, [groupRounds]);

  const numRounds = knockoutRounds.length;

  // Trận chung kết ở trung tâm
  const finalRound = numRounds > 0 ? knockoutRounds[numRounds - 1] : null;
  const finalMatch = finalRound?.matches?.[0] || null;

  // Các vòng Knockout dẫn tới chung kết (ngoài chung kết)
  const leadRounds = useMemo(() => {
    if (numRounds <= 1) return [];
    return knockoutRounds.slice(0, numRounds - 1);
  }, [knockoutRounds, numRounds]);

  // Chia đều linh hoạt theo số đội tham gia: Cánh Trái (Left Wing) và Cánh Phải (Right Wing)
  const { leftRounds, rightRounds } = useMemo(() => {
    const left: Array<{ name: string; roundIdx: number; matches: BracketMatch[] }> = [];
    const right: Array<{ name: string; roundIdx: number; matches: BracketMatch[] }> = [];

    leadRounds.forEach((r, ri) => {
      const total = r.matches?.length || 0;
      const half = Math.ceil(total / 2);
      const leftPart = (r.matches || []).slice(0, half);
      const rightPart = (r.matches || []).slice(half);

      left.push({ name: r.name, roundIdx: ri, matches: leftPart });
      right.push({ name: r.name, roundIdx: ri, matches: rightPart });
    });

    return { leftRounds: left, rightRounds: right };
  }, [leadRounds]);

  // Chiều cao tự động co giãn theo số lượng trận ở vòng đầu tiên
  const baseOuterMatches = Math.max(leftRounds[0]?.matches?.length || 1, 1);
  const canvasMinHeight = Math.max(baseOuterMatches * 145, 380);

  // Render thẻ đội bóng chuẩn thanh lịch
  const renderTeamRow = (
    team: any,
    score: number | undefined,
    isWinner: boolean,
    isDone: boolean
  ) => {
    const isMy = Boolean(myTeam && team?.name && team.name === myTeam.teamName);
    const initial = (team?.name || "?").substring(0, 2).toUpperCase();

    return (
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
          isWinner
            ? "bg-sky-50/90 text-[#0369a1] font-bold border-l-4 border-[#0369a1]"
            : "text-slate-800 font-semibold hover:bg-slate-50"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* Logo / Badge */}
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-[13px] shrink-0 border ${
              isWinner
                ? "bg-[#0369a1] text-white border-sky-600 shadow-xs"
                : "bg-slate-100 text-slate-700 border-slate-300"
            }`}
          >
            {initial}
          </div>

          {/* Hạt giống (Seed) */}
          {team?.seed && (
            <span className="w-5 h-5 rounded-full bg-slate-100 border border-slate-300 text-slate-600 text-[13px] font-mono font-bold flex items-center justify-center shrink-0">
              {team.seed}
            </span>
          )}

          {/* Tên đội */}
          <span className="text-[13px] sm:text-[14px] truncate" title={team?.name}>
            {team?.name || (team?.tbd ? "Chờ xác định" : "TBD")}
          </span>

          {isWinner && <span className="text-amber-500 shrink-0">👑</span>}
          {isMy && (
            <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[13px] font-bold border border-sky-200 shrink-0">
              Đội bạn
            </span>
          )}
        </div>

        {/* Tỷ số */}
        {isDone && typeof score === "number" && (
          <span
            className={`font-mono text-[14px] font-bold px-2 py-0.5 rounded ${
              isWinner
                ? "bg-[#0369a1] text-white font-semibold"
                : "bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            {score}
          </span>
        )}
      </div>
    );
  };

  // Render thẻ cặp đấu thanh lịch chuẩn Turfzone
  const renderUefaMatchCard = (
    match: BracketMatch,
    roundName: string,
    matchBadgeLabel?: string
  ) => {
    // Trường hợp trận có đội Miễn Vòng (BYE)
    if (match.status === "BYE" && match.bye) {
      return (
        <div
          onClick={() => onSelectMatch(match, roundName)}
          className="w-full min-w-[210px] max-w-[260px] p-3 rounded-2xl bg-amber-50/70 border border-amber-300 text-slate-800 shadow-xs cursor-pointer hover:border-amber-400 hover:shadow-sm transition-colors select-none"
        >
          <div className="flex items-center justify-between gap-1 mb-1.5 text-[13px]">
            <span className="font-mono text-amber-800 font-bold">{matchBadgeLabel || match.matchId}</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-950 text-[13px] font-bold border border-amber-300">
              Miễn Vòng
            </span>
          </div>
          <div className="flex items-center gap-2 font-bold text-[14px] text-slate-900">
            <span className="text-amber-500">👑</span>
            <span className="truncate">{match.bye.name}</span>
          </div>
          <p className="text-[13px] text-slate-500 mt-1">Đã vào thẳng vòng tiếp theo</p>
        </div>
      );
    }

    const isDone = match.status === "DONE";
    const cur = scores[match.matchId] ?? {
      a: String(match.scoreA ?? 0),
      b: String(match.scoreB ?? 0),
    };
    const editable =
      canManage &&
      !isClosed &&
      match.status === "SCHEDULED" &&
      match.teamA &&
      !match.teamA.tbd &&
      match.teamB &&
      !match.teamB.tbd &&
      handleSaveScore &&
      setScore;

    return (
      <div className="relative group/card w-full min-w-[210px] max-w-[260px] select-none">
        {/* Khung thẻ chính màu sáng trang nhã */}
        <div
          onClick={() => onSelectMatch(match, roundName)}
          className={`cursor-pointer rounded-2xl border transition-colors duration-200 overflow-hidden shadow-xs hover:shadow-md ${
            isDone
              ? "bg-white border-sky-300 ring-2 ring-sky-100 hover:border-[#0369a1]"
              : "bg-white border-slate-200 hover:border-sky-400"
          }`}
        >
          {/* Header nhỏ: Mã trận & Lịch đấu */}
          <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[13px] text-slate-500">
            <span className="font-mono font-bold text-[#0369a1]">
              {matchBadgeLabel || match.matchId}
            </span>
            <div className="flex items-center gap-1">
              {isDone ? (
                <span className="text-emerald-700 font-bold">Hết giờ</span>
              ) : match.matchDate ? (
                <span className="flex items-center gap-1 text-slate-600">
                  <Calendar className="w-3 h-3 text-[#0369a1]" />
                  {match.matchDate.split("-").slice(1).reverse().join("/")}
                </span>
              ) : (
                <span className="text-slate-400">Sắp đấu</span>
              )}
            </div>
          </div>

          {/* Hai hàng đội bóng */}
          <div className="divide-y divide-slate-100">
            {renderTeamRow(
              match.teamA,
              match.scoreA,
              Boolean(isDone && match.winner === match.teamA?.name),
              isDone
            )}
            {renderTeamRow(
              match.teamB,
              match.scoreB,
              Boolean(isDone && match.winner === match.teamB?.name),
              isDone
            )}
          </div>

          {/* Dải chân thẻ: Nút xem chi tiết */}
          <div className="px-2.5 py-1.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-[13px]">
            <span className="text-[#0369a1] font-bold flex items-center gap-1 group-hover/card:text-[#075985] transition-colors">
              <span>Chi tiết trận</span>
              <ChevronRight className="w-3 h-3 transition-transform group-hover/card:translate-x-0.5" />
            </span>
            {canManage && !isClosed && isDone && setConfirmUndo && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmUndo(match);
                }}
                className="text-rose-600 hover:text-rose-700 font-bold hover:underline"
              >
                Huỷ KQ
              </button>
            )}
          </div>
        </div>

        {/* Khối nhập tỷ số nhanh cho Ban Tổ Chức (nếu đang ở trạng thái có thể đá) */}
        {editable && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-1.5"
          >
            <input
              type="number"
              min={0}
              value={cur.a}
              onChange={(e) => setScore && setScore(match.matchId, "a", e.target.value)}
              className="w-12 px-1.5 py-1 rounded bg-white text-slate-900 font-mono font-bold text-center text-[13px] border border-slate-300 focus:outline-none focus:border-[#0369a1]"
            />
            <span className="text-slate-400 font-bold">-</span>
            <input
              type="number"
              min={0}
              value={cur.b}
              onChange={(e) => setScore && setScore(match.matchId, "b", e.target.value)}
              className="w-12 px-1.5 py-1 rounded bg-white text-slate-900 font-mono font-bold text-center text-[13px] border border-slate-300 focus:outline-none focus:border-[#0369a1]"
            />
            <button
              type="button"
              disabled={savingMatch === match.matchId}
              onClick={() => handleSaveScore(match)}
              className="flex-1 py-1 rounded bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] flex items-center justify-center gap-1 cursor-pointer transition-colors active:scale-95"
            >
              {savingMatch === match.matchId ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Check className="w-3 h-3" />
              )}
              <span>Lưu</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative rounded-3xl overflow-hidden border border-slate-200 bg-white text-slate-900 shadow-sm">
      {/* Nền thể thao trang nhã, sạch sẽ */}
      <div className="absolute inset-0 bg-slate-50/60 pointer-events-none" />

      {/* Header Gọn Gàng & Thanh Lịch */}
      <div className="relative z-10 pt-5 pb-4 text-center px-4 space-y-1 border-b border-slate-100">
        <p className="text-[13px] font-bold text-[#0369a1] flex items-center justify-center gap-1.5">
          <Trophy className="w-4 h-4 text-[#0369a1]" />
          <span>
            {groupRounds.length > 0
              ? "Bảng Đấu & Nhánh Đấu Loại Trực Tiếp"
              : "Sơ Đồ Nhánh Đấu Đối Xứng"}
          </span>
        </p>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
          {tournament.title}
        </h2>
        <p className="text-[13px] font-medium text-slate-500">
          {bracket.drawnAt
            ? `Bốc thăm lúc ${bracket.drawnAt.slice(0, 16).replace("T", " ")} • ${bracket.teamCount || (knockoutRounds[0]?.matches?.length || 1) * 2} đội`
            : "Sơ đồ thi đấu trực tiếp"}
        </p>
        {hasBestRunnerUp && (
          <p className="text-[13px] text-sky-800 font-medium pt-0.5">
            Suất <strong>Nhì Xuất Sắc</strong> dành cho đội nhì có điểm/hiệu số cao nhất trong các bảng.
          </p>
        )}
      </div>

      {/* VÒNG BẢNG (hiển thị tách biệt theo từng bảng, không nối mũi tên loại trực tiếp) */}
      {matchesByGroup.length > 0 && (
        <div className="relative z-10 p-4 sm:p-5 border-b border-slate-200 bg-slate-50/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Vòng Bảng ({matchesByGroup.length} bảng)
            </h3>
            <span className="text-[13px] text-slate-500">
              Đá vòng tròn tính điểm trong từng bảng để chọn đội vào vòng loại trực tiếp
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {matchesByGroup.map(([gName, items]) => (
              <div
                key={gName}
                className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-sm font-bold text-[#0369a1]">{gName}</span>
                  <span className="text-[13px] text-slate-500">{items.length} trận</span>
                </div>
                <div className="space-y-2.5 flex flex-col items-stretch">
                  {items.map(({ match: m, roundName }, idx) => (
                    <div key={m.matchId || idx} className="w-full [&>div]:max-w-none [&>div]:min-w-0">
                      {renderUefaMatchCard(m, roundName, m.matchId || `${gName}-${idx + 1}`)}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KHUNG CUỘN CHỨA CÂY NHÁNH ĐẤU ĐỐI XỨNG (CHỈ VÒNG KNOCKOUT) */}
      <div className="relative z-10 p-4 sm:p-6 overflow-x-auto select-none">
        {groupRounds.length > 0 && knockoutRounds.length > 0 && (
          <div className="mb-3 text-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-[#0369a1] text-[13px] font-bold">
              Vòng Loại Trực Tiếp
            </span>
          </div>
        )}
        <div
          className="flex items-center justify-center min-w-[820px] xl:min-w-0 gap-2 sm:gap-4 mx-auto"
          style={{ minHeight: `${canvasMinHeight}px` }}
        >
          {/* ======================================================== */}
          {/* CÁNH TRÁI (LEFT WING): NỬA TRÊN CỦA NHÁNH ĐẤU */}
          {/* ======================================================== */}
          <div className="flex-1 flex items-stretch justify-end gap-2 sm:gap-4">
            {leftRounds.map((lr, rIdx) => {
              const isLastLeft = rIdx === leftRounds.length - 1;
              const nextLeft = !isLastLeft ? leftRounds[rIdx + 1] : null;

              return (
                <React.Fragment key={`left-col-${rIdx}`}>
                  {/* Cột cặp đấu bên trái */}
                  <div className="flex flex-col justify-around py-2 w-[220px] sm:w-[250px] shrink-0">
                    {/* Tiêu đề vòng */}
                    <div className="text-center py-1.5 px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-[13px] font-bold mb-3 shadow-2xs">
                      {lr.name}
                    </div>

                    {/* Danh sách trận */}
                    <div className="flex-1 flex flex-col justify-around gap-6">
                      {lr.matches.map((m, mIdx) => {
                        const totalRoundMatches = (knockoutRounds[lr.roundIdx]?.matches?.length || 1);
                        const fallbackLabel =
                          totalRoundMatches >= 8
                            ? `R16-${mIdx + 1}`
                            : totalRoundMatches >= 4
                            ? `QF-${mIdx + 1}`
                            : `BK${mIdx + 1}`;
                        return (
                          <div key={m.matchId || mIdx} className="w-full">
                            {renderUefaMatchCard(m, lr.name, m.matchId || fallbackLabel)}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* SVG CONNECTORS NỐI CỘT TRÁI SANG CỘT KẾ TIẾP (HƯỚNG VÀO GIỮA) */}
                  {nextLeft && (
                    <div className="w-10 sm:w-16 shrink-0 flex flex-col justify-around py-2">
                      <div className="h-[36px] mb-3" />
                      <div className="flex-1 flex flex-col justify-around">
                        {nextLeft.matches.map((_, pIdx) => {
                          const pA = lr.matches[2 * pIdx];
                          const pB = lr.matches[2 * pIdx + 1];
                          const topWin = pA?.status === "DONE" && pA.winner;
                          const botWin = pB?.status === "DONE" && pB.winner;

                          return (
                            <div key={`l-conn-${rIdx}-${pIdx}`} className="flex-1 relative flex items-center justify-center">
                              <svg className="w-full h-full overflow-visible" viewBox="0 0 50 100" preserveAspectRatio="none">
                                {/* Nối từ trận trên rẽ xuống */}
                                <path
                                  d="M 0 25 L 25 25 Q 35 25 35 35 L 35 50"
                                  fill="none"
                                  stroke={topWin ? "#0369a1" : "#cbd5e1"}
                                  strokeWidth={topWin ? "2.5" : "2"}
                                />
                                {/* Nối từ trận dưới rẽ lên */}
                                <path
                                  d="M 0 75 L 25 75 Q 35 75 35 65 L 35 50"
                                  fill="none"
                                  stroke={botWin ? "#0369a1" : "#cbd5e1"}
                                  strokeWidth={botWin ? "2.5" : "2"}
                                />
                                {/* Nhánh gộp đi thẳng tiếp sang phải */}
                                <path
                                  d="M 35 50 L 50 50"
                                  fill="none"
                                  stroke={topWin || botWin ? "#0369a1" : "#cbd5e1"}
                                  strokeWidth={topWin || botWin ? "2.5" : "2"}
                                />
                                {/* Nút giao */}
                                <circle
                                  cx="35"
                                  cy="50"
                                  r={topWin || botWin ? "3.5" : "2.5"}
                                  fill={topWin || botWin ? "#0369a1" : "#94a3b8"}
                                />
                              </svg>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Nối từ Bán Kết 1 (SF-1) thẳng vào Cúp trung tâm */}
                  {isLastLeft && (
                    <div className="w-10 sm:w-16 shrink-0 flex items-center justify-center">
                      <svg className="w-full h-full overflow-visible" viewBox="0 0 50 100" preserveAspectRatio="none">
                        <path d="M 0 50 L 50 50" fill="none" stroke="#0369a1" strokeWidth="2.5" />
                        <circle cx="50" cy="50" r="3.5" fill="#0369a1" />
                      </svg>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* ======================================================== */}
          {/* TRUNG TÂM: CHIẾC CÚP VÔ ĐỊCH DANH GIÁ & TRẬN CHUNG KẾT */}
          {/* ======================================================== */}
          <div className="w-[280px] sm:w-[320px] shrink-0 flex flex-col items-center justify-center py-4 px-2 relative">
            {/* HUY HIỆU CÚP VÔ ĐỊCH KIM LOẠI THANH LỊCH */}
            <div className="relative mb-3 flex flex-col items-center">
              <div className="w-24 h-32 relative flex items-center justify-center drop-shadow-sm">
                <svg viewBox="0 0 100 125" className="w-full h-full">
                  <defs>
                    <linearGradient id="cupSilver" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#f8fafc" />
                      <stop offset="25%" stopColor="#cbd5e1" />
                      <stop offset="50%" stopColor="#f1f5f9" />
                      <stop offset="75%" stopColor="#94a3b8" />
                      <stop offset="100%" stopColor="#e2e8f0" />
                    </linearGradient>
                    <linearGradient id="cupHandles" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="50%" stopColor="#94a3b8" />
                      <stop offset="100%" stopColor="#64748b" />
                    </linearGradient>
                  </defs>

                  {/* Quai Cúp Tai Voi Trái */}
                  <path
                    d="M 34 24 C 10 24 6 58 36 68 L 36 62 C 14 54 18 30 34 30 Z"
                    fill="url(#cupHandles)"
                  />
                  {/* Quai Cúp Tai Voi Phải */}
                  <path
                    d="M 66 24 C 90 24 94 58 64 68 L 64 62 C 86 54 82 30 66 30 Z"
                    fill="url(#cupHandles)"
                  />
                  {/* Thân Cúp Chính */}
                  <path
                    d="M 32 20 L 68 20 C 66 58 60 76 50 82 C 40 76 34 58 32 20 Z"
                    fill="url(#cupSilver)"
                    stroke="#94a3b8"
                    strokeWidth="0.8"
                  />
                  {/* Miệng cúp & viền */}
                  <ellipse cx="50" cy="20" rx="18" ry="4" fill="#ffffff" />
                  <ellipse cx="50" cy="20" rx="15" ry="2.5" fill="#64748b" />
                  {/* Ngôi sao cúp */}
                  <path
                    d="M 50 40 L 52 45 L 57 45 L 53 48 L 55 53 L 50 50 L 45 53 L 47 48 L 43 45 L 48 45 Z"
                    fill="#0369a1"
                    opacity="0.8"
                  />
                  {/* Cổ cúp */}
                  <rect x="46" y="82" width="8" height="12" fill="url(#cupSilver)" />
                  {/* Đế Cúp */}
                  <path d="M 40 94 L 60 94 L 64 105 L 36 105 Z" fill="url(#cupSilver)" />
                  <rect x="32" y="105" width="36" height="6" rx="2" fill="#334155" stroke="#64748b" strokeWidth="0.5" />
                </svg>
              </div>

              {/* Huy hiệu Chung Kết Vàng */}
              <div className="flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[13px] font-bold shadow-xs">
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                <span>CHUNG KẾT TRANH CÚP</span>
              </div>
            </div>

            {/* Thẻ Trận Chung Kết */}
            {finalMatch ? (
              <div className="w-full">
                {renderUefaMatchCard(finalMatch, finalRound?.name || "Chung Kết", "CHUNG KẾT")}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-slate-500 text-[13px]">
                Đang chờ xác định 2 đội tiến vào trận chung kết
              </div>
            )}

            {/* Banner Đội Vô Địch nếu trận Chung Kết đã xong */}
            {finalMatch?.status === "DONE" && finalMatch?.winner && (
              <div className="mt-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-center space-y-1 shadow-sm">
                <span className="text-[13px] font-semibold text-amber-800 tracking-wider flex items-center justify-center gap-1">
                  <span>★</span>
                  <span>ĐỘI BÓNG VÔ ĐỊCH</span>
                  <span>★</span>
                </span>
                <h3 className="text-xl font-bold text-slate-900">
                  👑 {finalMatch.winner}
                </h3>
              </div>
            )}
          </div>

          {/* ======================================================== */}
          {/* CÁNH PHẢI (RIGHT WING): NỬA DƯỚI CỦA NHÁNH ĐẤU (ĐỐI XỨNG) */}
          {/* ======================================================== */}
          <div className="flex-1 flex items-stretch justify-start gap-2 sm:gap-4">
            {/* Đảo ngược thứ tự các vòng để Bán kết nằm sát Cúp, Vòng ngoài cùng nằm xa nhất bên phải */}
            {rightRounds
              .slice()
              .reverse()
              .map((rr, rRevIdx) => {
                const originalIdx = rightRounds.length - 1 - rRevIdx;
                const isClosestToCup = rRevIdx === 0;

                return (
                  <React.Fragment key={`right-col-${originalIdx}`}>
                    {/* Nối từ Cúp trung tâm sang Bán Kết 2 (SF-2) */}
                    {isClosestToCup && (
                      <div className="w-10 sm:w-16 shrink-0 flex items-center justify-center">
                        <svg className="w-full h-full overflow-visible" viewBox="0 0 50 100" preserveAspectRatio="none">
                          <path d="M 0 50 L 50 50" fill="none" stroke="#0369a1" strokeWidth="2.5" />
                          <circle cx="0" cy="50" r="3.5" fill="#0369a1" />
                        </svg>
                      </div>
                    )}

                    {/* SVG CONNECTORS NỐI CỘT NGOÀI HƯỚNG VÀO TRONG BÊN PHẢI */}
                    {!isClosestToCup && (
                      <div className="w-10 sm:w-16 shrink-0 flex flex-col justify-around py-2">
                        <div className="h-[36px] mb-3" />
                        <div className="flex-1 flex flex-col justify-around">
                          {rightRounds[originalIdx]?.matches?.map((_, pIdx) => {
                            const outerMatches = rightRounds[originalIdx - 1]?.matches || [];
                            const pA = outerMatches[2 * pIdx];
                            const pB = outerMatches[2 * pIdx + 1];
                            const topWin = pA?.status === "DONE" && pA.winner;
                            const botWin = pB?.status === "DONE" && pB.winner;

                            return (
                              <div key={`r-conn-${originalIdx}-${pIdx}`} className="flex-1 relative flex items-center justify-center">
                                <svg className="w-full h-full overflow-visible" viewBox="0 0 50 100" preserveAspectRatio="none">
                                  {/* Nhánh gộp từ phải vào */}
                                  <path
                                    d="M 50 25 L 25 25 Q 15 25 15 35 L 15 50"
                                    fill="none"
                                    stroke={topWin ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={topWin ? "2.5" : "2"}
                                  />
                                  <path
                                    d="M 50 75 L 25 75 Q 15 75 15 65 L 15 50"
                                    fill="none"
                                    stroke={botWin ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={botWin ? "2.5" : "2"}
                                  />
                                  <path
                                    d="M 15 50 L 0 50"
                                    fill="none"
                                    stroke={topWin || botWin ? "#0369a1" : "#cbd5e1"}
                                    strokeWidth={topWin || botWin ? "2.5" : "2"}
                                  />
                                  <circle
                                    cx="15"
                                    cy="50"
                                    r={topWin || botWin ? "3.5" : "2.5"}
                                    fill={topWin || botWin ? "#0369a1" : "#94a3b8"}
                                  />
                                </svg>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Cột cặp đấu bên phải */}
                    <div className="flex flex-col justify-around py-2 w-[220px] sm:w-[250px] shrink-0">
                      {/* Tiêu đề vòng */}
                      <div className="text-center py-1.5 px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-[13px] font-bold mb-3 shadow-2xs">
                        {rr.name}
                      </div>

                      {/* Danh sách trận */}
                      <div className="flex-1 flex flex-col justify-around gap-6">
                        {rr.matches.map((m, mIdx) => {
                          const totalRoundMatches = (knockoutRounds[rr.roundIdx]?.matches?.length || 1);
                          const baseIdx =
                            totalRoundMatches >= 8
                              ? 4 + mIdx + 1
                              : totalRoundMatches >= 4
                              ? 2 + mIdx + 1
                              : 2;
                          const fallbackLabel =
                            totalRoundMatches >= 8
                              ? `R16-${baseIdx}`
                              : totalRoundMatches >= 4
                              ? `QF-${baseIdx}`
                              : `BK${baseIdx}`;
                          return (
                            <div key={m.matchId || mIdx} className="w-full">
                              {renderUefaMatchCard(m, rr.name, m.matchId || fallbackLabel)}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
          </div>
        </div>
      </div>

      {/* DẢI GHI CHÚ CHÂN KHUNG NHÁNH ĐẤU */}
      <div className="relative z-10 p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-600">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#0369a1] inline-block" />
            <span className="text-slate-800 font-semibold">Đội chiến thắng đi tiếp</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-slate-300 inline-block" />
            <span>Sắp diễn ra</span>
          </span>
        </div>
        <div className="flex items-center gap-2 text-[#0369a1] font-medium">
          <span>* Bấm vào bất kỳ cặp đấu nào để mở chi tiết trận đấu</span>
        </div>
      </div>
    </div>
  );
}
