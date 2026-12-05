import { API_BASE_URL, apiRequest, fetchWithTimeout } from "@/lib/api";

export type RoleKey = "GUEST" | "PLAYER" | "OWNER" | "ORGANIZER";

export interface PromoBannerItem {
  id: string;
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  imageUrl?: string;
  ctaText: string;
  ctaUrl: string;
  bgStyle: "navy" | "sky" | "emerald" | "amber";
  targetRoles?: RoleKey[];
}

export interface RoleSpecificConfig {
  themeOverride: {
    accentColor: string; // "" = kế thừa màu chung toàn sàn
    navbarStyle: "inherit" | "white" | "glass" | "dark";
  };
  maintenance: {
    enabled: boolean;
    message: string;
  };
  customTicker: {
    enabled: boolean;
    badge: string;
    message: string;
  };
  spotlight: {
    enabled: boolean;
    tone: "info" | "warning" | "success";
    title: string;
    message: string;
    ctaText: string;
    ctaUrl: string;
  };
}

export interface SiteConfigData {
  theme: {
    brandName: string;
    brandTagline: string;
    logoUrl: string;
    accentColor: string;
    pageBackground: string;
    navbarStyle: "white" | "glass" | "dark";
    borderRadius: "8px" | "16px" | "24px";
    containerWidth: "1440px" | "1720px" | "100%";
    fontSizeScale: "13px" | "14px" | "15px";
    density: "compact" | "normal";
    enableAnimations: boolean;
    showAiAssistant: boolean;
    hotline: string;
    contactEmail: string;
  };
  microUi: {
    browserTabTitle: string;
    loginBtnText: string;
    registerBtnText: string;
    aiAssistantLabel: string;
    aiAssistantPosition: "right" | "left";
    showNotificationBell: boolean;
    showChatBadge: boolean;
    showUserAvatar: boolean;
    showEloBadge: boolean;
    showMobileBottomNav: boolean;
    showPitchPrice: boolean;
    showPitchRating: boolean;
    showPitchFavorite: boolean;
    showPitchAddress: boolean;
    showPitchPhone: boolean;
    showPitchMapBtn: boolean;
    showPitchQuickSlots: boolean;
    showPitchAmenities: boolean;
    showPitchDistance: boolean;
    showPitchAiTag: boolean;
    pitchBookBtnText: string;
    pitchQuickCommitText: string;
    pitchesPerPage: 6 | 8 | 12;
    heroAreaLabel: string;
    heroTypeLabel: string;
    heroTimeLabel: string;
    showMatchmakingSosBtn: boolean;
    showMatchmakingZaloBtn: boolean;
    showMatchmakingElo: boolean;
    showTournamentPrize: boolean;
    showTournamentTeamCount: boolean;
    showTournamentTeamList: boolean;
    showTournamentEntryFee: boolean;
    showTournamentJoinMode: boolean;
    showChatPrivateToggle: boolean;
    showChatPinnedBar: boolean;
  };
  navbarLabels: {
    home: string;
    booking: string;
    matchmaking: string;
    tournaments: string;
    community: string;
  };
  banners: {
    maintenance: {
      enabled: boolean;
      message: string;
    };
    ticker: {
      enabled: boolean;
      overrideAutoTournament: boolean;
      badge: string;
      badgeColor: "blue" | "emerald" | "amber" | "rose";
      message: string;
      linkText: string;
      linkUrl: string;
    };
    promoBannerPosition: "above-hero" | "below-hero";
    promoBanners: PromoBannerItem[];
  };
  hero: {
    enabled: boolean;
    badgeText: string;
    title: string;
    highlightTitle: string;
    subtitle: string;
    bannerImageUrl: string;
    overlayOpacity: number;
    showQuickSearch: boolean;
    showStatsBar: boolean;
    searchBtnText: string;
  };
  featuresSection: {
    pitchesTitle: string;
    pitchesSubtitle: string;
    pitchesLimit: 3 | 6 | 9;
  };
  featuresCta: {
    badgeText: string;
    title: string;
    subtitle: string;
    primaryBtnText: string;
    secondaryBtnText: string;
  };
  footer: {
    enabled: boolean;
    description: string;
    address: string;
    copyrightText: string;
    facebookUrl: string;
    zaloUrl: string;
    tiktokUrl: string;
    termsText: string;
    refundPolicyText: string;
  };
  sections: {
    showLiveStatusBar: boolean;
    showHeroMap: boolean;
    showLandingFeatures: boolean;
    showFeaturesCtaBanner: boolean;
    showGuestBanner: boolean;
    showBookingTab: boolean;
    showMatchmakingTab: boolean;
    showTournamentsTab: boolean;
    showCommunityTab: boolean;
  };
  roles: {
    GUEST: RoleSpecificConfig & {
      canViewPrices: boolean;
      canViewPhone: boolean;
      canViewMap: boolean;
      canViewReviews: boolean;
      guestBannerTitle: string;
    };
    PLAYER: RoleSpecificConfig & {
      defaultTab: "home" | "booking" | "matchmaking";
      canCreateMatch: boolean;
      canAcceptMatch: boolean;
      canJoinTournament: boolean;
      canChat: boolean;
      canSendMedia: boolean;
      canCreateGroup: boolean;
      showClubTab: boolean;
      showMembershipTab: boolean;
    };
    OWNER: RoleSpecificConfig & {
      canEditPrice: boolean;
      showRevenueStats: boolean;
      canCreatePitch: boolean;
      canExportReport: boolean;
      ownerTabs: {
        matrix: boolean;
        pitches: boolean;
        pricing: boolean;
        canteen: boolean;
        reports: boolean;
        multiSport: boolean;
        organizer: boolean;
        community: boolean;
      };
    };
    ORGANIZER: RoleSpecificConfig & {
      canBroadcast: boolean;
      canCreateTournament: boolean;
      canDrawBracket: boolean;
      canEditScore: boolean;
      organizerTabs: {
        bracket: boolean;
        teams: boolean;
        schedule: boolean;
        referees: boolean;
        varLogs: boolean;
        finance: boolean;
        broadcast: boolean;
      };
    };
  };
}

