"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Trophy,
  Shuffle,
  Play,
  Pause,
  CheckCircle2,
  Sparkles,
  Zap,
  Volume2,
  VolumeX,
  X,
  ShieldCheck,
  Check,
  Lock,
  RotateCcw,
} from "lucide-react";

export interface DrawPair {
  matchId: string;
  teamA: string;
  teamB: string;
}

export interface DrawTeamMeta {
  teamName: string;
  seed?: number | null;
  form?: string | null;
  winRate?: number | null;
  played?: number | null;
}

export interface DrawGroup {
  name: string;
  letter?: string;
  teams: Array<{ name: string; form?: string | null }>;
}

export interface DrawLotteryOverlayProps {
  open: boolean;
  tournamentTitle: string;
  pairs: DrawPair[];
  byes?: string[];
  groups?: DrawGroup[];
  onDone: () => void;
  inline?: boolean;
  format?: string;
  teams?: DrawTeamMeta[];
  seededTeams?: Array<{ name: string; seed?: number; pot?: number }>;
}

type DrawPhase = "idle" | "mixing" | "opening" | "revealed";

/**
 * Sân khấu Lễ Bốc Thăm Bể Bóng & Mở Thăm Truyền Hình (UEFA/FIFA Pot & Ball Style)
 * - 100% Inline trong trang, không popup/modal.
 * - Hiệu ứng 3 pha: Xoay trộn bể bóng -> Quả bóng bay ra & tách mở lá thăm -> Chốt vào bảng cặp đấu.
 * - Ẩn tên đội ở các cặp chưa bốc để giữ trọn sự hồi hộp.
 */
