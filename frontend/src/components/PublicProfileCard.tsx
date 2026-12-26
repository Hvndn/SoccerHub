"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Footprints,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Ruler,
  Shield,
  Shirt,
  Trophy,
  X,
} from "lucide-react";
import { getEloRankInfo } from "@/lib/eloUtils";
import { resolveAvatarUrl } from "@/lib/avatar";
import { API_BASE_URL, fetchWithTimeout } from "@/lib/api";
import FormDots from "@/components/FormDots";

export interface PublicProfileData {
  id?: number | string | null;
  fullName?: string | null;
  name?: string | null;
  email?: string | null;
  avatar?: string | null;
  role?: string | null;
  position?: string | null;
  level?: string | null;
  eloRating?: number | null;
  dominantFoot?: string | null;
  jerseyNumber?: number | string | null;
  height?: number | string | null;
  weight?: number | string | null;
  preferredTime?: string | null;
  area?: string | null;
  currentClub?: string | null;
  favoriteSport?: string | null;
  /** True when the player comes from a tournament roster without a linked TurfZone account. */
  isRosterOnly?: boolean;
}

interface PublicProfileCardProps {
  profile: PublicProfileData;
  canMessage?: boolean;
  onMessage?: () => void;
  onBack?: () => void;
  onClose?: () => void;
}

function roleLabel(role?: string | null): string {
  const r = String(role || "PLAYER").toUpperCase();
  if (r === "OWNER") return "Chủ sân";
  if (r === "ORGANIZER") return "Ban tổ chức";
  if (r === "ADMIN") return "Quản trị viên";
  return "Cầu thủ";
}

