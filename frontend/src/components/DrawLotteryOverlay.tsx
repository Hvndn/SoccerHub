"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Trophy,
  Shuffle,
  Play,
  Pause,
  CheckCircle2,
  Zap,
  Volume2,
  VolumeX,
  X,
  Check,
  RotateCcw,
  ArrowRight,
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

type DrawPhase = "idle" | "mixing_a" | "a_locked" | "mixing_b" | "revealed";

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
  const isRoundRobin = !isGroupMode && format === "ROUND_ROBIN";

  // Interleaved group draw order (Group A slot 1 -> Group B slot 1 -> ...)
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
  const [lockedSteps, setLockedSteps] = useState(0);
  const [phase, setPhase] = useState<DrawPhase>("idle");
  const [shufflingNames, setShufflingNames] = useState<{ a: string; b: string }>({ a: "", b: "" });
  const [autoPlay, setAutoPlay] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  // All participating teams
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
    if (list.length === 0 && teams.length > 0) {
      teams.forEach((t) => {
        if (t.teamName && !list.includes(t.teamName)) list.push(t.teamName);
      });
    }
    return list;
  }, [isGroupMode, groupAssignments, pairs, byes, teams]);

  // Seed & pot lookup so every ball has a unique number (#1..#N)
  const { seedPots, teamPotMap } = useMemo(() => {
    const baseList: Array<{ name: string; seed: number; pot?: number }> =
      seededTeams.length > 0
        ? seededTeams.map((t, i) => ({ name: t.name, seed: t.seed ?? i + 1, pot: t.pot }))
        : allTeamsList.map((name, i) => {
            const meta = teams.find((m) => m.teamName === name);
            return { name, seed: meta?.seed ?? i + 1 };
          });

    const n = baseList.length;
    if (n === 0) {
      return {
        seedPots: [] as Array<{ pot: number; label: string; items: Array<{ name: string; seed: number }> }>,
        teamPotMap: {} as Record<string, { seed: number; pot: number }>,
      };
    }

    const potCount = isGroupMode ? Math.min(4, Math.max(1, groups.length || (n >= 8 ? 4 : 2))) : n >= 8 ? 4 : n >= 4 ? 2 : 1;
    const potSize = Math.max(1, Math.ceil(n / potCount));
    const sorted = [...baseList].sort((a, b) => a.seed - b.seed);
    const potsMap: Record<number, Array<{ name: string; seed: number }>> = {};
    const lookup: Record<string, { seed: number; pot: number }> = {};

    sorted.forEach((item, idx) => {
      const potNum =
        item.pot && item.pot >= 1 && item.pot <= potCount
          ? item.pot
          : Math.min(potCount, Math.floor(idx / potSize) + 1);
      if (!potsMap[potNum]) potsMap[potNum] = [];
      potsMap[potNum].push({ name: item.name, seed: item.seed });
      lookup[item.name] = { seed: item.seed, pot: potNum };
    });

    const potsArr = Array.from({ length: potCount }, (_, i) => i + 1).map((pNum) => ({
      pot: pNum,
      label: pNum === 1 && potCount > 1 ? "Nhóm 1 (Hạt giống)" : `Nhóm ${pNum}`,
      items: potsMap[pNum] || [],
    }));

    return { seedPots: potsArr, teamPotMap: lookup };
  }, [seededTeams, allTeamsList, teams, isGroupMode, groups.length]);

  // Remaining teams still inside the draw bowl
  const remainingTeams = useMemo(() => {
    const drawn = new Set<string>();
    if (isGroupMode) {
      for (let i = 0; i < lockedSteps; i++) {
        if (groupAssignments[i]?.teamName) drawn.add(groupAssignments[i].teamName);
      }
    } else {
      for (let i = 0; i < lockedSteps; i++) {
        if (pairs[i]?.teamA) drawn.add(pairs[i].teamA);
        if (pairs[i]?.teamB) drawn.add(pairs[i].teamB);
      }
    }
    return allTeamsList.filter((name) => !drawn.has(name));
  }, [isGroupMode, groupAssignments, allTeamsList, pairs, lockedSteps]);

  const remainingSet = useMemo(() => new Set(remainingTeams), [remainingTeams]);

  const getBallNumber = useCallback(
    (name: string, fallbackIdx: number) => {
      const seed = teamPotMap[name]?.seed;
      return seed ? String(seed) : String(fallbackIdx + 1);
    },
    [teamPotMap]
  );

  const getBallStyle = useCallback(
    (name: string, idx: number): string => {
      const potNum = teamPotMap[name]?.pot ?? (idx % 4) + 1;
      if (potNum === 1) return "from-sky-300 via-sky-500 to-sky-800 text-white border-sky-200";
      if (potNum === 2) return "from-amber-200 via-amber-400 to-amber-600 text-slate-900 border-amber-100";
      if (potNum === 3) return "from-emerald-300 via-emerald-500 to-emerald-700 text-white border-emerald-200";
      return "from-violet-300 via-violet-500 to-violet-700 text-white border-violet-200";
    },
    [teamPotMap]
  );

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

  const isDone = lockedSteps >= totalSteps;
  const isBusy = phase !== "idle";
  const isMixingAny = phase === "mixing_a" || phase === "mixing_b";
  const currentIdx = Math.min(lockedSteps, Math.max(0, totalSteps - 1));
  const currentPair = pairs[currentIdx];
  const currentGroupItem = isGroupMode ? groupAssignments[currentIdx] : undefined;

  const drawNextStep = useCallback(() => {
    if (lockedSteps >= totalSteps || isBusy) return;
    clearAllTimers();

    const pool = remainingTeams.length >= 2 ? remainingTeams : allTeamsList;
    const pickRandom = (exclude?: string) => {
      if (pool.length === 0) return "";
      const candidates = exclude && pool.length > 1 ? pool.filter((n) => n !== exclude) : pool;
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    // Step 1: Roll random names for Team A (1.7s)
    setPhase("mixing_a");
    let tick = 0;
    intervalRef.current = setInterval(() => {
      setShufflingNames((prev) => ({ a: pickRandom(prev.a), b: "" }));
      playTone(420 + (tick % 6) * 28, 500 + (tick % 6) * 28, 0.05);
      tick++;
    }, 95);

    const t1 = setTimeout(() => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      if (isGroupMode) {
        // Group mode draws 1 team per step -> lock and hold 1.3s
        setPhase("revealed");
        playTone(659.25, 1046.5, 0.16);
        const tDone = setTimeout(() => {
          setLockedSteps((prev) => {
            const next = prev + 1;
            if (next >= totalSteps) setAutoPlay(false);
            return next;
          });
          setPhase("idle");
        }, 1300);
        timersRef.current.push(tDone);
        return;
      }

      // Knockout / Round Robin: lock Team A, pause 1.2s, then roll Team B
      setPhase("a_locked");
      playTone(587.33, 880, 0.14);

      const t2 = setTimeout(() => {
        setPhase("mixing_b");
        let tickB = 0;
        intervalRef.current = setInterval(() => {
          setShufflingNames((prev) => ({ ...prev, b: pickRandom(prev.b) }));
          playTone(460 + (tickB % 6) * 28, 540 + (tickB % 6) * 28, 0.05);
          tickB++;
        }, 95);

        const t3 = setTimeout(() => {
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          setPhase("revealed");
          playTone(659.25, 1046.5, 0.18);

          const t4 = setTimeout(() => {
            setLockedSteps((prev) => {
              const next = prev + 1;
              if (next >= totalSteps) setAutoPlay(false);
              return next;
            });
            setPhase("idle");
          }, 1400);
          timersRef.current.push(t4);
        }, 1700);
        timersRef.current.push(t3);
      }, 1200);
      timersRef.current.push(t2);
    }, 1700);

    timersRef.current.push(t1);
  }, [lockedSteps, totalSteps, isBusy, isGroupMode, remainingTeams, allTeamsList, clearAllTimers, playTone]);

  const handleFastDraw = useCallback(() => {
    clearAllTimers();
    setAutoPlay(false);
    setPhase("idle");
    setLockedSteps(totalSteps);
    playTone(659.25, 1046.5, 0.14);
  }, [clearAllTimers, totalSteps, playTone]);

  const handleReplay = useCallback(() => {
    clearAllTimers();
    setAutoPlay(false);
    setPhase("idle");
    setLockedSteps(0);
  }, [clearAllTimers]);

  useEffect(() => {
    if (!autoPlay || isDone || isBusy) return;
    const timer = setTimeout(drawNextStep, 1200);
    return () => clearTimeout(timer);
  }, [autoPlay, isDone, isBusy, drawNextStep]);

  if (!open) return null;

  const showTeamA = phase === "a_locked" || phase === "mixing_b" || phase === "revealed";
  const showTeamB = phase === "revealed";
  const showRealTeams = showTeamA || showTeamB;
  const stageTeamA =
    phase === "mixing_a"
      ? shufflingNames.a
      : showTeamA
      ? isGroupMode
        ? currentGroupItem?.teamName || ""
        : currentPair?.teamA || ""
      : "";
  const stageTeamB =
    phase === "mixing_b"
      ? shufflingNames.b
      : showTeamB
      ? currentPair?.teamB || ""
      : "";

  const formatLabel = isGroupMode
    ? "Chia bảng & Knockout"
    : isRoundRobin
    ? "Vòng tròn tính điểm"
    : "Loại trực tiếp";
  const unitLabel = isGroupMode ? "đội" : isRoundRobin ? "trận" : "cặp đấu";
  const progressPercent = totalSteps > 0 ? Math.round((lockedSteps / totalSteps) * 100) : 100;

  return (
    <div className="w-full rounded-2xl overflow-hidden border border-slate-200 shadow-sm my-3 bg-white text-slate-900 t-tab-enter">
      <style>{`
        @keyframes tzBowlFloat {
          0%, 100% { transform: translate3d(0, 0, 0); }
          50% { transform: translate3d(0, -5px, 0); }
        }
        @keyframes tzBowlSwirl {
          0% { transform: translate3d(0, 0, 0) scale(1); }
          25% { transform: translate3d(7px, -9px, 0) scale(1.06); }
          50% { transform: translate3d(-7px, 5px, 0) scale(0.95); }
          75% { transform: translate3d(5px, 7px, 0) scale(1.04); }
          100% { transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes tzCardReveal {
          0% { opacity: 0; transform: translate3d(0, 8px, 0) scale(0.96); }
          100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
      `}</style>

      {/* 1. HEADER + INTEGRATED PROGRESS BAR */}
      <div className="bg-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#0369a1]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Bốc thăm · {tournamentTitle}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[13px] font-semibold bg-sky-50 text-[#0369a1] border border-sky-200 shrink-0">
                {formatLabel}
              </span>
            </div>
            <p className="text-[13px] text-slate-500 mt-0.5 tabular-nums">
              Đã bốc <strong className="text-slate-800">{lockedSteps}/{totalSteps}</strong> {unitLabel} ({progressPercent}%)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4 text-[#0369a1]" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            <span>{soundOn ? "Bật âm" : "Tắt âm"}</span>
          </button>

          {!isDone && (
            <button
              type="button"
              onClick={handleFastDraw}
              className="px-3.5 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-amber-300" />
              <span>Bốc nhanh</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDone}
            aria-label="Đóng"
            className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim progress edge */}
      <div className="h-1 w-full bg-slate-100">
        <div
          className="h-full bg-[#0369a1] transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* 2. DRAW BOWL + REVEAL STAGE */}
      <div className="p-5 space-y-5">
        {!isDone ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT: WHITE TURFZONE GLASS DRAW BOWL */}
            <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200 p-5 flex flex-col items-center justify-between gap-4 text-slate-900">
              <div className="w-full flex items-center justify-between text-[13px]">
                <span className="font-bold text-[#0369a1]">Bể bốc thăm</span>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#0369a1] font-semibold tabular-nums">
                  Còn {remainingTeams.length} bóng
                </span>
              </div>

              {/* Glass sphere + clean light stand */}
              <div className="flex flex-col items-center py-1">
                <div
                  className={`relative w-48 h-48 rounded-full border-2 flex flex-wrap items-center justify-center content-center gap-2 p-4 overflow-hidden transition-all duration-300 ${
                    isMixingAny
                      ? "border-[#0369a1] shadow-[0_0_24px_rgba(3,105,161,0.18)] bg-sky-50/70"
                      : "border-sky-200 bg-sky-50/35 shadow-[inset_0_8px_22px_rgba(255,255,255,0.9)]"
                  }`}
                >
                  {/* Soft glass highlight */}
                  <div className="pointer-events-none absolute top-2.5 left-6 w-20 h-5 rounded-full bg-white/90 blur-[2px] -rotate-12" />

                  {remainingTeams.slice(0, 16).map((teamName, idx) => (
                    <div
                      key={teamName}
                      title={`${teamName}${teamPotMap[teamName] ? ` (Nhóm ${teamPotMap[teamName].pot} · #${teamPotMap[teamName].seed})` : ""}`}
                      style={{
                        animation:
                          isMixingAny
                            ? `tzBowlSwirl ${0.42 + (idx % 3) * 0.1}s ease-in-out infinite`
                            : `tzBowlFloat ${2.2 + (idx % 4) * 0.35}s ease-in-out ${idx * 0.12}s infinite`,
                      }}
                      className="w-10 h-10 rounded-full bg-white border border-slate-300 flex items-center justify-center shadow-sm overflow-hidden p-0.5 select-none"
                    >
                      <img
                        src="/turfzone-logo.png"
                        alt="TurfZone"
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    </div>
                  ))}

                  {remainingTeams.length > 16 && (
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[13px] font-bold">
                      +{remainingTeams.length - 16}
                    </span>
                  )}
                </div>
                {/* Bowl stand */}
                <div className="w-24 h-2 -mt-1 rounded-full bg-gradient-to-r from-slate-300 via-slate-100 to-slate-300 border border-slate-300 shadow-xs" />
                <div className="w-32 h-2 mt-0.5 rounded-b-xl bg-slate-100 border border-t-0 border-slate-200" />
              </div>

              <p className="text-[13px] text-slate-500 text-center">
                {isMixingAny
                  ? "Đang trộn ngẫu nhiên các đội..."
                  : "Rê chuột vào bóng để xem tên đội"}
              </p>
            </div>

            {/* RIGHT: FORMAT-SPECIFIC REVEAL STAGE */}
            <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-slate-50/50 p-5 flex flex-col justify-between gap-5">
              {/* Compact pot chips ONLY for GROUP_STAGE */}
              {isGroupMode && seedPots.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-200">
                  {seedPots.map((pot) => {
                    const left = pot.items.filter((it) => remainingSet.has(it.name)).length;
                    return (
                      <span
                        key={pot.pot}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[13px] font-medium text-slate-700"
                      >
                        <span className="font-semibold text-[#0369a1]">{pot.label}</span>
                        <span className="text-slate-400 tabular-nums">{left}/{pot.items.length}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-bold text-[#0369a1]">
                  {isGroupMode
                    ? `Lượt bốc ${currentIdx + 1}/${totalSteps}`
                    : isRoundRobin
                    ? `Xếp trận ${currentIdx + 1}/${totalSteps}`
                    : `Cặp đấu ${currentIdx + 1}/${totalSteps}`}
                </span>
                <span className="font-mono font-semibold text-slate-500">
                  {isGroupMode ? currentGroupItem?.groupName : currentPair?.matchId}
                </span>
              </div>

              {isGroupMode ? (
                /* GROUP STAGE: Team -> Assigned Group */
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 py-4">
                  <div
                    key={`g-ball-${currentIdx}-${showTeamA ? "lock" : phase}`}
                    style={showTeamA ? { animation: "tzCardReveal 0.35s ease-out both" } : undefined}
                    className={`flex-1 w-full rounded-xl border px-5 py-5 bg-white flex flex-col items-center justify-center text-center gap-2.5 transition-colors ${
                      showTeamA
                        ? "border-[#0369a1] shadow-sm"
                        : phase === "mixing_a"
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <div
                      className={`w-14 h-14 rounded-full bg-white border-2 shrink-0 flex items-center justify-center p-1 shadow-sm overflow-hidden ${
                        showTeamA
                          ? "border-[#0369a1]"
                          : phase === "mixing_a"
                          ? "border-amber-400 animate-spin"
                          : "border-slate-200"
                      }`}
                    >
                      <img src="/turfzone-logo.png" alt="TurfZone" className="w-full h-full object-contain" />
                    </div>
                    <div className="min-w-0 w-full space-y-0.5">
                      <div className="text-[13px] text-slate-500">
                        {phase === "mixing_a" ? "Đang quay chọn đội..." : showTeamA ? "Đội vừa bốc" : "Chờ bốc"}
                      </div>
                      <div
                        className={`text-base sm:text-lg font-bold truncate ${
                          phase === "mixing_a" ? "text-[#0369a1]" : "text-slate-900"
                        }`}
                      >
                        {stageTeamA || "—"}
                      </div>
                    </div>
                  </div>

                  <ArrowRight className="w-6 h-6 text-[#0369a1] shrink-0 rotate-90 sm:rotate-0" />

                  <div className="w-full sm:w-44 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-center">
                    <div className="text-[13px] text-amber-800">Vào bảng</div>
                    <div className="text-lg font-bold text-amber-950 mt-0.5">
                      {currentGroupItem?.groupName || "—"}
                    </div>
                  </div>
                </div>
              ) : (
                /* KNOCKOUT & ROUND_ROBIN: Team A vs Team B */
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3 py-3">
                  <div
                    key={`k-a-${currentIdx}-${showTeamA ? "lock" : "spin"}`}
                    style={showTeamA ? { animation: "tzCardReveal 0.35s ease-out both" } : undefined}
                    className={`rounded-xl border bg-white px-4 py-5 flex flex-col items-center justify-center text-center gap-2.5 transition-colors ${
                      showTeamA
                        ? "border-[#0369a1] shadow-sm"
                        : phase === "mixing_a"
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <div
                      className={`w-12 h-12 rounded-full bg-white border-2 shrink-0 flex items-center justify-center p-1 shadow-xs overflow-hidden ${
                        showTeamA
                          ? "border-[#0369a1]"
                          : phase === "mixing_a"
                          ? "border-amber-400 animate-spin"
                          : "border-slate-200"
                      }`}
                    >
                      <img src="/turfzone-logo.png" alt="TurfZone" className="w-full h-full object-contain" />
                    </div>
                    <div className="min-w-0 w-full space-y-0.5">
                      <div className="text-[13px] text-slate-500">
                        {phase === "mixing_a" ? "Đang quay đội 1..." : showTeamA ? "Đội nhà (đã chốt)" : "Đội nhà"}
                      </div>
                      <div
                        className={`text-base font-bold truncate ${
                          phase === "mixing_a" ? "text-[#0369a1]" : "text-slate-900"
                        }`}
                      >
                        {stageTeamA || "Chờ bốc"}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-center">
                    <span className="w-10 h-10 rounded-full bg-slate-900 text-white text-[13px] font-bold inline-flex items-center justify-center">
                      VS
                    </span>
                  </div>

                  <div
                    key={`k-b-${currentIdx}-${showTeamB ? "lock" : "spin"}`}
                    style={showTeamB ? { animation: "tzCardReveal 0.35s ease-out both" } : undefined}
                    className={`rounded-xl border bg-white px-4 py-5 flex flex-col items-center justify-center text-center gap-2.5 transition-colors ${
                      showTeamB
                        ? "border-emerald-500 shadow-sm"
                        : phase === "mixing_b"
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <div
                      className={`w-12 h-12 rounded-full bg-white border-2 shrink-0 flex items-center justify-center p-1 shadow-xs overflow-hidden ${
                        showTeamB
                          ? "border-emerald-500"
                          : phase === "mixing_b"
                          ? "border-amber-400 animate-spin"
                          : "border-slate-200"
                      }`}
                    >
                      <img src="/turfzone-logo.png" alt="TurfZone" className="w-full h-full object-contain" />
                    </div>
                    <div className="min-w-0 w-full space-y-0.5">
                      <div className="text-[13px] text-slate-500">
                        {phase === "mixing_b" ? "Đang quay đội 2..." : showTeamB ? "Đội khách (đã chốt)" : "Đội khách"}
                      </div>
                      <div
                        className={`text-base font-bold truncate ${
                          phase === "mixing_b" ? "text-emerald-700" : "text-slate-900"
                        }`}
                      >
                        {stageTeamB || (phase === "a_locked" ? "Chuẩn bị bốc..." : "Chờ bốc")}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={drawNextStep}
                  className="px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Shuffle className={`w-4 h-4 ${isBusy ? "animate-spin" : ""}`} />
                  <span>
                    {phase === "mixing_a"
                      ? isGroupMode
                        ? "Đang quay chọn đội..."
                        : "Đang quay đội 1..."
                      : phase === "a_locked"
                      ? "Đã chốt đội 1..."
                      : phase === "mixing_b"
                      ? "Đang quay đội 2..."
                      : phase === "revealed"
                      ? "Đã chốt cặp..."
                      : isGroupMode
                      ? `Bốc đội #${lockedSteps + 1}`
                      : isRoundRobin
                      ? `Xếp trận #${lockedSteps + 1}`
                      : `Bốc cặp #${lockedSteps + 1}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoPlay((v) => !v)}
                  className={`px-4 py-2.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                    autoPlay
                      ? "bg-amber-50 text-amber-900 border-amber-300"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {autoPlay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{autoPlay ? "Dừng tự động" : "Tự động bốc"}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* COMPLETED STATE */
          <div className="max-w-lg mx-auto text-center space-y-4 py-4 t-tab-enter">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center border border-emerald-200">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h4 className="text-lg font-bold text-slate-900">Đã hoàn tất bốc thăm</h4>
              <p className="text-[13px] text-slate-600">
                Toàn bộ {totalSteps} {unitLabel} đã được lưu vào sơ đồ chính thức.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleReplay}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Xem lại</span>
              </button>
              <button
                type="button"
                onClick={onDone}
                className="px-5 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>{isGroupMode ? "Xem bảng đấu & nhánh đấu" : isRoundRobin ? "Xem lịch đấu" : "Xem nhánh đấu"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. FORMAT-SPECIFIC LIVE RESULTS GRID */}
      <div className="bg-slate-50 border-t border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <h5 className="text-[14px] font-bold text-slate-900">
            {isGroupMode
              ? `Bảng đấu (${groups.length} bảng)`
              : isRoundRobin
              ? `Lịch lượt đấu (${pairs.length} trận)`
              : `Cặp đấu vòng 1 (${pairs.length} trận)`}
          </h5>
          <span className="text-slate-600 tabular-nums">
            Đã chốt <strong className="text-emerald-700">{lockedSteps}/{totalSteps}</strong>
          </span>
        </div>

        {isGroupMode ? (
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${groups.length >= 4 ? "lg:grid-cols-4" : groups.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2"} gap-3`}>
            {groups.map((grp, gIdx) => (
              <div key={grp.name || gIdx} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <span className="text-[14px] font-bold text-[#0369a1]">{grp.name}</span>
                  <span className="text-[13px] text-slate-500 tabular-nums">{grp.teams?.length || 0} đội</span>
                </div>
                <div className="space-y-1.5">
                  {(grp.teams || []).map((tm, sIdx) => {
                    const stepIdx = groupAssignments.findIndex(
                      (a) => a.groupIdx === gIdx && a.slotIdx === sIdx
                    );
                    const isLocked = stepIdx >= 0 && stepIdx < lockedSteps;
                    const isCurrent = stepIdx === lockedSteps && !isDone;
                    return (
                      <div
                        key={`${gIdx}-${sIdx}`}
                        className={`px-3 py-1.5 rounded-lg border text-[13px] flex items-center justify-between gap-2 ${
                          isLocked
                            ? "bg-emerald-50/70 border-emerald-200 text-slate-900 font-semibold"
                            : isCurrent
                            ? "bg-sky-50 border-[#0369a1] text-[#0369a1] font-semibold"
                            : "bg-slate-50 border-slate-200 text-slate-400"
                        }`}
                      >
                        <span className="truncate">
                          {isLocked ? `${sIdx + 1}. ${tm.name}` : `${sIdx + 1}. —`}
                        </span>
                        {isLocked && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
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
              const isLocked = idx < lockedSteps;
              const isCurrent = idx === lockedSteps && !isDone;
              return (
                <div
                  key={p.matchId || idx}
                  className={`p-3 rounded-xl border text-[13px] ${
                    isLocked
                      ? "bg-white border-emerald-300"
                      : isCurrent
                      ? "bg-sky-50 border-[#0369a1] ring-1 ring-[#0369a1]/40"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <span className="font-mono font-semibold text-slate-500">{p.matchId}</span>
                    <span
                      className={`text-[13px] font-semibold ${
                        isLocked ? "text-emerald-700" : isCurrent ? "text-[#0369a1]" : "text-slate-400"
                      }`}
                    >
                      {isLocked ? "Đã chốt" : isCurrent ? "Đang bốc" : "Chờ"}
                    </span>
                  </div>
                  {isLocked ? (
                    <div className="pt-2 space-y-0.5 font-semibold text-slate-900">
                      <div className="truncate">{p.teamA}</div>
                      <div className="text-[13px] text-slate-400 font-normal">vs</div>
                      <div className="truncate">{p.teamB}</div>
                    </div>
                  ) : (
                    <div className="py-3 text-center text-[13px] text-slate-400">—</div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {byes.length > 0 && (
          <div className="pt-1 flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
            <span className="font-semibold text-amber-800">Miễn vòng (BYE):</span>
            {byes.map((bName, i) => (
              <span
                key={i}
                className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 font-semibold text-amber-900"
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
