import type { AppNotification } from "./useNotifications";

export type NotifFilterKey = "all" | "unread" | "booking" | "tournament" | "matchmaking" | "system";

export interface RoleNotifFilterOption {
  id: NotifFilterKey;
  label: string;
  isUnread?: boolean;
}

const TOURNAMENT_PREFIXES = ["TOURNAMENT", "BRACKET", "GOAL", "SCHEDULE"];

export function matchNotificationFilter(n: AppNotification, filter: NotifFilterKey): boolean {
  const t = (n.type || "").toUpperCase();
  if (filter === "all") return true;
  if (filter === "unread") return !n.read;
  if (filter === "booking") return t.startsWith("BOOKING") || t.startsWith("WAITLIST");
  if (filter === "matchmaking") {
    return t.startsWith("MATCH") || t.includes("SOS") || t.includes("COMMUNITY");
  }
  if (filter === "tournament") {
    return TOURNAMENT_PREFIXES.some((k) => t.startsWith(k));
  }
  return (
    !t.startsWith("BOOKING") &&
    !t.startsWith("WAITLIST") &&
    !t.startsWith("MATCH") &&
    !t.includes("SOS") &&
    !t.includes("COMMUNITY") &&
    !TOURNAMENT_PREFIXES.some((k) => t.startsWith(k))
  );
}

/** Trả về danh sách chip lọc thông báo thích ứng theo vai trò người dùng. */
export function getRoleNotificationFilters(role?: string): RoleNotifFilterOption[] {
  const r = (role || "PLAYER").toUpperCase();
  if (r === "ORGANIZER") {
    return [
      { id: "all", label: "Tất cả" },
      { id: "unread", label: "Chưa đọc", isUnread: true },
      { id: "tournament", label: "Giải đấu" },
      { id: "system", label: "Hệ thống" },
    ];
  }
  if (r === "OWNER") {
    return [
      { id: "all", label: "Tất cả" },
      { id: "unread", label: "Chưa đọc", isUnread: true },
      { id: "booking", label: "Đơn đặt sân" },
      { id: "tournament", label: "Giải đấu" },
      { id: "system", label: "Hệ thống" },
    ];
  }
  if (r === "ADMIN") {
    return [
      { id: "all", label: "Tất cả" },
      { id: "unread", label: "Chưa đọc", isUnread: true },
      { id: "system", label: "Duyệt sân & Hệ thống" },
      { id: "tournament", label: "Giải đấu" },
      { id: "booking", label: "Đặt sân" },
    ];
  }
  return [
    { id: "all", label: "Tất cả" },
    { id: "unread", label: "Chưa đọc", isUnread: true },
    { id: "booking", label: "Đặt sân & Ca" },
    { id: "tournament", label: "Giải đấu" },
    { id: "matchmaking", label: "Kèo đấu" },
    { id: "system", label: "Hệ thống" },
  ];
}

/** Nhãn hành động thích ứng theo role và loại thông báo. */
export function getRoleNotificationActionText(type?: string, role?: string): string {
  const t = (type || "").toUpperCase();
  const r = (role || "PLAYER").toUpperCase();

  if (t.startsWith("BOOKING") || t.startsWith("WAITLIST")) {
    return r === "OWNER" ? "Quản lý đơn đặt sân →" : "Xem lịch đặt sân →";
  }
  if (t.startsWith("TOURNAMENT") || t.startsWith("BRACKET") || t.startsWith("SCHEDULE")) {
    if (r === "ORGANIZER" || r === "OWNER") return "Vào điều hành giải →";
    return "Xem giải đấu ngay →";
  }
  if (t.includes("MATCH_INVITE")) return "Xem lời mời & nhận kèo →";
  if (t.startsWith("MATCH") || t.includes("COMMUNITY") || t.includes("SOS")) return "Xem chi tiết kèo →";
  if (t.startsWith("TEAM") || t.startsWith("CLUB")) return "Xem câu lạc bộ →";
  return "Xem chi tiết →";
}

/** Điều hướng link thông báo an toàn theo đúng phân quyền role. */
export function resolveRoleNotificationLink(link: string | undefined, type?: string, role?: string): string | undefined {
  if (!link) return undefined;
  let target = link === "/tournaments" ? "/?tab=tournaments" : link;
  if (/^https?:\/\//i.test(target)) return target;

  const r = (role || "PLAYER").toUpperCase();
  const t = (type || "").toUpperCase();

  try {
    const url = new URL(target, "http://localhost");
    const tab = url.searchParams.get("tab");

    if (r === "ORGANIZER") {
      if (tab === "tournaments") {
        url.searchParams.set("tab", "organizer");
        return url.pathname + url.search;
      }
      if (tab === "admin" || tab === "booking") {
        url.searchParams.set("tab", "organizer");
        return url.pathname + url.search;
      }
    } else if (r === "OWNER") {
      if (tab === "booking" || t.startsWith("BOOKING")) {
        url.searchParams.set("tab", "admin");
        return url.pathname + url.search;
      }
    } else if (r === "PLAYER") {
      if (tab === "admin") {
        url.searchParams.set("tab", "booking");
        return url.pathname + url.search;
      }
      if (tab === "organizer") {
        url.searchParams.set("tab", "tournaments");
        return url.pathname + url.search;
      }
    }
    return target;
  } catch {
    return target;
  }
}

export function getRoleLabelVietnamese(role?: string): string {
  const r = (role || "PLAYER").toUpperCase();
  if (r === "OWNER") return "Chủ sân";
  if (r === "ORGANIZER") return "Ban Tổ Chức";
  if (r === "ADMIN") return "Quản trị viên";
  return "Cầu thủ";
}
