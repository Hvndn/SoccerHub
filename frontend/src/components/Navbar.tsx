"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { triggerRouteLoading } from "@/components/GlobalRouteTransition";
import SafeImage from "@/components/SafeImage";
import NavbarAvatar from "@/components/NavbarAvatar";
import {
  getRoleNotificationFilters,
  matchNotificationFilter,
  getRoleNotificationActionText,
  resolveRoleNotificationLink,
  getRoleLabelVietnamese,
  type NotifFilterKey,
} from "@/lib/notificationRoleHelper";
import {
  Home,
  Trophy,
  Building2,
 Users,
 ShieldCheck,
 LogIn,
 LogOut,
 Calendar,
 Bell,
 Ticket,
 Star,
 Award,
 Cpu,
 User,
 Shield,
 Clock,
 ChevronDown,
 Flame,
 Zap,
 Building,
 Plus,
 X,
 Menu,
 CheckCircle,
 XCircle,
  AlertCircle,
  MessageCircle,
  ChevronRight,
  Heart,
  HelpCircle,
} from "lucide-react";
import { listMyGroups, listMyConversations, getUnreadCount } from "@/lib/groupChat";
import { useNotifications, formatNotifTime } from "@/lib/useNotifications";
import { useSiteConfig, useRoleUi } from "@/components/SiteConfigContext";

interface NavbarProps {
 activeTab: string;
 setActiveTab: (tab: string) => void;
 user: any | null;
 onOpenAuth: (mode: "login" | "register", role?: "PLAYER" | "OWNER" | "ORGANIZER") => void;
 onLogout: () => void;
 onOpenTournament?: (tournamentId: number) => void;
}

export default function Navbar({
 activeTab,
 setActiveTab,
 user,
 onOpenAuth,
 onLogout,
 onOpenTournament
}: NavbarProps) {
 const router = useRouter();
 const { config } = useSiteConfig();
 const { effectiveAccent, effectiveNavbarStyle } = useRoleUi(user?.role);


 const [showNotifications, setShowNotifications] = useState(false);
 const [showUserDropdown, setShowUserDropdown] = useState(false);
 const [showMobileDrawer, setShowMobileDrawer] = useState(false);
 const [mobilePitchOpen, setMobilePitchOpen] = useState(true);
 const [mobileTournamentOpen, setMobileTournamentOpen] = useState(false);
 const [openDrawerGroup, setOpenDrawerGroup] = useState<string | null>(null);

  const [chatUnread, setChatUnread] = useState(0);

  // Số tin nhắn chat chưa đọc (DM + Group) từ API getUnreadCount
  useEffect(() => {
    if (!user) { setChatUnread(0); return; }
    let alive = true;
    const load = async () => {
      try {
        const { total } = await getUnreadCount();
        if (!alive) return;
        setChatUnread(total);
      } catch {
        /* bỏ qua */
      }
    };
    load();
    const t = window.setInterval(load, 30000); // poll 30s
    return () => { alive = false; window.clearInterval(t); };
  }, [user]);

 // Trung Tâm Thông Báo: dùng chung hook với trang /notifications
 const {
 notifications,
 unreadCount,
 markAllRead,
 markSingleRead,
 removeNotification,
 clearAllNotifications,
 } = useNotifications(user);

  const [notifFilter, setNotifFilter] = useState<NotifFilterKey>("all");
  const [notifSort, setNotifSort] = useState<"newest" | "oldest">("newest");

  const roleNotifFilters = useMemo(() => getRoleNotificationFilters(user?.role), [user?.role]);

  useEffect(() => {
    if (!roleNotifFilters.some((f) => f.id === notifFilter)) {
      setNotifFilter("all");
    }
  }, [roleNotifFilters, notifFilter]);

  const filteredNotifications = useMemo(() => {
    const getTs = (n: any) => {
      const raw = n?.createdAt || n?.timestamp || n?.time;
      const t = raw ? new Date(raw).getTime() : NaN;
      if (!Number.isNaN(t)) return t;
      const numId = Number(n?.id);
      return Number.isFinite(numId) ? numId : 0;
    };
    const list = notifications.filter((n) => matchNotificationFilter(n, notifFilter));
    return [...list].sort((a, b) => (notifSort === "newest" ? getTs(b) - getTs(a) : getTs(a) - getTs(b)));
  }, [notifications, notifFilter, notifSort]);

  const notifCounts = useMemo(() => {
    const counts: Record<NotifFilterKey, number> = {
      all: notifications.length,
      unread: notifications.filter((n) => !n.read).length,
      booking: notifications.filter((n) => matchNotificationFilter(n, "booking")).length,
      tournament: notifications.filter((n) => matchNotificationFilter(n, "tournament")).length,
      matchmaking: notifications.filter((n) => matchNotificationFilter(n, "matchmaking")).length,
      system: notifications.filter((n) => matchNotificationFilter(n, "system")).length,
    };
    return counts;
  }, [notifications]);

  const handleNotificationClick = (notif: any) => {
    if (!notif.read) {
      markSingleRead(notif.id);
    }
    setShowNotifications(false);
    const targetLink = resolveRoleNotificationLink(notif.link, notif.type, user?.role, notif.message);
    if (!targetLink) return;

    if (/^https?:\/\//i.test(targetLink)) {
      window.location.href = targetLink;
      return;
    }

    try {
      const url = new URL(targetLink, window.location.origin);
      const tabParam = url.searchParams.get("tab");
      const tidParam = url.searchParams.get("tournamentId");
      const matchParam = url.searchParams.get("matchId");
      const isHome = typeof window !== "undefined" && window.location.pathname === "/";

      if (tidParam && !isNaN(Number(tidParam))) {
        if (isHome && onOpenTournament) {
          onOpenTournament(Number(tidParam));
        } else {
          window.location.assign(targetLink);
        }
        return;
      }

      if (matchParam && !isNaN(Number(matchParam))) {
        if (isHome) {
          setActiveTab("matchmaking");
          window.history.pushState({ tab: "matchmaking", matchId: matchParam }, "", targetLink);
          window.dispatchEvent(
            new CustomEvent("turfzone_highlight_match", { detail: { matchId: Number(matchParam) } })
          );
        } else {
          window.location.assign(targetLink);
        }
        return;
      }

      if (tabParam) {
        if (isHome) {
          triggerRouteLoading("Đang chuyển mục…");
          setActiveTab(tabParam);
          window.history.pushState({ tab: tabParam }, "", targetLink);
        } else {
          triggerRouteLoading("Đang chuyển trang…");
          window.location.assign(targetLink);
        }
        return;
      }

      triggerRouteLoading("Đang chuyển trang…");
      router.push(targetLink);
    } catch {
      triggerRouteLoading("Đang chuyển trang…");
      router.push(targetLink);
    }
  };

 // Grouped Dropdown States
 const [showPitchMenu, setShowPitchMenu] = useState(false);
 const [showTournamentMenu, setShowTournamentMenu] = useState(false);

 const pitchMenuRef = useRef<HTMLDivElement>(null);
 const tournamentMenuRef = useRef<HTMLDivElement>(null);
 const userMenuRef = useRef<HTMLDivElement>(null);
 const notificationRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
 function handleClickOutside(event: MouseEvent) {
 if (pitchMenuRef.current && !pitchMenuRef.current.contains(event.target as Node)) {
 setShowPitchMenu(false);
 }
 if (tournamentMenuRef.current && !tournamentMenuRef.current.contains(event.target as Node)) {
 setShowTournamentMenu(false);
 }
 if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
 setShowUserDropdown(false);
 }
 if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
 setShowNotifications(false);
 }
 }
 document.addEventListener("mousedown", handleClickOutside);
 return () => document.removeEventListener("mousedown", handleClickOutside);
 }, []);

 const handleSelectSubTab = (tabId: string) => {
 setActiveTab(tabId);
 setShowPitchMenu(false);
 setShowTournamentMenu(false);
 setShowNotifications(false);
 setShowUserDropdown(false);
 setShowMobileDrawer(false);
 };

 // ============================================================
 // THANH ĐIỀU HƯỚNG DƯỚI (MOBILE BOTTOM NAV) — trải nghiệm dạng app
 // Chỉ hiển thị cho khách / Cầu thủ / Ban tổ chức (Chủ sân & Admin dùng drawer riêng)
 // ============================================================
 type MobileNavItem = {
 key: string;
 label: string;
 icon: React.ComponentType<{ className?: string }>;
 tab?: string;
 auth?: boolean;
 };


