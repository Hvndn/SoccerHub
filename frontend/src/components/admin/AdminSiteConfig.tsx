"use client";

import React, { useEffect, useState } from "react";
import {
  Palette,
  Megaphone,
  Layout,
  ToggleLeft,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  Eye,
  Wrench,
  Sparkles,
  CheckCircle2,
  Loader2,
  Image as ImageIcon,
  Upload,
  PanelBottom,
  Sliders,
  UserCog,
  SlidersHorizontal,
} from "lucide-react";
import { SectionCard } from "./AdminUI";
import {
  DEFAULT_SITE_CONFIG,
  PromoBannerItem,
  RoleKey,
  RoleSpecificConfig,
  SiteConfigData,
  saveAdminSiteConfig,
  uploadSiteImage,
} from "@/lib/siteConfigService";
import { useSiteConfig } from "@/components/SiteConfigContext";
import CustomSelect from "@/components/CustomSelect";

type SubTab = "banners" | "hero" | "sections" | "roles" | "microui" | "theme" | "footer";

const ROLE_META: { key: RoleKey; label: string; short: string; desc: string }[] = [
  {
    key: "GUEST",
    label: "Khách Chưa Đăng Nhập",
    short: "Khách",
    desc: "Kiểm soát những gì người mới chưa đăng nhập được thấy và thao tác.",
  },
  {
    key: "PLAYER",
    label: "Cầu Thủ (PLAYER)",
    short: "Cầu thủ",
    desc: "Kiểm soát màn hình đặt sân, chợ kèo, giải đấu, chat và trang mặc định của cầu thủ.",
  },
  {
    key: "OWNER",
    label: "Chủ Sân (OWNER)",
    short: "Chủ sân",
    desc: "Kiểm soát các tab điều hành cụm sân, bảng giá, căn-tin và báo cáo của chủ sân.",
  },
  {
    key: "ORGANIZER",
    label: "Ban Tổ Chức (ORGANIZER)",
    short: "Ban tổ chức",
    desc: "Kiểm soát nhánh đấu, trọng tài, VAR, tài chính và công cụ phát thông báo của BTC.",
  },
];

const ACCENT_PRESETS = [
  { label: "Xanh TurfZone", value: "#0369a1" },
  { label: "Xanh Ngọc Sân Cỏ", value: "#059669" },
  { label: "Xanh Navy Đậm", value: "#1e3a8a" },
  { label: "Vàng Cúp Vô Địch", value: "#d97706" },
  { label: "Đỏ Nhiệt Huyết", value: "#dc2626" },
  { label: "Tím Hiện Đại", value: "#7c3aed" },
];

const BG_PRESETS = [
  { label: "Xám Nhạt Sạch (Mặc định)", value: "#f8fafc" },
  { label: "Trắng Tinh Khiết", value: "#ffffff" },
  { label: "Xám Mát Mẻ", value: "#f1f5f9" },
  { label: "Xanh Bạc Hà Nhẹ", value: "#f0fdf4" },
];

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white transition-colors">
      <div className="min-w-0">
        <p className="text-[14px] font-bold text-slate-800">{label}</p>
        <p className="text-[13px] text-slate-500 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        aria-pressed={checked}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? "bg-[#0369a1]" : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function ConfigCard({
  title,
  subtitle,
  icon,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SectionCard className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          {icon && (
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-[#0369a1] flex items-center justify-center shrink-0">
              {icon}
            </div>
          )}
          <div>
            <h3 className="text-[16px] font-bold text-slate-900">{title}</h3>
            {subtitle && (
              <p className="text-[13px] text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      {children}
    </SectionCard>
  );
}

function ImageUploadInput({
  label,
  value,
  placeholder,
  onChange,
  onError,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (url: string) => void;
  onError: (msg: string) => void;
}) {
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadSiteImage(file);
      onChange(url);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : "Tải ảnh thất bại");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  return (
    <div>
      <label className="block text-[13px] font-bold text-slate-700 mb-1.5">{label}</label>
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={placeholder || "Dán URL ảnh hoặc tải lên từ máy..."}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[#0369a1]"
          />
        </div>
        <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13px] font-bold cursor-pointer shrink-0 transition-colors">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{uploading ? "Đang tải..." : "Tải Ảnh"}</span>
          <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-bold cursor-pointer shrink-0"
          >
            Xoá ảnh
          </button>
        )}
      </div>
    </div>
  );
}

