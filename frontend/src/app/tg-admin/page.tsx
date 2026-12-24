"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Script from "next/script";
import {
  Activity,
  BarChart3,
  Calendar,
  Check,
  Lock,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  X,
} from "lucide-react";

type TabId = "overview" | "pending" | "bookings" | "users" | "logs";

interface TgWebApp {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  HapticFeedback?: {
    notificationOccurred?: (type: "success" | "warning" | "error") => void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const BOOKING_STATUS_VI: Record<string, string> = {
  PENDING_PAYMENT: "Chờ cọc",
  CONFIRMED: "Đã xác nhận",
  IN_PROGRESS: "Đang đá",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

const BOOKING_BADGE: Record<string, string> = {
  PENDING_PAYMENT: "bg-amber-50 text-amber-700 border-amber-200",
  CONFIRMED: "bg-sky-50 text-[#0369a1] border-sky-200",
  IN_PROGRESS: "bg-emerald-50 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
};

const ROLE_VI: Record<string, string> = {
  PLAYER: "Cầu thủ",
  OWNER: "Chủ sân",
  ORGANIZER: "Ban tổ chức",
  ADMIN: "Quản trị",
};

function fmtVnd(value: unknown): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0đ";
  return `${n.toLocaleString("vi-VN")}đ`;
}

export default function TelegramAdminMiniApp() {
  const [initData, setInitData] = useState("");
  const [sdkReady, setSdkReady] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");
  const [bookingFilter, setBookingFilter] = useState("ALL");
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  const [overviewData, setOverviewData] = useState<any>(null);
  const [pendingOwners, setPendingOwners] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [logs, setLogs] = useState<any[]>([]);
  const [adminName, setAdminName] = useState("Admin");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? "" : prev)), 2800);
  };

  useEffect(() => {
    const syncTg = () => {
      const wa = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;
      if (wa) {
        wa.ready?.();
        wa.expand?.();
        if (wa.initData) setInitData(wa.initData);
      }
    };
    syncTg();
    const t = setTimeout(syncTg, 350);
    return () => clearTimeout(t);
  }, [sdkReady]);

  const loadTab = useCallback(
    async (targetTab: TabId, query = "") => {
      if (!initData) return;
      setLoading(true);
      setError("");
      setConfirmKey(null);
      try {
        const res = await fetch("/api/tg-admin/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData, tab: targetTab, search: query }),
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.detail || data?.message || "Không tải được dữ liệu.");
          return;
        }
        if (data?.admin?.firstName) setAdminName(String(data.admin.firstName));
        if (targetTab === "overview") setOverviewData(data);
        if (targetTab === "pending") setPendingOwners(Array.isArray(data.items) ? data.items : []);
        if (targetTab === "bookings") setBookings(Array.isArray(data.items) ? data.items : []);
        if (targetTab === "users") {
          setUsers(Array.isArray(data.items) ? data.items : []);
          setUsersTotal(Number(data.total || 0));
        }
        if (targetTab === "logs") setLogs(Array.isArray(data.items) ? data.items : []);
      } catch {
        setError("Lỗi kết nối máy chủ.");
      } finally {
        setLoading(false);
      }
    },
    [initData]
  );

  useEffect(() => {
    if (initData) loadTab(tab, tab === "users" ? search : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initData, tab]);

  const runAction = async (
    action: string,
    targetId?: number,
    successMsg = "Đã thực hiện thành công."
  ) => {
    const key = `${action}:${targetId ?? "all"}`;
    setBusyKey(key);
    setConfirmKey(null);
    setError("");
    try {
      const res = await fetch("/api/tg-admin/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData, action, targetId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || data?.message || "Thao tác thất bại.");
        window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("error");
        return;
      }
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
      showToast(data?.result?.message || successMsg);
      await loadTab(tab, tab === "users" ? search : "");
    } catch {
      setError("Không gửi được yêu cầu tới máy chủ.");
    } finally {
      setBusyKey(null);
    }
  };

  const pendingOnly = useMemo(
    () => pendingOwners.filter((o) => String(o.approvalStatus || "").toUpperCase() === "PENDING_APPROVAL"),
    [pendingOwners]
  );

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      const st = String(b.status || "");
      if (bookingFilter !== "ALL" && st !== bookingFilter) return false;
      if (!q) return true;
      return `${b.id} ${b.customerName || ""} ${b.userEmail || ""} ${b.timeSlot || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [bookings, bookingFilter, search]);

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "overview", label: "Tổng quan", icon: <BarChart3 className="w-4 h-4" /> },
    { id: "pending", label: "Duyệt sân", icon: <ShieldCheck className="w-4 h-4" /> },
    { id: "bookings", label: "Đơn đặt", icon: <Calendar className="w-4 h-4" /> },
    { id: "users", label: "Người dùng", icon: <Users className="w-4 h-4" /> },
    { id: "logs", label: "Nhật ký", icon: <ScrollText className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-6">
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        strategy="afterInteractive"
        onLoad={() => setSdkReady(true)}
      />

      {/* Header gọn cho Mobile Telegram */}
      <header className="sticky top-0 z-20 bg-[#0369a1] text-white px-4 py-3 shadow-sm">
        <div className="flex items-center justify-between gap-2 max-w-xl mx-auto">
          <div className="min-w-0">
            <h1 className="text-[16px] font-bold leading-tight truncate">TurfZone Quản trị</h1>
            <p className="text-[13px] text-sky-100 leading-tight truncate">Xin chào, {adminName}</p>
          </div>
          <button
            type="button"
            disabled={!initData || loading}
            onClick={() => loadTab(tab, tab === "users" ? search : "")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Tải lại
          </button>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-3 pt-3 space-y-3">
        {/* Thanh chuyển mục wrap gọn không cắt chữ */}
        <nav className="flex flex-wrap gap-1.5">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSearch("");
                  setBookingFilter("ALL");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13px] font-semibold border transition-colors ${
                  active
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-white text-slate-700 border-slate-200"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Thông báo inline */}
        {toast && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] font-semibold">
            {toast}
          </div>
        )}
        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] font-medium">
            {error}
          </div>
        )}

        {/* Cảnh báo khi mở ngoài Telegram */}
        {!initData && (
          <div className="p-4 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
            <p className="text-[14px] font-bold text-slate-900">Mở trong ứng dụng Telegram</p>
            <p className="text-[13px] text-slate-600">
              Vui lòng mở trang này từ nút Mở Mini App Quản Trị trong TurfZone Admin Bot để xác thực quyền quản trị.
            </p>
          </div>
        )}

        {/* TAB 1: TỔNG QUAN */}
        {initData && tab === "overview" && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14px] font-bold text-slate-900">
                <Activity className="w-4 h-4 text-[#0369a1]" />
                Trạng thái máy chủ
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[13px] font-semibold">
                  AI: {overviewData?.health?.ai || "ONLINE"}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg border text-[13px] font-semibold ${
                    overviewData?.health?.backend === "ONLINE"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                  }`}
                >
                  Core: {overviewData?.health?.backend || "..."}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                <p className="text-[13px] text-slate-500">Người dùng</p>
                <p className="text-[22px] font-bold text-slate-900 mt-0.5">
                  {overviewData?.overview?.totalUsers ?? "—"}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                <p className="text-[13px] text-slate-500">Cụm sân</p>
                <p className="text-[22px] font-bold text-slate-900 mt-0.5">
                  {overviewData?.overview?.totalPitches ?? "—"}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                <p className="text-[13px] text-slate-500">Đơn đặt sân</p>
                <p className="text-[22px] font-bold text-slate-900 mt-0.5">
                  {overviewData?.overview?.totalBookings ?? "—"}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                <p className="text-[13px] text-slate-500">Giải đấu</p>
                <p className="text-[22px] font-bold text-slate-900 mt-0.5">
                  {overviewData?.overview?.totalTournaments ?? "—"}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-sky-200">
              <p className="text-[13px] text-slate-600">Tổng doanh thu ghi nhận</p>
              <p className="text-[24px] font-bold text-[#0369a1] mt-1">
                {fmtVnd(overviewData?.overview?.totalRevenue)}
              </p>
            </div>
          </div>
        )}

        {/* TAB 2: DUYỆT CHỦ SÂN */}
        {initData && tab === "pending" && (
          <div className="space-y-2.5">
            <p className="text-[13px] text-slate-600 px-1">
              Đang chờ duyệt: <span className="font-bold text-slate-900">{pendingOnly.length}</span> / {pendingOwners.length} hồ sơ chủ sân
            </p>
            {pendingOnly.length === 0 && !loading && (
              <div className="p-4 rounded-2xl bg-white border border-slate-200 text-[14px] text-slate-600 text-center">
                Hiện không có chủ sân nào chờ duyệt.
              </div>
            )}
            {pendingOnly.map((o) => {
              const oid = Number(o.id);
              const rejectKey = `reject:${oid}`;
              return (
                <div key={oid} className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2">
                  <div>
                    <p className="text-[14px] font-bold text-slate-900">
                      #{oid} {o.fullName || o.email}
                    </p>
                    <p className="text-[13px] text-slate-600">
                      {o.pitchName || "Chưa khai tên sân"} • {o.area || "Đà Nẵng"}
                    </p>
                    <p className="text-[13px] text-slate-500">
                      {o.phone || "Chưa có SĐT"} • {o.email}
                    </p>
                  </div>

                  {confirmKey === rejectKey ? (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-rose-800">Xác nhận từ chối #{oid}?</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px] font-semibold text-slate-700"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `reject_owner:${oid}`}
                          onClick={() => runAction("reject_owner", oid, `Đã từ chối chủ sân #${oid}.`)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[13px] font-semibold disabled:opacity-50"
                        >
                          Từ chối
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyKey === `approve_owner:${oid}`}
                        onClick={() => runAction("approve_owner", oid, `Đã duyệt chủ sân #${oid}.`)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#0369a1] text-white text-[13px] font-semibold disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        Duyệt
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmKey(rejectKey)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[13px] font-semibold"
                      >
                        <X className="w-4 h-4" />
                        Từ chối
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 3: ĐƠN ĐẶT SÂN */}
        {initData && tab === "bookings" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo mã đơn, khách, khung giờ..."
                className="flex-1 text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none min-w-0"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {["ALL", "PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBookingFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[13px] font-semibold border ${
                    bookingFilter === st
                      ? "bg-[#0369a1] text-white border-[#0369a1]"
                      : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  {st === "ALL" ? "Tất cả" : BOOKING_STATUS_VI[st] || st}
                </button>
              ))}
            </div>

            {filteredBookings.length === 0 && !loading && (
              <div className="p-4 rounded-2xl bg-white border border-slate-200 text-[14px] text-slate-600 text-center">
                Không có đơn đặt phù hợp.
              </div>
            )}

            {filteredBookings.map((b) => {
              const bid = Number(b.id);
              const st = String(b.status || "");
              const cKey = `cancel:${bid}`;
              const canCancel = st !== "CANCELLED" && st !== "COMPLETED";
              return (
                <div key={bid} className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-slate-900">
                        #{bid} {b.customerName || b.userEmail || "Khách"}
                      </p>
                      <p className="text-[13px] text-slate-600">
                        {b.bookingDate || ""} {b.timeSlot || ""}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-lg border text-[13px] font-semibold shrink-0 ${
                        BOOKING_BADGE[st] || "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {BOOKING_STATUS_VI[st] || st}
                    </span>
                  </div>

                  {canCancel &&
                    (confirmKey === cKey ? (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-rose-800">Xác nhận hủy đơn #{bid}?</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmKey(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px] font-semibold text-slate-700"
                          >
                            Không
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `cancel_booking:${bid}`}
                            onClick={() => runAction("cancel_booking", bid, `Đã hủy đơn #${bid}.`)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[13px] font-semibold disabled:opacity-50"
                          >
                            Hủy đơn
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmKey(cKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[13px] font-semibold"
                      >
                        <Trash2 className="w-4 h-4" />
                        Hủy đơn
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: NGƯỜI DÙNG */}
        {initData && tab === "users" && (
          <div className="space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadTab("users", search);
              }}
              className="flex gap-2"
            >
              <div className="flex-1 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 min-w-0">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên hoặc email..."
                  className="flex-1 text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none min-w-0"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#0369a1] text-white text-[13px] font-semibold shrink-0"
              >
                Tìm
              </button>
            </form>

            <p className="text-[13px] text-slate-600 px-1">
              Hiển thị {users.length} / {usersTotal} tài khoản
            </p>

            {users.map((u) => {
              const uid = Number(u.id);
              const enabled = u.enabled !== false;
              const lockKey = `lock:${uid}`;
              const isAdmin = String(u.role || "").toUpperCase() === "ADMIN";
              return (
                <div key={uid} className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-slate-900">
                        #{uid} {u.fullName || u.email}
                      </p>
                      <p className="text-[13px] text-slate-500 break-all">{u.email}</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[13px] font-semibold text-slate-700 shrink-0">
                      {ROLE_VI[String(u.role || "").toUpperCase()] || u.role}
                    </span>
                  </div>

                  {!isAdmin &&
                    (enabled ? (
                      confirmKey === lockKey ? (
                        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-rose-800">Khóa tài khoản #{uid}?</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmKey(null)}
                              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-[13px] font-semibold text-slate-700"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `lock_user:${uid}`}
                              onClick={() => runAction("lock_user", uid, `Đã khóa tài khoản #${uid}.`)}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[13px] font-semibold disabled:opacity-50"
                            >
                              Khóa
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmKey(lockKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[13px] font-semibold"
                        >
                          <Lock className="w-4 h-4" />
                          Khóa tài khoản
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === `unlock_user:${uid}`}
                        onClick={() => runAction("unlock_user", uid, `Đã mở khóa tài khoản #${uid}.`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[13px] font-semibold disabled:opacity-50"
                      >
                        <Unlock className="w-4 h-4" />
                        Mở khóa
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 5: NHẬT KÝ */}
        {initData && tab === "logs" && (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busyKey === "archive_logs:all"}
              onClick={() => runAction("archive_logs", undefined, "Đã yêu cầu nén nhật ký cũ.")}
              className="w-full py-2.5 rounded-xl bg-[#0369a1] text-white text-[13px] font-semibold disabled:opacity-50"
            >
              Nén nhật ký quá 30 ngày ngay
            </button>
            {logs.length === 0 && !loading && (
              <div className="p-4 rounded-2xl bg-white border border-slate-200 text-[14px] text-slate-600 text-center">
                Chưa có nhật ký thao tác.
              </div>
            )}
            {logs.map((log, i) => (
              <div key={log.id ?? i} className="p-3 rounded-2xl bg-white border border-slate-200 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-[#0369a1]">{log.action || "Thao tác"}</span>
                  <span className="text-[13px] text-slate-500">{log.target || ""}</span>
                </div>
                <p className="text-[13px] text-slate-700">{log.detail || log.description || ""}</p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
