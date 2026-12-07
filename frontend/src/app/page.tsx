"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import LandingHero from "@/components/LandingHero";
import LandingFeatures from "@/components/LandingFeatures";
import PitchSearch from "@/components/PitchSearch";
import TournamentBracket from "@/components/TournamentBracket";
import TournamentLeaderboard from "@/components/TournamentLeaderboard";
import CommunityForm from "@/components/CommunityForm";
import CommunityHub from "@/components/CommunityHub";
import MatchmakingMarketplace from "@/components/MatchmakingMarketplace";
import { isPlayerSetupPending, isPlayerSetupSkipped } from "@/components/PlayerSetup";
import AdminDashboard from "@/components/AdminDashboard";
import ActivitySchedule from "@/components/ActivitySchedule";
import MemberCardPortal from "@/components/MemberCardPortal";
import TournamentOrganizerPortal from "@/components/TournamentOrganizerPortal";
import PlayerProfileConsole from "@/components/PlayerProfileConsole";
import OwnerProfileConsole from "@/components/OwnerProfileConsole";
import TeamClubManagement from "@/components/TeamClubManagement";
import StadiumOwnerOnboarding from "@/components/StadiumOwnerOnboarding";
import MultiSportArena from "@/components/MultiSportArena";
import GuestFeatureBanner from "@/components/GuestFeatureBanner";
import PageSpinner from "@/components/PageSpinner";
import BackendStatusBanner, { BackendRestoredToast } from "@/components/BackendStatusBanner";
import { MapPin, Trophy, Users, ShieldCheck, ShieldAlert, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { useSiteConfig, useRoleUi } from "@/components/SiteConfigContext";
import SiteFooter from "@/components/SiteFooter";

export default function Home() {
 const router = useRouter();
 const { config } = useSiteConfig();
 const [targetTournamentId, setTargetTournamentId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>("home");

  /** Xác định tab trang chủ mặc định chuẩn theo vai trò người dùng (tránh bị lệch role khi Back/vào URL gốc). */
  const getDefaultHomeTab = (role?: string) => {
    if (role === "OWNER") return "admin";
    if (role === "ORGANIZER") return "organizer";
    if (role === "PLAYER") return config.roles.PLAYER.defaultTab || "home";
    return "home"; // Landing Page là trang bắt đầu mặc định!
  };

  /** Kiểm tra và chuẩn hoá tab theo vai trò hiện tại (ngăn ngừa tab rác từ history cũ). */
  const sanitizeTabForRole = (tab: string, role?: string): string => {
    if (role === "OWNER") {
      // Chủ sân chỉ được xem các tab quản lý + cộng đồng + giải đấu + trang chủ, cấm vào khu vực đặt sân của cầu thủ
      if (tab === "booking") return "admin";
      return tab;
    }
    if (role === "PLAYER") {
      // Cầu thủ cấm vào bảng quản trị chủ sân hoặc điều hành giải của BTC
      if (["admin", "owner-onboarding", "multi-sport", "organizer"].includes(tab)) {
        return "booking";
      }
      return tab;
    }
    if (role === "ORGANIZER") {
      // Ban tổ chức chỉ sử dụng các tab điều hành giải, giải đấu, cộng đồng, hồ sơ, CLB và trang chủ
      const allowedOrganizerTabs = ["home", "landing", "organizer", "tournaments", "community", "profile", "team-management", "club"];
      if (!allowedOrganizerTabs.includes(tab)) {
        return "organizer";
      }
      return tab;
    }
    if (!role) {
      // Khách chưa đăng nhập: Được khám phá Trang Chủ (home/landing), Đặt Sân (booking), Chợ Kèo, Cộng Đồng, Giải Đấu, Câu Lạc Bộ
      const guestAllowedTabs = ["home", "landing", "booking", "matchmaking", "community", "tournaments", "team-management", "club"];
      if (!guestAllowedTabs.includes(tab)) {
        return "home";
      }
      return tab;
    }
    return tab;
  };
 const { user: authUser, logout: authLogout, isLoading: authLoading } = useAuth();
 const [localUser, setLocalUser] = useState<any | null>(null);

 // Người dùng hiện tại: Ưu tiên user đăng nhập thật từ AuthContext, hoặc session đăng nhập tạm localUser
 const currentUser = authUser || localUser;

 // Transition & Loading States
 const [isTabChanging, setIsTabChanging] = useState(false);
 const [bookingQuickFilter, setBookingQuickFilter] = useState<{ district?: string; sport?: string; timeSlot?: string } | null>(null);
 const hasNavigatedRef = useRef(false);

  /** Nhịp đệm khi chuyển tab để thao tác click có độ êm ái (~480ms). */
  const MIN_TAB_LOADING_MS = 480;

 // Modals state
 const [isAuthOpen, setIsAuthOpen] = useState(false);
 const [authMode, setAuthMode] = useState<"login" | "register">("login");
 const [authRole, setAuthRole] = useState<"PLAYER" | "OWNER" | "ORGANIZER">("PLAYER");

       // Đồng bộ tab với URL và lắng nghe nút Back / Forward của trình duyệt
   React.useEffect(() => {
     if (typeof window === "undefined") return;

     const readUrlTab = (isPopState = false) => {
       const params = new URLSearchParams(window.location.search);
       const urlTab = params.get("tab");
       const tidParam = params.get("tournamentId");
       if (tidParam && !isNaN(Number(tidParam))) {
         setTargetTournamentId(Number(tidParam));
       } else {
         setTargetTournamentId(null);
       }
       const currentRole = currentUser?.role;

       if (urlTab) {
          if (authLoading) {
            // Đang xác thực phiên (AuthContext chưa load xong user): giữ nguyên urlTab,
            // tuyệt đối không sanitize theo role khách để tránh ghi đè URL thành ?tab=home.
            setActiveTab(urlTab);
            return;
          }
          const validTab = sanitizeTabForRole(urlTab, currentRole);
          setActiveTab(validTab);
          sessionStorage.setItem("turfzone_active_tab", validTab);
          // Đồng bộ lại URL nếu tab bị chuyển hướng do phân quyền
          if (validTab !== urlTab) {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", validTab);
            window.history.replaceState({ tab: validTab }, "", url.toString());
          }
        } else {
         if (!isPopState) {
           // Khởi tạo lần đầu hoặc F5 reload: phục hồi tab từ sessionStorage nếu hợp lệ
           const savedTab = sessionStorage.getItem("turfzone_active_tab");
           if (savedTab) {
             const validTab = sanitizeTabForRole(savedTab, currentRole);
             setActiveTab(validTab);
             const url = new URL(window.location.href);
             url.searchParams.set("tab", validTab);
             window.history.replaceState({ tab: validTab }, "", url.toString());
             return;
           }
         }
         // Khi bấm Back về URL gốc không có param ?tab=...:
         // Quay về đúng trang chủ mặc định của vai trò (OWNER -> admin, ORGANIZER -> organizer, PLAYER -> booking)
         const defaultTab = getDefaultHomeTab(currentRole);
         setActiveTab(defaultTab);
         sessionStorage.setItem("turfzone_active_tab", defaultTab);
         const url = new URL(window.location.href);
         url.searchParams.set("tab", defaultTab);
         window.history.replaceState({ tab: defaultTab }, "", url.toString());
       }
     };

     // Đọc URL khi mới vào trang
     readUrlTab(false);

     // Lắng nghe sự kiện Back/Forward của trình duyệt: giữ đúng tab trước đó và đúng role
     const handlePopState = (e: PopStateEvent) => {
       const params = new URLSearchParams(window.location.search);
       const tidParam = params.get("tournamentId");
       if (tidParam && !isNaN(Number(tidParam))) {
         setTargetTournamentId(Number(tidParam));
       } else {
         setTargetTournamentId(null);
       }
       if (e.state && e.state.tab) {
         const targetTab = sanitizeTabForRole(e.state.tab, currentUser?.role);
         setActiveTab(targetTab);
         sessionStorage.setItem("turfzone_active_tab", targetTab);
       } else {
         readUrlTab(true);
       }
     };

     window.addEventListener("popstate", handlePopState);
     return () => window.removeEventListener("popstate", handlePopState);
   }, [currentUser?.role, authLoading]);



 // Kênh liên lạc B2B: chủ sân và ban tổ chức bấm "Nhắn tin" sẽ đưa cả hai sang
 // tab Cộng đồng và mở thẳng cuộc trò chuyện riêng với đối tác.
 const [pendingDmPartner, setPendingDmPartner] = useState<{
 partnerEmail: string;
 partnerName: string;
 } | null>(null);

 const handleStartDm = (partnerEmail: string, partnerName: string) => {
 setPendingDmPartner({ partnerEmail, partnerName });
 setActiveTab("community");
 if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
 };
  // BTC bấm "Chat Giải Đấu" ở trang Điều Hành giải đấu -> mở thẳng kênh chat giải
  // trong tab Cộng đồng (thay vì phải tự tìm trong danh sách kênh).
  const [pendingChannel, setPendingChannel] = useState<string | null>(null);
  const handleOpenTournamentChat = () => {
  setPendingChannel("giai-dau");
  setActiveTab("community");
  if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

 // Thông báo phân quyền khi người dùng cố truy cập trang ngoài quyền hạn
 const [roleWarning, setRoleWarning] = useState<string | null>(null);
 // Lưu tab đang cố truy cập để sau khi đăng nhập xong thì tự chuyển về
 const [pendingTab, setPendingTab] = useState<string | null>(null);

  // Timer cua thong bao phan quyen — phai clear khi unmount va khi co warning moi
  // (truoc day 2 warning lien tie se bi tat nham + setState sau unmount).
  const roleWarningTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showRoleWarning = (msg: string) => {
  setRoleWarning(msg);
  if (roleWarningTimerRef.current) clearTimeout(roleWarningTimerRef.current);
  roleWarningTimerRef.current = setTimeout(() => setRoleWarning(null), 5500);
  };

  React.useEffect(() => () => {
  if (roleWarningTimerRef.current) clearTimeout(roleWarningTimerRef.current);
  }, []);
 // MA TRẬN PHÂN QUYỀN TAB (RBAC)
 // ============================================================
 // Tab chỉ dành cho OWNER (Chủ sân)
// Tab dành riêng cho OWNER (Chủ sân) — quy trình khởi tạo cụm sân
  const OWNER_ONLY_TABS = ["owner-onboarding"];
  // Khu vực QUẢN LÝ riêng của OWNER — các vai trò khác bị chặn.
  const OWNER_MANAGE_TABS = ["admin", "owner-onboarding", "multi-sport"];
  // Tab mà OWNER được phép truy cập: quản lý cụm sân + cộng đồng để
  // trao đổi với khách (hỏi ca trống, xác nhận đặt sân, nhóm chat riêng).
  // "profile" = Hồ sơ cá nhân của chính chủ sân (họ tên, SĐT, khu vực, avatar);
  // trước đây thiếu tab này nên chủ sân không có chỗ sửa thông tin cá nhân.
  const OWNER_TABS = [...OWNER_MANAGE_TABS, "community", "matchmaking", "profile", "tournaments"];
 // Tab chỉ dành cho ORGANIZER hoặc người có quyền điều hành giải
 const ORGANIZER_TABS = ["organizer"];
 // Tab yêu cầu đăng nhập (bất kỳ vai trò nào cũng phải có tài khoản)
 const AUTH_REQUIRED_TABS = ["my-activities", "profile", "membership"];

 // Role Guard: Tự động điều hướng và bảo vệ phân quyền nhất quán khi role thay đổi
 React.useEffect(() => {
if (!currentUser) {
  // Đang xác thực phiên (đọc cache + gọi /auth/me): chưa kết luận được là khách
  // hay người dùng. Nếu chặn tab lúc này thì deep-link ?tab=organizer (hay ?tab=admin)
  // bị đẩy về "booking" trước khi AuthContext kịp set user.
  if (authLoading) return;
  // Khách chưa đăng nhập: chỉ chặn tab thật sự cần đăng nhập.
  // PHẢI dùng OWNER_MANAGE_TABS (khớp với handleTabChange), KHÔNG dùng
  // OWNER_TABS — vì OWNER_TABS còn chứa "community" và "matchmaking" là những
  // tab khách vẫn được xem. Trước đây dùng nhầm OWNER_TABS khiến effect này
  // reset ngay lập tức về "booking", bấm Chợ Kèo / Cộng Đồng trên bottom nav
  // không ăn được.
  if ([...OWNER_MANAGE_TABS, ...ORGANIZER_TABS, ...AUTH_REQUIRED_TABS].includes(activeTab)) {
  setActiveTab("booking");
  }
  return;
  }

  // PLAYER mới đăng ký: bắt hoàn tất trang "Khởi tạo hồ sơ cầu thủ" trước khi dùng app
 if (currentUser.role === "PLAYER" && currentUser.profileCompleted === false && !isPlayerSetupSkipped(currentUser.email || "")) {
  // Điều hướng client (không reload cả trang) để giữ nguyên phiên đã đăng nhập,
  // tránh phải gọi lại /auth/me và chờ mạng — trước đây dùng window.location.assign
  // nên phải nạp lại toàn bộ trang rồi mới hiện được form.
  router.replace("/player-setup");
  return;
  }

 if (currentUser.role === "OWNER") {
 // CHỦ SÂN: Nếu là chủ sân mới (chưa tạo sân) thì giữ ở onboarding
 if (currentUser.role === "OWNER" && currentUser.profileCompleted === false && activeTab !== "owner-onboarding") {
 setActiveTab("owner-onboarding");
 // Chu san cung to chuc giai tai cum san cua ho -> cho phep tab "organizer"
 // (Navbar da co nut mo tab nay cho OWNER).
      } else if (!OWNER_TABS.includes(activeTab) && !ORGANIZER_TABS.includes(activeTab)) {
        setActiveTab("admin");
        if (typeof window !== "undefined") {
          sessionStorage.setItem("turfzone_active_tab", "admin");
          const url = new URL(window.location.href);
          url.searchParams.set("tab", "admin");
          window.history.replaceState({ tab: "admin" }, "", url.toString());
        }
      }
 } else if (currentUser.role === "PLAYER") {
 // CẦU THỦ: Cấm vào trang quản lý sân & điều hành giải (của OWNER/ORGANIZER)
  // handleTabChange chan ca tab quan ly san cua Chu san VA tab dieu hanh giai cua BTC,
  // nen auto-guard cung phai chan ca hai. Truoc day chi chan OWNER_MANAGE_TABS,
  // nen mo ?tab=organizer lot vao giao dien BTC roi moi API deu 403.
  if ([...OWNER_MANAGE_TABS, ...ORGANIZER_TABS].includes(activeTab)) {
 setActiveTab("booking");
 }
 } else if (currentUser.role === "ORGANIZER") {
 // BAN TỔ CHỨC: Cấm vào trang đặt sân của Cầu thủ và bảng quản lý sân của Chủ sân -> về thẳng Điều Hành Giải Đấu
 const allowedOrganizerTabs = ["organizer", "tournaments", "community", "profile"];
 if (!allowedOrganizerTabs.includes(activeTab)) {
   setActiveTab("organizer");
   if (typeof window !== "undefined") {
     sessionStorage.setItem("turfzone_active_tab", "organizer");
     const url = new URL(window.location.href);
     url.searchParams.set("tab", "organizer");
     window.history.replaceState({ tab: "organizer" }, "", url.toString());
   }
 }
} else if (currentUser.role === "ADMIN") {
  // SUPER ADMIN: được phép xem trang chủ như mọi tài khoản khác (nút quản trị nằm
  // trên Navbar). Trước đây bị đẩy cứng về /admin -> vòng lặp, không về tới trang chủ được.
 }
 }, [currentUser, activeTab, authLoading]);

const handleBackToHome = () => {
  handleTabChange(getDefaultHomeTab(currentUser?.role));
};

const handleTabChange = (newTab: string, tournamentId?: number | null) => {
  // SUPER ADMIN: được duyệt các khu vực của trang chủ như mọi tài khoản khác.
  // (Trước đây bị chặn cứng + đẩy về /admin khiến admin không về tới trang chủ được.)

  // ================================================================
  // GUARD 1: PLAYER mới đăng ký — bắt hoàn tất trang khởi tạo hồ sơ cầu thủ
  // ================================================================
  if (
  currentUser?.role === "PLAYER" &&
  currentUser.profileCompleted === false &&
  !isPlayerSetupSkipped(currentUser.email || "")
  ) {
  router.replace("/player-setup");
  return;
  }

 // ================================================================
 // GUARD 1: OWNER (Chủ Sân) - Không được vào khu vực Cầu Thủ
 // ================================================================
 if (currentUser?.role === "OWNER") {
 // Chu san duoc vao tab "organizer" (to chuc giai tai cum san cua ho) - Navbar
 // da co nut mo tab nay cho OWNER.
 if (!OWNER_TABS.includes(newTab) && !ORGANIZER_TABS.includes(newTab)) {
  showRoleWarning("⚠️ Tài khoản Chủ Sân không thể truy cập khu vực Cầu Thủ. Vui lòng dùng Bảng Điều Hành hoặc Cộng đồng & Nhắn tin.");
 setActiveTab(currentUser.role === "OWNER" && currentUser.profileCompleted === false ? "owner-onboarding" : "admin");
 return;
 }
 }

 // ================================================================
 // GUARD 2: PLAYER (Cầu Thủ) - Không được vào khu quản lý sân OWNER
 // ================================================================
 if (currentUser?.role === "PLAYER") {
  if (OWNER_MANAGE_TABS.includes(newTab)) {
 showRoleWarning("🚫 Truy cập bị từ chối: Tài khoản Cầu Thủ không có quyền vào Bảng Quản Lý Cụm Sân & Doanh Thu.");
 setActiveTab("booking");
 return;
 }
 // Cầu Thủ cũng không được vào tab điều hành giải (chỉ dành ORGANIZER)
 if (ORGANIZER_TABS.includes(newTab)) {
 showRoleWarning("🚫 Tab Điều Hành Giải Đấu chỉ dành cho Ban Tổ Chức có xác thực. Liên hệ quản trị để nâng cấp quyền Tổ Chức.");
 setActiveTab("tournaments");
 return;
 }
 }

 // ================================================================
 // GUARD 3: ORGANIZER (Ban Tổ Chức) - Không được vào khu Chủ Sân hoặc Đặt Sân Cầu Thủ
 // ================================================================
 if (currentUser?.role === "ORGANIZER") {
  if (OWNER_MANAGE_TABS.includes(newTab)) {
    showRoleWarning("🚫 Tài khoản Ban Tổ Chức không có quyền vào Bảng Quản Lý Cụm Sân. Chức năng này chỉ dành cho Chủ Sân (OWNER).");
    setActiveTab("organizer");
    return;
  }
  if (!["organizer", "tournaments", "community", "profile"].includes(newTab)) {
    setActiveTab("organizer");
    if (typeof window !== "undefined") {
      sessionStorage.setItem("turfzone_active_tab", "organizer");
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "organizer");
      window.history.replaceState({ tab: "organizer" }, "", url.toString());
    }
    return;
  }
 }

 // ================================================================
 // GUARD 4: KHÁCH CHƯA ĐĂNG NHẬP
 // ================================================================
 if (!currentUser) {
  // 4a. Khu quản lý riêng của Chủ Sân => Yêu cầu đăng nhập OWNER
  if (OWNER_MANAGE_TABS.includes(newTab)) {
 setPendingTab(newTab);
 showRoleWarning("🔒 Vui lòng đăng nhập với vai trò Chủ Sân để truy cập Bảng Quản Lý!");
 handleOpenAuth("login", "OWNER");
 return;
 }
 // 4b. Tab điều hành giải => Yêu cầu đăng nhập ORGANIZER
 if (ORGANIZER_TABS.includes(newTab)) {
 setPendingTab(newTab);
 showRoleWarning("🔒 Chức năng Điều Hành Giải Đấu yêu cầu tài khoản Ban Tổ Chức. Vui lòng đăng nhập!");
 handleOpenAuth("login", "ORGANIZER");
 return;
 }
 // 4c. Tab yêu cầu đăng nhập chung => Yêu cầu đăng nhập PLAYER
 if (AUTH_REQUIRED_TABS.includes(newTab)) {
 setPendingTab(newTab);
 showRoleWarning("🔒 Vui lòng đăng nhập để sử dụng chức năng này!");
 handleOpenAuth("login", "PLAYER");
 return;
 }
 }

  // Xử lý khi người dùng bấm lại tab hiện tại
  if (newTab === activeTab) {
    if (newTab === "tournaments") {
      if (tournamentId !== undefined) {
        setTargetTournamentId(tournamentId);
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          if (tournamentId) url.searchParams.set("tournamentId", String(tournamentId));
          else url.searchParams.delete("tournamentId");
          window.history.replaceState({ tab: "tournaments" }, "", url.toString());
        }
      } else {
        // Bấm lại chữ "Giải Đấu" từ thanh điều hướng khi đang xem nhánh đấu:
        // Đưa ngay về danh sách tổng quan các giải đấu
        setTargetTournamentId(null);
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.delete("tournamentId");
          window.history.replaceState({ tab: "tournaments" }, "", url.toString());
        }
      }
    }
    return;
  }

  // Khi chuyển sang tab mới:
  // Nếu chuyển sang "tournaments" mà không có tournamentId chỉ định cụ thể,
  // luôn xóa targetTournamentId về null để hiển thị Danh Sách Giải Đấu thay vì mở nhánh đấu cũ.
  if (newTab === "tournaments") {
    if (tournamentId !== undefined) {
      setTargetTournamentId(tournamentId);
    } else {
      setTargetTournamentId(null);
    }
  } else {
    setTargetTournamentId(null);
  }

  // Bật vòng xoay loading, giữ tối thiểu 1s để không thấy màn hình nhảy loè
  hasNavigatedRef.current = true;
  setIsTabChanging(true);
  const startedAt = Date.now();
  setTimeout(() => {
    setActiveTab(newTab);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("turfzone_active_tab", newTab);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", newTab);
      if ((newTab === "tournaments" || newTab === "organizer") && tournamentId) {
        url.searchParams.set("tournamentId", String(tournamentId));
      } else {
        url.searchParams.delete("tournamentId");
      }
      window.history.pushState({ tab: newTab }, "", url.toString());
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(0, MIN_TAB_LOADING_MS - elapsed);
    setTimeout(() => {
      setIsTabChanging(false);
    }, remaining);
  }, 280);
  };

 const handleOpenAuth = (
 mode: "login" | "register",
 role: "PLAYER" | "OWNER" | "ORGANIZER" = "PLAYER"
 ) => {
 if (mode === "register") {
 router.push("/register");
 return;
 }
 setAuthMode(mode);
 setAuthRole(role);
 setIsAuthOpen(true);
 };

 const handleLoginSuccess = (userData: any) => {
 setLocalUser(userData);
    // Xóa sạch query param pitchId trên URL khi đăng nhập để luôn về danh sách tổng quan
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("pitchId")) {
        url.searchParams.delete("pitchId");
        window.history.replaceState({ tab: "booking" }, "", url.toString());
      }
    }

 // Nếu có pendingTab (tab người dùng đang cố vào trước khi bị redirect đăng nhập)
 // => Kiểm tra xem vai trò mới có đủ quyền truy cập pendingTab không
 if (pendingTab) {
 const savedPending = pendingTab;
 setPendingTab(null);

 const ownerTabs = ["admin", "owner-onboarding", "multi-sport"];
 const organizerTabs = ["organizer"];
 const authRequiredTabs = ["my-activities", "profile", "team-management", "membership"];

 const canAccess =
 (ownerTabs.includes(savedPending) && userData?.role === "OWNER") ||
 (organizerTabs.includes(savedPending) && userData?.role === "ORGANIZER") ||
 (authRequiredTabs.includes(savedPending) && userData?.role === "PLAYER") ||
 // PLAYER cũng có thể vào các tab thông thường
 (!ownerTabs.includes(savedPending) && !organizerTabs.includes(savedPending) && userData?.role === "PLAYER");

 if (canAccess) {
 setActiveTab(savedPending);
 return;
 }
 }

 // Routing mặc định theo vai trò
 if (userData?.role === "ADMIN") {
   window.location.assign("/admin");
 } else if (userData?.role === "OWNER") {
   const target = userData?.profileCompleted === false ? "owner-onboarding" : "admin";
   setActiveTab(target);
   if (typeof window !== "undefined") {
     sessionStorage.setItem("turfzone_active_tab", target);
     const url = new URL(window.location.href);
     url.searchParams.set("tab", target);
     window.history.replaceState({ tab: target }, "", url.toString());
   }
 } else if (userData?.role === "ORGANIZER") {
   setActiveTab("organizer");
   if (typeof window !== "undefined") {
     sessionStorage.setItem("turfzone_active_tab", "organizer");
     const url = new URL(window.location.href);
     url.searchParams.set("tab", "organizer");
     window.history.replaceState({ tab: "organizer" }, "", url.toString());
   }
 } else {
   setActiveTab("booking");
   if (typeof window !== "undefined") {
     sessionStorage.setItem("turfzone_active_tab", "booking");
     const url = new URL(window.location.href);
     url.searchParams.set("tab", "booking");
     window.history.replaceState({ tab: "booking" }, "", url.toString());
   }
 }
 };
  const handleOpenTournament = React.useCallback((id: number) => {
    handleTabChange("tournaments", id);
  }, [handleTabChange]);

  const handleLogout = () => {
    authLogout();
    setLocalUser(null);
    setPendingTab(null);
    setRoleWarning(null);
    setAuthRole("PLAYER");

    if (typeof window !== "undefined") {
      // 1. Xóa sạch tab cũ của role trong sessionStorage
      sessionStorage.removeItem("turfzone_active_tab");

      // 2. Xóa sạch query parameters trên URL (như ?tab=organizer, ?tab=admin, ?pitchId...)
      // Đưa URL trên trình duyệt về trang chủ sạch sẽ: window.location.pathname ("/")
      const cleanUrl = window.location.pathname || "/";
      window.history.replaceState({ tab: "booking" }, "", cleanUrl);
    }

    // 3. Reset activeTab về tab mặc định của khách ("booking")
    setActiveTab("booking");
  };

 const { roleKey, roleCfg, effectiveAccent } = useRoleUi(currentUser?.role);

 // Thanh điều hướng dưới mobile hiển thị cho khách / Cầu thủ / Ban tổ chức
 const showBottomNav = currentUser?.role !== "OWNER" && currentUser?.role !== "ADMIN" && config.microUi.showMobileBottomNav;

 return (
 <div
   className="min-h-screen bg-slate-50 text-slate-900 flex flex-col selection:bg-[#0369a1] selection:text-white relative transition-colors duration-300"
   style={{
     backgroundColor: config.theme.pageBackground || "#f8fafc",
     fontSize: config.theme.fontSizeScale || "14px",
   }}
 >
{/* Báo toàn cục khi mất kết nối máy chủ + thông báo đã kết nối lại */}
<BackendStatusBanner />
<BackendRestoredToast />
{/* Vòng xoay loading toàn trang khi chuyển tab/trạng thái (tối thiểu 1s) */}
  {isTabChanging && (
  <>
  <div className="fixed top-0 left-0 right-0 h-1 bg-[#0369a1] z-50 animate-top-loader stadium-shadow" />
  <div className="fixed inset-0 z-[45] flex items-center justify-center bg-slate-50/70 backdrop-blur-[2px] animate-fade-in">
  <PageSpinner size="lg" sub="Đang chuyển trang…" />
  </div>
  </>
  )}

 {/* Top Navbar */}
 <Navbar
 activeTab={activeTab}
 setActiveTab={handleTabChange}
 user={currentUser}
 onOpenAuth={handleOpenAuth}
 onLogout={handleLogout}
 onOpenTournament={handleOpenTournament}
 />

 {/* Toast Cảnh Báo Phân Quyền Vai Trò - Kích thước lớn dễ nhìn */}
 {roleWarning && (
 <div className="fixed top-20 inset-x-4 sm:inset-x-auto sm:right-6 z-50 flex items-center space-x-4 bg-slate-900/98 text-white px-6 py-4 rounded-2xl shadow-2xl border-2 border-rose-500 animate-fade-in-up sm:max-w-lg ">
 <ShieldAlert className="w-6 h-6 text-rose-400 shrink-0 animate-pulse" />
 <span className="text-sm font-bold leading-relaxed">{roleWarning}</span>
 <button 
 type="button" 
 onClick={() => setRoleWarning(null)} 
 className="p-1.5 text-slate-500 hover:text-white rounded-lg transition-colors cursor-pointer"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 )}

 {/* Main Content Body */}
 <main
   className={`flex-1 max-w-[1720px] w-full mx-auto px-3 sm:px-6 xl:px-8 2xl:px-[50px] pb-12 lg:pb-14 space-y-5 sm:space-y-12 pt-3 sm:pt-5 ${showBottomNav ? "pb-28 lg:pb-14" : ""}`}
   style={{ maxWidth: config.theme.containerWidth || "1720px" }}
 >
  {/* Thẻ thông báo riêng theo Role (Admin xuất bản cho đúng Role đang đăng nhập) */}
  {roleCfg.spotlight.enabled && (roleCfg.spotlight.title || roleCfg.spotlight.message) && (
    <div
      className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
        roleCfg.spotlight.tone === "warning"
          ? "bg-amber-50 border-amber-200 text-amber-950"
          : roleCfg.spotlight.tone === "success"
          ? "bg-emerald-50 border-emerald-200 text-emerald-950"
          : "bg-sky-50 border-sky-200 text-slate-900"
      }`}
    >
      <div className="space-y-0.5">
        {roleCfg.spotlight.title && (
          <p className="text-[14px] font-black">{roleCfg.spotlight.title}</p>
        )}
        {roleCfg.spotlight.message && (
          <p className="text-[13px] opacity-90 font-medium">{roleCfg.spotlight.message}</p>
        )}
      </div>
      {roleCfg.spotlight.ctaText && (
        <button
          type="button"
          onClick={() => {
            if (roleCfg.spotlight.ctaUrl) {
              window.location.assign(roleCfg.spotlight.ctaUrl);
            }
          }}
          style={{ backgroundColor: effectiveAccent }}
          className="shrink-0 px-4 py-2 rounded-xl text-white text-[13px] font-bold cursor-pointer hover:opacity-90"
        >
          {roleCfg.spotlight.ctaText}
        </button>
      )}
    </div>
  )}
  {/* AnimatePresence đã bỏ: exit animation treo khi đổi tab (motion.div cũ không được gỡ -> 2 nội dung chồng nhau, đọc sai trạng thái). Giữ animation khi vào tab. */}
  <MotionConfig reducedMotion={config.theme.enableAnimations ? "never" : "always"}>
 <motion.div
 key={activeTab}
 initial={hasNavigatedRef.current ? { opacity: 0, y: 16 } : false}
 animate={{ opacity: 1, y: 0 }}
 transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
 >
  {/* Biểu ngữ Chế Độ Khách Khám Phá khi chưa đăng nhập ở các tab khác Landing Page */}
  {config.sections.showGuestBanner && !currentUser && activeTab !== "home" && activeTab !== "landing" && (
    <GuestFeatureBanner
      currentTab={activeTab}
      onOpenAuth={handleOpenAuth}
    />
  )}

 {(activeTab === "home" || activeTab === "landing") && (() => {
  const activePromoBanners = config.banners.promoBanners.filter((b) => {
    if (!b.enabled) return false;
    if (!b.targetRoles || b.targetRoles.length === 0) return true;
    return b.targetRoles.includes(roleKey);
  });
  const promoBlock = activePromoBanners.length > 0 ? (
    <div className="space-y-4">
      {activePromoBanners.map((banner) => {
        const styleMap = {
          navy: "bg-[#0f172a] text-white border-slate-800",
          sky: "bg-sky-50 text-slate-900 border-sky-200",
          emerald: "bg-emerald-900 text-white border-emerald-800",
          amber: "bg-amber-50 text-slate-900 border-amber-200",
        };
        const cls = styleMap[banner.bgStyle] || styleMap.navy;
        return (
          <div
            key={banner.id}
            className={`relative overflow-hidden border p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs ${cls}`}
            style={{
              borderRadius: config.theme.borderRadius || "16px",
              ...(banner.imageUrl
                ? {
                    backgroundImage: `linear-gradient(to right, rgba(15,23,42,0.88), rgba(15,23,42,0.65)), url(${banner.imageUrl})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    color: "#ffffff",
                  }
                : {}),
            }}
          >
            <div className="space-y-1.5 max-w-2xl">
              {banner.badge && (
                <span className="inline-block px-3 py-0.5 rounded-full bg-white/15 border border-white/25 text-[13px] font-bold">
                  {banner.badge}
                </span>
              )}
              <h2 className="text-lg sm:text-2xl font-black leading-snug">
                {banner.title}
              </h2>
              {banner.subtitle && (
                <p className="text-[14px] opacity-90 font-medium">{banner.subtitle}</p>
              )}
            </div>
            {banner.ctaText && (
              <a
                href={banner.ctaUrl || "/?tab=booking"}
                style={{ backgroundColor: config.theme.accentColor || "#0369a1" }}
                className="shrink-0 inline-flex items-center justify-center px-5 py-2.5 rounded-xl hover:opacity-90 text-white text-[14px] font-bold shadow-xs transition-all"
              >
                {banner.ctaText}
              </a>
            )}
          </div>
        );
      })}
    </div>
  ) : null;

  return (
 <div className="space-y-8 sm:space-y-12">
  {config.banners.promoBannerPosition !== "below-hero" && promoBlock}
 <LandingHero 
 onOpenAuth={handleOpenAuth} 
 onNavigateTab={handleTabChange}
 onQuickSearch={(filters) => {
   setBookingQuickFilter(filters);
   handleTabChange("booking");
 }}
 />
  {config.banners.promoBannerPosition === "below-hero" && promoBlock}
 {config.sections.showLandingFeatures && (
 <LandingFeatures
 onExplore={(role) => handleOpenAuth("login", role || "PLAYER")}
 onNavigateTab={handleTabChange}
 />
 )}
 </div>
  );
 })()}

 {activeTab === "booking" && !config.sections.showBookingTab && (
   <div className="py-12 max-w-xl mx-auto text-center space-y-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
     <h2 className="text-xl font-black text-slate-900">Phân hệ Đặt Sân đang tạm ẩn</h2>
     <p className="text-[14px] text-slate-500">Ban Quản Trị đang bảo trì hoặc nâng cấp phân hệ này. Vui lòng quay lại sau.</p>
     <button type="button" onClick={handleBackToHome} className="px-5 py-2.5 rounded-xl bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer">Về Trang Chủ</button>
   </div>
 )}

 {activeTab === "booking" && config.sections.showBookingTab && (
 currentUser?.role === "OWNER" ? (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-[#0369a1]/10 text-[#0b4f6c] mx-auto flex items-center justify-center">
 <ShieldCheck className="w-8 h-8 text-emerald-500" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900 ">
 Không Gian Dành Cho Cầu Thủ Đặt Sân
 </h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Bạn đang đăng nhập bằng tài khoản <strong>Chủ Sân ({currentUser.fullName || currentUser.name})</strong>. Chức năng tìm kiếm và cọc sân này dành riêng cho Cầu Thủ. Vui lòng chuyển sang Bảng Điều Hành để quản lý cụm sân và theo dõi doanh thu.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleTabChange("admin")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Chuyển Sang Bảng Điều Hành Cụm Sân →
 </button>
 </div>
 ) : currentUser?.role === "ORGANIZER" ? (
 <TournamentOrganizerPortal
   user={currentUser}
   onNavigateTab={handleTabChange}
   onStartDm={handleStartDm}
   onOpenTournamentChat={handleOpenTournamentChat}
   onOpenBracket={(id) => {
     handleTabChange("tournaments", id ? Number(id) : null);
   }}
 />
 ) : (
 <PitchSearch
 user={currentUser}
 onOpenAuth={handleOpenAuth}
 initialQuickFilter={bookingQuickFilter}
 />
 )
 )}

 {activeTab === "owner-onboarding" && (
 <StadiumOwnerOnboarding
 onComplete={() => {
 if (currentUser) {
 // Đã tạo cụm sân -> backend đặt profileCompleted = true. Cập nhật lại hồ sơ
 // để không bị ép vào lại trang khởi tạo.
 setLocalUser((prev: any) => ({ ...prev, profileCompleted: true, isNewOwner: false }));
 }
 handleTabChange("admin");
 }}
 onBackToHome={handleBackToHome}
 />
 )}

 {activeTab === "multi-sport" && (
 <MultiSportArena
 user={currentUser}
 onNavigateToBooking={handleBackToHome}
 onNavigateToChokego={() => handleTabChange("community")}
 />
 )}

 {activeTab === "tournaments" && (
            config.sections.showTournamentsTab ? (
            <TournamentLeaderboard
              user={currentUser}
              initialTournamentId={targetTournamentId}
              onBackToHome={handleBackToHome}
              onRequestLogin={() => handleOpenAuth("login", "PLAYER")}
            />
            ) : (
              <div className="py-12 max-w-xl mx-auto text-center space-y-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                <h2 className="text-xl font-black text-slate-900">Phân hệ Giải Đấu đang tạm ẩn</h2>
                <p className="text-[14px] text-slate-500">Ban Quản Trị đang bảo trì hoặc nâng cấp phân hệ này. Vui lòng quay lại sau.</p>
                <button type="button" onClick={handleBackToHome} className="px-5 py-2.5 rounded-xl bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer">Về Trang Chủ</button>
              </div>
            )
          )}

 {activeTab === "matchmaking" && (
  config.sections.showMatchmakingTab ? (
  <MatchmakingMarketplace user={currentUser} onOpenAuth={handleOpenAuth} />
  ) : (
    <div className="py-12 max-w-xl mx-auto text-center space-y-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
      <h2 className="text-xl font-black text-slate-900">Phân hệ Chợ Kèo đang tạm ẩn</h2>
      <p className="text-[14px] text-slate-500">Ban Quản Trị đang bảo trì hoặc nâng cấp phân hệ này. Vui lòng quay lại sau.</p>
      <button type="button" onClick={handleBackToHome} className="px-5 py-2.5 rounded-xl bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer">Về Trang Chủ</button>
    </div>
  )
  )}

{activeTab === "community" && (
  config.sections.showCommunityTab ? (
  <CommunityHub user={currentUser} onOpenAuth={handleOpenAuth} onNavigateTab={handleTabChange} initialDmPartner={pendingDmPartner} initialChannel={pendingChannel} />
  ) : (
    <div className="py-12 max-w-xl mx-auto text-center space-y-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
      <h2 className="text-xl font-black text-slate-900">Phân hệ Cộng Đồng đang tạm ẩn</h2>
      <p className="text-[14px] text-slate-500">Ban Quản Trị đang bảo trì hoặc nâng cấp phân hệ này. Vui lòng quay lại sau.</p>
      <button type="button" onClick={handleBackToHome} className="px-5 py-2.5 rounded-xl bg-[#0369a1] text-white text-[14px] font-bold cursor-pointer">Về Trang Chủ</button>
    </div>
  )
 )}

 {(activeTab === "team-management" || activeTab === "club") && (
 currentUser ? (
 <TeamClubManagement
 user={currentUser}
 onBackToHome={handleBackToHome}
 onNavigateTab={handleTabChange}
 />
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-amber-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-amber-700" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🔒 Yêu Cầu Đăng Nhập</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Đăng nhập để quản lý đội bóng, thành viên và lịch thi đấu của CLB.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "PLAYER")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Đăng Nhập Ngay
 </button>
 </div>
 )
 )}

 {activeTab === "admin" && (
 currentUser?.role === "OWNER" ? (
 <AdminDashboard
 onBackToHome={() => handleTabChange("admin")}
 onNavigateTab={handleTabChange}
 onStartDm={handleStartDm}
 />
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-rose-500/10 text-rose-600 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-rose-600" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900 ">
 Truy Cập Bị Từ Chối (403 Forbidden)
 </h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Trang Bảng Điều Hành và Quản Lý Doanh Thu chỉ dành riêng cho tài khoản <strong>Chủ Sân</strong>. Tài khoản Cầu Thủ hoặc khách chưa đăng nhập không có quyền truy cập khu vực này.
 </p>
 </div>
 <div className="flex items-center justify-center space-x-3 pt-2">
 <button
 type="button"
 onClick={() => handleTabChange("booking")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Quay Lại Trang Tìm Sân Bóng
 </button>
 {!currentUser && (
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "OWNER")}
 className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[14px] transition-all cursor-pointer"
 >
 Đăng Nhập Chủ Sân
 </button>
 )}
 </div>
 </div>
 )
 )}

 {(activeTab === "my-activities" || activeTab === "schedule") && (
 currentUser ? (
 <ActivitySchedule
                user={currentUser}
                onBackToHome={handleBackToHome}
                onNavigateTab={handleTabChange}
                onOpenBracket={(id) => {
                  handleTabChange("tournaments", id ? Number(id) : null);
                }}
              />
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-amber-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-amber-700" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🔒 Yêu Cầu Đăng Nhập</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Vui lòng đăng nhập để xem lịch thi đấu và hoạt động của bạn.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "PLAYER")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Đăng Nhập Ngay
 </button>
 </div>
 )
 )}

 {activeTab === "profile" && (
 currentUser ? (
 (currentUser.role === "OWNER" || currentUser.role === "ORGANIZER") ? (
 // Chủ sân & Ban tổ chức dùng trang hồ sơ quản lý riêng, không hiển thị phong độ/thể chất cầu thủ
 <OwnerProfileConsole
 user={currentUser}
 onOpenAuth={handleOpenAuth}
 onNavigateTab={handleTabChange}
 />
 ) : (
 <PlayerProfileConsole 
 user={currentUser}
 onOpenAuth={handleOpenAuth}
 onBackToHome={handleBackToHome} 
 onNavigateTab={handleTabChange}
 />
 )
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-amber-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-amber-700" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🔒 Yêu Cầu Đăng Nhập</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Đăng nhập để xem và quản lý hồ sơ cầu thủ, phong độ và thành tích thi đấu.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "PLAYER")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Đăng Nhập Ngay
 </button>
 </div>
 )
 )}

 {activeTab === "organizer" && (
            (currentUser?.role === "ORGANIZER" || currentUser?.role === "OWNER") ? (
              <TournamentOrganizerPortal
                user={currentUser}
                onNavigateTab={handleTabChange}
                onStartDm={handleStartDm}
                onOpenTournamentChat={handleOpenTournamentChat}
                onOpenBracket={(id) => {
                  handleTabChange("tournaments", id ? Number(id) : null);
                }}
              />
            ) : currentUser ? (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-rose-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-rose-600" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🚫 Truy Cập Bị Từ Chối</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Khu vực Điều Hành Giải Đấu chỉ dành cho tài khoản <strong>Ban Tổ Chức</strong>. Liên hệ quản trị để được nâng cấp quyền điều hành.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleTabChange("tournaments")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Xem Trang Giải Đấu Cộng Đồng
 </button>
 </div>
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-amber-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-amber-700" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🔒 Yêu Cầu Đăng Nhập với Tài Khoản Ban Tổ Chức</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Chức năng Điều Hành Giải Đấu yêu cầu tài khoản <strong>Ban Tổ Chức</strong> có xác thực.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "ORGANIZER")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Đăng Nhập Ban Tổ Chức
 </button>
 </div>
 )
 )}

 {activeTab === "membership" && (
 currentUser ? (
 <MemberCardPortal 
 user={currentUser}
 onBackToHome={handleBackToHome} 
 onNavigateTab={handleTabChange}
 />
 ) : (
 <div className="py-10 sm:py-24 max-w-xl mx-auto text-center space-y-5 bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xl animate-fade-in">
 <div className="w-16 h-16 rounded-2xl bg-amber-500/10 mx-auto flex items-center justify-center">
 <ShieldAlert className="w-8 h-8 text-amber-700" />
 </div>
 <div className="space-y-2">
 <h2 className="text-xl sm:text-2xl font-black text-slate-900">🔒 Yêu Cầu Đăng Nhập</h2>
 <p className="text-[14px] sm:text-sm text-slate-500 leading-relaxed">
 Đăng nhập để xem và quản lý Thẻ Hội Viên, ưu đãi và điểm tích lũy của bạn.
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleOpenAuth("login", "PLAYER")}
 className="px-6 py-3 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-black text-sm shadow-lg transition-all active:scale-95 cursor-pointer"
 >
 Đăng Nhập Ngay
 </button>
 </div>
 )
 )}
 </motion.div>
  </MotionConfig>
 </main>

 {/* Auth Modal (Login / Register) */}
 <AuthModal
 isOpen={isAuthOpen}
 initialMode={authMode}
 initialRole={authRole}
 onClose={() => setIsAuthOpen(false)}
 onLoginSuccess={handleLoginSuccess}
 />

 {/* Footer động do Admin quản lý */}
 <SiteFooter showBottomNav={showBottomNav} onNavigateTab={handleTabChange} />
 </div>
 );
}
