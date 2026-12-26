"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Trophy,
  Mail,
  Phone,
  MapPin,
  Edit3,
  CheckCircle2,
  ShieldCheck,
  Users,
  Calendar,
  ArrowRight,
  Save,
  X,
  PlayCircle,
  Loader2,
  Award,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { UserProfile } from "@/lib/authService";
import { toastOk, toastErr } from "@/lib/toast";
import { API_BASE_URL } from "@/lib/api";
import AvatarUploader from "@/components/AvatarUploader";
import SafeImage from "@/components/SafeImage";
import {
  fetchTournaments,
  confirmedCount,
  sportLabel,
  formatLabel,
  formatDate,
  type Tournament,
} from "@/lib/tournamentService";

function resolveAvatarUrl(avatar?: string | null): string | null {
  if (!avatar) return null;
  const v = avatar.trim();
  if (/^(https?:|data:)/i.test(v)) return v;
  if (v.startsWith("/")) {
    return `${API_BASE_URL}${v}`;
  }
  return v;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface OrganizerProfileConsoleProps {
  user: UserProfile | null;
  onOpenAuth?: (
    mode: "login" | "register",
    role?: "PLAYER" | "OWNER" | "ORGANIZER"
  ) => void;
  onNavigateTab?: (tab: string, tournamentId?: number | null) => void;
}

function getStatusBadge(status?: string | null) {
  switch (status) {
    case "ONGOING":
      return {
        label: "Đang diễn ra",
        cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "COMPLETED":
      return {
        label: "Đã kết thúc",
        cls: "bg-slate-100 text-slate-700 border-slate-200",
      };
    case "OPEN":
    default:
      return {
        label: "Đang mở đăng ký",
        cls: "bg-sky-50 text-[#0369a1] border-sky-200",
      };
  }
}

function countBracketMatches(bracketJson?: string | null): number {
  if (!bracketJson) return 0;
  try {
    const parsed = JSON.parse(bracketJson);
    if (Array.isArray(parsed?.rounds)) {
      return parsed.rounds.reduce(
        (sum: number, r: { matches?: unknown[] }) =>
          sum + (Array.isArray(r?.matches) ? r.matches.length : 0),
        0
      );
    }
    if (Array.isArray(parsed?.matches)) {
      return parsed.matches.length;
    }
    return 0;
  } catch {
    return 0;
  }
}

export default function OrganizerProfileConsole({
  user: propUser,
  onOpenAuth,
  onNavigateTab,
}: OrganizerProfileConsoleProps) {
  const { user: contextUser, updateProfile } = useAuth();
  const user = contextUser || propUser;

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loadingTournaments, setLoadingTournaments] = useState<boolean>(true);

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fullName: user?.fullName || "",
    email: user?.email || "",
    phone: user?.phone || "",
    area: user?.area || "",
    avatar: user?.avatar || "",
  });

  useEffect(() => {
    if (user) {
      setForm({
        fullName: user.fullName || "",
        email: user.email || "",
        phone: user.phone || "",
        area: user.area || "",
        avatar: user.avatar || "",
      });
    }
  }, [user]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoadingTournaments(true);
      try {
        const list = await fetchTournaments(true);
        if (mounted) {
          setTournaments(Array.isArray(list) ? list : []);
        }
      } catch {
        if (mounted) {
          setTournaments([]);
        }
      } finally {
        if (mounted) {
          setLoadingTournaments(false);
        }
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const stats = useMemo(() => {
    const total = tournaments.length;
    const active = tournaments.filter(
      (t) => t.status === "OPEN" || t.status === "ONGOING"
    ).length;
    const completed = tournaments.filter((t) => t.status === "COMPLETED").length;
    const totalTeams = tournaments.reduce(
      (acc, t) => acc + confirmedCount(t),
      0
    );
    const totalMatches = tournaments.reduce(
      (acc, t) => acc + countBracketMatches(t.bracketJson),
      0
    );
    return { total, active, completed, totalTeams, totalMatches };
  }, [tournaments]);

  const handleQuickAvatarUploaded = async (url: string) => {
    try {
      setForm((prev) => ({ ...prev, avatar: url }));
      await updateProfile({
        fullName: user?.fullName || "Ban Tổ Chức",
        email: user?.email || "",
        phone: user?.phone || "",
        area: user?.area || "",
        avatar: url,
      });
      toastOk("Đã cập nhật ảnh đại diện Ban Tổ Chức.");
    } catch {
      toastErr("Không thể cập nhật ảnh đại diện.");
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const area = form.area.trim();

    if (!fullName) {
      toastErr("Vui lòng nhập tên hiển thị Ban Tổ Chức.");
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      toastErr("Email không đúng định dạng.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        fullName,
        email,
        phone,
        area,
        avatar: form.avatar.trim() || undefined,
      });
      toastOk("Đã lưu hồ sơ Ban Tổ Chức.");
      setIsEditing(false);
    } catch (err: any) {
      toastErr(err?.message || "Lưu thông tin thất bại.");
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-16 px-6 bg-white rounded-3xl border border-slate-200 shadow-xs text-center space-y-4">
        <Trophy className="w-12 h-12 text-[#0369a1] mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">
          Vui lòng đăng nhập tài khoản Ban Tổ Chức
        </h2>
        <p className="text-sm text-slate-600">
          Đăng nhập để xem thông tin hồ sơ và thống kê giải đấu bạn đang điều hành.
        </p>
        {onOpenAuth && (
          <button
            type="button"
            onClick={() => onOpenAuth("login", "ORGANIZER")}
            className="px-6 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-sm transition-colors cursor-pointer"
          >
            Đăng Nhập Ngay
          </button>
        )}
      </div>
    );
  }

  const avatarSrc = resolveAvatarUrl(user.avatar);
  const initials = (user.fullName || "BTC")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12 animate-fade-in">
      {/* 1. Header Hồ sơ Ban Tổ Chức */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-7 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-[#0369a1] text-white flex items-center justify-center font-bold text-2xl shadow-md border-2 border-sky-100">
                {avatarSrc ? (
                  <SafeImage
                    src={avatarSrc}
                    alt={user.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials || "BT"}</span>
                )}
                <span
                  title="Tài khoản đã xác minh"
                  className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center"
                >
                  <CheckCircle2 className="w-3 h-3 text-white" />
                </span>
              </div>

              <AvatarUploader
                compact
                onUploaded={handleQuickAvatarUploaded}
                label="Đổi Avatar"
              />
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900 truncate">
                  {user.fullName || "Ban Tổ Chức Giải Đấu"}
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-sky-50 text-[#0369a1] border border-sky-200">
                  <Trophy className="w-3.5 h-3.5" />
                  Ban Tổ Chức
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[13px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Đã xác minh
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-slate-400" />
                  {user.email || "Chưa cập nhật email"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-4 h-4 text-slate-400" />
                  {user.phone || "Chưa cập nhật SĐT"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  {user.area || "Đà Nẵng"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm transition-colors cursor-pointer"
            >
              {isEditing ? (
                <>
                  <X className="w-4 h-4" />
                  Đóng Form
                </>
              ) : (
                <>
                  <Edit3 className="w-4 h-4" />
                  Chỉnh Sửa Hồ Sơ
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab?.("organizer")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-sm shadow-sm transition-colors cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
              Điều Hành Giải Đấu
            </button>
          </div>
        </div>

        {/* Popup chỉnh sửa hồ sơ BTC (portal lên body, z-[120]) */}
        {isEditing &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-xs overflow-y-auto t-backdrop-in"
              onClick={() => !saving && setIsEditing(false)}
            >
              <form
                onSubmit={handleSaveProfile}
                onClick={(ev) => ev.stopPropagation()}
                className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden t-modal-in"
              >
                <div className="shrink-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      Cập Nhật Thông Tin Ban Tổ Chức
                    </h3>
                    <p className="text-[13px] text-slate-500 mt-0.5">
                      Cập nhật tên đơn vị, số điện thoại, khu vực và ảnh đại diện
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setIsEditing(false)}
                    aria-label="Đóng"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-slate-700">
                  Tên hiển thị / Đơn vị tổ chức
                </label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) =>
                    setForm({ ...form, fullName: e.target.value })
                  }
                  placeholder="Ví dụ: Lê Văn Ban Tổ Chức"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-[#0369a1] outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-slate-700">
                  Email liên hệ
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="organizer@turfzone.vn"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-[#0369a1] outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-slate-700">
                  Số điện thoại điều hành
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0909"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-[#0369a1] outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-bold text-slate-700">
                  Khu vực phụ trách
                </label>
                <input
                  type="text"
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  placeholder="Quận Cẩm Lệ, Đà Nẵng"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-[#0369a1] outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5 text-sm">
              <label className="block text-[13px] font-bold text-slate-700">
                Ảnh đại diện (URL hoặc tải từ máy)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={form.avatar}
                  onChange={(e) => setForm({ ...form, avatar: e.target.value })}
                  placeholder="URL ảnh đại diện"
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-[#0369a1] outline-none"
                />
                <AvatarUploader
                  compact
                  onUploaded={(url) => setForm({ ...form, avatar: url })}
                  label="Tải ảnh từ máy"
                />
              </div>
            </div>

                </div>

                <div className="shrink-0 bg-white border-t border-slate-100 px-5 py-3.5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[13px] cursor-pointer disabled:opacity-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] disabled:opacity-60 text-white font-bold text-sm cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    Lưu Thay Đổi
                  </button>
                </div>
              </form>
            </div>,
            document.body
          )}

        {/* 4 thẻ thông tin tài khoản */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[13px] text-slate-500 font-medium">
              Vai trò hệ thống
            </div>
            <div className="text-sm font-bold text-slate-900">
              Ban Tổ Chức (Điều hành giải đấu)
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[13px] text-slate-500 font-medium">
              Email đăng nhập
            </div>
            <div className="text-sm font-bold text-slate-900 truncate">
              {user.email || "Chưa cập nhật"}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[13px] text-slate-500 font-medium">
              Số điện thoại liên hệ
            </div>
            <div className="text-sm font-bold text-slate-900">
              {user.phone || "Chưa cập nhật"}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[13px] text-slate-500 font-medium">
              Khu vực hoạt động
            </div>
            <div className="text-sm font-bold text-slate-900">
              {user.area || "Đà Nẵng"}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Thống kê điều hành thực tế từ dữ liệu giải đấu */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#0369a1]" />
            Thống Kê Điều Hành Giải Đấu
          </h2>
          <span className="text-[13px] text-slate-500 font-medium">
            Số liệu tổng hợp trực tiếp từ hệ thống giải
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-700">
                Tổng giải đấu
              </span>
              <Trophy className="w-4 h-4 text-[#0369a1]" />
            </div>
            <div className="text-2xl font-bold text-[#0369a1]">
              {loadingTournaments ? "..." : stats.total}
            </div>
            <div className="text-[13px] text-slate-600">
              Giải đấu trên hệ thống
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-700">
                Đang mở & diễn ra
              </span>
              <PlayCircle className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-700">
              {loadingTournaments ? "..." : stats.active}
            </div>
            <div className="text-[13px] text-slate-600">
              {stats.completed} giải đã hoàn tất
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-700">
                Đội bóng tham gia
              </span>
              <Users className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-700">
              {loadingTournaments ? "..." : stats.totalTeams}
            </div>
            <div className="text-[13px] text-slate-600">
              Đội đã xác nhận tham dự
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-700">
                Lượt trận đã xếp lịch
              </span>
              <Calendar className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-indigo-700">
              {loadingTournaments ? "..." : stats.totalMatches}
            </div>
            <div className="text-[13px] text-slate-600">
              Trận đấu trong nhánh / bảng
            </div>
          </div>
        </div>
      </div>

      {/* 3. Danh sách giải đấu đang quản lý */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Danh Sách Giải Đấu Hệ Thống
            </h2>
            <p className="text-[13px] text-slate-500">
              Truy cập nhanh để duyệt đội, bốc thăm chia bảng hoặc cập nhật tỷ số
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.("organizer")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm transition-colors cursor-pointer"
          >
            Mở Bảng Điều Hành
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loadingTournaments ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Đang tải danh sách giải đấu...
          </div>
        ) : tournaments.length === 0 ? (
          <div className="py-10 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 space-y-2">
            <Trophy className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              Chưa có giải đấu nào trên hệ thống
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab?.("organizer")}
              className="px-4 py-2 rounded-xl bg-[#0369a1] text-white font-bold text-sm cursor-pointer"
            >
              Tạo Giải Đấu Mới
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tournaments.slice(0, 6).map((t) => {
              const badge = getStatusBadge(t.status);
              const teamsJoined = confirmedCount(t);
              const maxTeams = t.totalTeams || 16;
              return (
                <div
                  key={t.id}
                  className="p-4 rounded-2xl border border-slate-200 hover:border-[#0369a1]/40 bg-slate-50/50 transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900 line-clamp-2">
                        {t.title}
                      </h3>
                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[13px] font-bold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
                      <span>{sportLabel(t.sportType)}</span>
                      <span>•</span>
                      <span>{formatLabel(t.format)}</span>
                      <span>•</span>
                      <span>
                        {teamsJoined}/{maxTeams} đội
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-500">
                      {t.pitchName && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {t.pitchName}
                        </span>
                      )}
                      {t.startDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Khai mạc: {formatDate(t.startDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.("tournaments", t.id)}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[13px] cursor-pointer"
                    >
                      Xem Chi Tiết
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.("organizer", t.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] cursor-pointer"
                    >
                      Điều Hành
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
