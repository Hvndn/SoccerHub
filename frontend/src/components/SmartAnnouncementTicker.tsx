"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Megaphone, ExternalLink, X, Sparkles, AlertTriangle, ShieldCheck, Wrench } from "lucide-react";
import { fetchTournaments } from "@/lib/tournamentService";
import { useSiteConfig, useRoleUi } from "@/components/SiteConfigContext";
import { useAuth } from "@/context/AuthContext";

export interface TickerData {
  id: string;
  enabled: boolean;
  scope: "ADMIN" | "OWNER";
  badge: string;
  badgeColor: "emerald" | "amber" | "blue" | "rose";
  message: string;
  linkText?: string;
  linkUrl?: string;
  updatedAt?: string;
}

const DEFAULT_TICKER: TickerData = {
  id: "turfzone-init-ticker-v3",
  enabled: true,
  scope: "ADMIN",
  badge: "Thông Báo Sàn",
  badgeColor: "blue",
  message:
    "TurfZone mở cổng đặt sân trực tuyến 24/7 • Giữ chỗ tức thì qua VietQR • Chính sách hỗ trợ dời lịch & hoàn cọc 100% khi thời tiết mưa bão • Khởi tranh Cúp Bóng Đá Phủi Mở Rộng 2026!",
  linkText: "Xem Giải Đấu",
  linkUrl: "/?tab=tournaments",
};