export default function PublicProfileCard({
  profile,
  canMessage = false,
  onMessage,
  onBack,
  onClose,
}: PublicProfileCardProps) {
  const displayName = (profile.fullName || profile.name || "Cầu thủ").trim();
  const initial = displayName.charAt(0).toUpperCase() || "?";
  const isPlayer = String(profile.role || "PLAYER").toUpperCase() === "PLAYER";
  const hasExplicitElo = isPlayer && typeof profile.eloRating === "number";
  const displayElo = isPlayer ? (hasExplicitElo ? (profile.eloRating as number) : 1200) : null;
  const rankInfo = displayElo !== null ? getEloRankInfo(displayElo) : null;
  const avatarUrl = profile.avatar ? resolveAvatarUrl(profile.avatar) : null;

  const [statsLoading, setStatsLoading] = useState(false);
  const [teamStats, setTeamStats] = useState<{
    form?: string;
    record?: string;
    winRate?: number;
    recentMatches?: Array<{
      teamA?: string;
      teamB?: string;
      scoreA?: number;
      scoreB?: number;
      roundName?: string;
      playedAt?: string;
    }>;
  } | null>(null);

  useEffect(() => {
    const club = (profile.currentClub || "").trim();
    if (!club) {
      setTeamStats(null);
      return;
    }
    let alive = true;
    setStatsLoading(true);
    fetchWithTimeout(
      `${API_BASE_URL}/api/v1/community/captain-profile?teamName=${encodeURIComponent(club)}`,
      {},
      7000
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        setTeamStats({
          form: data.form || "",
          record: data.record || "0-0-0",
          winRate: typeof data.winRate === "number" ? data.winRate : 0,
          recentMatches: Array.isArray(data.recentMatches) ? data.recentMatches : [],
        });
      })
      .catch(() => {
        if (alive) setTeamStats(null);
      })
      .finally(() => {
        if (alive) setStatsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [profile.currentClub]);

  const parsedRecord = (teamStats?.record || "0-0-0").split("-").map((v) => Number(v) || 0);
  const wins = parsedRecord[0] ?? 0;
  const draws = parsedRecord[1] ?? 0;
  const losses = parsedRecord[2] ?? 0;
  const playedTotal = wins + draws + losses;

  const hasBodyStats = Boolean(profile.height || profile.weight);
  const bodyStatsText = hasBodyStats
    ? `${profile.height ? `${profile.height} cm` : "—"} / ${profile.weight ? `${profile.weight} kg` : "—"}`
    : "Chưa khai báo";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
      {/* Sports-card header banner */}
      <div className="bg-gradient-to-r from-[#0c4a6e] to-[#0369a1] px-5 py-5 text-white flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border-2 border-white/40 flex items-center justify-center text-2xl font-bold shrink-0 overflow-hidden shadow-sm">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                className="w-full h-full object-cover"
                onError={(ev) => {
                  ev.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                {displayName}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[13px] font-semibold">
                {roleLabel(profile.role)}
              </span>
              {rankInfo && displayElo !== null && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-300 text-slate-900 text-[13px] font-bold">
                  {rankInfo.name} · {displayElo}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sky-100">
              {profile.currentClub && (
                <span className="inline-flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" />
                  <span>{profile.currentClub}</span>
                </span>
              )}
              {profile.area && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{profile.area}</span>
                </span>
              )}
              {!profile.currentClub && !profile.area && profile.email && (
                <span className="truncate">{profile.email}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canMessage && onMessage && (
            <button
              type="button"
              onClick={onMessage}
              className="px-3.5 py-2 rounded-xl bg-white text-[#0369a1] hover:bg-sky-50 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Nhắn tin</span>
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 4 key highlights strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/70">
        <div className="p-3.5 text-center space-y-0.5">
          <div className="text-[13px] text-slate-500">Điểm ELO</div>
          <div className="text-base font-bold text-[#0369a1] tabular-nums">
            {displayElo !== null ? displayElo : "—"}
          </div>
          {!hasExplicitElo && isPlayer && (
            <div className="text-[13px] text-slate-400">Khởi điểm</div>
          )}
        </div>
        <div className="p-3.5 text-center space-y-0.5">
          <div className="text-[13px] text-slate-500">Vị trí</div>
          <div className="text-sm font-bold text-slate-900 line-clamp-1">
            {profile.position || "Chưa rõ"}
          </div>
        </div>
        <div className="p-3.5 text-center space-y-0.5">
          <div className="text-[13px] text-slate-500 inline-flex items-center gap-1">
            <Shirt className="w-3.5 h-3.5 text-slate-400" />
            <span>Số áo</span>
          </div>
          <div className="text-base font-bold text-slate-900 font-mono">
            {profile.jerseyNumber ? `#${profile.jerseyNumber}` : "—"}
          </div>
        </div>
        <div className="p-3.5 text-center space-y-0.5">
          <div className="text-[13px] text-slate-500 inline-flex items-center gap-1">
            <Footprints className="w-3.5 h-3.5 text-slate-400" />
            <span>Chân thuận</span>
          </div>
          <div className="text-sm font-bold text-slate-900">
            {profile.dominantFoot || "Chưa rõ"}
          </div>
        </div>
      </div>

      {/* Compact icon detail rows */}
      <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
        <div className="flex items-start gap-2.5">
          <Ruler className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
          <div>
            <div className="text-slate-500">Chiều cao / Cân nặng</div>
            <div className="font-semibold text-slate-900">{bodyStatsText}</div>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <Clock className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
          <div>
            <div className="text-slate-500">Khung giờ thường đá</div>
            <div className="font-semibold text-slate-900">
              {profile.preferredTime || "Chưa khai báo"}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <Trophy className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
          <div>
            <div className="text-slate-500">Trình độ / Thể thức</div>
            <div className="font-semibold text-slate-900">
              {rankInfo ? rankInfo.name : profile.level || "Phong trào"}
              {profile.favoriteSport ? ` · ${profile.favoriteSport}` : ""}
            </div>
          </div>
        </div>

        {profile.email ? (
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-slate-500">Liên hệ</div>
              <div className="font-semibold text-slate-900 truncate">{profile.email}</div>
            </div>
          </div>
        ) : profile.isRosterOnly ? (
          <div className="flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-slate-500">Tài khoản TurfZone</div>
              <div className="font-medium text-slate-600">
                Cầu thủ đăng ký theo danh sách đội (chưa liên kết tài khoản cá nhân)
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Match stats & recent history (from existing captain-profile API) */}
      {isPlayer && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[14px] font-bold text-slate-900">
              Thành tích &amp; lịch sử gần đây
              {profile.currentClub ? (
                <span className="font-normal text-slate-500"> · {profile.currentClub}</span>
              ) : null}
            </h4>
            {teamStats?.form && <FormDots form={teamStats.form} size="sm" />}
          </div>

          {!profile.currentClub ? (
            <p className="text-[13px] text-slate-500">
              Cầu thủ chưa gắn câu lạc bộ để tổng hợp lịch sử thi đấu.
            </p>
          ) : statsLoading ? (
            <div className="flex items-center gap-2 text-[13px] text-slate-500 py-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0369a1]" />
              <span>Đang tải thành tích...</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 border border-slate-200 py-2 px-1">
                  <div className="text-[13px] text-slate-500">Trận</div>
                  <div className="text-sm font-bold text-slate-900 tabular-nums">{playedTotal}</div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 py-2 px-1">
                  <div className="text-[13px] text-emerald-700">Thắng</div>
                  <div className="text-sm font-bold text-emerald-800 tabular-nums">{wins}</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 py-2 px-1">
                  <div className="text-[13px] text-slate-500">Hòa</div>
                  <div className="text-sm font-bold text-slate-800 tabular-nums">{draws}</div>
                </div>
                <div className="rounded-xl bg-rose-50/60 border border-rose-200 py-2 px-1">
                  <div className="text-[13px] text-rose-700">Thua</div>
                  <div className="text-sm font-bold text-rose-800 tabular-nums">{losses}</div>
                </div>
              </div>

              {teamStats?.recentMatches && teamStats.recentMatches.length > 0 ? (
                <div className="space-y-1.5">
                  {teamStats.recentMatches.slice(0, 5).map((m, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[13px]"
                    >
                      <span className="font-semibold text-slate-800 text-right truncate">
                        {m.teamA || "—"}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono font-bold text-[#0369a1] tabular-nums">
                        {m.scoreA ?? 0} - {m.scoreB ?? 0}
                      </span>
                      <span className="font-semibold text-slate-800 text-left truncate">
                        {m.teamB || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-slate-500">
                  Chưa có trận đấu nào được ghi nhận cho đội này.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
