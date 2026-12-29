"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Search,
  RefreshCw,
  Download,
  Calendar,
  AlertCircle,
  History,
  CheckCircle2,
  Clock,
  XCircle,
  Phone,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import CustomSelect from "@/components/CustomSelect";

interface OwnerBookingHistoryProps {
  pitches: any[];
  initialBookingCode?: string;
}

interface BookingRow {
  id: number | string;
  code: string;
  pitchId: number;
  pitchName: string;
  courtName: string;
  courtType?: string;
  bookingDate: string;
  timeSlot: string;
  customerName: string;
  customerPhone?: string;
  totalPrice: number;
  depositPaid: number;
  status: string;
  paymentStatus: string;
  paymentMethod?: string;
  via?: string;
  cancelReason?: string;
  cancelledBy?: string;
  refundAmount?: number;
  refundStatus?: string;
  createdAt?: string;
}

type StatusFilterKey =
  | "ALL"
  | "PENDING_PAYMENT"
  | "PROOF_SUBMITTED"
  | "BOOKED"
  | "PLAYING"
  | "COMPLETED"
  | "CANCELLED";

const STATUS_META: Record<
  Exclude<StatusFilterKey, "ALL">,
  { label: string; badgeClass: string }
> = {
  PENDING_PAYMENT: {
    label: "Chờ thanh toán",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  PROOF_SUBMITTED: {
    label: "Chờ đối soát",
    badgeClass: "bg-sky-50 text-[#0369a1] border-sky-200",
  },
  BOOKED: {
    label: "Đã đặt",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  PLAYING: {
    label: "Đang đá",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  COMPLETED: {
    label: "Hoàn thành",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

function normalizeStatusKey(row: BookingRow): Exclude<StatusFilterKey, "ALL"> {
  const s = String(row.status || "").toUpperCase();
  const p = String(row.paymentStatus || "").toUpperCase();
  if (s === "CANCELLED") return "CANCELLED";
  if (s === "COMPLETED") return "COMPLETED";
  if (s === "PLAYING") return "PLAYING";
  if (p === "PROOF_SUBMITTED") return "PROOF_SUBMITTED";
  if (s === "PENDING_PAYMENT" || (s !== "BOOKED" && p === "UNPAID")) {
    return "PENDING_PAYMENT";
  }
  return "BOOKED";
}

function csvCell(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export default function OwnerBookingHistory({
  pitches,
  initialBookingCode = "",
}: OwnerBookingHistoryProps) {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>("ALL");
  const [pitchFilter, setPitchFilter] = useState<string>("ALL");
  const [methodFilter, setMethodFilter] = useState<"ALL" | "VIETQR" | "CASH">("ALL");
  const [dateRange, setDateRange] = useState<"ALL" | "TODAY" | "7D" | "30D">("ALL");
  const [sortOrder, setSortOrder] = useState<"SOONEST" | "LATEST" | "PRICE_DESC">("SOONEST");
  const [searchQuery, setSearchQuery] = useState<string>(initialBookingCode);

  useEffect(() => {
    if (initialBookingCode) setSearchQuery(initialBookingCode);
  }, [initialBookingCode]);

  const loadBookings = useCallback(async () => {
    if (!Array.isArray(pitches) || pitches.length === 0) {
      setRows([]);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const results = await Promise.allSettled(
        pitches.map(async (p) => {
          const pid = Number(String(p.id).replace(/\D/g, "")) || p.id;
          const data = await apiRequest<any[]>(`/api/v1/pitches/${pid}/bookings?date=ALL`);
          const list = Array.isArray(data) ? data : [];
          return list.map((b: any): BookingRow => ({
            id: b.id,
            code: b.code || b.bookingCode || `VS-${pid}-${b.id}`,
            pitchId: Number(pid),
            pitchName: p.name || `Cụm sân #${pid}`,
            courtName: b.courtName || "—",
            courtType: b.courtType || "",
            bookingDate: b.bookingDate || "",
            timeSlot: b.timeSlot || "",
            customerName: b.customerName || "Khách đặt sân",
            customerPhone: b.customerPhone || "",
            totalPrice: Number(b.totalPrice || 0),
            depositPaid: Number(b.depositPaid || 0),
            status: String(b.status || ""),
            paymentStatus: String(b.paymentStatus || ""),
            paymentMethod: String(b.paymentMethod || "").toUpperCase(),
            via: b.via || "",
            cancelReason: b.cancelReason || "",
            cancelledBy: b.cancelledBy || "",
            refundAmount: Number(b.refundAmount || 0),
            refundStatus: String(b.refundStatus || "NONE").toUpperCase(),
            createdAt: b.createdAt || "",
          }));
        })
      );

      const merged: BookingRow[] = [];
      let hadError = false;
      for (const r of results) {
        if (r.status === "fulfilled") merged.push(...r.value);
        else hadError = true;
      }

      merged.sort((a, b) => {
        const dCmp = String(b.bookingDate || "").localeCompare(String(a.bookingDate || ""));
        if (dCmp !== 0) return dCmp;
        return String(b.timeSlot || "").localeCompare(String(a.timeSlot || ""));
      });

      setRows(merged);
      if (hadError && merged.length === 0) {
        setLoadError("Không thể tải lịch sử đơn đặt sân. Vui lòng thử lại.");
      }
    } catch {
      setLoadError("Không thể tải lịch sử đơn đặt sân. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [pitches]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const counts = useMemo(() => {
    const map: Record<StatusFilterKey, number> = {
      ALL: rows.length,
      PENDING_PAYMENT: 0,
      PROOF_SUBMITTED: 0,
      BOOKED: 0,
      PLAYING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const r of rows) {
      map[normalizeStatusKey(r)] += 1;
    }
    return map;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    return rows.filter((r) => {
      if (statusFilter !== "ALL" && normalizeStatusKey(r) !== statusFilter) return false;
      if (pitchFilter !== "ALL" && String(r.pitchId) !== pitchFilter) return false;

      if (methodFilter === "CASH") {
        const isCash = r.paymentMethod === "CASH_AT_PITCH" || String(r.via || "").toLowerCase().includes("quầy");
        if (!isCash) return false;
      } else if (methodFilter === "VIETQR") {
        const isCash = r.paymentMethod === "CASH_AT_PITCH" || String(r.via || "").toLowerCase().includes("quầy");
        if (isCash) return false;
      }

      if (dateRange !== "ALL" && r.bookingDate) {
        if (dateRange === "TODAY" && r.bookingDate !== todayIso) return false;
        const rowTime = new Date(r.bookingDate + "T00:00:00").getTime();
        if (!Number.isNaN(rowTime)) {
          const diffDays = Math.abs(rowTime - today.getTime()) / (1000 * 60 * 60 * 24);
          if (dateRange === "7D" && diffDays > 7) return false;
          if (dateRange === "30D" && diffDays > 30) return false;
        }
      }

      if (q) {
        const hay = `${r.code} ${r.customerName} ${r.customerPhone || ""} ${r.courtName} ${r.pitchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (sortOrder === "PRICE_DESC") {
        return Number(b.totalPrice || 0) - Number(a.totalPrice || 0);
      }
      const getStartMs = (row: BookingRow) => {
        const m = String(row.timeSlot || "").match(/(\d{1,2}):(\d{2})/);
        const hh = m ? String(m[1]).padStart(2, "0") : "00";
        const mm = m ? String(m[2]).padStart(2, "0") : "00";
        const t = new Date(`${row.bookingDate || "2099-12-31"}T${hh}:${mm}:00`).getTime();
        return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
      };
      if (sortOrder === "LATEST") {
        return getStartMs(b) - getStartMs(a);
      }
      // SOONEST (mặc định): ca đang hiệu lực sớm nhất lên đầu -> đã qua ngày -> đã hủy
      const nowMs = Date.now();
      const getRank = (row: BookingRow) => {
        const st = normalizeStatusKey(row);
        if (st === "CANCELLED") return 2;
        if (st === "COMPLETED" || (st !== "PLAYING" && getStartMs(row) < nowMs)) return 1;
        return 0;
      };
      const ra = getRank(a);
      const rb = getRank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return getStartMs(a) - getStartMs(b);
      return getStartMs(b) - getStartMs(a);
    });
  }, [rows, statusFilter, pitchFilter, methodFilter, dateRange, searchQuery, sortOrder]);

  const handleExportCsv = () => {
    const header = [
      "Mã đơn",
      "Cụm sân",
      "Sân con",
      "Ngày đá",
      "Khung giờ",
      "Khách hàng",
      "SĐT",
      "Tổng tiền (VNĐ)",
      "Đã cọc (VNĐ)",
      "Trạng thái",
      "Hình thức",
      "Lý do hủy",
    ];
    const lines = [
      header.map(csvCell).join(","),
      ...filteredRows.map((r) => {
        const st = STATUS_META[normalizeStatusKey(r)].label;
        const method =
          r.paymentMethod === "CASH_AT_PITCH" || String(r.via || "").toLowerCase().includes("quầy")
            ? "Tiền mặt / Tại quầy"
            : "VietQR";
        return [
          r.code,
          r.pitchName,
          r.courtName,
          r.bookingDate,
          r.timeSlot,
          r.customerName,
          r.customerPhone || "",
          r.totalPrice,
          r.depositPaid,
          st,
          method,
          r.cancelReason || "",
        ]
          .map(csvCell)
          .join(",");
      }),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lich-su-don-san-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setStatusFilter("ALL");
    setPitchFilter("ALL");
    setMethodFilter("ALL");
    setDateRange("ALL");
    setSearchQuery("");
  };

  return (
    <div className="space-y-4 t-tab-enter">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 text-[#0369a1] flex items-center justify-center shrink-0">
            <History className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900">Lịch Sử Đặt Đơn</h2>
            <p className="text-[13px] text-slate-500">
              Theo dõi, lọc trạng thái và xuất báo cáo toàn bộ đơn đặt sân của bạn
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadBookings}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            <span>Xuất CSV</span>
          </button>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <span className="text-[13px] font-medium text-slate-500 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            Tổng số đơn
          </span>
          <strong className="text-2xl font-bold text-slate-900 font-mono block">
            {counts.ALL}
          </strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <span className="text-[13px] font-medium text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Đã đặt / Đang đá
          </span>
          <strong className="text-2xl font-bold text-emerald-700 font-mono block">
            {counts.BOOKED + counts.PLAYING + counts.COMPLETED}
          </strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <span className="text-[13px] font-medium text-slate-500 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-600" />
            Chờ cọc / Đối soát
          </span>
          <strong className="text-2xl font-bold text-amber-700 font-mono block">
            {counts.PENDING_PAYMENT + counts.PROOF_SUBMITTED}
          </strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <span className="text-[13px] font-medium text-slate-500 flex items-center gap-1.5">
            <XCircle className="w-4 h-4 text-rose-600" />
            Đã hủy
          </span>
          <strong className="text-2xl font-bold text-rose-700 font-mono block">
            {counts.CANCELLED}
          </strong>
        </div>
      </div>

      {/* Bộ lọc rõ ràng */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
        {/* Status filter chips (flex-wrap — không cắt chữ) */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "ALL", label: "Tất cả" },
              { key: "PROOF_SUBMITTED", label: "Chờ đối soát" },
              { key: "PENDING_PAYMENT", label: "Chờ thanh toán" },
              { key: "BOOKED", label: "Đã đặt" },
              { key: "PLAYING", label: "Đang đá" },
              { key: "COMPLETED", label: "Hoàn thành" },
              { key: "CANCELLED", label: "Đã hủy" },
            ] as { key: StatusFilterKey; label: string }[]
          ).map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setStatusFilter(chip.key)}
                className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? "bg-[#0369a1] text-white border-[#0369a1]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[13px] font-mono ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {counts[chip.key]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + dropdown filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-3 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã đơn (VS-...), tên khách hoặc SĐT"
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-[14px] text-slate-900 outline-none focus:border-[#0369a1]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Xóa từ khóa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <CustomSelect
              value={pitchFilter}
              onChange={(e) => setPitchFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[14px] font-medium text-slate-800"
            >
              <option value="ALL">Tất cả cụm sân ({pitches.length})</option>
              {pitches.map((p) => {
                const pid = String(p.id).replace(/\D/g, "") || String(p.id);
                return (
                  <option key={pid} value={pid}>
                    {p.name}
                  </option>
                );
              })}
            </CustomSelect>
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[14px] font-medium text-slate-800"
            >
              <option value="ALL">Mọi hình thức</option>
              <option value="VIETQR">Chuyển khoản QR</option>
              <option value="CASH">Tiền mặt / Quầy</option>
            </CustomSelect>
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[14px] font-medium text-slate-800"
            >
              <option value="ALL">Mọi thời gian</option>
              <option value="TODAY">Hôm nay</option>
              <option value="7D">Trong 7 ngày</option>
              <option value="30D">Trong 30 ngày</option>
            </CustomSelect>
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-[14px] font-medium text-slate-800"
            >
              <option value="SOONEST">Ca sớm nhất trước</option>
              <option value="LATEST">Mới nhất trước</option>
              <option value="PRICE_DESC">Giá cao → thấp</option>
            </CustomSelect>
          </div>
        </div>
      </div>

      {/* Nội dung bảng */}
      {loading && rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 text-[#0369a1] animate-spin mx-auto" />
          <p className="text-[14px] font-medium text-slate-600">Đang tải lịch sử đặt đơn…</p>
        </div>
      ) : loadError ? (
        <div className="bg-white rounded-xl border border-rose-200 p-8 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
          <p className="text-[14px] font-medium text-slate-700">{loadError}</p>
          <button
            type="button"
            onClick={loadBookings}
            className="px-4 py-2 rounded-lg bg-[#0369a1] text-white text-[13px] font-semibold cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
          <History className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-slate-800">Không có đơn nào khớp bộ lọc</p>
            <p className="text-[13px] text-slate-500">Thử nới lỏng bộ lọc trạng thái hoặc từ khóa tìm kiếm.</p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold cursor-pointer"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[13px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Mã đơn</th>
                  <th className="py-3 px-4">Cụm sân &amp; Sân con</th>
                  <th className="py-3 px-4">Ngày &amp; Giờ đá</th>
                  <th className="py-3 px-4">Khách hàng</th>
                  <th className="py-3 px-4 text-right">Cọc / Tổng tiền</th>
                  <th className="py-3 px-4">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[14px]">
                {filteredRows.map((r) => {
                  const stKey = normalizeStatusKey(r);
                  const meta = STATUS_META[stKey];
                  const isCash =
                    r.paymentMethod === "CASH_AT_PITCH" ||
                    String(r.via || "").toLowerCase().includes("quầy");
                  return (
                    <tr key={`${r.pitchId}-${r.id}`} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <span className="font-mono font-semibold text-[#0369a1] block">
                          {r.code}
                        </span>
                        <span className="text-[13px] text-slate-500">
                          {isCash ? "Tiền mặt / Quầy" : "VietQR"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <span className="font-semibold text-slate-900 block line-clamp-2">
                          {r.pitchName}
                        </span>
                        <span className="text-[13px] text-slate-500">{r.courtName}</span>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span className="font-mono font-medium text-slate-900 block">
                          {r.bookingDate}
                        </span>
                        <span className="font-mono text-[13px] text-slate-500">{r.timeSlot}</span>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <span className="font-semibold text-slate-900 block">{r.customerName}</span>
                        {r.customerPhone && (
                          <a
                            href={`tel:${r.customerPhone}`}
                            className="text-[13px] font-mono text-[#0369a1] hover:underline inline-flex items-center gap-1"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{r.customerPhone}</span>
                          </a>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900 block">
                          {r.totalPrice.toLocaleString("vi-VN")}đ
                        </span>
                        <span className="font-mono text-[13px] text-slate-500">
                          Cọc: {r.depositPaid.toLocaleString("vi-VN")}đ
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[13px] font-semibold border whitespace-nowrap ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {stKey === "CANCELLED" && (
                          <div className="mt-1.5 space-y-1 max-w-[220px]">
                            {r.refundStatus === "PENDING_REFUND" && (r.refundAmount || 0) > 0 && (
                              <span className="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[13px] font-semibold font-mono">
                                Cần hoàn: {(r.refundAmount || 0).toLocaleString("vi-VN")}đ
                              </span>
                            )}
                            {r.refundStatus === "REFUNDED" && (r.refundAmount || 0) > 0 && (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] font-semibold font-mono">
                                Đã hoàn: {(r.refundAmount || 0).toLocaleString("vi-VN")}đ
                              </span>
                            )}
                            {r.refundStatus === "FORFEITED" && (
                              <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 text-[13px] font-medium">
                                Không hoàn cọc (&lt; 6h)
                              </span>
                            )}
                            {r.cancelReason && (
                              <span className="block text-[13px] text-rose-600 line-clamp-2">
                                {r.cancelReason}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[13px] text-slate-600">
            <span>
              Hiển thị <strong>{filteredRows.length}</strong> / {rows.length} đơn
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