export default function SmartAnnouncementTicker() {
  const { user } = useAuth();
  const { config, loaded: configLoaded } = useSiteConfig();
  const { roleCfg } = useRoleUi(user?.role);
  const [ticker, setTicker] = useState<TickerData | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!configLoaded) return;
    if (roleCfg.customTicker.enabled && roleCfg.customTicker.message) {
      setDismissed(false);
      setTicker({
        id: `role-custom-ticker-${user?.role || "GUEST"}-${roleCfg.customTicker.message}`,
        enabled: true,
        scope: "ADMIN",
        badge: roleCfg.customTicker.badge || "Thông Báo Riêng",
        badgeColor: "blue",
        message: roleCfg.customTicker.message,
        linkText: config.banners.ticker.linkText,
        linkUrl: config.banners.ticker.linkUrl,
      });
      return;
    }
    const adminTicker = config.banners.ticker;
    if (!adminTicker.enabled) {
      setTicker({
        id: "admin-disabled",
        enabled: false,
        scope: "ADMIN",
        badge: adminTicker.badge,
        badgeColor: adminTicker.badgeColor,
        message: adminTicker.message,
        linkText: adminTicker.linkText,
        linkUrl: adminTicker.linkUrl,
      });
      return;
    }
    if (adminTicker.overrideAutoTournament) {
      setDismissed(false);
      setTicker({
        id: `admin-custom-ticker-${adminTicker.message}`,
        enabled: true,
        scope: "ADMIN",
        badge: adminTicker.badge,
        badgeColor: adminTicker.badgeColor,
        message: adminTicker.message,
        linkText: adminTicker.linkText,
        linkUrl: adminTicker.linkUrl,
      });
    }
  }, [configLoaded, config.banners.ticker, roleCfg.customTicker, user?.role]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const loadTicker = () => {
      try {
        const saved = localStorage.getItem("turfzone_smart_ticker");
        let activeData: TickerData = DEFAULT_TICKER;
        if (saved) {
          const parsed = JSON.parse(saved);
          // Dọn dẹp cache cũ nếu đang lưu nội dung giả lập Cúp Mùa Đông hoặc mã cũ
          if (
            parsed.id === "turfzone-init-ticker" ||
            (parsed.message && parsed.message.includes("Cúp Mùa Đông"))
          ) {
            localStorage.removeItem("turfzone_smart_ticker");
            activeData = DEFAULT_TICKER;
          } else {
            activeData = parsed;
          }
        }

        // Kiểm tra xem người dùng đã tạm ẩn ticker này trong phiên hiện tại chưa
        const dismissedId = sessionStorage.getItem("turfzone_ticker_dismissed_id");
        if (dismissedId === activeData.id) {
          setDismissed(true);
        } else {
          setDismissed(false);
        }

        setTicker(activeData);
      } catch {
        setTicker(DEFAULT_TICKER);
      }
    };

    loadTicker();

    // Tự động kết nối đọc giải đấu thật từ CSDL để cập nhật thông điệp và link thật
    fetchTournaments()
      .then((tournaments) => {
        if (Array.isArray(tournaments) && tournaments.length > 0) {
          const openTournament =
            tournaments.find((t) => (t.status ?? "OPEN") === "OPEN") || tournaments[0];
          if (openTournament) {
            setTicker((prev) => {
              if (!prev) return prev;
              // Chỉ tự động gắn giải thật nếu chưa bị admin ghi đè thủ công nội dung khác
              if (
                prev.id.startsWith("turfzone-init") ||
                prev.id.startsWith("turfzone-live-tourn") ||
                prev.message.includes("Cúp Mùa Đông")
              ) {
                const updated: TickerData = {
                  ...prev,
                  id: "turfzone-live-tourn-" + openTournament.id,
                  badge: "Giải Đấu Hot",
                  badgeColor: "blue",
                  message: `TurfZone mở cổng đặt sân trực tuyến 24/7 • Giữ chỗ tức thì qua VietQR • Đang mở đăng ký: ${openTournament.title} (${openTournament.totalTeams || 8} đội tại ${openTournament.pitchName || openTournament.location || "Đà Nẵng"})!`,
                  linkText: "Xem Giải Đấu",
                  linkUrl: `/?tab=tournaments&tournamentId=${openTournament.id}`,
                };
                localStorage.setItem("turfzone_smart_ticker", JSON.stringify(updated));
                return updated;
              }
              return prev;
            });
          }
        }
      })
      .catch(() => {});

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "turfzone_smart_ticker") {
        loadTicker();
      }
    };

    const handleCustomChange = () => {
      loadTicker();
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("turfzone_ticker_changed", handleCustomChange);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("turfzone_ticker_changed", handleCustomChange);
    };
  }, []);

  if (!ticker || !ticker.enabled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("turfzone_ticker_dismissed_id", ticker.id);
    }
  };

  const getBadgeStyle = (color: TickerData["badgeColor"]) => {
    switch (color) {
      case "amber":
        return {
          pill: "bg-amber-100/90 border-amber-300 text-amber-900 shadow-2xs",
          dot: "bg-amber-500",
          icon: AlertTriangle,
        };
      case "rose":
        return {
          pill: "bg-rose-100/90 border-rose-300 text-rose-900 shadow-2xs",
          dot: "bg-rose-500",
          icon: Wrench,
        };
      case "emerald":
        return {
          pill: "bg-emerald-100/90 border-emerald-300 text-emerald-900 shadow-2xs",
          dot: "bg-emerald-600",
          icon: Megaphone,
        };
      case "blue":
      default:
        return {
          pill: "bg-white border-sky-300 text-[#0369a1] shadow-2xs",
          dot: "bg-[#0369a1]",
          icon: Sparkles,
        };
    }
  };

  const style = getBadgeStyle(ticker.badgeColor);
  const BadgeIcon = style.icon;

  // Nội dung đơn vị lặp trong băng rôn (Text + Link)
  const TickerItem = () => (
    <span className="inline-flex items-center gap-3 mx-6 whitespace-nowrap">
      <span className="text-[13px] font-semibold text-slate-700">
        {ticker.message}
      </span>
      {ticker.linkUrl && (
        <Link
          href={ticker.linkUrl}
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-[12px] font-bold text-white transition-all shadow-xs active:scale-95"
        >
          <span>{ticker.linkText || "Chi tiết"}</span>
          <ExternalLink className="w-3 h-3 text-sky-200" />
        </Link>
      )}
      <span className="text-sky-300 font-bold select-none">•</span>
    </span>
  );

  return (
    <aside
      aria-label="Băng rôn thông báo hệ thống"
      className="relative z-40 w-full bg-sky-50/95 text-slate-800 border-b border-sky-200/90 shadow-2xs backdrop-blur-md transition-colors"
    >
      <div className="max-w-[1720px] w-full mx-auto px-3 sm:px-6 py-1.5 flex items-center gap-3 overflow-hidden">
        {/* Nhãn Huy Hiệu Cố Định Bên Trái */}
        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[12px] font-bold shrink-0 ${style.pill}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${style.dot} animate-ping shrink-0`} />
          <BadgeIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="leading-none">{ticker.badge}</span>
        </div>

        {/* Khung Chạy Chữ Marquee Tinh Tế (Rê chuột tự dừng) */}
        <div
          className="flex-1 overflow-hidden relative cursor-default"
          title="Rê chuột để tạm dừng đọc thông báo"
        >
          <div className="animate-marquee-ticker flex items-center select-none py-0.5">
            <TickerItem />
            <TickerItem />
            <TickerItem />
            <TickerItem />
          </div>
        </div>

        {/* Nút Tạm Ẩn Băng Rôn Bên Phải */}
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-sky-100 transition-colors shrink-0 cursor-pointer"
          title="Tạm ẩn thông báo này"
          aria-label="Đóng thông báo"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