const rawMobileNav: MobileNavItem[] =
  user?.role === "ORGANIZER"
  ? [
  { key: "home", label: "Trang chủ", tab: "home", icon: Home },
  { key: "organizer", label: "Quản lý giải", tab: "organizer", icon: ShieldCheck },
  { key: "tournaments", label: "Công khai", tab: "tournaments", icon: Trophy },
  { key: "community", label: "Cộng đồng", tab: "community", icon: MessageCircle },
  { key: "profile", label: "Hồ sơ", tab: "profile", icon: User },
  ]
  : user
  ? [
  { key: "home", label: "Trang chủ", tab: "home", icon: Home },
  { key: "booking", label: "Đặt sân", tab: "booking", icon: Calendar },
  { key: "matchmaking", label: "Chợ kèo", tab: "matchmaking", icon: Flame },
  { key: "community", label: "Cộng đồng", tab: "community", icon: MessageCircle },
  { key: "profile", label: "Hồ sơ", tab: "profile", icon: User },
  ]
  : [
  { key: "home", label: "Trang chủ", tab: "home", icon: Home },
  { key: "booking", label: "Đặt sân", tab: "booking", icon: Calendar },
  { key: "matchmaking", label: "Chợ kèo", tab: "matchmaking", icon: Flame },
  { key: "tournaments", label: "Giải đấu", tab: "tournaments", icon: Trophy },
  { key: "login", label: "Đăng nhập", auth: true, icon: LogIn },
  ];

const mobileNav = rawMobileNav.filter((item) => {
  if (item.tab === "booking" && !config.sections.showBookingTab) return false;
  if (item.tab === "matchmaking" && !config.sections.showMatchmakingTab) return false;
  if (item.tab === "tournaments" && !config.sections.showTournamentsTab) return false;
  if (item.tab === "community" && !config.sections.showCommunityTab) return false;
  if (user?.role === "ORGANIZER" && item.tab === "community" && !config.roles.OWNER.ownerTabs.community) return false;
  return true;
});

  /** 5 mục trên màn hẹp -> chữ nhỏ lại cho vừa, tránh bị cắt chữ. */
  const bottomNavDense = mobileNav.length >= 5;

 const showBottomNav = user?.role !== "OWNER" && config.microUi.showMobileBottomNav;

 return (
 <>
 <header className={`sticky top-0 left-0 right-0 z-50 border-b shadow-xs transition-colors duration-300 w-full ${
   effectiveNavbarStyle === "dark"
     ? "bg-[#0f172a] border-slate-800 text-white"
     : effectiveNavbarStyle === "glass"
     ? "bg-white/80 backdrop-blur-md border-slate-200/80"
     : "bg-white border-slate-200"
 }`}>
 <div className="max-w-[1720px] w-full mx-auto px-3 sm:px-6 xl:px-8 2xl:px-[50px] h-[52px] sm:h-16 flex items-center justify-between gap-2 lg:gap-3 xl:gap-4" style={{ maxWidth: config.theme.containerWidth || "1720px" }}>
 {/* BRAND LOGO */}
 <div
 onClick={() => {
 handleSelectSubTab(user?.role === "OWNER" ? "admin" : user?.role === "ORGANIZER" ? "organizer" : "home");
 }}
 className="flex items-center space-x-2 cursor-pointer select-none shrink-0 group"
 title={`${config.theme.brandName || "Turfzone"} - ${config.theme.brandTagline || "Hệ Thống Đặt Sân Bóng Đá & Tổ Chức Giải Đấu"}`}
 >
 {/* Light Mode Logo Image */}
 <SafeImage 
 src={config.theme.logoUrl || "/turfzone-logo.png"} 
 alt={config.theme.brandName || "TurfZone"} 
 className="h-8 sm:h-9 w-auto object-contain transition-transform group-" 
 fallback={
   <span className={`text-xl font-bold tracking-tight ${config.theme.navbarStyle === "dark" ? "text-white" : "text-slate-900"}`}>
     {config.theme.brandName || "Turfzone"}
   </span>
 }
 />
 {/* Dark Mode Logo Image */}
 <SafeImage 
 src="/turfzone-logo-dark.png" 
 alt="Turfzone Logo" 
 className="h-8 sm:h-9 w-auto object-contain hidden transition-transform group-" 
 />
 </div>

 {/* CONSOLIDATED DESKTOP NAV */}
 <nav className="hidden lg:flex items-center space-x-1 xl:space-x-2 shrink-0">
 {user?.role === "OWNER" ? (
 /* OWNER ROLE NAVBAR ITEMS */
 <>
 <button
 type="button"
 onClick={() => handleSelectSubTab("admin")}
 className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
 activeTab === "admin"
 ? "bg-[#0369a1] text-white shadow-md"
 : "text-slate-700 hover:bg-slate-100 "
 }`}
 >
 <ShieldCheck className="w-[18px] h-[18px] text-emerald-500 shrink-0" />
 <span>Quản Lý Cụm Sân</span>
 </button>

 {config.roles.OWNER.ownerTabs.multiSport && (
 <button
 type="button"
 onClick={() => handleSelectSubTab("multi-sport")}
 className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
 activeTab === "multi-sport"
 ? "bg-[#0369a1] text-white shadow-md"
 : "text-slate-700 hover:bg-slate-100 "
 }`}
 >
 <Clock className="w-[18px] h-[18px] text-emerald-400 shrink-0" />
 <span>Sơ Đồ Sân</span>
 </button>
 )}

  {/* Chu san cung to chuc giai tai cum san cua ho - page.tsx da cho render tab
  nay cho OWNER nhung truoc day khong co loi vao nao tu giao dien. */}
  {config.roles.OWNER.ownerTabs.organizer && (
  <button
  type="button"
  onClick={() => handleSelectSubTab("organizer")}
  className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
  activeTab === "organizer"
  ? "bg-[#0369a1] text-white shadow-md"
  : "text-slate-700 hover:bg-slate-100 "
  }`}
  >
  <Trophy className={`w-[18px] h-[18px] shrink-0 ${activeTab === "organizer" ? "text-white" : "text-sky-700"}`} />
  <span>Điều Hành Giải Đấu</span>
  </button>
  )}

  {config.roles.OWNER.ownerTabs.community && (
  <button
  type="button"
  onClick={() => handleSelectSubTab("community")}
  className={`relative flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
  activeTab === "community"
  ? "bg-[#0369a1] text-white shadow-md"
  : "text-slate-700 hover:bg-slate-100 "
  }`}
  >
  <MessageCircle className="w-[18px] h-[18px] text-emerald-400 shrink-0" />
  <span>Cộng Đồng</span>
  {config.microUi.showChatBadge && chatUnread > 0 && (
  <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#0369a1] text-white text-[14px] font-bold flex items-center justify-center">
  {chatUnread > 9 ? "9+" : chatUnread}
  </span>
  )}
  </button>
  )}
 </>
 ) : user?.role === "ORGANIZER" ? (
 /* ORGANIZER NAVBAR ITEMS — tập trung điều hành giải */
 <>
 <button
 type="button"
 onClick={() => handleSelectSubTab("organizer")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] xl:text-sm font-bold transition-colors whitespace-nowrap ${
 activeTab === "organizer"
 ? "bg-[#0369a1] text-white shadow-sm font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Trophy className={`w-4 h-4 xl:w-[18px] xl:h-[18px] shrink-0 ${activeTab === "organizer" ? "text-white" : "text-sky-700"}`} />
 <span>Quản Lý Giải</span>
 </button>

 <button
 type="button"
 onClick={() => handleSelectSubTab("tournaments")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] xl:text-sm font-bold transition-colors whitespace-nowrap ${
 activeTab === "tournaments"
 ? "bg-[#0369a1] text-white shadow-sm font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Award className={`w-4 h-4 xl:w-[18px] xl:h-[18px] shrink-0 ${activeTab === "tournaments" ? "text-white" : "text-amber-700"}`} />
 <span>Giải Công Khai</span>
 </button>



  <button
  type="button"
  onClick={() => handleSelectSubTab("community")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] xl:text-sm font-bold transition-colors whitespace-nowrap ${
  activeTab === "community"
  ? "bg-[#0369a1] text-white shadow-sm font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <MessageCircle className={`w-4 h-4 xl:w-[18px] xl:h-[18px] shrink-0 ${activeTab === "community" ? "text-white" : "text-[#0369a1]"}`} />
  <span>Cộng Đồng</span>
  </button>

 </>
 ) : !user ? (
 /* GUEST NAVBAR ITEMS — khám phá + CTA tham gia */
 <>
  <button
  type="button"
  onClick={() => handleSelectSubTab("home")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "home" || activeTab === "landing"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <Home className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "home" || activeTab === "landing" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.home || "Trang Chủ"}</span>
  </button>

 {config.sections.showBookingTab && (
 <button
 type="button"
 onClick={() => handleSelectSubTab("booking")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "booking"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Calendar className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "booking" ? "text-white" : "text-slate-500"}`} />
 <span>{config.navbarLabels.booking || "Đặt Sân"}</span>
 </button>
 )}

