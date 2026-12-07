"use client";

import React, { useEffect, useState } from "react";
import {
  MapPin,
  Trophy,
  Clock,
  Search,
  CheckCircle2,
  Users,
  Shield,
  Sparkles,
  Calendar,
  ArrowRight,
  Zap,
  QrCode,
  Flame,
  Swords,
  Radio,
} from "lucide-react";
import { API_BASE_URL, fetchWithTimeout } from "@/lib/api";
import PitchInteractiveMap, { type PitchMapItem } from "./PitchInteractiveMap";
import { useSiteConfig } from "@/components/SiteConfigContext";
import CustomSelect from "@/components/CustomSelect";

interface LandingHeroProps {
  onOpenAuth: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
  onNavigateTab?: (tab: string) => void;
  onQuickSearch?: (filters: { district: string; sport: string; timeSlot: string }) => void;
}

type ShowcaseMode = "pitch" | "tournament" | "matchmaking";

/** Bộ đếm số tăng dần mượt mà khi dữ liệu tải xong */
function AnimatedCounter({ value, loading }: { value: number; loading: boolean }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (loading) return;
    if (value <= 0) {
      setDisplay(0);
      return;
    }
    let start = 0;
    const duration = 900;
    const stepTime = 25;
    const steps = Math.max(1, Math.floor(duration / stepTime));
    const increment = value / steps;

    const timer = setInterval(() => {
      start += increment;
      if (start >= value) {
        setDisplay(value);
        clearInterval(timer);
      } else {
        setDisplay(Math.floor(start));
      }
    }, stepTime);

    return () => clearInterval(timer);
  }, [value, loading]);

  if (loading) return <span>—</span>;
  return <span>{display}</span>;
}