const createDefaultRoleBase = (): RoleSpecificConfig => ({
  themeOverride: {
    accentColor: "",
    navbarStyle: "inherit",
  },
  maintenance: {
    enabled: false,
    message: "Phân hệ dành cho vai trò này đang được bảo trì nâng cấp. Vui lòng quay lại sau ít phút.",
  },
  customTicker: {
    enabled: false,
    badge: "Thông Báo Riêng",
    message: "",
  },
  spotlight: {
    enabled: false,
    tone: "info",
    title: "",
    message: "",
    ctaText: "",
    ctaUrl: "",
  },
});

export const DEFAULT_SITE_CONFIG: SiteConfigData = {
  theme: {
    brandName: "Turfzone",
    brandTagline: "Hệ thống đặt sân & giải đấu bóng đá Đà Nẵng",
    logoUrl: "",
    accentColor: "#0369a1",
    pageBackground: "#f8fafc",
    navbarStyle: "white",
    borderRadius: "16px",
    containerWidth: "1720px",
    fontSizeScale: "14px",
    density: "normal",
    enableAnimations: true,
    showAiAssistant: true,
    hotline: "0905 123 456",
    contactEmail: "support@turfzone.vn",
  },
  microUi: {
    browserTabTitle: "",
    loginBtnText: "Đăng Nhập",
    registerBtnText: "Đăng Ký",
    aiAssistantLabel: "Hỗ trợ",
    aiAssistantPosition: "right",
    showNotificationBell: true,
    showChatBadge: true,
    showUserAvatar: true,
    showEloBadge: true,
    showMobileBottomNav: true,
    showPitchPrice: true,
    showPitchRating: true,
    showPitchFavorite: true,
    showPitchAddress: true,
    showPitchPhone: true,
    showPitchMapBtn: true,
    showPitchQuickSlots: true,
    showPitchAmenities: true,
    showPitchDistance: true,
    showPitchAiTag: true,
    pitchBookBtnText: "Chọn Ca Đặt Sân",
    pitchQuickCommitText: "Giữ ca VietQR",
    pitchesPerPage: 8,
    heroAreaLabel: "Khu vực",
    heroTypeLabel: "Mặt sân",
    heroTimeLabel: "Khung giờ",
    showMatchmakingSosBtn: true,
    showMatchmakingZaloBtn: true,
    showMatchmakingElo: true,
    showTournamentPrize: true,
    showTournamentTeamCount: true,
    showTournamentTeamList: true,
    showTournamentEntryFee: true,
    showTournamentJoinMode: true,
    showChatPrivateToggle: true,
    showChatPinnedBar: true,
  },
  navbarLabels: {
    home: "Trang chủ",
    booking: "Đặt sân",
    matchmaking: "Chợ kèo",
    tournaments: "Giải đấu",
    community: "Cộng đồng",
  },
  banners: {
    maintenance: {
      enabled: false,
      message:
        "Hệ thống TurfZone đang tiến hành bảo trì nâng cấp định kỳ máy chủ. Vui lòng quay lại sau ít phút!",
    },
    ticker: {
      enabled: true,
      overrideAutoTournament: false,
      badge: "Thông Báo Sàn",
      badgeColor: "blue",
      message:
        "TurfZone mở cổng đặt sân trực tuyến 24/7 • Giữ chỗ tức thì qua VietQR • Chính sách hỗ trợ dời lịch & hoàn cọc 100% khi thời tiết mưa bão!",
      linkText: "Xem Giải Đấu",
      linkUrl: "/?tab=tournaments",
    },
    promoBannerPosition: "above-hero",
    promoBanners: [],
  },
  hero: {
    enabled: true,
    badgeText: "Nền tảng đặt sân & tổ chức giải đấu bóng đá Đà Nẵng",
    title: "Đặt Sân Nhanh Chóng,",
    highlightTitle: "Ghép Kèo Tự Động",
    subtitle:
      "Tra cứu ca trống theo thời gian thực, cọc sân an toàn qua VietQR và giao lưu cùng hàng trăm đội bóng phong trào.",
    bannerImageUrl: "",
    overlayOpacity: 85,
    showQuickSearch: true,
    showStatsBar: true,
    searchBtnText: "Tìm Sân",
  },
  featuresSection: {
    pitchesTitle: "Cụm sân đối tác nổi bật",
    pitchesSubtitle:
      "Chọn cụm sân gần khu vực của bạn, xem lịch ca trống và giữ chỗ nhanh qua VietQR.",
    pitchesLimit: 6,
  },
  featuresCta: {
    badgeText: "Sân bóng phủi • Kèo đấu • Giải đấu",
    title: "Sẵn sàng cho trận bóng tiếp theo của bạn?",
    subtitle:
      "Tìm sân trống gần nhất hoặc hợp tác đăng ký quản lý sân cùng Turfzone.",
    primaryBtnText: "Đặt Sân Ngay",
    secondaryBtnText: "Dành Cho Chủ Sân",
  },
  footer: {
    enabled: true,
    description:
      "Nền tảng đặt sân bóng đá cỏ nhân tạo trực tuyến, thanh toán cọc VietQR 24/7, ghép kèo giao hữu và tổ chức giải đấu chuyên nghiệp.",
    address: "Hải Châu, TP. Đà Nẵng",
    copyrightText: "© 2026 Turfzone — Nền tảng kết nối sân bóng đá & giải đấu phong trào.",
    facebookUrl: "https://facebook.com",
    zaloUrl: "https://zalo.me",
    tiktokUrl: "https://tiktok.com",
    termsText:
      "Người đặt sân vui lòng có mặt trước giờ bóng lăn 10 phút, giữ gìn cơ sở vật chất cụm sân và tuân thủ điều lệ giải đấu của Ban Tổ Chức.",
    refundPolicyText:
      "Hoàn cọc 100% hoặc hỗ trợ bảo lưu đổi ca khi thời tiết mưa bão lớn hoặc sự cố hạ tầng từ phía cụm sân; huỷ trước giờ đá tối thiểu 24 giờ được hoàn lại toàn bộ tiền cọc.",
  },
  sections: {
    showLiveStatusBar: true,
    showHeroMap: true,
    showLandingFeatures: true,
    showFeaturesCtaBanner: true,
    showGuestBanner: true,
    showBookingTab: true,
    showMatchmakingTab: true,
    showTournamentsTab: true,
    showCommunityTab: true,
  },
  roles: {
    GUEST: {
      ...createDefaultRoleBase(),
      canViewPrices: true,
      canViewPhone: true,
      canViewMap: true,
      canViewReviews: true,
      guestBannerTitle: "Đăng nhập để mở khoá toàn bộ tính năng đặt sân & ghép kèo",
    },
    PLAYER: {
      ...createDefaultRoleBase(),
      defaultTab: "home",
      canCreateMatch: true,
      canAcceptMatch: true,
      canJoinTournament: true,
      canChat: true,
      canSendMedia: true,
      canCreateGroup: true,
      showClubTab: true,
      showMembershipTab: true,
    },
    OWNER: {
      ...createDefaultRoleBase(),
      canEditPrice: true,
      showRevenueStats: true,
      canCreatePitch: true,
      canExportReport: true,
      ownerTabs: {
        matrix: true,
        pitches: true,
        pricing: true,
        canteen: true,
        reports: true,
        multiSport: true,
        organizer: true,
        community: true,
      },
    },
    ORGANIZER: {
      ...createDefaultRoleBase(),
      canBroadcast: true,
      canCreateTournament: true,
      canDrawBracket: true,
      canEditScore: true,
      organizerTabs: {
        bracket: true,
        teams: true,
        schedule: true,
        referees: true,
        varLogs: true,
        finance: true,
        broadcast: true,
      },
    },
  },
};