export default function DrawLotteryOverlay({
  open,
  tournamentTitle,
  pairs,
  byes = [],
  groups = [],
  onDone,
  format = "KNOCKOUT",
  teams = [],
  seededTeams = [],
}: DrawLotteryOverlayProps) {
  const isGroupMode = Boolean(groups && groups.length > 0);

  // Danh sách lượt bốc xen kẽ từng bảng (Bảng A vị trí 1 -> Bảng B vị trí 1 -> ...)
  const groupAssignments = useMemo(() => {
    if (!groups || groups.length === 0) return [];
    const maxLen = Math.max(...groups.map((g) => g.teams?.length || 0));
    const list: Array<{ groupName: string; groupIdx: number; slotIdx: number; teamName: string }> = [];
    for (let s = 0; s < maxLen; s++) {
      for (let g = 0; g < groups.length; g++) {
        const tm = groups[g]?.teams?.[s];
        if (tm?.name) {
          list.push({
            groupName: groups[g].name,
            groupIdx: g,
            slotIdx: s,
            teamName: tm.name,
          });
        }
      }
    }
    return list;
  }, [groups]);

  const totalSteps = isGroupMode ? groupAssignments.length : pairs.length;
  const totalPairs = totalSteps;
  const [lockedPairs, setLockedPairs] = useState(0);
  const [phase, setPhase] = useState<DrawPhase>("idle");
  const [shufflingNames, setShufflingNames] = useState<{ a: string; b: string }>({ a: "", b: "" });
  const [autoPlay, setAutoPlay] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  // Danh sách toàn bộ các đội tham gia
  const allTeamsList = useMemo(() => {
    const list: string[] = [];
    if (isGroupMode) {
      groupAssignments.forEach((item) => {
        if (item.teamName && !list.includes(item.teamName)) list.push(item.teamName);
      });
    } else {
      pairs.forEach((p) => {
        if (p.teamA && !list.includes(p.teamA)) list.push(p.teamA);
        if (p.teamB && !list.includes(p.teamB)) list.push(p.teamB);
      });
      byes.forEach((b) => {
        if (b && !list.includes(b)) list.push(b);
      });
    }
    if (list.length === 0 && teams && teams.length > 0) {
      teams.forEach((t) => {
        if (t.teamName && !list.includes(t.teamName)) list.push(t.teamName);
      });
    }
    return list;
  }, [isGroupMode, groupAssignments, pairs, byes, teams]);

  // Các đội còn lại chưa được bốc (để hiển thị trong lồng bóng)
  const remainingTeams = useMemo(() => {
    const drawn = new Set<string>();
    if (isGroupMode) {
      for (let i = 0; i < lockedPairs; i++) {
        if (groupAssignments[i]?.teamName) drawn.add(groupAssignments[i].teamName);
      }
    } else {
      for (let i = 0; i < lockedPairs; i++) {
        if (pairs[i]?.teamA) drawn.add(pairs[i].teamA);
        if (pairs[i]?.teamB) drawn.add(pairs[i].teamB);
      }
    }
    return allTeamsList.filter((name) => !drawn.has(name));
  }, [isGroupMode, groupAssignments, allTeamsList, pairs, lockedPairs]);

  // Chia các nhóm hạt giống (Nhóm 1, 2, 3, 4 tùy theo số đội)
  const { seedPots, teamPotMap } = useMemo(() => {
    const baseList: Array<{ name: string; seed: number; pot?: number }> =
      seededTeams && seededTeams.length > 0
        ? seededTeams.map((t, i) => ({
            name: t.name,
            seed: t.seed ?? i + 1,
            pot: t.pot,
          }))
        : allTeamsList.map((name, i) => {
            const meta = teams.find((m) => m.teamName === name);
            return {
              name,
              seed: meta?.seed ?? i + 1,
            };
          });

    const n = baseList.length;
    if (n === 0) return { seedPots: [] as Array<{ pot: number; label: string; items: Array<{ name: string; seed: number }> }>, teamPotMap: {} as Record<string, { seed: number; pot: number }> };

    const potCount = n >= 8 ? 4 : n >= 4 ? 2 : 1;
    const potSize = Math.max(1, Math.ceil(n / potCount));
    const sorted = [...baseList].sort((a, b) => a.seed - b.seed);
    const potsMap: Record<number, Array<{ name: string; seed: number }>> = {};
    const lookup: Record<string, { seed: number; pot: number }> = {};

    sorted.forEach((item, idx) => {
      const potNum = item.pot && item.pot >= 1 && item.pot <= potCount
        ? item.pot
        : Math.min(potCount, Math.floor(idx / potSize) + 1);
      if (!potsMap[potNum]) potsMap[potNum] = [];
      potsMap[potNum].push({ name: item.name, seed: item.seed });
      lookup[item.name] = { seed: item.seed, pot: potNum };
    });

    const potsArr = Array.from({ length: potCount }, (_, i) => i + 1).map((pNum) => ({
      pot: pNum,
      label: pNum === 1 && potCount > 1 ? `Nhóm ${pNum} (Hạt giống)` : `Nhóm ${pNum}`,
      items: potsMap[pNum] || [],
    }));

    return { seedPots: potsArr, teamPotMap: lookup };
  }, [seededTeams, allTeamsList, teams]);

  const remainingSet = useMemo(() => new Set(remainingTeams), [remainingTeams]);

  // Mã viết tắt 2 ký tự (bỏ tiền tố FC / CLB để không bị lặp toàn chữ F)
  const getBallCode = useCallback((name: string): string => {
    const clean = (name || "").replace(/^(fc|clb)\s+/i, "").trim();
    if (!clean) return "?";
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }, []);

  const getPotBallStyle = useCallback(
    (name: string, idx: number): string => {
      const potNum = teamPotMap[name]?.pot ?? ((idx % 4) + 1);
      if (potNum === 1) return "bg-gradient-to-br from-sky-500 to-[#0369a1] border-sky-200 text-white";
      if (potNum === 2) return "bg-gradient-to-br from-amber-300 to-amber-500 border-amber-200 text-slate-900";
      if (potNum === 3) return "bg-gradient-to-br from-emerald-400 to-emerald-600 border-emerald-200 text-white";
      return "bg-gradient-to-br from-violet-400 to-violet-600 border-violet-200 text-white";
    },
    [teamPotMap]
  );

  // Âm thanh tinh tế khi trộn bóng / mở lá thăm
  const playTone = useCallback(
    (freqStart: number, freqEnd: number, duration = 0.09) => {
      if (!soundOn || typeof window === "undefined") return;
      try {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + duration);
        gain.gain.setValueAtTime(0.04, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration + 0.02);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration + 0.03);
      } catch {
        /* ignore audio errors */
      }
    },
    [soundOn]
  );

  const isDone = lockedPairs >= totalPairs;
  const isBusy = phase === "mixing" || phase === "opening";
  const currentPairIdx = Math.min(lockedPairs, Math.max(0, totalPairs - 1));
  const currentPair = pairs[currentPairIdx];

  const getTeamMeta = useCallback(
    (name: string): DrawTeamMeta | undefined => {
      return teams.find((t) => t.teamName?.toLowerCase() === name?.toLowerCase());
    },
    [teams]
  );

  // Quy trình bốc 1 cặp: Trộn bóng (600ms) -> Mở lá thăm (700ms) -> Chốt cặp
  const drawNextPair = useCallback(() => {
    if (lockedPairs >= totalPairs || isBusy) return;

    clearAllTimers();
    setPhase("mixing");

    const pool = remainingTeams.length >= 2 ? remainingTeams : allTeamsList;
    let tick = 0;
    const shuffleInterval = setInterval(() => {
      if (pool.length > 1) {
        const idxA = Math.floor(Math.random() * pool.length);
        let idxB = Math.floor(Math.random() * pool.length);
        if (idxB === idxA) idxB = (idxA + 1) % pool.length;
        setShufflingNames({ a: pool[idxA], b: pool[idxB] });
      }
      playTone(440 + tick * 25, 520 + tick * 25, 0.05);
      tick++;
    }, 85);

    const t1 = setTimeout(() => {
      clearInterval(shuffleInterval);
      setPhase("opening");
      playTone(587.33, 880, 0.14);

      const t2 = setTimeout(() => {
        setPhase("revealed");
        playTone(659.25, 1046.5, 0.16);
        setLockedPairs((prev) => {
          const next = prev + 1;
          if (next >= totalPairs) setAutoPlay(false);
          return next;
        });

        const t3 = setTimeout(() => {
          setPhase("idle");
        }, 350);
        timersRef.current.push(t3);
      }, 700);
      timersRef.current.push(t2);
    }, 650);

    timersRef.current.push(t1);
  }, [lockedPairs, totalPairs, isBusy, remainingTeams, allTeamsList, clearAllTimers, playTone]);

  // Bốc nhanh toàn bộ
  const handleFastDraw = useCallback(() => {
    clearAllTimers();
    setAutoPlay(false);
    setPhase("idle");
    setLockedPairs(totalPairs);
    playTone(659.25, 1046.5, 0.14);
  }, [clearAllTimers, totalPairs, playTone]);

  // Xem lại từ đầu
  const handleReplay = useCallback(() => {
    clearAllTimers();
    setAutoPlay(false);
    setPhase("idle");
    setLockedPairs(0);
  }, [clearAllTimers]);

  // Tự động bốc lần lượt
  useEffect(() => {
    if (!autoPlay || isDone || isBusy) return;
    const timer = setTimeout(() => {
      drawNextPair();
    }, 800);
    return () => clearTimeout(timer);
  }, [autoPlay, isDone, isBusy, drawNextPair]);

  if (!open) return null;

  // Tên đội hiển thị trên sân khấu trung tâm theo từng pha
  const showRealTeams = phase === "opening" || phase === "revealed";
  const currentGroupItem = isGroupMode ? groupAssignments[currentPairIdx] : undefined;
  const stageTeamA =
    phase === "mixing"
      ? shufflingNames.a || "Đang xoay bóng..."
      : showRealTeams
      ? isGroupMode
        ? currentGroupItem?.teamName
        : currentPair?.teamA
      : "";
  const stageTeamB =
    phase === "mixing"
      ? shufflingNames.b || "Đang xoay bóng..."
      : showRealTeams
      ? currentPair?.teamB
      : "";

  const metaA = showRealTeams && stageTeamA ? getTeamMeta(stageTeamA) : undefined;
  const metaB = showRealTeams && stageTeamB ? getTeamMeta(stageTeamB) : undefined;
  const progressPercent = totalPairs > 0 ? Math.round((lockedPairs / totalPairs) * 100) : 100;

  return (
    <div className="w-full rounded-2xl overflow-hidden border border-slate-200 shadow-sm my-3 bg-white text-slate-800">
      <style>{`
        @keyframes turfFloatBall {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-7px) rotate(6deg); }
        }
        @keyframes turfMixBall {
          0% { transform: translate(0px, 0px) rotate(0deg) scale(1); }
          25% { transform: translate(8px, -10px) rotate(90deg) scale(1.06); }
          50% { transform: translate(-8px, 6px) rotate(180deg) scale(0.96); }
          75% { transform: translate(6px, 8px) rotate(270deg) scale(1.05); }
          100% { transform: translate(0px, 0px) rotate(360deg) scale(1); }
        }
        @keyframes turfRevealPop {
          0% { transform: scale(0.75) rotateY(90deg); opacity: 0.2; }
          60% { transform: scale(1.04) rotateY(0deg); opacity: 1; }
          100% { transform: scale(1) rotateY(0deg); opacity: 1; }
        }
        @keyframes turfBallBounceUp {
          0% { transform: translateY(22px) scale(0.72); opacity: 0.4; }
          45% { transform: translateY(-18px) scale(1.15); opacity: 1; }
          75% { transform: translateY(4px) scale(0.95); }
          100% { transform: translateY(0px) scale(1); }
        }
        @keyframes turfTicketUnfold {
          0% { transform: scaleX(0.25) scaleY(0.75) translateY(-10px); opacity: 0; }
          60% { transform: scaleX(1.04) scaleY(1.02) translateY(2px); opacity: 1; }
          100% { transform: scaleX(1) scaleY(1) translateY(0px); opacity: 1; }
        }
        @keyframes turfTicketDrop {
          0% { transform: translateY(0px) scale(1); opacity: 1; }
          60% { transform: translateY(10px) scale(0.97); opacity: 0.92; }
          100% { transform: translateY(0px) scale(1); opacity: 1; }
        }
      `}</style>

      {/* HEADER SÂN KHẤU NỀN TRẮNG ĐỒNG BỘ 100% VỚI WEB */}
      <div className="bg-white border-b border-slate-200 px-5 py-4 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#0369a1]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#0369a1]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Lễ Bốc Thăm Chính Thức
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[13px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {isGroupMode || format === "GROUP_STAGE"
                  ? "Chia Bảng & Loại Trực Tiếp"
                  : format === "ROUND_ROBIN"
                  ? "Vòng Tròn"
                  : "Loại Trực Tiếp"}
              </span>
            </div>
            <h3 className="text-lg font-bold tracking-tight truncate text-slate-900 mt-0.5">
              {tournamentTitle}
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[13px] font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4 text-[#0369a1]" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            <span>{soundOn ? "Âm thanh: Bật" : "Âm thanh: Tắt"}</span>
          </button>

          {!isDone && (
            <button
              type="button"
              onClick={handleFastDraw}
              className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold transition-all inline-flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
            >
              <Zap className="w-4 h-4 text-amber-300" />
              <span>Bốc Nhanh Tất Cả</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDone}
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
            title="Đóng lễ bốc thăm"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* THANH TIẾN ĐỘ */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="font-semibold text-slate-600">
          Tiến độ bốc thăm:{" "}
          <strong className="text-[#0369a1] font-bold">
            {lockedPairs}/{totalPairs} Cặp Đấu
          </strong>{" "}
          ({progressPercent}%)
        </span>
        <div className="w-48 bg-slate-200 h-2.5 rounded-full overflow-hidden">
          <div
            className="bg-[#0369a1] h-full transition-all duration-300 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* SÂN KHẤU BỂ BÓNG & MỞ LÁ THĂM (NỀN SÁNG ĐỒNG BỘ WEB) */}
      <div className="p-5 sm:p-6 bg-gradient-to-b from-white to-slate-50/70 space-y-5">
        {seedPots.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="font-bold text-slate-800">
                Các Nhóm Hạt Giống ({seedPots.length} nhóm · {allTeamsList.length} đội)
              </span>
              <span className="text-slate-500">
                Đội đã bốc sẽ được đánh dấu ✓ trực tiếp trong nhóm
              </span>
            </div>
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                seedPots.length >= 4
                  ? "sm:grid-cols-2 lg:grid-cols-4"
                  : seedPots.length === 2
                  ? "sm:grid-cols-2"
                  : ""
              }`}
            >
              {seedPots.map((pot) => {
                const remainCount = pot.items.filter((it) => remainingSet.has(it.name)).length;
                return (
                  <div
                    key={pot.pot}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span className="text-[13px] font-bold text-[#0369a1]">
                        {pot.label}
                      </span>
                      <span className="text-[13px] font-semibold text-slate-500">
                        {remainCount}/{pot.items.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pot.items.map((it) => {
                        const isRemain = remainingSet.has(it.name);
                        return (
                          <span
                            key={it.name}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[13px] font-semibold border transition-colors ${
                              isRemain
                                ? "bg-sky-50/70 text-slate-800 border-sky-200"
                                : "bg-slate-100 text-slate-400 border-slate-200 line-through"
                            }`}
                          >
                            <span className="font-mono text-[#0369a1]">#{it.seed}</span>
                            <span className="truncate max-w-[140px]">{it.name}</span>
                            {!isRemain && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!isDone ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* CỘT TRÁI: LỒNG KÍNH BỂ BÓNG */}
            <div className="lg:col-span-4 rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col items-center justify-between gap-3">
              <div className="w-full flex items-center justify-between text-[13px]">
                <span className="font-bold text-[#0369a1] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>Lồng Bóng Pha Lê</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-[#0369a1] font-bold text-[13px]">
                  Còn {remainingTeams.length} bóng
                </span>
              </div>

              {/* Quả cầu pha lê sáng trong suốt (phóng to w-64 h-64) */}
              <div
                className={`relative w-64 h-64 rounded-full border-2 flex flex-wrap items-center justify-center content-center gap-2 p-4 overflow-hidden transition-all duration-300 ${
                  phase === "mixing"
                    ? "border-[#0369a1] bg-sky-50 shadow-[0_0_24px_rgba(3,105,161,0.18)]"
                    : "border-sky-200 bg-gradient-to-b from-sky-50/80 to-white shadow-inner"
                }`}
              >
                <div className="pointer-events-none absolute top-2 left-8 w-24 h-7 rounded-full bg-white/80 blur-[2px] -rotate-12" />

                {remainingTeams.slice(0, 16).map((teamName, idx) => (
                  <div
                    key={teamName}
                    title={`${teamName}${teamPotMap[teamName] ? ` (Nhóm ${teamPotMap[teamName].pot} · #${teamPotMap[teamName].seed})` : ""}`}
                    style={{
                      animation:
                        phase === "mixing"
                          ? `turfMixBall ${0.45 + (idx % 3) * 0.12}s linear infinite`
                          : `turfFloatBall ${2 + (idx % 4) * 0.35}s ease-in-out ${idx * 0.15}s infinite`,
                    }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[13px] shadow-sm border ${getPotBallStyle(teamName, idx)}`}
                  >
                    {getBallCode(teamName)}
                  </div>
                ))}

                {remainingTeams.length > 16 && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[13px] font-bold">
                    +{remainingTeams.length - 16}
                  </span>
                )}
              </div>

              <p className="text-[13px] text-slate-500 text-center">
                {phase === "mixing"
                  ? "Đang trộn ngẫu nhiên các quả bóng..."
                  : phase === "opening"
                  ? "Đang tách vỏ bóng & mở lá thăm..."
                  : "Bấm Bốc Cặp Đấu để rút 2 quả bóng"}
              </p>
            </div>

            {/* CỘT PHẢI: SÂN KHẤU MỞ LÁ THĂM CẶP ĐẤU */}
            <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-[#0369a1] text-[13px] font-bold">
                  <span>
                    {isGroupMode
                      ? `Sân Khấu Chia Bảng · Lá Thăm #${currentPairIdx + 1}/${totalPairs}`
                      : `Sân Khấu Mở Thăm · Cặp Đấu #${currentPairIdx + 1}/${totalPairs}`}
                  </span>
                </span>
                <span className="text-[13px] font-mono text-slate-500 font-bold">
                  {isGroupMode ? currentGroupItem?.groupName : currentPair?.matchId}
                </span>
              </div>

              {isGroupMode ? (
                /* CHẾ ĐỘ BỐC THĂM CHIA BẢNG: BÓNG TRÒN NẢY LÊN -> LÁ THĂM CHỮ NHẬT -> ĐỔ VỀ BẢNG */
                <div className="flex flex-col items-center justify-center py-2">
                  <div
                    key={`groupSlot-${currentPairIdx}-${phase}`}
                    className={`w-full max-w-md p-5 rounded-2xl border text-center space-y-3 transition-all ${
                      showRealTeams
                        ? "bg-sky-50/70 border-[#0369a1] shadow-sm"
                        : phase === "mixing"
                        ? "bg-amber-50/60 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    {/* Quả bóng tròn nảy lên */}
                    <div
                      style={
                        phase === "opening"
                          ? { animation: "turfBallBounceUp 0.55s ease-out forwards" }
                          : phase === "mixing"
                          ? { animation: "turfMixBall 0.45s linear infinite" }
                          : undefined
                      }
                      className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center font-bold text-lg shadow-sm border-2 ${
                        showRealTeams && stageTeamA
                          ? getPotBallStyle(stageTeamA, currentPairIdx)
                          : "bg-white border-slate-300 text-slate-400"
                      }`}
                    >
                      {stageTeamA ? getBallCode(stageTeamA) : "?"}
                    </div>

                    {/* Lá thăm hình chữ nhật bung mở và đổ về bảng */}
                    {showRealTeams && stageTeamA ? (
                      <div
                        style={{
                          animation:
                            phase === "opening"
                              ? "turfTicketUnfold 0.5s ease-out forwards"
                              : "turfTicketDrop 0.55s ease-in-out forwards",
                        }}
                        className="mx-auto max-w-sm rounded-lg border-2 border-amber-300 bg-white px-4 py-3 shadow-md space-y-1.5 relative"
                      >
                        <div className="flex items-center justify-between gap-2 text-[13px] font-bold">
                          <span className="px-2.5 py-0.5 rounded bg-sky-50 text-[#0369a1] border border-sky-200">
                            {teamPotMap[stageTeamA]
                              ? `Nhóm ${teamPotMap[stageTeamA].pot} · #${teamPotMap[stageTeamA].seed}`
                              : "Lá Thăm"}
                          </span>
                          <span className="px-2.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                            → Đổ về {currentGroupItem?.groupName || "Bảng đấu"}
                          </span>
                        </div>
                        <h5 className="text-lg sm:text-xl font-bold text-slate-900 truncate pt-0.5">
                          {stageTeamA}
                        </h5>
                        {metaA?.form && (
                          <p className="text-[13px] font-semibold text-slate-500">
                            Phong độ: <span className="font-mono text-[#0369a1]">{metaA.form}</span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <span className="inline-block px-3 py-0.5 rounded-full text-[13px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                          Đích đến: {currentGroupItem?.groupName || "Bảng đấu"}
                        </span>
                        <h5 className="text-lg font-bold text-slate-800">
                          {phase === "mixing" ? "Đang trộn bóng trong lồng..." : "Chờ rút bóng vào bảng..."}
                        </h5>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
              /* 2 BÓNG MỞ LÁ THĂM: ĐỘI A vs ĐỘI B */
              <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center">
                {/* LÁ THĂM ĐỘI A */}
                <div
                  key={`slotA-${currentPairIdx}-${phase}`}
                  className={`md:col-span-5 p-4 rounded-2xl border text-center space-y-2.5 transition-all ${
                    showRealTeams
                      ? "bg-sky-50/70 border-[#0369a1] shadow-sm"
                      : phase === "mixing"
                      ? "bg-amber-50/60 border-amber-300"
                      : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div
                    style={
                      phase === "opening"
                        ? { animation: "turfBallBounceUp 0.55s ease-out forwards" }
                        : phase === "mixing"
                        ? { animation: "turfMixBall 0.45s linear infinite" }
                        : undefined
                    }
                    className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center font-bold text-base shadow-xs border-2 ${
                      showRealTeams && stageTeamA
                        ? getPotBallStyle(stageTeamA, currentPairIdx)
                        : "bg-white border-slate-300 text-slate-400"
                    }`}
                  >
                    {stageTeamA ? getBallCode(stageTeamA) : "?"}
                  </div>
                  {showRealTeams && stageTeamA ? (
                    <div
                      style={{
                        animation:
                          phase === "opening"
                            ? "turfTicketUnfold 0.5s ease-out forwards"
                            : "turfTicketDrop 0.55s ease-in-out forwards",
                      }}
                      className="rounded-lg border-2 border-sky-300 bg-white px-3 py-2.5 shadow-sm space-y-1"
                    >
                      <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] text-[13px] font-bold">
                        {teamPotMap[stageTeamA]
                          ? `Nhóm ${teamPotMap[stageTeamA].pot} · #${teamPotMap[stageTeamA].seed}`
                          : "Lá Thăm Thứ Nhất"}
                      </span>
                      <h5 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {stageTeamA}
                      </h5>
                    </div>
                  ) : (
                    <div>
                      <span className="text-[13px] font-semibold text-[#0369a1] block">
                        Lá Thăm Thứ Nhất
                      </span>
                      <h5 className="text-base font-bold text-slate-700 mt-0.5">
                        {phase === "mixing" ? "Đang trộn..." : "Chờ rút bóng..."}
                      </h5>
                    </div>
                  )}
                </div>

                {/* BADGE VS */}
                <div className="md:col-span-1 text-center py-1">
                  <span className="w-11 h-11 rounded-full bg-slate-900 text-white font-bold text-[13px] inline-flex items-center justify-center shadow-sm border-2 border-white">
                    VS
                  </span>
                </div>

                {/* LÁ THĂM ĐỘI B */}
                <div
                  key={`slotB-${currentPairIdx}-${phase}`}
                  className={`md:col-span-5 p-4 rounded-2xl border text-center space-y-2.5 transition-all ${
                    showRealTeams
                      ? "bg-emerald-50/70 border-emerald-500 shadow-sm"
                      : phase === "mixing"
                      ? "bg-amber-50/60 border-amber-300"
                      : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div
                    style={
                      phase === "opening"
                        ? { animation: "turfBallBounceUp 0.55s ease-out forwards" }
                        : phase === "mixing"
                        ? { animation: "turfMixBall 0.45s linear infinite" }
                        : undefined
                    }
                    className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center font-bold text-base shadow-xs border-2 ${
                      showRealTeams && stageTeamB
                        ? getPotBallStyle(stageTeamB, currentPairIdx + 1)
                        : "bg-white border-slate-300 text-slate-400"
                    }`}
                  >
                    {stageTeamB ? getBallCode(stageTeamB) : "?"}
                  </div>
                  {showRealTeams && stageTeamB ? (
                    <div
                      style={{
                        animation:
                          phase === "opening"
                            ? "turfTicketUnfold 0.5s ease-out forwards"
                            : "turfTicketDrop 0.55s ease-in-out forwards",
                      }}
                      className="rounded-lg border-2 border-emerald-300 bg-white px-3 py-2.5 shadow-sm space-y-1"
                    >
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[13px] font-bold">
                        {teamPotMap[stageTeamB]
                          ? `Nhóm ${teamPotMap[stageTeamB].pot} · #${teamPotMap[stageTeamB].seed}`
                          : "Lá Thăm Thứ Hai"}
                      </span>
                      <h5 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {stageTeamB}
                      </h5>
                    </div>
                  ) : (
                    <div>
                      <span className="text-[13px] font-semibold text-emerald-700 block">
                        Lá Thăm Thứ Hai
                      </span>
                      <h5 className="text-base font-bold text-slate-700 mt-0.5">
                        {phase === "mixing" ? "Đang trộn..." : "Chờ rút bóng..."}
                      </h5>
                    </div>
                  )}
                </div>
              </div>
              )}

              {/* NÚT ĐIỀU KHIỂN BỐC THĂM */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={drawNextPair}
                  className="px-6 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                >
                  <Shuffle className={`w-4 h-4 ${isBusy ? "animate-spin" : ""}`} />
                  <span>
                    {phase === "mixing"
                      ? "Đang Trộn Bóng..."
                      : phase === "opening"
                      ? "Đang Mở Lá Thăm..."
                      : isGroupMode
                      ? `Bốc Lá Thăm #${lockedPairs + 1}`
                      : `Bốc Cặp Đấu #${lockedPairs + 1}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoPlay(!autoPlay)}
                  className={`px-4 py-2.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                    autoPlay
                      ? "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {autoPlay ? <Pause className="w-4 h-4 text-amber-700" /> : <Play className="w-4 h-4 text-slate-600" />}
                  <span>{autoPlay ? "Dừng Tự Động" : "Tự Động Bốc Lần Lượt"}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* HOÀN TẤT LỄ BỐC THĂM */
          <div className="max-w-xl mx-auto text-center space-y-4 py-5 animate-fade-in">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center border border-emerald-200 shadow-xs">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h4 className="text-lg font-bold text-slate-900">
                Lễ Bốc Thăm Đã Hoàn Tất Thành Công!
              </h4>
              <p className="text-[13px] text-slate-600">
                Toàn bộ {totalPairs} cặp đấu đã được mở công khai và lưu vào sơ đồ nhánh đấu chính thức.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleReplay}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Xem Lại Hiệu Ứng</span>
              </button>
              <button
                type="button"
                onClick={onDone}
                className="px-6 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-95"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>Hoàn Tất &amp; Xem Nhánh Đấu</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* BẢNG GHÉP CẶP HOẶC DANH SÁCH BẢNG ĐẤU (ẨN TÊN ĐỘI CHƯA BỐC) */}
      <div className="bg-slate-50 border-t border-slate-200 p-5 space-y-3 text-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-[14px] font-bold text-slate-800 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0369a1]" />
            <span>
              {isGroupMode
                ? `Kết Quả Chia Bảng Đấu (${groups.length} Bảng)`
                : `Bảng Ghép Cặp Thi Đấu (${pairs.length} Trận)`}
            </span>
          </h5>
          <span className="text-[13px] text-slate-600">
            Đã chốt: <strong className="text-emerald-700 font-bold">{lockedPairs}/{totalPairs}</strong>
          </span>
        </div>

        {isGroupMode ? (
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${groups.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-2"} gap-3`}>
            {groups.map((grp, gIdx) => (
              <div key={grp.name || gIdx} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2 shadow-2xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <span className="text-[14px] font-bold text-[#0369a1]">{grp.name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[13px] font-bold bg-sky-50 text-[#0369a1]">
                    {grp.teams?.length || 0} đội
                  </span>
                </div>
                <div className="space-y-1.5">
                  {(grp.teams || []).map((tm, sIdx) => {
                    const stepIdx = groupAssignments.findIndex(
                      (a) => a.groupIdx === gIdx && a.slotIdx === sIdx
                    );
                    const isLocked = stepIdx >= 0 && stepIdx < lockedPairs;
                    const isCurrent = stepIdx === lockedPairs && !isDone;
                    return (
                      <div
                        key={`${gIdx}-${sIdx}`}
                        className={`px-3 py-2 rounded-lg border text-[13px] flex items-center justify-between gap-2 transition-all ${
                          isLocked
                            ? "bg-emerald-50/70 border-emerald-300 text-slate-900 font-bold"
                            : isCurrent
                            ? "bg-sky-50 border-[#0369a1] text-[#0369a1] font-semibold"
                            : "bg-slate-50 border-slate-200 text-slate-400"
                        }`}
                      >
                        <span className="truncate">
                          {isLocked ? `${sIdx + 1}. ${tm.name}` : `${sIdx + 1}. Chờ mở lá thăm`}
                        </span>
                        {isLocked ? (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Lock className={`w-3.5 h-3.5 shrink-0 ${isCurrent ? "text-[#0369a1] animate-pulse" : "text-slate-400"}`} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {pairs.map((p, idx) => {
            const isLocked = idx < lockedPairs;
            const isCurrent = idx === lockedPairs && !isDone;
            return (
              <div
                key={p.matchId || idx}
                className={`p-3 rounded-xl border text-[13px] transition-all ${
                  isLocked
                    ? "bg-white border-emerald-300 shadow-xs"
                    : isCurrent
                    ? "bg-sky-50 border-[#0369a1] ring-2 ring-sky-200"
                    : "bg-slate-100/80 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 text-[13px]">
                  <span className="font-mono text-slate-500 font-bold">{p.matchId}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${
                      isLocked
                        ? "bg-emerald-100 text-emerald-800"
                        : isCurrent
                        ? "bg-sky-100 text-[#0369a1]"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isLocked ? "Đã Chốt" : isCurrent ? "Đang Bốc" : "Chờ Bốc"}
                  </span>
                </div>

                {isLocked ? (
                  <div className="pt-2 space-y-1">
                    <div className="flex items-center justify-between font-bold text-slate-900 gap-1.5">
                      <span className="truncate">{p.teamA}</span>
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    </div>
                    <div className="text-[13px] text-slate-400 font-bold text-center">vs</div>
                    <div className="flex items-center justify-between font-bold text-slate-900 gap-1.5">
                      <span className="truncate">{p.teamB}</span>
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 pb-1 flex flex-col items-center justify-center text-center gap-1 text-slate-500">
                    <Lock className={`w-4 h-4 ${isCurrent ? "text-[#0369a1] animate-pulse" : "text-slate-400"}`} />
                    <span className="text-[13px] font-medium">
                      {isCurrent && isBusy ? "Đang mở lá thăm..." : "Chờ mở lá thăm"}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )}

        {byes.length > 0 && (
          <div className="pt-2 flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
            <span className="font-bold text-amber-800">Đội được miễn vòng (BYE):</span>
            {byes.map((bName, i) => (
              <span
                key={i}
                className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-900"
              >
                {bName}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