export default function LandingHero({ onOpenAuth, onNavigateTab, onQuickSearch }: LandingHeroProps) {
  const { config } = useSiteConfig();
  const [city, setCity] = useState("dn");
  const [pitchType, setPitchType] = useState("7");
  const [timeSlot, setTimeSlot] = useState("gold");
  const [dateChoice, setDateChoice] = useState("today");

  const [activeMode, setActiveMode] = useState<ShowcaseMode>("pitch");
  const [selectedPreviewSlot, setSelectedPreviewSlot] = useState("17:30 - 18:30");
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const [stats, setStats] = useState({
    pitches: 0,
    tournaments: 0,
    posts: 0,
    matchesPlayed: 0,
    loading: true,
  });
  const [liveItems, setLiveItems] = useState<
    { id: string; badge: string; text: string; tab?: string }[]
  >([]);
  const [mapPitches, setMapPitches] = useState<PitchMapItem[]>([]);
  const [selectedMapPitchId, setSelectedMapPitchId] = useState<string | number | null>(null);

  useEffect(() => {
    let alive = true;
    const get = (p: string) =>
      fetchWithTimeout(`${API_BASE_URL}${p}`)
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
    Promise.all([
      get("/api/v1/pitches"),
      get("/api/v1/tournaments"),
      get("/api/v1/community/matchmaking-posts"),
    ])
      .then(([pitches, tournaments, posts]) => {
        if (!alive) return;
        const pitchArr = Array.isArray(pitches) ? pitches : [];
        const tourneyArr = Array.isArray(tournaments) ? tournaments : [];
        const postArr = Array.isArray(posts) ? posts : [];

        let played = 0;
        for (const t of tourneyArr) {
          if (!t.bracketJson) continue;
          try {
            const b = JSON.parse(t.bracketJson);
            for (const r of b?.rounds ?? [])
              for (const m of r.matches ?? [])
                if (m.status === "DONE") played += 1;
          } catch {
            /* ignore */
          }
        }

        setStats({
          pitches: pitchArr.length,
          tournaments: tourneyArr.length,
          posts: postArr.filter((p: any) => (p.status ?? "OPEN") === "OPEN").length,
          matchesPlayed: played,
          loading: false,
        });

        const mappedForHero: PitchMapItem[] = pitchArr.map((p: any, idx: number) => ({
          id: p.id,
          name: p.name || `Cụm sân #${idx + 1}`,
          address: p.address || "Đà Nẵng",
          latitude: Number(p.latitude) || 16.0544 + ((idx % 4) - 1.5) * 0.012,
          longitude: Number(p.longitude) || 108.2022 + ((idx % 3) - 1) * 0.014,
          priceOriginal: p.avgPricePerHour || 300000,
          rating: p.rating ?? 5.0,
          reviewsCount: p.reviewCount ?? p.reviewsCount ?? 0,
          imageUrl: p.imageUrl,
          sport: p.pitchTypes?.[0] || "Sân 7 người",
          phone: p.phone,
          openTime: p.openTime || "14:00",
          closeTime: p.closeTime || "22:30",
          districtName: p.area || "Đà Nẵng",
        }));
        setMapPitches(mappedForHero);

        const ticker: { id: string; badge: string; text: string; tab?: string }[] = [];
        pitchArr.slice(0, 3).forEach((p: any, idx: number) => {
          ticker.push({
            id: `p-${idx}`,
            badge: "Sân trống",
            text: `${p.name} (${p.location || "Đà Nẵng"}) đang mở đặt ca trực tuyến`,
          });
        });
        tourneyArr.slice(0, 3).forEach((t: any, idx: number) => {
          ticker.push({
            id: `t-${idx}`,
            badge: "Giải đấu",
            text: `${t.title} · ${t.registeredTeams ?? 0}/${t.totalTeams ?? 16} đội tham dự`,
            tab: "tournaments",
          });
        });
        postArr.slice(0, 2).forEach((m: any, idx: number) => {
          ticker.push({
            id: `m-${idx}`,
            badge: "Bắt kèo",
            text: `${m.teamName || "CLB Đà Nẵng"} đang tìm đối giao hữu khung giờ ${m.timeSlot || "18:30"}`,
            tab: "matchmaking",
          });
        });

        if (ticker.length === 0) {
          ticker.push(
            {
              id: "d1",
              badge: "Sân trống",
              text: "Hệ thống cụm sân cỏ nhân tạo Đà Nẵng đang mở đặt lịch giữ ca qua VietQR",
            },
            {
              id: "d2",
              badge: "Giải đấu",
              text: "Khởi tranh các giải bóng đá phong trào Sân 5 & Sân 7 tại Đà Nẵng",
              tab: "tournaments",
            },
            {
              id: "d3",
              badge: "Bắt kèo",
              text: "Cộng đồng đội bóng Đà Nẵng đang mở kèo giao hữu mỗi tối",
              tab: "matchmaking",
            }
          );
        }
        setLiveItems(ticker);
      })
      .catch(() => {
        if (alive) setStats((s) => ({ ...s, loading: false }));
      });
    return () => {
      alive = false;
    };
  }, []);

  // Auto-switch đã được tắt theo yêu cầu để giao diện tĩnh lặng, không giật mắt.
  // Người dùng bấm vào tab nào thì hiển thị tab đó.

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 8;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * -8;
    setTilt({ x, y });
  };

  const previewSlots = [
    { time: "16:30 - 17:30", price: "280.000đ", status: "Còn 3 sân trống", hot: false },
    { time: "17:30 - 18:30", price: "350.000đ", status: "Giờ vàng · Còn 2 sân", hot: true },
    { time: "18:30 - 19:30", price: "350.000đ", status: "Giờ vàng · Còn 1 sân", hot: true },
    { time: "19:30 - 20:30", price: "320.000đ", status: "Còn 4 sân trống", hot: false },
  ];

  const modeTabs: { id: ShowcaseMode; label: string; icon: any }[] = [
    { id: "pitch", label: "Lịch ca trống", icon: Calendar },
    { id: "tournament", label: "Nhánh giải đấu", icon: Trophy },
    { id: "matchmaking", label: "Sàn cáp kèo", icon: Swords },
  ];

  return (
    <div className="w-full space-y-6">
      {/* 1. THANH THÔNG TIN TĨNH TRANG NHÃ (KHÔNG CHẠY CHỮ GÂY RỐI MẮT) */}
      {config.sections.showLiveStatusBar && liveItems.length > 0 && (
        <div className="bg-slate-50/90 text-slate-800 rounded-xl px-4 py-2 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
          <div className="flex items-center gap-2 font-semibold text-slate-700 min-w-0">
            <Radio className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              {liveItems[0]?.text || "Hệ thống đặt sân & điều hành giải đấu bóng đá phủi Đà Nẵng"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab ? onNavigateTab("booking") : onOpenAuth("login", "PLAYER")}
            className="text-[13px] font-bold text-[#0369a1] hover:underline shrink-0 text-left cursor-pointer"
          >
            Xem lịch ca trống hôm nay →
          </button>
        </div>
      )}

      {/* 2. HERO BANNER NỀN TRẮNG PHẲNG TỐI GIẢN HOẶC ẢNH NỀN ADMIN */}
      {config.hero.enabled && (
      <div
        className="relative overflow-hidden landing-shell-radius bg-gradient-to-br from-white via-slate-50/40 to-sky-50/20 text-slate-900 border border-slate-200 shadow-xs"
        style={
          config.hero.bannerImageUrl
            ? {
                backgroundImage: `linear-gradient(to right, rgba(255,255,255,${(config.hero.overlayOpacity ?? 85) / 100}), rgba(255,255,255,${Math.max(0.45, ((config.hero.overlayOpacity ?? 85) - 15) / 100)})), url(${config.hero.bannerImageUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                borderRadius: config.theme.borderRadius || "16px",
              }
            : { borderRadius: config.theme.borderRadius || "16px" }
        }
      >

        {/* Đường nét sân bóng trang nhã đơn sắc */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -bottom-12 w-[500px] h-[500px] text-slate-900/[0.03]"
          viewBox="0 0 200 200"
          fill="none"
        >
          <circle cx="100" cy="100" r="72" stroke="currentColor" strokeWidth="2" />
          <circle cx="100" cy="100" r="6" fill="currentColor" />
          <line x1="100" y1="0" x2="100" y2="200" stroke="currentColor" strokeWidth="2" />
          <rect x="14" y="14" width="172" height="172" rx="14" stroke="currentColor" strokeWidth="2" />
        </svg>

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Cột Trái: Thông điệp & Hành động */}
          <div
            className={`${config.sections.showHeroMap ? "lg:col-span-7" : "lg:col-span-12"} space-y-5`}
          >
            <div
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-[13px] font-bold"
              style={{ color: config.theme.accentColor || "#0369a1" }}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{config.hero.badgeText}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl lg:text-[40px] font-black tracking-tight leading-[1.18] text-slate-900">
              {config.hero.title}{" "}
              <span style={{ color: config.theme.accentColor || "#0369a1" }}>
                {config.hero.highlightTitle}
              </span>{" "}
              Tại Đà Nẵng
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl font-medium">
              {config.hero.subtitle}
            </p>

            {/* THANH TÌM KIẾM TRUNG TÂM KIỂU AIRBNB (TIỆN LỢI, GỌN GÀNG, ÍT RỐI MẮT) */}
            {config.hero.showQuickSearch && (
            <div className="bg-slate-50/90 rounded-2xl p-2.5 sm:p-3 border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex-1 min-w-0 px-3 py-1 border-b sm:border-b-0 sm:border-r border-slate-200">
                <label htmlFor="quick-city" className="block text-[13px] font-bold text-slate-500">{config.microUi.heroAreaLabel || "Khu vực"}</label>
                <CustomSelect
                  id="quick-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full bg-transparent font-bold text-[14px] text-slate-800 outline-hidden cursor-pointer"
                >
                  <option value="dn">Toàn Đà Nẵng</option>
                  <option value="hai-chau">Hải Châu</option>
                  <option value="son-tra">Sơn Trà</option>
                  <option value="thanh-khe">Thanh Khê</option>
                  <option value="ngu-hanh-son">Ngũ Hành Sơn</option>
                </CustomSelect>
              </div>
              <div className="sm:w-[155px] shrink-0 px-3 py-1 border-b sm:border-b-0 sm:border-r border-slate-200">
                <label htmlFor="quick-type" className="block text-[13px] font-bold text-slate-500">{config.microUi.heroTypeLabel || "Mặt sân"}</label>
                <CustomSelect
                  id="quick-type"
                  value={pitchType}
                  onChange={(e) => setPitchType(e.target.value)}
                  className="w-full bg-transparent font-bold text-[14px] text-slate-800 outline-hidden cursor-pointer"
                >
                  <option value="7">Sân 7 người</option>
                  <option value="5">Sân 5 người</option>
                  <option value="11">Sân 11 người</option>
                </CustomSelect>
              </div>
              <div className="flex-1 min-w-0 px-3 py-1">
                <label htmlFor="quick-time" className="block text-[13px] font-bold text-slate-500">{config.microUi.heroTimeLabel || "Khung giờ"}</label>
                <CustomSelect
                  id="quick-time"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full bg-transparent font-bold text-[14px] text-slate-800 outline-hidden cursor-pointer"
                >
                  <option value="gold">Giờ vàng (17h - 20h)</option>
                  <option value="morning">Chiều sớm (14h - 17h)</option>
                  <option value="night">Tối muộn (20h - 22h)</option>
                </CustomSelect>
              </div>
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const districtMap: Record<string, string> = {
                      dn: "ALL",
                      "hai-chau": "HAI_CHAU",
                      "son-tra": "SON_TRA",
                      "thanh-khe": "THANH_KHE",
                      "ngu-hanh-son": "NGU_HANH_SON",
                    };
                    const sportMap: Record<string, string> = {
                      "5": "SAN5",
                      "7": "SAN7",
                      "11": "SAN11",
                    };
                    const slotMap: Record<string, string> = {
                      gold: "PEAK",
                      morning: "AFTERNOON",
                      night: "NIGHT",
                    };
                    if (onQuickSearch) {
                      onQuickSearch({
                        district: districtMap[city] || "ALL",
                        sport: sportMap[pitchType] || "ALL",
                        timeSlot: slotMap[timeSlot] || "ALL",
                      });
                    } else if (onNavigateTab) {
                      onNavigateTab("booking");
                    } else {
                      onOpenAuth("login", "PLAYER");
                    }
                  }}
                  style={{ backgroundColor: config.theme.accentColor || "#0369a1" }}
                  className="w-full sm:w-auto h-11 px-5 rounded-xl hover:opacity-90 text-white font-bold text-[14px] flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer shadow-xs"
                >
                  <Search className="w-4 h-4 shrink-0" />
                  <span>{config.hero.searchBtnText || "Tìm Sân"}</span>
                </button>
              </div>
            </div>
            )}

            {/* Lối tắt nhanh & cam kết */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[13px]">
              <div className="flex items-center gap-3 font-semibold text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigateTab ? onNavigateTab("tournaments") : onOpenAuth("login", "PLAYER")}
                  className="text-[#0369a1] hover:underline font-bold cursor-pointer"
                >
                  Đấu Trường Giải Đấu →
                </button>
                <span className="text-slate-300">•</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab ? onNavigateTab("matchmaking") : onOpenAuth("login", "PLAYER")}
                  className="text-[#0369a1] hover:underline font-bold cursor-pointer"
                >
                  Chợ Kèo Phủi →
                </button>
              </div>
              <div className="flex items-center gap-2 text-slate-500 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Giữ ca tự động VietQR</span>
              </div>
            </div>
          </div>

          {/* Cột Phải: Bản Đồ Cụm Sân Tương Tác */}
          {config.sections.showHeroMap && (
          <div className="lg:col-span-5">
            <div className="landing-card-radius bg-slate-50 border border-slate-200 p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-[#0369a1] text-white flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-[14px] font-bold text-slate-900 leading-tight">
                      Bản đồ cụm sân Đà Nẵng
                    </h3>
                    <p className="text-[13px] text-slate-500 leading-tight">
                      {mapPitches.length > 0 ? `${mapPitches.length} cụm sân đang hoạt động` : "Đang tải vị trí sân..."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => (onNavigateTab ? onNavigateTab("booking") : onOpenAuth("login", "PLAYER"))}
                  className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>Đặt sân ngay</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <PitchInteractiveMap
                pitches={mapPitches}
                selectedPitchId={selectedMapPitchId}
                onSelectPitch={(pitch) => {
                  setSelectedMapPitchId(pitch.id);
                  if (typeof window !== "undefined") {
                    const url = new URL(window.location.href);
                    url.searchParams.set("pitchId", String(pitch.id));
                    window.history.replaceState({}, "", url.toString());
                  }
                  if (onNavigateTab) onNavigateTab("booking");
                  else onOpenAuth("login", "PLAYER");
                }}
                pinOnly
                height="330px"
              />
            </div>
          </div>
          )}
        </div>
      </div>
      )}

      {/* 3. DẢI SỐ LIỆU TINH GỌN (1 DÒNG DUY NHẤT, KHÔNG RỐI MẮT) */}
      {config.hero.showStatsBar && (
      <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 sm:p-4 grid grid-cols-2 lg:grid-cols-4 gap-3.5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 shadow-2xs">
        {[
          { label: "Cụm sân đối tác", val: stats.pitches, icon: MapPin },
          { label: "Giải đấu toàn thành phố", val: stats.tournaments, icon: Trophy },
          { label: "Trận đấu hoàn tất", val: stats.matchesPlayed, icon: CheckCircle2 },
          { label: "Kèo giao lưu đang mở", val: stats.posts, icon: Swords },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <div key={idx} className={`flex items-center gap-3 ${idx > 0 ? "pt-2.5 sm:pt-0 sm:pl-4" : ""}`}>
              <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0 text-slate-700">
                <Icon className="w-5 h-5 text-slate-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-slate-900 leading-tight">
                  <AnimatedCounter value={item.val} loading={stats.loading} />
                </div>
                <div className="text-[13px] font-semibold text-slate-500">
                  {item.label}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}