export const SITE_CONFIG_STORAGE_KEY = "turfzone_site_config_cache_v1";

function mergeRoleBase(
  base: RoleSpecificConfig,
  incoming?: Partial<RoleSpecificConfig>
): RoleSpecificConfig {
  return {
    themeOverride: { ...base.themeOverride, ...(incoming?.themeOverride || {}) },
    maintenance: { ...base.maintenance, ...(incoming?.maintenance || {}) },
    customTicker: { ...base.customTicker, ...(incoming?.customTicker || {}) },
    spotlight: { ...base.spotlight, ...(incoming?.spotlight || {}) },
  };
}

export function mergeSiteConfig(raw?: Partial<SiteConfigData> | null): SiteConfigData {
  if (!raw || typeof raw !== "object") return DEFAULT_SITE_CONFIG;
  return {
    theme: { ...DEFAULT_SITE_CONFIG.theme, ...(raw.theme || {}) },
    microUi: { ...DEFAULT_SITE_CONFIG.microUi, ...(raw.microUi || {}) },
    navbarLabels: {
      ...DEFAULT_SITE_CONFIG.navbarLabels,
      ...(raw.navbarLabels || {}),
    },
    banners: {
      maintenance: {
        ...DEFAULT_SITE_CONFIG.banners.maintenance,
        ...(raw.banners?.maintenance || {}),
      },
      ticker: {
        ...DEFAULT_SITE_CONFIG.banners.ticker,
        ...(raw.banners?.ticker || {}),
      },
      promoBannerPosition:
        raw.banners?.promoBannerPosition ||
        DEFAULT_SITE_CONFIG.banners.promoBannerPosition,
      promoBanners: Array.isArray(raw.banners?.promoBanners)
        ? raw.banners.promoBanners
        : DEFAULT_SITE_CONFIG.banners.promoBanners,
    },
    hero: { ...DEFAULT_SITE_CONFIG.hero, ...(raw.hero || {}) },
    featuresSection: {
      ...DEFAULT_SITE_CONFIG.featuresSection,
      ...(raw.featuresSection || {}),
    },
    featuresCta: {
      ...DEFAULT_SITE_CONFIG.featuresCta,
      ...(raw.featuresCta || {}),
    },
    footer: { ...DEFAULT_SITE_CONFIG.footer, ...(raw.footer || {}) },
    sections: { ...DEFAULT_SITE_CONFIG.sections, ...(raw.sections || {}) },
    roles: {
      GUEST: {
        ...DEFAULT_SITE_CONFIG.roles.GUEST,
        ...mergeRoleBase(DEFAULT_SITE_CONFIG.roles.GUEST, raw.roles?.GUEST),
        ...(raw.roles?.GUEST || {}),
      },
      PLAYER: {
        ...DEFAULT_SITE_CONFIG.roles.PLAYER,
        ...mergeRoleBase(DEFAULT_SITE_CONFIG.roles.PLAYER, raw.roles?.PLAYER),
        ...(raw.roles?.PLAYER || {}),
      },
      OWNER: {
        ...DEFAULT_SITE_CONFIG.roles.OWNER,
        ...mergeRoleBase(DEFAULT_SITE_CONFIG.roles.OWNER, raw.roles?.OWNER),
        ...(raw.roles?.OWNER || {}),
        ownerTabs: {
          ...DEFAULT_SITE_CONFIG.roles.OWNER.ownerTabs,
          ...(raw.roles?.OWNER?.ownerTabs || {}),
        },
      },
      ORGANIZER: {
        ...DEFAULT_SITE_CONFIG.roles.ORGANIZER,
        ...mergeRoleBase(DEFAULT_SITE_CONFIG.roles.ORGANIZER, raw.roles?.ORGANIZER),
        ...(raw.roles?.ORGANIZER || {}),
        organizerTabs: {
          ...DEFAULT_SITE_CONFIG.roles.ORGANIZER.organizerTabs,
          ...(raw.roles?.ORGANIZER?.organizerTabs || {}),
        },
      },
    },
  };
}