{config.sections.showMatchmakingTab && (
<button
  type="button"
  onClick={() => handleSelectSubTab("matchmaking")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "matchmaking"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <Flame className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "matchmaking" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.matchmaking || "Chợ Kèo"}</span>
  </button>
)}

  {config.sections.showCommunityTab && (
  <button
  type="button"
  onClick={() => handleSelectSubTab("community")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "community"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <MessageCircle className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "community" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.community || "Cộng Đồng"}</span>
  </button>
  )}

 {config.sections.showTournamentsTab && (
 <button
 type="button"
 onClick={() => handleSelectSubTab("tournaments")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "tournaments"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Trophy className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "tournaments" ? "text-white" : "text-slate-500"}`} />
 <span>{config.navbarLabels.tournaments || "Giải Đấu"}</span>
 </button>
 )}

 <button
 type="button"
 onClick={() => handleSelectSubTab("team-management")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3 xl:px-4 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "team-management" || activeTab === "club"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Shield className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "team-management" || activeTab === "club" ? "text-white" : "text-slate-500"}`} />
 <span>Câu Lạc Bộ</span>
 </button>

 </>
 ) : (
 /* PLAYER NAVBAR ITEMS */
 <>
  <button
  type="button"
  onClick={() => handleSelectSubTab("home")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "home" || activeTab === "landing"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <Home className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "home" || activeTab === "landing" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.home || "Trang Chủ"}</span>
  </button>

 {config.sections.showBookingTab && (
 <button
 type="button"
 onClick={() => handleSelectSubTab("booking")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "booking"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Calendar className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "booking" ? "text-white" : "text-slate-500"}`} />
 <span>{config.navbarLabels.booking || "Đặt Sân"}</span>
 </button>
 )}

{config.sections.showMatchmakingTab && (
<button
  type="button"
  onClick={() => handleSelectSubTab("matchmaking")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "matchmaking"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <Flame className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "matchmaking" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.matchmaking || "Chợ Kèo"}</span>
  </button>
)}

  {config.sections.showCommunityTab && (
  <button
  type="button"
  onClick={() => handleSelectSubTab("community")}
  className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
  activeTab === "community"
  ? "bg-[#0369a1] text-white shadow-xs font-bold"
  : "text-slate-700 hover:bg-slate-100"
  }`}
  >
  <MessageCircle className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "community" ? "text-white" : "text-slate-500"}`} />
  <span>{config.navbarLabels.community || "Cộng Đồng"}</span>
  </button>
  )}

 {config.sections.showTournamentsTab && (
 <button
 type="button"
 onClick={() => handleSelectSubTab("tournaments")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "tournaments"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Trophy className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "tournaments" ? "text-white" : "text-slate-500"}`} />
 <span>{config.navbarLabels.tournaments || "Giải Đấu"}</span>
 </button>
 )}

 <button
 type="button"
 onClick={() => handleSelectSubTab("team-management")}
 className={`flex items-center space-x-1.5 xl:space-x-2 px-3.5 py-2 rounded-xl text-[14px] font-bold transition-colors ${
 activeTab === "team-management" || activeTab === "club"
 ? "bg-[#0369a1] text-white shadow-xs font-bold"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <Shield className={`w-4 h-4 shrink-0 transition-colors ${activeTab === "team-management" || activeTab === "club" ? "text-white" : "text-slate-500"}`} />
 <span>Câu Lạc Bộ</span>
 </button>


 </>
 )}
 </nav>

 {/* RIGHT SIDE WIDGETS */}
 <div className="flex items-center space-x-1 sm:space-x-2 shrink-0">
  {user?.role === "ADMIN" && (
    <a
      href="/admin"
      className="hidden sm:inline-flex items-center space-x-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[13px] sm:text-[14px] font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs active:scale-95 transition-colors"
      title="Truy cập Bảng Quản Trị Hệ Thống Turfzone"
    >
      <ShieldCheck className="w-4 h-4 shrink-0" />
      <span>Quản Trị</span>
    </a>
  )}
 


 {config.microUi.showNotificationBell && user && (
 <div className="relative" ref={notificationRef}>
 <button
 type="button"
 onClick={() => {
 setShowNotifications(!showNotifications);
 setShowPitchMenu(false);
 setShowTournamentMenu(false);
 setShowUserDropdown(false);
 if (!showNotifications) markAllRead();
 }}
 className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center border border-slate-200 transition-colors shadow-xs"
 title="Thông báo hệ thống"
 >
 <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-[#0b4f6c] " />
 {unreadCount > 0 && (
 <>
 {/* Mobile: chấm đỏ gọn, không đè lên icon chuông */}
 <span
 className="sm:hidden absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white"
 aria-hidden
 />
 {/* Từ sm trở lên đủ chỗ cho pill số đếm */}
 <span className="hidden sm:flex absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-rose-500 text-white text-[14px] font-bold items-center justify-center px-1 ring-2 ring-white">
 {unreadCount > 9 ? "9+" : unreadCount}
 </span>
 </>
 )}
 </button>

 {showNotifications && (
            <>
              {/* Backdrop mờ trên mobile để chạm ra ngoài tự đóng */}
              <div
                onClick={() => setShowNotifications(false)}
                className="sm:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 t-backdrop-in"
              />

              {/* Khung Thông Báo: Trên mobile căn đều 2 lề (left-2 right-2 top-14), trên desktop dropdown góc phải */}
              <div className="fixed left-2 right-2 top-14 sm:left-auto sm:right-0 sm:top-full sm:mt-3 sm:absolute w-auto sm:w-[500px] max-w-[540px] bg-white rounded-2xl sm:rounded-3xl shadow-2xl border-2 border-slate-200 z-50 animate-modal-pop overflow-hidden flex flex-col max-h-[85vh] sm:max-h-[580px]">
                {/* Header To Rõ */}
                <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-slate-50/90 shrink-0">
                  <div className="flex items-center space-x-2.5 sm:space-x-3">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 flex items-center justify-center text-sky-700">
                      <Bell className="w-[18px] h-[18px] text-[#0b4f6c]" />
                    </div>
                    <span className="font-semibold text-[15px] sm:text-base text-slate-900">Trung Tâm Thông Báo</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[13px] font-bold border border-slate-200">
                      {getRoleLabelVietnamese(user?.role)}
                    </span>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[13px] font-bold">
                        {unreadCount} mới
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[13px] text-sky-700 font-bold flex items-center space-x-1.5 border border-sky-200">
                      <span className="w-2 h-2 rounded-full bg-[#0369a1] animate-pulse inline-block" />
                      <span>Trực Tiếp</span>
                    </span>
                    {/* Nút đóng X trên mobile */}
                    <button
                      type="button"
                      onClick={() => setShowNotifications(false)}
                      className="sm:hidden w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center cursor-pointer ml-1 transition-colors"
                      title="Đóng thông báo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* DẢI CHIP LỌC PHÂN LOẠI THÔNG BÁO + SẮP XẾP */}
                <div className="px-4 sm:px-6 py-2.5 bg-slate-50/60 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap shrink-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                  {roleNotifFilters.map((chip) => {
                    const count = notifCounts[chip.id] || 0;
                    const isActive = notifFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setNotifFilter(chip.id)}
                        className={`px-3 py-1 rounded-xl text-[13px] font-bold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 shrink-0 ${
                          isActive
                            ? "bg-[#0369a1] text-white shadow-xs"
                            : "bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80"
                        }`}
                      >
                        <span>{chip.label}</span>
                        {count > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[13px] font-mono font-bold ${
                              isActive
                                ? "bg-white/20 text-white"
                                : chip.isUnread
                                ? "bg-rose-500 text-white"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifSort((s) => (s === "newest" ? "oldest" : "newest"))}
                    className="px-2.5 py-1 rounded-xl text-[12.5px] font-bold bg-white text-slate-700 hover:text-[#0369a1] hover:bg-sky-50 border border-slate-200 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                    title="Đổi thứ tự sắp xếp thời gian thông báo"
                  >
                    {notifSort === "newest" ? "↓ Mới nhất" : "↑ Cũ nhất"}
                  </button>
                </div>

                {/* Notification List Rộng Rãi */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {filteredNotifications.length === 0 ? (
                    <div className="py-14 flex flex-col items-center space-y-2 text-slate-500 text-center px-4">
                      <Bell className="w-10 h-10 opacity-30 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-700">
                        {notifFilter === "unread"
                          ? "Tuyệt vời! Bạn không có thông báo chưa đọc nào."
                          : notifFilter === "booking"
                          ? "Không có thông báo đặt sân nào."
                          : notifFilter === "tournament"
                          ? "Không có thông báo giải đấu nào."
                          : notifFilter === "system"
                          ? "Không có thông báo hệ thống nào."
                          : "Chưa có thông báo nào từ hệ thống."}
                      </p>
                      {notifFilter !== "all" && (
                        <button
                          type="button"
                          onClick={() => setNotifFilter("all")}
                          className="text-[13px] text-[#0369a1] font-bold hover:underline cursor-pointer pt-1"
                        >
                          Xem tất cả ({notifCounts.all} thông báo)
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => handleNotificationClick(notif)}
                        className={`relative p-4 sm:p-5 transition-colors cursor-pointer hover:bg-slate-100/90 ${
                          !notif.read ? "bg-sky-50/60" : ""
                        }`}
                        title={notif.link ? "Nhấp để mở chi tiết" : undefined}
                      >
                        <div className="flex items-start space-x-3.5">
                          {/* Icon theo loại to hơn */}
                          <div
                            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                              notif.type === "BOOKING_CREATED"
                                ? "bg-sky-100 text-sky-700"
                                : notif.type === "BOOKING_CANCELLED"
                                ? "bg-rose-100 text-rose-600"
                                : notif.type === "BOOKING_CHECKED_IN"
                                ? "bg-sky-100 text-[#0369a1]"
                                : notif.type === "TOURNAMENT_INVITE" || notif.type?.startsWith("TOURNAMENT")
                                ? "bg-amber-100 text-amber-800"
                                : "bg-amber-100 text-amber-600"
                            }`}
                          >
                            {notif.type === "BOOKING_CREATED" ? (
                              <CheckCircle className="w-5 h-5 text-emerald-500" />
                            ) : notif.type === "BOOKING_CANCELLED" ? (
                              <XCircle className="w-5 h-5 text-rose-600" />
                            ) : notif.type === "BOOKING_CHECKED_IN" || notif.type === "BOOKING" ? (
                              <CheckCircle className="w-5 h-5 text-[#0369a1]" />
                            ) : notif.type === "BOOKING_REMINDER" || notif.type === "BOOKING_RESCHEDULED" ? (
                              <Bell className="w-5 h-5 text-amber-700" />
                            ) : notif.type === "TOURNAMENT_INVITE" || notif.type?.startsWith("TOURNAMENT") ? (
                              <Trophy className="w-5 h-5 text-amber-700" />
                            ) : notif.type === "SOS_GUEST" || notif.type === "MATCHMAKING" || notif.type === "MATCH_INVITE" ? (
                              <Users className="w-5 h-5 text-[#0369a1]" />
                            ) : notif.type === "PROMO" || notif.type === "OPERATING_HOURS_UPDATED" ? (
                              <AlertCircle className="w-5 h-5 text-amber-700" />
                            ) : (
                              <Bell className="w-5 h-5 text-amber-700" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900 leading-snug">{notif.title}</p>
                              {!notif.read && (
                                <span className="w-2.5 h-2.5 rounded-full bg-[#0369a1] mt-1 shrink-0" />
                              )}
                            </div>
                            <p className="text-[14px] sm:text-[14px] text-slate-600 leading-relaxed font-medium">
                              {notif.message}
                            </p>

                            {/* Lý do hủy - hiển thị nổi bật */}
                            {notif.type === "BOOKING_CANCELLED" && notif.cancelReason && (
                              <div className="mt-2 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200">
                                <p className="text-[14px] font-bold text-rose-700">
                                  Lý do: <span className="font-normal">{notif.cancelReason}</span>
                                </p>
                              </div>
                            )}

                            {notif.type === "TOURNAMENT_INVITE" && (() => {
                              const m = String(notif.link || "").match(/tournamentId=(\d+)/);
                              const inviteTid = m ? m[1] : null;
                              return (
                                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleNotificationClick(notif);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-[13px] font-semibold transition-colors cursor-pointer"
                                  >
                                    Xem giải
                                  </button>
                                  {inviteTid && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!notif.read) markSingleRead(notif.id);
                                        setShowNotifications(false);
                                        triggerRouteLoading("Đang mở trang đăng ký giải…");
                                        router.push(`/tournaments/register?tournamentId=${inviteTid}`);
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold transition-colors cursor-pointer shadow-xs"
                                    >
                                      Đồng ý tham gia
                                    </button>
                                  )}
                                </div>
                              );
                            })()}

                            {notif.type !== "TOURNAMENT_INVITE" && resolveRoleNotificationLink(notif.link, notif.type, user?.role, notif.message) && (
                              <p className="text-[13px] font-bold text-[#0369a1] hover:underline inline-flex items-center gap-1 pt-0.5">
                                <span>{getRoleNotificationActionText(notif.type, user?.role)}</span>
                              </p>
                            )}

                            <p className="text-[14px] text-slate-500 font-mono mt-1.5">{formatNotifTime(notif.time)}</p>
                          </div>

                          {/* Nút xóa */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeNotification(notif.id);
                            }}
                            className="w-7 h-7 rounded-xl flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                            title="Xóa thông báo"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Footer To Rõ */}
                {notifications.length > 0 && (
                  <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        triggerRouteLoading("Đang mở thông báo…");
                        router.push("/notifications");
                      }}
                      className="text-[13px] sm:text-[14px] font-bold text-[#0b4f6c] hover:underline cursor-pointer"
                    >
                      Xem tất cả →
                    </button>
                    <span className="text-[13px] sm:text-[14px] font-semibold text-slate-500">
                      {notifications.length} thông báo
                    </span>
                    <button
                      type="button"
                      onClick={() => clearAllNotifications()}
                      className="text-[13px] sm:text-[14px] font-bold text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      Xóa tất cả
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {user ? (
 <div className="relative shrink-0" ref={userMenuRef}>
 <button
 type="button"
 onClick={() => {
 setShowUserDropdown(!showUserDropdown);
 setShowPitchMenu(false);
 setShowTournamentMenu(false);
 setShowNotifications(false);
 }}
 className="flex items-center space-x-2 cursor-pointer p-1 sm:px-2.5 sm:py-1 rounded-xl hover:bg-slate-100 transition-colors border border-transparent hover:border-slate-200 shrink-0"
 >
 {config.microUi.showUserAvatar && (
 <div className="w-8 h-8 rounded-full bg-[#0369a1] border-2 border-sky-400 text-white font-semibold text-[13px] flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
 <NavbarAvatar user={user} />
 </div>
 )}

 <div className="text-left hidden sm:block max-w-[110px] md:max-w-[140px] xl:max-w-[160px] overflow-hidden">
 <div className="text-[13px] font-semibold text-slate-900 leading-tight truncate">
 {user.fullName || user.name || "Người Dùng"}
 </div>
 <div className="text-[13px] font-semibold text-slate-500 flex items-center space-x-1 whitespace-nowrap">
 <span className="text-[#0369a1] font-bold shrink-0">
 {user.role === 'OWNER' ? 'Chủ Sân' : user.role === 'ORGANIZER' ? 'BTC' : user.role === 'ADMIN' ? 'Quản Trị' : 'Cầu Thủ'}
 </span>
 <span className="truncate">
 • {user.role === 'PLAYER' ? `${user.eloRating ?? 1200} ELO` : user.role === 'ADMIN' ? 'Hệ thống' : (user.area || "Đà Nẵng")}
 </span>
 </div>
 </div>

 <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-200 ${showUserDropdown ? 'rotate-180' : ''}`} />
 </button>

 {showUserDropdown && (
 <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 space-y-1 z-50 t-dropdown-in">
 <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/80 rounded-xl mb-1">
 <div className="flex items-center justify-between gap-2">
 <p className="font-bold text-[14px] text-slate-900 truncate min-w-0">
 {user.fullName || user.name || "Người Dùng"}
 </p>
 <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-[#0369a1]/10 text-[#0369a1] shrink-0 whitespace-nowrap">
 {user.role === 'OWNER' ? 'Chủ Sân' : user.role === 'ORGANIZER' ? 'Ban Tổ Chức' : user.role === 'ADMIN' ? 'Quản Trị' : 'Cầu Thủ'}
 </span>
 </div>
 <p className="text-[13px] font-mono text-slate-500 truncate mt-0.5">
 {user.email || user.phone || ""}
 </p>
 
 {user.role === "PLAYER" && user.area && (
 <div className="flex items-center gap-1.5 pt-2 text-[13px] flex-wrap">
   <span className="inline-flex items-center gap-1 text-sky-800 bg-sky-50 px-2 py-0.5 rounded-md font-bold border border-sky-200">
     <Award className="w-3.5 h-3.5 text-[#0369a1]" />
     {user.area}
   </span>
 </div>
 )}
 </div>

 {user.role === "OWNER" ? (
 <>
 <button
 type="button"
 onClick={() => {
 handleSelectSubTab("owner-onboarding");
 setShowUserDropdown(false);
 }}
 className="w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold text-[#0369a1] bg-sky-50/70 hover:bg-sky-100 flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
 >
 <Plus className="w-4 h-4 text-[#0369a1] shrink-0" />
 <span>Khởi Tạo Cụm Sân Mới</span>
 </button>

 <a
 href="/quan-tri-san?tab=history"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
 >
 <Calendar className="w-4 h-4 text-[#0369a1] shrink-0" />
 <span>Lịch Sử Đặt Đơn</span>
 </a>

 <button
 type="button"
 onClick={() => {
 handleSelectSubTab("profile");
 setShowUserDropdown(false);
 }}
 className={`w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
 activeTab === "profile"
 ? "bg-sky-50 text-[#0369a1]"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <User className="w-4 h-4 text-slate-500 shrink-0" />
 <span>Hồ Sơ Chủ Sân</span>
 </button>
 </>
 ) : user.role === "ORGANIZER" ? (
 <>
 <button
 type="button"
 onClick={() => {
 handleSelectSubTab("profile");
 setShowUserDropdown(false);
 }}
 className={`w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
 activeTab === "profile"
 ? "bg-sky-50 text-[#0369a1]"
 : "text-slate-700 hover:bg-slate-100"
 }`}
 >
 <User className="w-4 h-4 text-slate-500 shrink-0" />
 <span>Hồ Sơ Ban Tổ Chức</span>
 </button>
 </>
 ) : user.role === "ADMIN" ? (
 <>
 <a
 href="/admin"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 flex items-center space-x-2 transition-colors"
 >
 <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0" />
 <span>Bảng Quản Trị Hệ Thống</span>
 </a>

 <a
 href="/admin?sec=users"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 transition-colors"
 >
 <Users className="w-4 h-4 text-[#0369a1] shrink-0" />
 <span>Quản Lý Người Dùng</span>
 </a>

 <a
 href="/admin?sec=pitches"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 transition-colors"
 >
 <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
 <span>Quản Lý Cụm Sân Bóng</span>
 </a>

 <a
 href="/admin?sec=tournaments"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 transition-colors"
 >
 <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
 <span>Quản Lý Giải Đấu</span>
 </a>

 <a
 href="/admin?sec=moderation"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 transition-colors"
 >
 <Shield className="w-4 h-4 text-purple-600 shrink-0" />
 <span>Kiểm Duyệt Chợ Kèo & Chat</span>
 </a>
 </>
 ) : user.role === "PLAYER" ? (
 <div className="space-y-0.5 py-0.5">
 <button
 type="button"
 onClick={() => {
 handleSelectSubTab("profile");
 setShowUserDropdown(false);
 }}
 className="w-full text-left px-3 py-2.5 rounded-xl text-[14px] font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
 >
 <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
 <User className="w-4 h-4 text-[#0369a1]" />
 </span>
 <span className="min-w-0">
 <span className="block leading-tight">Hồ Sơ Cầu Thủ & ELO</span>
 <span className="block text-[13px] font-normal text-slate-500 leading-tight mt-0.5">Phong độ, vị trí & thông tin</span>
 </span>
 </button>

 <button
 type="button"
 onClick={() => {
 handleSelectSubTab("my-activities");
 setShowUserDropdown(false);
 }}
 className="w-full text-left px-3 py-2.5 rounded-xl text-[14px] font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
 >
 <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
 <Calendar className="w-4 h-4 text-[#0369a1]" />
 </span>
 <span className="min-w-0">
 <span className="block leading-tight">Lịch Trình & Vé Đã Đặt</span>
 <span className="block text-[13px] font-normal text-slate-500 leading-tight mt-0.5">Ca sân, mã cọc & lịch giải</span>
 </span>
 </button>

 <a
 href="/dat-san"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2.5 rounded-xl text-[14px] font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
 >
 <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
 <Heart className="w-4 h-4 text-[#0369a1]" />
 </span>
 <span className="min-w-0">
 <span className="block leading-tight">Sân Yêu Thích</span>
 <span className="block text-[13px] font-normal text-slate-500 leading-tight mt-0.5">Xem nhanh cụm sân đã lưu</span>
 </span>
 </a>

 <a
 href="/lien-he"
 onClick={() => setShowUserDropdown(false)}
 className="w-full text-left px-3 py-2.5 rounded-xl text-[14px] font-semibold text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer"
 >
 <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
 <HelpCircle className="w-4 h-4 text-[#0369a1]" />
 </span>
 <span className="min-w-0">
 <span className="block leading-tight">Liên Hệ & Hỗ Trợ</span>
 <span className="block text-[13px] font-normal text-slate-500 leading-tight mt-0.5">Hỗ trợ đặt sân & hoàn cọc</span>
 </span>
 </a>
 </div>
 ) : null}

 <div className="pt-1 border-t border-slate-100 ">
 <button
 type="button"
 onClick={() => {
 setShowUserDropdown(false);
 onLogout();
 }}
 className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
 >
 <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
 <span>Đăng Xuất</span>
 </button>
 </div>
 </div>
 )}
 </div>
 ) : (
 <div className="flex items-center space-x-1.5 shrink-0">
 <button
 type="button"
 onClick={() => onOpenAuth("login")}
 className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-[14px] transition-colors border border-slate-200 flex items-center space-x-1 active:scale-95 shrink-0"
 >
 <LogIn className="w-3.5 h-3.5 text-[#0b4f6c] " />
 <span>{config.microUi.loginBtnText || "Đăng Nhập"}</span>
 </button>
 <button
 type="button"
 onClick={() => onOpenAuth("register")}
 style={{ backgroundColor: effectiveAccent }}
 className="px-3.5 py-2 rounded-xl hover:opacity-90 text-white font-semibold text-[14px] transition-colors shadow-md hidden sm:flex items-center space-x-1 active:scale-95"
 >
 <span>{config.microUi.registerBtnText || "Đăng Ký"}</span>
 </button>
 </div>
 )}

 {/* HAMBURGER BUTTON (MOBILE ONLY) */}
 <button
 type="button"
 onClick={() => setShowMobileDrawer(true)}
 className="lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center border border-slate-200 transition-colors cursor-pointer active:scale-95 ml-1"
 title="Mở menu ứng dụng"
 aria-label="Mở menu điều hướng"
 >
 <Menu className="w-5 h-5 text-[#0b4f6c] " />
 </button>
 </div>
 </div>
 </header>

   {/* MOBILE SLIDING DRAWER (TRƯỢT TỪ PHẢI SANG CHUẨN APP) */}
  {showMobileDrawer && (
  <div className="lg:hidden fixed inset-0 z-50 overflow-hidden">
  {/* Backdrop mờ làm tối nền */}
  <div
  onClick={() => setShowMobileDrawer(false)}
  className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity animate-fade-in"
  />

  {/* Sliding Panel trượt từ phải - chiều rộng chuẩn app 88vw tối đa 390px */}
  <div className="absolute inset-y-0 right-0 max-w-full flex">
  <div className="w-[88vw] sm:w-96 max-w-[390px] h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col justify-between overflow-hidden animate-slide-left">
    {/* Drawer Header */}
    <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
      <div className="flex items-center space-x-2">
        <SafeImage
          src="/turfzone-logo.png"
          alt="TurfZone"
          className="h-7 w-auto object-contain"
          fallback={
            <span className="text-lg font-bold tracking-tight text-slate-900">
              Turf<span className="text-[#0369a1]">Zone</span>
            </span>
          }
        />
      </div>
      <button
        type="button"
        onClick={() => setShowMobileDrawer(false)}
        className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
        title="Đóng menu"
      >
        <X className="w-5 h-5" />
      </button>
    </div>

    {/* Drawer Body - cuộn mượt và có padding dưới tránh bị che */}
    <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-20">
      {/* User Snapshot Card nếu đã login */}
      {user ? (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#0369a1] text-white flex items-center justify-center font-bold text-base shrink-0">
              {(user.fullName || user.name || "U").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-[14px] text-slate-900 truncate">
                {user.fullName || user.name || "Cầu Thủ Turfzone"}
              </p>
              <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-[#0369a1] text-[13px] font-bold">
                {user.role === "OWNER"
                  ? "Chủ Sân Đối Tác"
                  : user.role === "ORGANIZER"
                  ? "Ban Tổ Chức"
                  : user.role === "ADMIN"
                  ? "Quản Trị Viên"
                  : "Cầu Thủ"}
              </span>
            </div>
          </div>
          {(user.role === "PLAYER" || user.role === "ORGANIZER") && (
            <div className="text-[13px] text-slate-600 pt-1.5 border-t border-slate-200/60 flex items-center justify-between">
              <span>Trình độ:</span>
              <strong className="text-[#0369a1] font-semibold">{user.level ?? "Phong trào"}</strong>
            </div>
          )}
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2">
          <p className="font-bold text-[14px] text-[#0369a1]">
            Gia nhập cộng đồng Turfzone
          </p>
          <p className="text-[13px] text-slate-600 leading-relaxed">
            Đăng nhập để theo dõi lịch trình, giải đấu và phong độ của bạn.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowMobileDrawer(false);
                onOpenAuth("login");
              }}
              className="flex-1 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-[13px] text-center shadow-xs cursor-pointer"
            >
              Đăng Nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMobileDrawer(false);
                onOpenAuth("register");
              }}
              className="flex-1 py-2 rounded-lg bg-white text-slate-700 font-bold text-[13px] border border-slate-300 text-center cursor-pointer"
            >
              Đăng Ký
            </button>
          </div>
        </div>
      )}

      {/* Menu Categories */}
      <div className="space-y-1.5">
        <span className="text-[13px] font-bold text-slate-500 px-1 block mb-2">
          Danh Mục Nền Tảng
        </span>

        {user?.role === "ADMIN" && (
          <div className="space-y-1 mb-2">
            <button
              type="button"
              onClick={() => setOpenDrawerGroup((g) => (g === "admin" ? null : "admin"))}
              className="w-full text-left p-3.5 rounded-xl flex items-center justify-between transition-colors bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-md cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/20 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="font-semibold text-[14px] block leading-tight truncate">Quản Trị Hệ Thống</span>
                  <span className="text-[13px] text-rose-100 font-normal block truncate">Người dùng, cụm sân, giải đấu</span>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-white/80 shrink-0 transition-transform duration-200 ${
                  openDrawerGroup === "admin" ? "rotate-180" : ""
                }`}
              />
            </button>
            {openDrawerGroup === "admin" && (
              <div className="pl-3 pr-1 py-1 space-y-1 t-tab-enter">
                {[
                  { label: "Tổng Quan", href: "/admin" },
                  { label: "Người Dùng", href: "/admin?sec=users" },
                  { label: "Cụm Sân Bóng", href: "/admin?sec=pitches" },
                  { label: "Giải Đấu", href: "/admin?sec=tournaments" },
                  { label: "Kiểm Duyệt Kèo & Chat", href: "/admin?sec=moderation" },
                ].map((sub) => (
                  <a
                    key={sub.href}
                    href={sub.href}
                    onClick={() => setShowMobileDrawer(false)}
                    className="block px-3 py-2 rounded-lg text-[14px] font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                  >
                    {sub.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {user?.role === "OWNER" ? (
          <div className="space-y-1.5">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setOpenDrawerGroup((g) => (g === "owner-pitches" ? null : "owner-pitches"))}
                className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                  activeTab === "admin"
                    ? "bg-[#0369a1] text-white font-bold shadow-xs"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "admin" ? "bg-white/20 text-white" : "bg-emerald-50 text-emerald-700"}`}>
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-[14px] truncate">Quản Lý Cụm Sân &amp; Doanh Thu</span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    openDrawerGroup === "owner-pitches" ? "rotate-180" : ""
                  } ${activeTab === "admin" ? "text-white/80" : "text-slate-400"}`}
                />
              </button>
              {openDrawerGroup === "owner-pitches" && (
                <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-slate-200 ml-4 t-tab-enter">
                  {[
                    { label: "Ma Trận Ca Sân", href: "/quan-tri-san?tab=matrix" },
                    { label: "Sân Con", href: "/quan-tri-san?tab=pitches" },
                    { label: "Bảng Giá", href: "/quan-tri-san?tab=pricing" },
                    { label: "Canteen & Vật Tư", href: "/quan-tri-san?tab=canteen" },
                    { label: "Báo Cáo", href: "/quan-tri-san?tab=reports" },
                    { label: "Đội Thân Thiết & VIP", href: "/quan-tri-san?tab=vip" },
                    { label: "Lịch Sử Đặt Đơn", href: "/quan-tri-san?tab=history" },
                  ].map((sub) => (
                    <a
                      key={sub.href}
                      href={sub.href}
                      onClick={() => setShowMobileDrawer(false)}
                      className="block px-3 py-2 rounded-lg text-[14px] font-medium text-slate-700 hover:bg-sky-50 hover:text-[#0369a1] transition-colors"
                    >
                      {sub.label}
                    </a>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("multi-sport");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "multi-sport"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "multi-sport" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <Clock className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Sơ Đồ Ca Sân Trực Tiếp</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "multi-sport" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("organizer");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "organizer"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "organizer" ? "bg-white/20 text-white" : "bg-sky-50 text-sky-700"}`}>
                  <Trophy className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Điều Hành Giải Đấu</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded text-[13px] font-bold bg-[#0369a1] text-white">Chủ Sân</span>
                <ChevronRight className={`w-4 h-4 ${activeTab === "organizer" ? "text-white/70" : "text-slate-400"}`} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("tournaments");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "tournaments"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "tournaments" ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700"}`}>
                  <Award className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Giải Đấu & Sơ Đồ Nhánh</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "tournaments" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("community");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "community"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "community" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <MessageCircle className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Cộng Đồng & Nhắn Tin</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {chatUnread > 0 && (
                  <span className="min-w-[18px] h-4.5 px-1.5 rounded-full bg-rose-600 text-white text-[13px] font-bold flex items-center justify-center">
                    {chatUnread > 9 ? "9+" : chatUnread}
                  </span>
                )}
                <ChevronRight className={`w-4 h-4 ${activeTab === "community" ? "text-white/70" : "text-slate-400"}`} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("profile");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "profile"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "profile" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <User className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Hồ Sơ Cá Nhân</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "profile" ? "text-white/70" : "text-slate-400"}`} />
            </button>
          </div>
        ) : user?.role === "ORGANIZER" ? (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("organizer");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "organizer"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "organizer" ? "bg-white/20 text-white" : "bg-sky-50 text-sky-700"}`}>
                  <Trophy className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Điều Hành Giải Đấu</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded text-[13px] font-bold bg-[#0369a1] text-white">BTC</span>
                <ChevronRight className={`w-4 h-4 ${activeTab === "organizer" ? "text-white/70" : "text-slate-400"}`} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("tournaments");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "tournaments"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "tournaments" ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700"}`}>
                  <Award className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Giải Đấu & BXH</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "tournaments" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("community");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "community"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "community" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <MessageCircle className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Cộng Đồng</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "community" ? "text-white/70" : "text-slate-400"}`} />
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("home");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "home" || activeTab === "landing"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "home" || activeTab === "landing" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <Home className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Trang Chủ</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "home" || activeTab === "landing" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("booking");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "booking"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "booking" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <Calendar className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Đặt Sân Bóng Đá</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "booking" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("matchmaking");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "matchmaking"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "matchmaking" ? "bg-white/20 text-white" : "bg-rose-50 text-rose-600"}`}>
                  <Flame className="w-4 h-4 fill-rose-500" />
                </div>
                <span className="font-bold text-[14px] truncate">Chợ Kèo &amp; SOS Bổ Sung Người</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded text-[13px] font-bold bg-rose-600 text-white leading-none">
                  HOT
                </span>
                <ChevronRight className={`w-4 h-4 ${activeTab === "matchmaking" ? "text-white/70" : "text-slate-400"}`} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("community");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "community"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "community" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <MessageCircle className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Cộng Đồng & Nhắn Tin</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "community" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("tournaments");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "tournaments"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "tournaments" ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700"}`}>
                  <Trophy className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Giải Đấu & BXH</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "tournaments" ? "text-white/70" : "text-slate-400"}`} />
            </button>

            {user?.role !== "ORGANIZER" && (
            <button
              type="button"
              onClick={() => {
                handleSelectSubTab("team-management");
                setShowMobileDrawer(false);
              }}
              className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                activeTab === "team-management" || activeTab === "club"
                  ? "bg-[#0369a1] text-white font-bold shadow-xs"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "team-management" || activeTab === "club" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                  <Shield className="w-4 h-4" />
                </div>
                <span className="font-bold text-[14px] truncate">Câu Lạc Bộ & Đội Bóng</span>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "team-management" || activeTab === "club" ? "text-white/70" : "text-slate-400"}`} />
            </button>
            )}

            {config.microUi.showNotificationBell && user && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectSubTab("my-activities");
                    setShowMobileDrawer(false);
                  }}
                  className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                    activeTab === "my-activities"
                      ? "bg-[#0369a1] text-white font-bold shadow-xs"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "my-activities" ? "bg-white/20 text-white" : "bg-emerald-50 text-emerald-700"}`}>
                      <Calendar className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-[14px] truncate">Lịch Trình & Vé Đã Đặt</span>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "my-activities" ? "text-white/70" : "text-slate-400"}`} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSelectSubTab("profile");
                    setShowMobileDrawer(false);
                  }}
                  className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition-colors ${
                    activeTab === "profile"
                      ? "bg-[#0369a1] text-white font-bold shadow-xs"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/70"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${activeTab === "profile" ? "bg-white/20 text-white" : "bg-sky-50 text-[#0369a1]"}`}>
                      <User className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-[14px] truncate">Hồ Sơ Cầu Thủ</span>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${activeTab === "profile" ? "text-white/70" : "text-slate-400"}`} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>

    {/* Drawer Footer: Logout */}
    {config.microUi.showNotificationBell && user && (
      <div className="p-4 border-t border-slate-200 bg-white shrink-0">
        <button
          type="button"
          onClick={() => {
            setShowMobileDrawer(false);
            onLogout();
          }}
          className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-[14px] flex items-center justify-center space-x-2 transition-colors cursor-pointer active:scale-95"
        >
          <LogOut className="w-4 h-4" />
          <span>Đăng Xuất Tài Khoản</span>
        </button>
      </div>
    )}
  </div>
  </div>
  </div>
  )}

  {/* MOBILE BOTTOM NAVIGATION BAR — điều hướng nhanh dạng app */}
 {showBottomNav && (
 <nav
 className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95  border-t border-slate-200 shadow-[0_-6px_24px_rgba(15,23,42,0.08)]"
 style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
 aria-label="Điều hướng nhanh trên điện thoại"
 >
 <div
 className="grid max-w-xl mx-auto"
 style={{ gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))` }}
 >
 {mobileNav.map((item) => {
 const Icon = item.icon;
 const isActive = !!item.tab && activeTab === item.tab;
 return (
 <button
 key={item.key}
 type="button"
 onClick={() => {
 if (item.auth) {
 onOpenAuth("login");
 } else if (item.tab) {
 handleSelectSubTab(item.tab);
 }
 }}
 className={`relative flex flex-col items-center justify-center gap-1 pt-2.5 pb-2 transition-colors active:scale-95 ${
 isActive
 ? "text-[#0b4f6c] "
 : "text-slate-500"
 }`}
 aria-current={isActive ? "page" : undefined}
 >
 <span
 className={`absolute top-0 h-[3px] w-10 rounded-full transition-colors ${
 isActive ? "bg-[#0369a1] text-white opacity-100" : "opacity-0"
 }`}
 />
 <Icon className="w-[21px] h-[21px]" />
 <span
  className={`font-bold leading-none tracking-tight ${
  "text-[13px]"
  }`}
  >
 {item.label}
 </span>
 </button>
 );
 })}
 </div>
 </nav>
 )}
 </>
 );
}