export default function AdminSiteConfig({
  notify,
}: {
  notify: (type: "ok" | "err", text: string) => void;
}) {
  const { config, updatedAt, updatedBy, applyLocalSiteConfig, refreshSiteConfig } =
    useSiteConfig();
  const [draft, setDraft] = useState<SiteConfigData>(config);
  const [subTab, setSubTab] = useState<SubTab>("roles");
  const [activeRoleEdit, setActiveRoleEdit] = useState<RoleKey>("PLAYER");
  const [previewRole, setPreviewRole] = useState<RoleKey>("GUEST");
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const handleSave = async (nextConfig: SiteConfigData = draft) => {
    setSaving(true);
    try {
      const saved = await saveAdminSiteConfig(nextConfig);
      applyLocalSiteConfig(saved.config);
      await refreshSiteConfig();
      notify("ok", "Đã lưu và xuất bản toàn bộ cấu hình theo Role & Micro UI.");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Không thể lưu cấu hình";
      notify("err", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleAddPromoBanner = () => {
    const newItem: PromoBannerItem = {
      id: `promo-${Date.now()}`,
      enabled: true,
      badge: "Sự Kiện Mới",
      title: "Ưu đãi đặt sân giờ vàng & giải đấu phong trào",
      subtitle: "Đặt sân nhanh qua VietQR chỉ trong 30 giây, hỗ trợ dời lịch linh hoạt.",
      imageUrl: "",
      ctaText: "Khám Phá Ngay",
      ctaUrl: "/?tab=booking",
      bgStyle: "navy",
      targetRoles: ["GUEST", "PLAYER", "OWNER", "ORGANIZER"],
    };
    setDraft((prev) => ({
      ...prev,
      banners: {
        ...prev.banners,
        promoBanners: [newItem, ...prev.banners.promoBanners],
      },
    }));
  };

  const updatePromoBanner = (id: string, patch: Partial<PromoBannerItem>) => {
    setDraft((prev) => ({
      ...prev,
      banners: {
        ...prev.banners,
        promoBanners: prev.banners.promoBanners.map((b) =>
          b.id === id ? { ...b, ...patch } : b
        ),
      },
    }));
  };

  const toggleBannerRole = (banner: PromoBannerItem, role: RoleKey) => {
    const current = banner.targetRoles?.length
      ? banner.targetRoles
      : (["GUEST", "PLAYER", "OWNER", "ORGANIZER"] as RoleKey[]);
    const next = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role];
    updatePromoBanner(banner.id, { targetRoles: next });
  };

  const removePromoBanner = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      banners: {
        ...prev.banners,
        promoBanners: prev.banners.promoBanners.filter((b) => b.id !== id),
      },
    }));
  };

  const updateRoleBase = <K extends keyof RoleSpecificConfig>(
    role: RoleKey,
    section: K,
    patch: Partial<RoleSpecificConfig[K]>
  ) => {
    setDraft((prev) => ({
      ...prev,
      roles: {
        ...prev.roles,
        [role]: {
          ...prev.roles[role],
          [section]: {
            ...prev.roles[role][section],
            ...patch,
          },
        },
      },
    }));
  };

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[#0369a1] transition-colors";
  const labelCls = "block text-[13px] font-bold text-slate-700 mb-1.5";

  const previewRoleCfg = draft.roles[previewRole];
  const previewAccent =
    previewRoleCfg.themeOverride.accentColor || draft.theme.accentColor || "#0369a1";
  const previewNavStyle =
    previewRoleCfg.themeOverride.navbarStyle === "inherit"
      ? draft.theme.navbarStyle
      : previewRoleCfg.themeOverride.navbarStyle;

  const currentEditRoleCfg = draft.roles[activeRoleEdit];

  return (
    <div className="space-y-6">
      {/* Thanh hành động & Sub-tabs */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "roles" as SubTab, label: "Theo Từng Role", icon: UserCog },
            { id: "microui" as SubTab, label: "Chi Tiết Nhỏ (Micro UI)", icon: SlidersHorizontal },
            { id: "banners" as SubTab, label: "Banner & Bảo Trì", icon: Megaphone },
            { id: "hero" as SubTab, label: "Trang Chủ & Sân", icon: Layout },
            { id: "sections" as SubTab, label: "Ẩn / Hiện Khối", icon: ToggleLeft },
            { id: "theme" as SubTab, label: "Navbar, Màu & Khung", icon: Palette },
            { id: "footer" as SubTab, label: "Footer & Chính Sách", icon: PanelBottom },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#0f172a] text-white shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[13px] font-bold cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            <span>{showPreview ? "Ẩn Xem Trước" : "Hiện Xem Trước"}</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-bold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Khôi Phục Mặc Định</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
              <span className="text-[13px] font-semibold text-amber-900">Khôi phục mặc định?</span>
              <button
                type="button"
                onClick={() => {
                  setDraft(DEFAULT_SITE_CONFIG);
                  setConfirmReset(false);
                  handleSave(DEFAULT_SITE_CONFIG);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[13px] font-bold cursor-pointer"
              >
                Xác Nhận
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[13px] font-bold cursor-pointer"
              >
                Huỷ
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? "Đang Xuất Bản..." : "Lưu & Xuất Bản Toàn Sàn"}</span>
          </button>
        </div>
      </div>

      {updatedAt && (
        <div className="text-[13px] text-slate-500 px-1 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Bản xuất bản gần nhất:{" "}
            <strong className="text-slate-700">
              {new Date(updatedAt).toLocaleString("vi-VN")}
            </strong>
            {updatedBy ? ` bởi ${updatedBy}` : ""}
          </span>
        </div>
      )}

      {/* KHUNG XEM TRƯỚC TRỰC QUAN THEO GÓC NHÌN ROLE */}
      {showPreview && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-bold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-[#0369a1]" />
              <span>Xem trước theo góc nhìn Role:</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {ROLE_META.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setPreviewRole(r.key)}
                  className={`px-3 py-1 rounded-lg text-[13px] font-bold cursor-pointer transition-colors ${
                    previewRole === r.key
                      ? "bg-[#0f172a] text-white"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  {r.short}
                </button>
              ))}
            </div>
          </div>

          <div
            className="border border-slate-200 overflow-hidden transition-colors"
            style={{
              backgroundColor: draft.theme.pageBackground,
              borderRadius: draft.theme.borderRadius,
              fontSize: draft.theme.fontSizeScale,
            }}
          >
            {(draft.banners.maintenance.enabled || previewRoleCfg.maintenance.enabled) && (
              <div className="bg-slate-900 text-amber-300 px-3 py-1.5 text-[13px] font-semibold truncate">
                [Bảo trì {previewRole}]:{" "}
                {previewRoleCfg.maintenance.enabled
                  ? previewRoleCfg.maintenance.message
                  : draft.banners.maintenance.message}
              </div>
            )}

            {(draft.banners.ticker.enabled || previewRoleCfg.customTicker.enabled) && (
              <div className="bg-white border-b border-slate-200 px-3 py-1.5 flex items-center justify-between gap-2 text-[13px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="px-2 py-0.5 rounded-full text-white font-bold shrink-0"
                    style={{ backgroundColor: previewAccent }}
                  >
                    {previewRoleCfg.customTicker.enabled
                      ? previewRoleCfg.customTicker.badge
                      : draft.banners.ticker.badge || "Thông Báo"}
                  </span>
                  <span className="text-slate-700 truncate">
                    {previewRoleCfg.customTicker.enabled && previewRoleCfg.customTicker.message
                      ? previewRoleCfg.customTicker.message
                      : draft.banners.ticker.message}
                  </span>
                </div>
              </div>
            )}

            <div
              className={`px-4 py-2.5 border-b flex items-center justify-between gap-3 ${
                previewNavStyle === "dark"
                  ? "bg-[#0f172a] text-white border-slate-800"
                  : previewNavStyle === "glass"
                  ? "bg-white/80 backdrop-blur text-slate-900 border-slate-200"
                  : "bg-white text-slate-900 border-slate-200"
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-[15px]">
                {draft.theme.logoUrl && (
                  <img
                    src={draft.theme.logoUrl}
                    alt={draft.theme.brandName}
                    className="h-6 w-auto rounded object-contain"
                  />
                )}
                <span>{draft.theme.brandName || "Turfzone"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[13px] font-semibold opacity-90">
                {previewRole === "OWNER" ? (
                  <>
                    {draft.roles.OWNER.ownerTabs.matrix && <span>Quản Lý Sân</span>}
                    {draft.roles.OWNER.ownerTabs.multiSport && <span>Sơ Đồ Sân</span>}
                    {draft.roles.OWNER.ownerTabs.organizer && <span>Điều Hành Giải</span>}
                    {draft.roles.OWNER.ownerTabs.community && <span>Cộng Đồng</span>}
                  </>
                ) : previewRole === "ORGANIZER" ? (
                  <>
                    <span>Điều Hành Giải</span>
                    {draft.roles.ORGANIZER.organizerTabs.teams && <span>Đội Bóng</span>}
                    {draft.roles.ORGANIZER.organizerTabs.referees && <span>Trọng Tài</span>}
                    {draft.roles.ORGANIZER.organizerTabs.finance && <span>Tài Chính</span>}
                  </>
                ) : (
                  <>
                    <span>{draft.navbarLabels.home}</span>
                    {draft.sections.showBookingTab && <span>{draft.navbarLabels.booking}</span>}
                    {draft.sections.showMatchmakingTab && (
                      <span>{draft.navbarLabels.matchmaking}</span>
                    )}
                    {draft.sections.showTournamentsTab && (
                      <span>{draft.navbarLabels.tournaments}</span>
                    )}
                    {draft.sections.showCommunityTab && (
                      <span>{draft.navbarLabels.community}</span>
                    )}
                    {previewRole === "GUEST" && (
                      <span
                        className="px-2.5 py-0.5 rounded-lg text-white text-[13px]"
                        style={{ backgroundColor: previewAccent }}
                      >
                        {draft.microUi.loginBtnText}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {previewRoleCfg.spotlight.enabled && (
              <div className="mx-4 mt-3 p-3 rounded-xl border border-sky-200 bg-sky-50 text-[13px] flex items-center justify-between gap-2">
                <div>
                  <strong className="text-slate-900">{previewRoleCfg.spotlight.title}</strong>
                  <span className="text-slate-600 ml-2">{previewRoleCfg.spotlight.message}</span>
                </div>
                {previewRoleCfg.spotlight.ctaText && (
                  <span
                    className="px-2.5 py-1 rounded-lg text-white font-bold shrink-0"
                    style={{ backgroundColor: previewAccent }}
                  >
                    {previewRoleCfg.spotlight.ctaText}
                  </span>
                )}
              </div>
            )}

            <div className="p-4 text-[13px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
              <span>
                Đang xem dưới quyền: <strong className="text-slate-800">{previewRole}</strong> •
                Cỡ chữ: {draft.theme.fontSizeScale} • Mật độ:{" "}
                {draft.theme.density === "compact" ? "Gọn" : "Thoáng"}
              </span>
              <span>
                Giá sân: {draft.microUi.showPitchPrice ? "Hiện" : "Ẩn"} • Sao:{" "}
                {draft.microUi.showPitchRating ? "Hiện" : "Ẩn"} • Chuông:{" "}
                {draft.microUi.showNotificationBell ? "Hiện" : "Ẩn"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB: KIỂM SOÁT THEO TỪNG ROLE */}
      {subTab === "roles" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {ROLE_META.map((r) => {
              const active = activeRoleEdit === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setActiveRoleEdit(r.key)}
                  className={`text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                    active
                      ? "bg-[#0f172a] border-[#0f172a] text-white shadow-sm"
                      : "bg-white border-slate-200 hover:border-slate-300 text-slate-800"
                  }`}
                >
                  <p className="text-[14px] font-bold">{r.label}</p>
                  <p
                    className={`text-[13px] mt-1 line-clamp-2 ${
                      active ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {r.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <ConfigCard
            title={`Tuỳ Biến Giao Diện Theo Vai Trò: ${
              ROLE_META.find((r) => r.key === activeRoleEdit)?.label
            }`}
            subtitle="Thiết lập màu sắc, thanh tin chạy, thẻ nhắc việc và bảo trì độc lập chỉ tác động lên vai trò này."
            icon={<UserCog className="w-5 h-5" />}
          >
            <div className="space-y-5">
              {/* Theme override & Navbar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Màu nhấn riêng cho Role (để trống = theo sàn)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="VD: #059669 hoặc để trống"
                      className={inputCls}
                      value={currentEditRoleCfg.themeOverride.accentColor}
                      onChange={(e) =>
                        updateRoleBase(activeRoleEdit, "themeOverride", {
                          accentColor: e.target.value,
                        })
                      }
                    />
                    <input
                      type="color"
                      value={
                        currentEditRoleCfg.themeOverride.accentColor || draft.theme.accentColor
                      }
                      onChange={(e) =>
                        updateRoleBase(activeRoleEdit, "themeOverride", {
                          accentColor: e.target.value,
                        })
                      }
                      className="h-10 w-12 rounded-xl border border-slate-200 cursor-pointer p-1 bg-white shrink-0"
                    />
                    {currentEditRoleCfg.themeOverride.accentColor && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRoleBase(activeRoleEdit, "themeOverride", { accentColor: "" })
                        }
                        className="px-3 py-2 rounded-xl bg-slate-100 text-[13px] font-bold text-slate-700 cursor-pointer shrink-0"
                      >
                        Theo sàn
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Kiểu thanh điều hướng (Navbar) cho Role</label>
                  <CustomSelect
                    className={inputCls}
                    value={currentEditRoleCfg.themeOverride.navbarStyle}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "themeOverride", {
                        navbarStyle: e.target.value as
                          | "inherit"
                          | "white"
                          | "glass"
                          | "dark",
                      })
                    }
                  >
                    <option value="inherit">Theo mặc định toàn sàn</option>
                    <option value="white">Trắng Sáng</option>
                    <option value="glass">Kính Mờ Hiện Đại</option>
                    <option value="dark">Tối Dark Navy</option>
                  </CustomSelect>
                </div>
              </div>

              {/* Bảo trì riêng theo Role */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <ToggleRow
                  label={`Bật chế độ bảo trì riêng cho ${
                    ROLE_META.find((r) => r.key === activeRoleEdit)?.short
                  }`}
                  desc="Các vai trò khác vẫn hoạt động bình thường, riêng vai trò này thấy thông báo bảo trì."
                  checked={currentEditRoleCfg.maintenance.enabled}
                  onChange={(checked) =>
                    updateRoleBase(activeRoleEdit, "maintenance", { enabled: checked })
                  }
                />
                <input
                  type="text"
                  className={inputCls}
                  value={currentEditRoleCfg.maintenance.message}
                  onChange={(e) =>
                    updateRoleBase(activeRoleEdit, "maintenance", { message: e.target.value })
                  }
                />
              </div>

              {/* Tin chạy riêng theo Role */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <ToggleRow
                  label="Hiển thị Thanh Tin Chạy (Ticker) riêng cho Role này"
                  desc="Khi bật, vai trò này sẽ thấy thông điệp riêng thay cho tin chạy mặc định toàn sàn."
                  checked={currentEditRoleCfg.customTicker.enabled}
                  onChange={(checked) =>
                    updateRoleBase(activeRoleEdit, "customTicker", { enabled: checked })
                  }
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Nhãn nhỏ (VD: Nhắc Chủ Sân)"
                    className={inputCls}
                    value={currentEditRoleCfg.customTicker.badge}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "customTicker", { badge: e.target.value })
                    }
                  />
                  <input
                    type="text"
                    placeholder="Nội dung tin chạy riêng cho vai trò này"
                    className={`${inputCls} sm:col-span-2`}
                    value={currentEditRoleCfg.customTicker.message}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "customTicker", { message: e.target.value })
                    }
                  />
                </div>
              </div>

              {/* Thẻ nhắc việc / Spotlight Card đầu trang theo Role */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
                <ToggleRow
                  label="Hiển thị Thẻ Thông Báo Nổi Bật (Spotlight Card) đầu màn hình Role"
                  desc="Thẻ nhắc việc hoặc thông báo quan trọng đặt ngay đầu giao diện của riêng Role này."
                  checked={currentEditRoleCfg.spotlight.enabled}
                  onChange={(checked) =>
                    updateRoleBase(activeRoleEdit, "spotlight", { enabled: checked })
                  }
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <CustomSelect
                    className={inputCls}
                    value={currentEditRoleCfg.spotlight.tone}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "spotlight", {
                        tone: e.target.value as "info" | "warning" | "success",
                      })
                    }
                  >
                    <option value="info">Thông tin (Xanh dương)</option>
                    <option value="warning">Nhắc nhở / Lưu ý (Vàng cam)</option>
                    <option value="success">Tin vui / Ưu đãi (Xanh ngọc)</option>
                  </CustomSelect>
                  <input
                    type="text"
                    placeholder="Tiêu đề thẻ thông báo"
                    className={`${inputCls} sm:col-span-2`}
                    value={currentEditRoleCfg.spotlight.title}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "spotlight", { title: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Nội dung chi tiết thẻ"
                    className={`${inputCls} sm:col-span-2`}
                    value={currentEditRoleCfg.spotlight.message}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "spotlight", { message: e.target.value })
                    }
                  />
                  <input
                    type="text"
                    placeholder="Chữ nút bấm (nếu có)"
                    className={inputCls}
                    value={currentEditRoleCfg.spotlight.ctaText}
                    onChange={(e) =>
                      updateRoleBase(activeRoleEdit, "spotlight", { ctaText: e.target.value })
                    }
                  />
                </div>
              </div>
            </div>
          </ConfigCard>

          {/* QUYỀN THAO TÁC & PHÂN HỆ RIÊNG TỪNG ROLE */}
          {activeRoleEdit === "GUEST" && (
            <ConfigCard
              title="Quyền Xem Thử & Hiển Thị Của Khách Chưa Đăng Nhập"
              subtitle="Kiểm soát khách vãng lai được xem thông tin chi tiết nào trước khi đăng ký tài khoản."
              icon={<ToggleLeft className="w-5 h-5" />}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <ToggleRow
                    label="Cho Khách xem bảng giá tiền sân"
                    desc="Tắt nếu muốn ẩn giá niêm yết và hiển thị nút Đăng nhập để xem giá."
                    checked={draft.roles.GUEST.canViewPrices}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          GUEST: { ...prev.roles.GUEST, canViewPrices: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho Khách xem số điện thoại Chủ sân"
                    desc="Tắt nếu muốn bảo vệ SĐT chủ sân, bắt buộc đăng nhập mới gọi được."
                    checked={draft.roles.GUEST.canViewPhone}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          GUEST: { ...prev.roles.GUEST, canViewPhone: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho Khách xem Bản đồ vị trí sân"
                    desc="Tắt nếu muốn ẩn khung bản đồ và nút chỉ đường đối với Khách."
                    checked={draft.roles.GUEST.canViewMap}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          GUEST: { ...prev.roles.GUEST, canViewMap: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho Khách xem Đánh giá & Số sao sân"
                    desc="Tắt nếu chỉ cho thành viên đã đăng nhập xem điểm đánh giá."
                    checked={draft.roles.GUEST.canViewReviews}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          GUEST: { ...prev.roles.GUEST, canViewReviews: checked },
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Câu mời trên Banner Chế Độ Khách</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.roles.GUEST.guestBannerTitle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          GUEST: { ...prev.roles.GUEST, guestBannerTitle: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </ConfigCard>
          )}

          {activeRoleEdit === "PLAYER" && (
            <ConfigCard
              title="Quyền Màn Hình & Thao Tác Của Cầu Thủ"
              subtitle="Bật/tắt các nút hành động và phân hệ riêng cho người dùng Cầu thủ."
              icon={<ToggleLeft className="w-5 h-5" />}
            >
              <div className="space-y-4">
                <div>
                  <label className={labelCls}>Màn hình mặc định sau khi Cầu thủ đăng nhập</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.roles.PLAYER.defaultTab}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: {
                            ...prev.roles.PLAYER,
                            defaultTab: e.target.value as "home" | "booking" | "matchmaking",
                          },
                        },
                      }))
                    }
                  >
                    <option value="home">Trang Chủ (Landing Page)</option>
                    <option value="booking">Vào thẳng Trang Đặt Sân</option>
                    <option value="matchmaking">Vào thẳng Sàn Ghép Kèo</option>
                  </CustomSelect>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <ToggleRow
                    label="Cho phép Cầu thủ tạo kèo mới"
                    desc="Hiện hoặc ẩn nút đăng tin tìm đối thủ trên Chợ kèo."
                    checked={draft.roles.PLAYER.canCreateMatch}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canCreateMatch: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho phép Cầu thủ nhận kèo / Thách đấu"
                    desc="Nếu tắt, Cầu thủ chỉ xem được chợ kèo mà không nhận kèo được."
                    checked={draft.roles.PLAYER.canAcceptMatch}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canAcceptMatch: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho phép Cầu thủ đăng ký giải đấu"
                    desc="Bật/tắt nút ghi danh đội bóng vào giải đấu."
                    checked={draft.roles.PLAYER.canJoinTournament}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canJoinTournament: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho phép nhắn tin Cộng đồng"
                    desc="Khoá gửi tin nhắn mới trong phòng chat nếu cần kiểm soát."
                    checked={draft.roles.PLAYER.canChat}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canChat: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho phép gửi ảnh & tệp trong Chat"
                    desc="Tắt nếu chỉ cho phép nhắn văn bản thuần trong Cộng đồng."
                    checked={draft.roles.PLAYER.canSendMedia}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canSendMedia: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Cho phép tạo Nhóm Chat mới"
                    desc="Bật/tắt quyền tự lập phòng chat nhóm của Cầu thủ."
                    checked={draft.roles.PLAYER.canCreateGroup}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, canCreateGroup: checked },
                        },
                      }))
                    }
                  />
                  <ToggleRow
                    label="Hiển thị mục Câu Lạc Bộ & Hội Viên"
                    desc="Hiện hoặc ẩn tab Câu Lạc Bộ trên Navbar của Cầu thủ."
                    checked={draft.roles.PLAYER.showClubTab}
                    onChange={(checked) =>
                      setDraft((prev) => ({
                        ...prev,
                        roles: {
                          ...prev.roles,
                          PLAYER: { ...prev.roles.PLAYER, showClubTab: checked },
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </ConfigCard>
          )}

          {activeRoleEdit === "OWNER" && (
            <ConfigCard
              title="Kiểm Soát Phân Mục & Quyền Trong Bảng Điều Hành Chủ Sân"
              subtitle="Bật hoặc ẩn từng tab và chức năng bên trong màn hình làm việc của Chủ sân."
              icon={<ToggleLeft className="w-5 h-5" />}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {[
                  { key: "matrix", label: "Tab Lịch Đặt Sân (Matrix)", desc: "Ma trận ca sân theo ngày." },
                  { key: "pitches", label: "Tab Quản Lý Cụm Sân", desc: "Danh sách sân con & thông tin sân." },
                  { key: "pricing", label: "Tab Bảng Giá Ca", desc: "Cấu hình giá theo khung giờ." },
                  { key: "canteen", label: "Tab Căn-tin & Dịch Vụ", desc: "Quản lý nước uống, thuê áo/bóng." },
                  { key: "reports", label: "Tab Báo Cáo Doanh Thu", desc: "Thống kê cọc và doanh thu sân." },
                  { key: "multiSport", label: "Tab Sơ Đồ Sân Đa Năng", desc: "Xem sơ đồ trực quan các sân." },
                  { key: "organizer", label: "Tab Điều Hành Giải Tại Sân", desc: "Cho Chủ sân tự tổ chức giải." },
                  { key: "community", label: "Tab Cộng Đồng Cho Chủ Sân", desc: "Truy cập kênh chat cộng đồng." },
                ].map((item) => {
                  const k = item.key as keyof typeof draft.roles.OWNER.ownerTabs;
                  return (
                    <ToggleRow
                      key={item.key}
                      label={item.label}
                      desc={item.desc}
                      checked={draft.roles.OWNER.ownerTabs[k]}
                      onChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          roles: {
                            ...prev.roles,
                            OWNER: {
                              ...prev.roles.OWNER,
                              ownerTabs: {
                                ...prev.roles.OWNER.ownerTabs,
                                [k]: checked,
                              },
                            },
                          },
                        }))
                      }
                    />
                  );
                })}
                <ToggleRow
                  label="Cho phép Chủ sân tự chỉnh giá ca"
                  desc="Nếu tắt, Chủ sân chỉ xem được giá mà không tự thay đổi được."
                  checked={draft.roles.OWNER.canEditPrice}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        OWNER: { ...prev.roles.OWNER, canEditPrice: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Hiển thị Số liệu Doanh Thu (Tiền)"
                  desc="Tắt nếu muốn ẩn con số doanh thu tiền (dùng cho tài khoản nhân viên trực sân)."
                  checked={draft.roles.OWNER.showRevenueStats}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        OWNER: { ...prev.roles.OWNER, showRevenueStats: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Cho phép Chủ sân tạo Cụm Sân Mới"
                  desc="Bật/tắt nút + Cụm Sân Mới ở đầu bảng điều hành."
                  checked={draft.roles.OWNER.canCreatePitch}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        OWNER: { ...prev.roles.OWNER, canCreatePitch: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Cho phép Xuất Báo Cáo CSV/Excel"
                  desc="Bật/tắt công cụ xuất file báo cáo doanh thu trong tab Báo Cáo."
                  checked={draft.roles.OWNER.canExportReport}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        OWNER: { ...prev.roles.OWNER, canExportReport: checked },
                      },
                    }))
                  }
                />
              </div>
            </ConfigCard>
          )}

          {activeRoleEdit === "ORGANIZER" && (
            <ConfigCard
              title="Kiểm Soát Công Cụ Trong Cổng Ban Tổ Chức Giải"
              subtitle="Bật hoặc ẩn từng tab nghiệp vụ bên trong Cổng Ban Tổ Chức."
              icon={<ToggleLeft className="w-5 h-5" />}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {[
                  { key: "bracket", label: "Tab Nhánh Đấu & Tỷ Số", desc: "Quản lý bốc thăm & cập nhật tỷ số." },
                  { key: "teams", label: "Tab Quản Lý Đội & Ghi Danh", desc: "Duyệt đội và danh sách cầu thủ." },
                  { key: "schedule", label: "Tab Lịch Thi Đấu", desc: "Xếp lịch sân và giờ thi đấu." },
                  { key: "referees", label: "Tab Tổ Trọng Tài", desc: "Phân công trọng tài điều khiển trận." },
                  { key: "varLogs", label: "Tab Nhật Ký VAR / Khiếu Nại", desc: "Xử lý khiếu nại và thẻ phạt." },
                  { key: "finance", label: "Tab Tài Chính Giải Đấu", desc: "Theo dõi lệ phí và giải thưởng." },
                  { key: "broadcast", label: "Tab Phát Thông Báo Giải", desc: "Gửi thông báo tới các đội tham gia." },
                ].map((item) => {
                  const k = item.key as keyof typeof draft.roles.ORGANIZER.organizerTabs;
                  return (
                    <ToggleRow
                      key={item.key}
                      label={item.label}
                      desc={item.desc}
                      checked={draft.roles.ORGANIZER.organizerTabs[k]}
                      onChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          roles: {
                            ...prev.roles,
                            ORGANIZER: {
                              ...prev.roles.ORGANIZER,
                              organizerTabs: {
                                ...prev.roles.ORGANIZER.organizerTabs,
                                [k]: checked,
                              },
                            },
                          },
                        }))
                      }
                    />
                  );
                })}
                <ToggleRow
                  label="Cho phép BTC tạo Giải Đấu Mới"
                  desc="Hiện hoặc ẩn nút + Tạo Giải Mới ở Cổng Ban Tổ Chức."
                  checked={draft.roles.ORGANIZER.canCreateTournament}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        ORGANIZER: { ...prev.roles.ORGANIZER, canCreateTournament: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Cho phép BTC Bốc Thăm Chia Bảng"
                  desc="Nếu tắt, BTC không thể bấm bốc thăm tạo nhánh đấu mới."
                  checked={draft.roles.ORGANIZER.canDrawBracket}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        ORGANIZER: { ...prev.roles.ORGANIZER, canDrawBracket: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Cho phép BTC Cập Nhật Tỷ Số Trực Tiếp"
                  desc="Khoá hoặc mở nút Nhập tỷ số trên sơ đồ nhánh đấu."
                  checked={draft.roles.ORGANIZER.canEditScore}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        ORGANIZER: { ...prev.roles.ORGANIZER, canEditScore: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Cho phép BTC Phát Thông Báo Giải"
                  desc="Bật/tắt quyền gửi thông báo tới các đội tham gia giải."
                  checked={draft.roles.ORGANIZER.canBroadcast}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      roles: {
                        ...prev.roles,
                        ORGANIZER: { ...prev.roles.ORGANIZER, canBroadcast: checked },
                      },
                    }))
                  }
                />
              </div>
            </ConfigCard>
          )}
        </div>
      )}

      {/* TAB: CHI TIẾT NHỎ NHẤT (MICRO UI) */}
      {subTab === "microui" && (
        <div className="space-y-6">
          <ConfigCard
            title="Tiểu Tiết Thanh Điều Hướng, Cỡ Chữ & Mật Độ"
            subtitle="Điều chỉnh những thành phần nhỏ nhất xuất hiện trên thanh menu và màn hình."
            icon={<SlidersHorizontal className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>Cỡ chữ giao diện</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.theme.fontSizeScale}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          fontSizeScale: e.target.value as "13px" | "14px" | "15px",
                        },
                      }))
                    }
                  >
                    <option value="13px">Gọn (13px)</option>
                    <option value="14px">Chuẩn TurfZone (14px)</option>
                    <option value="15px">Chữ lớn dễ đọc (15px)</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className={labelCls}>Mật độ khoảng cách</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.theme.density}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          density: e.target.value as "compact" | "normal",
                        },
                      }))
                    }
                  >
                    <option value="normal">Thoáng tiêu chuẩn</option>
                    <option value="compact">Gọn tiết kiệm diện tích</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className={labelCls}>Chữ nút Đăng Nhập</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.microUi.loginBtnText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        microUi: { ...prev.microUi, loginBtnText: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Chữ nút Đăng Ký</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.microUi.registerBtnText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        microUi: { ...prev.microUi, registerBtnText: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <ToggleRow
                  label="Hiển thị Chuông Thông Báo"
                  desc="Hiện hoặc ẩn biểu tượng chuông thông báo trên góc phải Navbar."
                  checked={draft.microUi.showNotificationBell}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, showNotificationBell: checked },
                    }))
                  }
                />
                <ToggleRow
                  label="Hiển thị Số Badge Tin Nhắn Chưa Đọc"
                  desc="Hiện số tròn đếm tin nhắn chưa đọc cạnh mục Cộng đồng."
                  checked={draft.microUi.showChatBadge}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, showChatBadge: checked },
                    }))
                  }
                />
                <ToggleRow
                  label="Hiển thị Ảnh Đại Diện (Avatar)"
                  desc="Hiện hoặc ẩn vòng tròn Avatar cạnh tên người dùng trên Navbar."
                  checked={draft.microUi.showUserAvatar}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, showUserAvatar: checked },
                    }))
                  }
                />
                <ToggleRow
                  label="Hiển thị Thanh Điều Hướng Dưới Mobile (Bottom Nav)"
                  desc="Bật hoặc ẩn thanh tab cố định dưới đáy màn hình điện thoại."
                  checked={draft.microUi.showMobileBottomNav}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, showMobileBottomNav: checked },
                    }))
                  }
                />
              </div>
            </div>
          </ConfigCard>

          <ConfigCard
            title="Tiểu Tiết Trên Từng Thẻ Sân, Thẻ Giải & Thẻ Kèo"
            subtitle="Bật/tắt từng thông tin nhỏ xuất hiện bên trong các thẻ danh sách."
            icon={<Sliders className="w-5 h-5" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <ToggleRow
                label="Hiện Giá Tiền trên Thẻ Sân"
                desc="Hiển thị mức giá/giờ trên mỗi thẻ cụm sân."
                checked={draft.microUi.showPitchPrice}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchPrice: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Số Sao Đánh Giá trên Thẻ Sân"
                desc="Hiển thị điểm đánh giá sao của cụm sân."
                checked={draft.microUi.showPitchRating}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchRating: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nút Thả Tim Yêu Thích Sân"
                desc="Cho phép người dùng bấm lưu sân yêu thích ngay trên thẻ."
                checked={draft.microUi.showPitchFavorite}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchFavorite: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Địa Chỉ Chi Tiết trên Thẻ Sân"
                desc="Hiển thị dòng địa chỉ đường/quận bên dưới tên cụm sân."
                checked={draft.microUi.showPitchAddress}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchAddress: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nút Gọi Chủ Sân & Chỉ Đường Maps"
                desc="Hiển thị các nút liên hệ nhanh và mở Google Maps."
                checked={draft.microUi.showPitchMapBtn}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: {
                      ...prev.microUi,
                      showPitchMapBtn: checked,
                      showPitchPhone: checked,
                    },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Quỹ Giải Thưởng & Số Đội trên Thẻ Giải"
                desc="Hiển thị tổng giải thưởng và số đội đã tham gia."
                checked={draft.microUi.showTournamentPrize}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: {
                      ...prev.microUi,
                      showTournamentPrize: checked,
                      showTournamentTeamCount: checked,
                    },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Điểm ELO Gợi Ý trên Thẻ Kèo"
                desc="Hiển thị trình độ ELO của đội đăng kèo giao hữu."
                checked={draft.microUi.showMatchmakingElo}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showMatchmakingElo: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện 4 Chip Khung Giờ Đặt Nhanh trên Thẻ Sân"
                desc="Bật/tắt dải khung giờ nhanh ngay trên thẻ cụm sân."
                checked={draft.microUi.showPitchQuickSlots}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchQuickSlots: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nhãn Tiện Ích Sân (Wifi, Giữ xe...)"
                desc="Hiển thị tối đa 3 tiện ích nổi bật trên thẻ sân."
                checked={draft.microUi.showPitchAmenities}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchAmenities: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Khoảng Cách GPS (Cách X km)"
                desc="Hiển thị khoảng cách từ vị trí người dùng tới sân."
                checked={draft.microUi.showPitchDistance}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchDistance: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nhãn Gợi Ý 'AI Khuyên Chọn' trên Sân"
                desc="Bật/tắt badge chấm điểm phù hợp của AI."
                checked={draft.microUi.showPitchAiTag}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showPitchAiTag: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nút 'Báo SOS Thiếu Người' ở Chợ Kèo"
                desc="Tắt nếu chỉ muốn giữ nút Đăng Kèo Giao Lưu tiêu chuẩn."
                checked={draft.microUi.showMatchmakingSosBtn}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showMatchmakingSosBtn: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Nút Sao Chép / Chia Sẻ trên Thẻ Kèo"
                desc="Bật/tắt nút sao chép lời mời kèo gửi Zalo."
                checked={draft.microUi.showMatchmakingZaloBtn}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showMatchmakingZaloBtn: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Danh Sách Tên Đội Đã Ghi Danh trên Thẻ Giải"
                desc="Hiển thị các badge tên đội tham gia ngay ngoài danh sách giải."
                checked={draft.microUi.showTournamentTeamList}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showTournamentTeamList: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Lệ Phí Giải & Hình Thức Đăng Ký"
                desc="Hiển thị ô Lệ phí giải và nhãn Đăng ký tự do / Mời qua email."
                checked={draft.microUi.showTournamentEntryFee}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: {
                      ...prev.microUi,
                      showTournamentEntryFee: checked,
                      showTournamentJoinMode: checked,
                    },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Chế Độ Nhắn 'Riêng Tư (Chủ sân thấy)'"
                desc="Cho phép bật/tắt tuỳ chọn nhắn riêng với chủ sân trong phòng chat."
                checked={draft.microUi.showChatPrivateToggle}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showChatPrivateToggle: checked },
                  }))
                }
              />
              <ToggleRow
                label="Hiện Thanh Tin Nhắn Đã Ghim trong Phòng Chat"
                desc="Bật/tắt banner tin ghim ở đầu phòng thảo luận."
                checked={draft.microUi.showChatPinnedBar}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    microUi: { ...prev.microUi, showChatPinnedBar: checked },
                  }))
                }
              />
            </div>
          </ConfigCard>

          <ConfigCard
            title="Tuỳ Chỉnh Câu Chữ Nhỏ, Phân Trang & Trợ Lý AI"
            subtitle="Đổi nhãn tiêu đề tab trình duyệt, nhãn các ô tìm kiếm, chữ nút đặt sân và nút Hỗ trợ AI."
            icon={<SlidersHorizontal className="w-5 h-5" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Tiêu đề Tab Trình Duyệt (để trống = mặc định)</label>
                <input
                  type="text"
                  placeholder="VD: Turfzone - Đặt Sân Bóng Đà Nẵng"
                  className={inputCls}
                  value={draft.microUi.browserTabTitle}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, browserTabTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Chữ nút Đặt Sân trên Thẻ Sân</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.pitchBookBtnText}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, pitchBookBtnText: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Số cụm sân mỗi trang (Đặt sân)</label>
                <CustomSelect
                  className={inputCls}
                  value={draft.microUi.pitchesPerPage}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: {
                        ...prev.microUi,
                        pitchesPerPage: Number(e.target.value) as 6 | 8 | 12,
                      },
                    }))
                  }
                >
                  <option value={6}>6 sân / trang</option>
                  <option value={8}>8 sân / trang (Mặc định)</option>
                  <option value={12}>12 sân / trang</option>
                </CustomSelect>
              </div>
              <div>
                <label className={labelCls}>Chữ nút Trợ Lý AI nổi</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.aiAssistantLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, aiAssistantLabel: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Vị trí nút Trợ Lý AI nổi</label>
                <CustomSelect
                  className={inputCls}
                  value={draft.microUi.aiAssistantPosition}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: {
                        ...prev.microUi,
                        aiAssistantPosition: e.target.value as "right" | "left",
                      },
                    }))
                  }
                >
                  <option value="right">Góc dưới bên phải</option>
                  <option value="left">Góc dưới bên trái</option>
                </CustomSelect>
              </div>
              <div>
                <label className={labelCls}>Nhãn cam kết trên Thẻ Sân</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.pitchQuickCommitText}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, pitchQuickCommitText: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Nhãn ô 1 Hero (Khu vực)</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.heroAreaLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, heroAreaLabel: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Nhãn ô 2 Hero (Mặt sân)</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.heroTypeLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, heroTypeLabel: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Nhãn ô 3 Hero (Khung giờ)</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.microUi.heroTimeLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      microUi: { ...prev.microUi, heroTimeLabel: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
          </ConfigCard>
        </div>
      )}

      {/* TAB: BANNER & BẢO TRÌ */}
      {subTab === "banners" && (
        <div className="space-y-6">
          <ConfigCard
            title="Banner Bảo Trì Toàn Sàn"
            subtitle="Hiển thị thanh cảnh báo cố định trên đầu toàn bộ trang web cho mọi người dùng."
            icon={<Wrench className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <ToggleRow
                label="Bật Banner Bảo Trì Hệ Thống"
                desc="Khi bật, mọi người dùng vào trang sẽ thấy thông báo bảo trì ở đầu màn hình."
                checked={draft.banners.maintenance.enabled}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    banners: {
                      ...prev.banners,
                      maintenance: { ...prev.banners.maintenance, enabled: checked },
                    },
                  }))
                }
              />
              <div>
                <label className={labelCls}>Nội dung thông báo bảo trì</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.banners.maintenance.message}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      banners: {
                        ...prev.banners,
                        maintenance: { ...prev.banners.maintenance, message: e.target.value },
                      },
                    }))
                  }
                />
              </div>
            </div>
          </ConfigCard>

          <ConfigCard
            title="Thanh Tin Chạy Trên Cùng (Smart Ticker)"
            subtitle="Quản lý dải thông báo chạy chữ ở đầu mọi trang."
            icon={<Megaphone className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ToggleRow
                  label="Hiển thị Thanh Tin Chạy"
                  desc="Bật hoặc tắt hoàn toàn thanh chạy chữ trên cùng."
                  checked={draft.banners.ticker.enabled}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      banners: {
                        ...prev.banners,
                        ticker: { ...prev.banners.ticker, enabled: checked },
                      },
                    }))
                  }
                />
                <ToggleRow
                  label="Ưu tiên nội dung Admin nhập"
                  desc="Tắt nếu muốn tự động ghép tên giải đấu mới nhất vào tin chạy."
                  checked={draft.banners.ticker.overrideAutoTournament}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      banners: {
                        ...prev.banners,
                        ticker: {
                          ...prev.banners.ticker,
                          overrideAutoTournament: checked,
                        },
                      },
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Nhãn nổi bật (Badge)</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.banners.ticker.badge}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        banners: {
                          ...prev.banners,
                          ticker: { ...prev.banners.ticker, badge: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Màu nhãn</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.banners.ticker.badgeColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        banners: {
                          ...prev.banners,
                          ticker: {
                            ...prev.banners.ticker,
                            badgeColor: e.target.value as "blue" | "emerald" | "amber" | "rose",
                          },
                        },
                      }))
                    }
                  >
                    <option value="blue">Xanh Dương (Mặc định)</option>
                    <option value="emerald">Xanh Ngọc (Giải Hot)</option>
                    <option value="amber">Vàng Cam (Lưu ý)</option>
                    <option value="rose">Đỏ (Khẩn cấp)</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className={labelCls}>Chữ nút liên kết</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.banners.ticker.linkText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        banners: {
                          ...prev.banners,
                          ticker: { ...prev.banners.ticker, linkText: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Nội dung thông điệp</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.banners.ticker.message}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        banners: {
                          ...prev.banners,
                          ticker: { ...prev.banners.ticker, message: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Đường dẫn khi bấm nút</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.banners.ticker.linkUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        banners: {
                          ...prev.banners,
                          ticker: { ...prev.banners.ticker, linkUrl: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </ConfigCard>

          <ConfigCard
            title="Danh Sách Banner Sự Kiện & Quảng Cáo (Nhắm Theo Role)"
            subtitle="Chọn rõ từng vai trò được phép nhìn thấy mỗi Banner."
            icon={<Sparkles className="w-5 h-5" />}
            right={
              <button
                type="button"
                onClick={handleAddPromoBanner}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm Banner Mới</span>
              </button>
            }
          >
            <div className="mb-4">
              <label className={labelCls}>Vị trí hiển thị cụm Banner Quảng cáo</label>
              <CustomSelect
                className={inputCls}
                value={draft.banners.promoBannerPosition}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    banners: {
                      ...prev.banners,
                      promoBannerPosition: e.target.value as "above-hero" | "below-hero",
                    },
                  }))
                }
              >
                <option value="above-hero">Hiển thị ngay trên đầu Trang chủ (Phía trên Hero)</option>
                <option value="below-hero">Hiển thị giữa Trang chủ (Ngay dưới Hero)</option>
              </CustomSelect>
            </div>

            {draft.banners.promoBanners.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
                <p className="text-[14px] font-bold text-slate-700">
                  Chưa có banner sự kiện tuỳ chỉnh nào
                </p>
                <p className="text-[13px] text-slate-500">
                  Bấm &quot;Thêm Banner Mới&quot; để tạo banner hiển thị theo từng Role.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {draft.banners.promoBanners.map((b, idx) => {
                  const activeRoles = b.targetRoles?.length
                    ? b.targetRoles
                    : (["GUEST", "PLAYER", "OWNER", "ORGANIZER"] as RoleKey[]);
                  return (
                    <div
                      key={b.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[14px] font-bold text-slate-800">
                          Banner #{idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updatePromoBanner(b.id, { enabled: !b.enabled })}
                            className={`px-3 py-1 rounded-lg text-[13px] font-bold cursor-pointer ${
                              b.enabled
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {b.enabled ? "Đang Hiển Thị" : "Đang Ẩn"}
                          </button>
                          <button
                            type="button"
                            onClick={() => removePromoBanner(b.id)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                            title="Xoá banner này"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className={labelCls}>Đối tượng nhìn thấy Banner này</label>
                        <div className="flex flex-wrap items-center gap-2">
                          {ROLE_META.map((r) => {
                            const selected = activeRoles.includes(r.key);
                            return (
                              <button
                                key={r.key}
                                type="button"
                                onClick={() => toggleBannerRole(b, r.key)}
                                className={`px-3 py-1.5 rounded-lg text-[13px] font-bold border cursor-pointer transition-colors ${
                                  selected
                                    ? "bg-[#0369a1] border-[#0369a1] text-white"
                                    : "bg-white border-slate-200 text-slate-600"
                                }`}
                              >
                                {r.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <label className={labelCls}>Nhãn nhỏ</label>
                          <input
                            type="text"
                            className={inputCls}
                            value={b.badge}
                            onChange={(e) => updatePromoBanner(b.id, { badge: e.target.value })}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelCls}>Tiêu đề Banner</label>
                          <input
                            type="text"
                            className={inputCls}
                            value={b.title}
                            onChange={(e) => updatePromoBanner(b.id, { title: e.target.value })}
                          />
                        </div>
                      </div>

                      <div>
                        <label className={labelCls}>Mô tả ngắn</label>
                        <input
                          type="text"
                          className={inputCls}
                          value={b.subtitle}
                          onChange={(e) => updatePromoBanner(b.id, { subtitle: e.target.value })}
                        />
                      </div>

                      <ImageUploadInput
                        label="Ảnh nền Banner (tải lên hoặc dán URL)"
                        value={b.imageUrl || ""}
                        onChange={(url) => updatePromoBanner(b.id, { imageUrl: url })}
                        onError={(msg) => notify("err", msg)}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <label className={labelCls}>Chữ nút CTA</label>
                          <input
                            type="text"
                            className={inputCls}
                            value={b.ctaText}
                            onChange={(e) => updatePromoBanner(b.id, { ctaText: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Link khi bấm CTA</label>
                          <input
                            type="text"
                            className={inputCls}
                            value={b.ctaUrl}
                            onChange={(e) => updatePromoBanner(b.id, { ctaUrl: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Màu nền (nếu không dùng ảnh)</label>
                          <CustomSelect
                            className={inputCls}
                            value={b.bgStyle}
                            onChange={(e) =>
                              updatePromoBanner(b.id, {
                                bgStyle: e.target.value as PromoBannerItem["bgStyle"],
                              })
                            }
                          >
                            <option value="navy">Xanh Navy Đậm</option>
                            <option value="sky">Xanh Dương Sáng</option>
                            <option value="emerald">Xanh Ngọc Sân Cỏ</option>
                            <option value="amber">Vàng Cam Nổi Bật</option>
                          </CustomSelect>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ConfigCard>
        </div>
      )}

      {/* TAB: NỘI DUNG TRANG CHỦ & SÂN NỔI BẬT */}
      {subTab === "hero" && (
        <div className="space-y-6">
          <ConfigCard
            title="Khối Mở Đầu Trang Chủ (Hero Banner)"
            subtitle="Chỉnh sửa toàn bộ chữ, ảnh nền, độ mờ lớp phủ và các khối con trong Hero."
            icon={<Layout className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <ToggleRow
                  label="Hiển thị Khối Hero"
                  desc="Bật hoặc ẩn toàn bộ khối Hero đầu trang."
                  checked={draft.hero.enabled}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, enabled: checked },
                    }))
                  }
                />
                <ToggleRow
                  label="Thanh Tìm Kiếm Nhanh"
                  desc="Hiện hoặc ẩn thanh chọn Khu vực / Mặt sân / Giờ."
                  checked={draft.hero.showQuickSearch}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, showQuickSearch: checked },
                    }))
                  }
                />
                <ToggleRow
                  label="Dải 4 Chỉ Số Thống Kê"
                  desc="Hiện hoặc ẩn dải đếm số cụm sân, giải đấu, trận, kèo."
                  checked={draft.hero.showStatsBar}
                  onChange={(checked) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, showStatsBar: checked },
                    }))
                  }
                />
              </div>

              <ImageUploadInput
                label="Ảnh nền Hero (tải lên từ máy hoặc dán URL)"
                value={draft.hero.bannerImageUrl}
                placeholder="Để trống để dùng nền trắng tối giản mặc định"
                onChange={(url) =>
                  setDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, bannerImageUrl: url },
                  }))
                }
                onError={(msg) => notify("err", msg)}
              />

              {draft.hero.bannerImageUrl && (
                <div>
                  <label className={labelCls}>
                    Độ che phủ nền sáng lên ảnh ({draft.hero.overlayOpacity}%) — giúp chữ dễ đọc hơn
                  </label>
                  <input
                    type="range"
                    min={30}
                    max={96}
                    value={draft.hero.overlayOpacity}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, overlayOpacity: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-[#0369a1] cursor-pointer"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Nhãn giới thiệu (Badge)</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.hero.badgeText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, badgeText: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Chữ nút tìm kiếm nhanh</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.hero.searchBtnText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, searchBtnText: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Tiêu đề chính (Dòng thường)</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.hero.title}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, title: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Cụm từ nhấn màu thương hiệu</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.hero.highlightTitle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, highlightTitle: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Đoạn mô tả dưới tiêu đề</label>
                <textarea
                  rows={2}
                  className={inputCls}
                  value={draft.hero.subtitle}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, subtitle: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
          </ConfigCard>

          <ConfigCard
            title="Khối Sân Bóng Nổi Bật & Khối CTA Cuối Trang Chủ"
            subtitle="Tuỳ chỉnh tiêu đề và số lượng cụm sân hiển thị trên Trang chủ."
            icon={<Sliders className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Tiêu đề khối Sân đối tác nổi bật</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresSection.pitchesTitle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresSection: {
                          ...prev.featuresSection,
                          pitchesTitle: e.target.value,
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Số lượng sân hiển thị</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.featuresSection.pitchesLimit}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresSection: {
                          ...prev.featuresSection,
                          pitchesLimit: Number(e.target.value) as 3 | 6 | 9,
                        },
                      }))
                    }
                  >
                    <option value={3}>3 cụm sân (Gọn)</option>
                    <option value={6}>6 cụm sân (Tiêu chuẩn)</option>
                    <option value={9}>9 cụm sân (Đầy đủ)</option>
                  </CustomSelect>
                </div>
              </div>

              <div>
                <label className={labelCls}>Mô tả khối Sân nổi bật</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.featuresSection.pitchesSubtitle}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      featuresSection: {
                        ...prev.featuresSection,
                        pitchesSubtitle: e.target.value,
                      },
                    }))
                  }
                />
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Nhãn nhỏ CTA cuối trang</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresCta.badgeText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresCta: { ...prev.featuresCta, badgeText: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Tiêu đề CTA cuối trang</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresCta.title}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresCta: { ...prev.featuresCta, title: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Mô tả CTA cuối trang</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresCta.subtitle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresCta: { ...prev.featuresCta, subtitle: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Chữ nút chính CTA</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresCta.primaryBtnText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresCta: { ...prev.featuresCta, primaryBtnText: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Chữ nút phụ CTA</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.featuresCta.secondaryBtnText}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        featuresCta: { ...prev.featuresCta, secondaryBtnText: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </ConfigCard>
        </div>
      )}

      {/* TAB: ẨN / HIỆN CÁC KHỐI & PHÂN HỆ TRÊN MÀN HÌNH */}
      {subTab === "sections" && (
        <ConfigCard
          title="Kiểm Soát Mọi Khối & Phân Hệ Toàn Sàn"
          subtitle="Bật hoặc tắt tức thì từng khối giao diện và phân hệ chức năng đối với toàn bộ người dùng."
          icon={<ToggleLeft className="w-5 h-5" />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <ToggleRow
              label="Thanh Trạng Thái Trực Tiếp (Live Bar)"
              desc="Dòng thông báo trạng thái sân/kèo nằm ngay phía trên Hero."
              checked={draft.sections.showLiveStatusBar}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showLiveStatusBar: checked },
                }))
              }
            />
            <ToggleRow
              label="Khối Bản Đồ & Xem Nhanh Bên Phải Hero"
              desc="Hiển thị bảng xem nhanh lịch sân / bản đồ cụm sân ngay trong Hero."
              checked={draft.sections.showHeroMap}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showHeroMap: checked },
                }))
              }
            />
            <ToggleRow
              label="Các Khối Tính Năng Trang Chủ"
              desc="Hiển thị phần danh sách sân nổi bật, tính năng và giải đấu ở Trang chủ."
              checked={draft.sections.showLandingFeatures}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showLandingFeatures: checked },
                }))
              }
            />
            <ToggleRow
              label="Banner Kêu Gọi Cuối Trang Chủ"
              desc="Khối CTA Đặt Sân Ngay / Dành Cho Chủ Sân ở cuối Landing."
              checked={draft.sections.showFeaturesCtaBanner}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showFeaturesCtaBanner: checked },
                }))
              }
            />
            <ToggleRow
              label="Banner Nhắc Đăng Nhập Chế Độ Khách"
              desc="Thanh gợi ý đăng nhập khi khách truy cập các tab Đặt sân / Kèo / Giải đấu."
              checked={draft.sections.showGuestBanner}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showGuestBanner: checked },
                }))
              }
            />
            <ToggleRow
              label="Nút Trợ Lý AI Nổi Góc Màn Hình"
              desc="Hiển thị hoặc ẩn nút chatbot hỗ trợ TurfZone AI ở góc phải dưới."
              checked={draft.theme.showAiAssistant}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  theme: { ...prev.theme, showAiAssistant: checked },
                }))
              }
            />
            <ToggleRow
              label="Phân Hệ Đặt Sân"
              desc="Cho phép người dùng truy cập và sử dụng màn hình Đặt Sân."
              checked={draft.sections.showBookingTab}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showBookingTab: checked },
                }))
              }
            />
            <ToggleRow
              label="Phân Hệ Chợ Kèo Cáp"
              desc="Cho phép người dùng mở màn hình Sàn Ghép Kèo."
              checked={draft.sections.showMatchmakingTab}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showMatchmakingTab: checked },
                }))
              }
            />
            <ToggleRow
              label="Phân Hệ Giải Đấu"
              desc="Cho phép người dùng xem danh sách và nhánh đấu các giải."
              checked={draft.sections.showTournamentsTab}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showTournamentsTab: checked },
                }))
              }
            />
            <ToggleRow
              label="Phân Hệ Chat Cộng Đồng"
              desc="Cho phép người dùng vào phòng trò chuyện cộng đồng."
              checked={draft.sections.showCommunityTab}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  sections: { ...prev.sections, showCommunityTab: checked },
                }))
              }
            />
          </div>
        </ConfigCard>
      )}

      {/* TAB: NAVBAR, MÀU SẮC & KHUNG GIAO DIỆN */}
      {subTab === "theme" && (
        <div className="space-y-6">
          <ConfigCard
            title="Thanh Điều Hướng (Navbar) & Nhãn Menu"
            subtitle="Tuỳ chỉnh Logo, kiểu thanh điều hướng và tên gọi từng mục menu hiển thị cho người dùng."
            icon={<Layout className="w-5 h-5" />}
          >
            <div className="space-y-4">
              <ImageUploadInput
                label="Logo thương hiệu trên Navbar (tải ảnh hoặc dán URL)"
                value={draft.theme.logoUrl}
                placeholder="Để trống để dùng logo mặc định /turfzone-logo.png"
                onChange={(url) =>
                  setDraft((prev) => ({
                    ...prev,
                    theme: { ...prev.theme, logoUrl: url },
                  }))
                }
                onError={(msg) => notify("err", msg)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className={labelCls}>Mục Trang chủ</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.navbarLabels.home}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        navbarLabels: { ...prev.navbarLabels, home: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Mục Đặt sân</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.navbarLabels.booking}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        navbarLabels: { ...prev.navbarLabels, booking: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Mục Chợ kèo</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.navbarLabels.matchmaking}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        navbarLabels: { ...prev.navbarLabels, matchmaking: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Mục Giải đấu</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.navbarLabels.tournaments}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        navbarLabels: { ...prev.navbarLabels, tournaments: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Mục Cộng đồng</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.navbarLabels.community}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        navbarLabels: { ...prev.navbarLabels, community: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </ConfigCard>

          <ConfigCard
            title="Nhận Diện Thương Hiệu, Màu Sắc & Design Tokens"
            subtitle="Điều chỉnh màu nhấn chủ đạo, kiểu Navbar, bo góc, độ rộng khung chứa và hiệu ứng chuyển động."
            icon={<Palette className="w-5 h-5" />}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Tên thương hiệu hiển thị</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.theme.brandName}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: { ...prev.theme, brandName: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className={labelCls}>Khẩu hiệu (Tagline)</label>
                  <input
                    type="text"
                    className={inputCls}
                    value={draft.theme.brandTagline}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: { ...prev.theme, brandTagline: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Kiểu thanh điều hướng (Navbar)</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.theme.navbarStyle}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          navbarStyle: e.target.value as "white" | "glass" | "dark",
                        },
                      }))
                    }
                  >
                    <option value="white">Trắng Sáng (Tiêu chuẩn)</option>
                    <option value="glass">Kính Mờ Hiện Đại (Blur)</option>
                    <option value="dark">Tối Dark Navy</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className={labelCls}>Độ bo góc khối giao diện</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.theme.borderRadius}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          borderRadius: e.target.value as "8px" | "16px" | "24px",
                        },
                      }))
                    }
                  >
                    <option value="8px">Vuông nhẹ (8px)</option>
                    <option value="16px">Tiêu chuẩn (16px)</option>
                    <option value="24px">Bo tròn mềm (24px)</option>
                  </CustomSelect>
                </div>
                <div>
                  <label className={labelCls}>Độ rộng khung chứa nội dung</label>
                  <CustomSelect
                    className={inputCls}
                    value={draft.theme.containerWidth}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          containerWidth: e.target.value as "1440px" | "1720px" | "100%",
                        },
                      }))
                    }
                  >
                    <option value="1440px">Gọn gàng (1440px)</option>
                    <option value="1720px">Tiêu chuẩn TurfZone (1720px)</option>
                    <option value="100%">Toàn chiều rộng màn hình (100%)</option>
                  </CustomSelect>
                </div>
              </div>

              <ToggleRow
                label="Bật Hiệu Ứng Chuyển Động Trang (Motion Animations)"
                desc="Tắt nếu muốn chuyển tab và hiển thị tức thì không có hiệu ứng trượt."
                checked={draft.theme.enableAnimations}
                onChange={(checked) =>
                  setDraft((prev) => ({
                    ...prev,
                    theme: { ...prev.theme, enableAnimations: checked },
                  }))
                }
              />

              <div>
                <label className={labelCls}>Màu nhấn chủ đạo (Accent Color)</label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {ACCENT_PRESETS.map((p) => {
                    const selected = draft.theme.accentColor === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            theme: { ...prev.theme, accentColor: p.value },
                          }))
                        }
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-[13px] font-bold cursor-pointer transition-colors ${
                          selected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/50 shrink-0"
                          style={{ backgroundColor: p.value }}
                        />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                  <input
                    type="color"
                    aria-label="Chọn màu tuỳ chỉnh"
                    value={draft.theme.accentColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        theme: { ...prev.theme, accentColor: e.target.value },
                      }))
                    }
                    className="h-10 w-12 rounded-xl border border-slate-200 cursor-pointer p-1 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Màu nền tổng thể trang web</label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {BG_PRESETS.map((p) => {
                    const selected = draft.theme.pageBackground === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            theme: { ...prev.theme, pageBackground: p.value },
                          }))
                        }
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-[13px] font-bold cursor-pointer transition-colors ${
                          selected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: p.value }}
                        />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </ConfigCard>
        </div>
      )}

      {/* TAB: FOOTER, MẠNG XÃ HỘI & CHÍNH SÁCH SÀN */}
      {subTab === "footer" && (
        <ConfigCard
          title="Footer Toàn Sàn, Mạng Xã Hội & Chính Sách"
          subtitle="Quản lý toàn bộ phần chân trang, thông tin liên hệ, mạng xã hội và điều khoản người dùng."
          icon={<PanelBottom className="w-5 h-5" />}
        >
          <div className="space-y-4">
            <ToggleRow
              label="Hiển thị Footer ở cuối trang"
              desc="Bật hoặc ẩn thanh chân trang đối với người dùng."
              checked={draft.footer.enabled}
              onChange={(checked) =>
                setDraft((prev) => ({
                  ...prev,
                  footer: { ...prev.footer, enabled: checked },
                }))
              }
            />

            <div>
              <label className={labelCls}>Mô tả giới thiệu ngắn ở Footer</label>
              <textarea
                rows={2}
                className={inputCls}
                value={draft.footer.description}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, description: e.target.value },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Hotline hỗ trợ</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.theme.hotline}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      theme: { ...prev.theme, hotline: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Email liên hệ</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.theme.contactEmail}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      theme: { ...prev.theme, contactEmail: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Địa chỉ văn phòng</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.footer.address}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, address: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Link Facebook</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.footer.facebookUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, facebookUrl: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Link Zalo OA</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.footer.zaloUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, zaloUrl: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Link TikTok</label>
                <input
                  type="text"
                  className={inputCls}
                  value={draft.footer.tiktokUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, tiktokUrl: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Dòng bản quyền (Copyright)</label>
              <input
                type="text"
                className={inputCls}
                value={draft.footer.copyrightText}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, copyrightText: e.target.value },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Nội dung Điều khoản sử dụng</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={draft.footer.termsText}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, termsText: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Nội dung Chính sách hoàn cọc & bảo lưu</label>
                <textarea
                  rows={3}
                  className={inputCls}
                  value={draft.footer.refundPolicyText}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, refundPolicyText: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
          </div>
        </ConfigCard>
      )}
    </div>
  );
}