export function resolveRoleKey(role?: string | null): RoleKey {
  const upper = String(role || "").toUpperCase();
  if (upper === "OWNER") return "OWNER";
  if (upper === "ORGANIZER") return "ORGANIZER";
  if (upper === "PLAYER" || upper === "ADMIN") return "PLAYER";
  return "GUEST";
}

export async function uploadSiteImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);

  const token =
    typeof window !== "undefined" ? localStorage.getItem("turfzone_token") : null;
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/chat/upload`, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Tải ảnh lên thất bại");
  }
  const data = await res.json();
  const path = data?.fileUrl;
  if (!path) throw new Error("Không nhận được đường dẫn ảnh từ máy chủ");
  return path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
}

export async function fetchPublicSiteConfig(): Promise<{
  config: SiteConfigData;
  updatedAt?: string | null;
  updatedBy?: string | null;
}> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/public/site-config`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Không tải được cấu hình hệ thống");
  }
  const data = await res.json();
  if (data?.configJson) {
    const parsed = JSON.parse(data.configJson);
    const merged = mergeSiteConfig(parsed);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        /* ignore */
      }
    }
    return {
      config: merged,
      updatedAt: data.updatedAt ?? null,
      updatedBy: data.updatedBy ?? null,
    };
  }
  return { config: DEFAULT_SITE_CONFIG, updatedAt: null, updatedBy: null };
}

export async function saveAdminSiteConfig(config: SiteConfigData): Promise<{
  config: SiteConfigData;
  updatedAt?: string | null;
  updatedBy?: string | null;
}> {
  const data = await apiRequest<{
    configJson?: string;
    updatedAt?: string | null;
    updatedBy?: string | null;
  }>("/api/v1/admin/site-config", {
    method: "PUT",
    body: JSON.stringify({ configJson: JSON.stringify(config) }),
  });
  const merged = mergeSiteConfig(config);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(
        "turfzone_maintenance_mode",
        merged.banners.maintenance.enabled ? "true" : "false"
      );
      localStorage.setItem(
        "turfzone_maintenance_msg",
        merged.banners.maintenance.message
      );
      window.dispatchEvent(new Event("turfzone_site_config_updated"));
      window.dispatchEvent(new Event("turfzone_maintenance_changed"));
    } catch {
      /* ignore */
    }
  }
  return {
    config: merged,
    updatedAt: data.updatedAt ?? null,
    updatedBy: data.updatedBy ?? null,
  };
}
