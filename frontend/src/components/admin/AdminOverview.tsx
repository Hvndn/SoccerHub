"use client";

import React, { useEffect, useState } from "react";
import { Users, MapPin, Trophy, Ticket, MessagesSquare, Wallet } from "lucide-react";
import CountUp from "../CountUp";
import Reveal from "../Reveal";
import { SectionCard } from "./AdminUI";
import { getAdminOverview, getRevenueReport, cleanOrphanData, type AdminOverview } from "@/lib/adminService";
import AdminCharts from "./AdminCharts";
import { formatMoney } from "@/lib/tournamentService";

export default function AdminOverview({ notify }: { notify: (type: "ok" | "err", text: string) => void }) {
 const [data, setData] = useState<AdminOverview | null>(null);
 const [report, setReport] = useState<any>(null);
 const [loading, setLoading] = useState(true);
 useEffect(() => {
 let alive = true;
 (async () => {
 try {
 const [ov, rep] = await Promise.all([
 getAdminOverview(),
 getRevenueReport().catch(() => null),
 ]);
 if (alive) {
 setData(ov);
 setReport(rep);
 }
 } catch (err: any) {
 if (alive) notify("err", err?.message || "Không tải được số liệu tổng quan.");
 } finally {
 if (alive) setLoading(false);
 }
 })();
 return () => {
 alive = false;
 };
 }, [notify]);

 const kpis = data
 ? [
 { label: "Người dùng", value: Number(data.totalUsers ?? 0), icon: <Users className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 { label: "Cụm sân", value: Number(data.totalPitches ?? 0), icon: <MapPin className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 { label: "Giải đấu (mở)", value: Number(data.openTournaments ?? 0), suffix: `/${Number(data.totalTournaments ?? 0)}`, icon: <Trophy className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 { label: "Đơn đặt sân", value: Number(data.totalBookings ?? 0), icon: <Ticket className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 { label: "Tin chợ kèo", value: Number(data.totalMatchmakingPosts ?? 0), icon: <MessagesSquare className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 { label: "Cọc thu (đ)", value: Number(data.totalRevenue ?? 0), money: true, icon: <Wallet className="w-5 h-5" />, tone: "bg-slate-100 text-slate-700 " },
 ]
 : [];

 const monthly: any[] = Array.isArray(report?.monthlyChart) ? report.monthlyChart : [];
 const maxRev = Math.max(1, ...monthly.map((m) => Number(m.revenue) || 0));

 return (
 <div className="space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <span className="text-[13px] font-semibold text-slate-500">Chỉ số toàn hệ thống</span>
 <button
 type="button"
 onClick={async () => {
 try {
 const res = await cleanOrphanData();
 notify("ok", res.message);
 } catch (err: any) {
 notify("err", err?.message || "Dọn dữ liệu thất bại.");
 }
 }}
 className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[13px] font-semibold transition-colors cursor-pointer"
 >
 Dọn dữ liệu rác
 </button>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
 {loading
 ? [0, 1, 2, 3, 4, 5].map((i) => (
 <div key={i} className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-3 shadow-2xs">
 <div className="skeleton-shimmer h-4 w-1/2 rounded" />
 <div className="skeleton-shimmer h-7 w-2/3 rounded" />
 </div>
 ))
 : kpis.map((k, i) => (
 <Reveal key={k.label} delay={Math.min(i, 5) * 45}>
 <div className="rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300/90 p-4 h-full flex items-center justify-between gap-3 shadow-2xs transition-colors">
 <div className="min-w-0 space-y-1">
 <p className="text-[13px] font-medium text-slate-500 truncate">{k.label}</p>
 <p className="font-mono font-bold text-xl sm:text-2xl text-slate-900 truncate tabular-nums tracking-tight">
 <CountUp
 value={k.value}
 format={(n) =>
 k.money
 ? `${Math.round(n).toLocaleString("vi-VN")}đ`
 : `${Math.round(n).toLocaleString("vi-VN")}${k.suffix ?? ""}`
 }
 />
 </p>
 </div>
 <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200/70 text-[#0369a1] flex items-center justify-center shrink-0">
 {k.icon}
 </div>
 </div>
 </Reveal>
 ))}
 </div>

  <SectionCard>
  <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
  <h3 className="font-bold text-slate-900 text-sm">Tổng quan tháng</h3>
  {report && (
  <span className="text-[14px] font-mono text-slate-500">
  Tổng tháng này: {formatMoney(report.totalRevenueThisMonth)} • Lấp đầy TB: {report.avgOccupancyRate}
  </span>
  )}
  </div>
  {loading ? (
  <div className="skeleton-shimmer h-16 w-full rounded-xl" />
  ) : monthly.length === 0 ? (
  <p className="text-[14px] text-slate-500 text-center py-4">
  Chưa có dữ liệu doanh thu trong khoảng thời gian này.
  </p>
  ) : (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
  {monthly.map((m, i) => (
  <div key={i} className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 min-w-0">
  <p className="text-[14px] font-bold text-slate-500 truncate">{String(m.month).replace(" (Dự kiến)", "*")}</p>
  <p className="font-mono font-bold text-slate-900 text-[14px] truncate">{formatMoney(Number(m.revenue) || 0)}</p>
  </div>
  ))}
  </div>
  )}
  </SectionCard>
 {/* ===== BIỂU ĐỒ THỐNG KÊ (recharts) ===== */}
 <div className="pt-2">
 <div className="flex items-center gap-2 mb-3">
 <h3 className="font-bold text-slate-900 text-sm">Biểu đồ thống kê</h3>
 <span className="text-[14px] text-slate-500">— dữ liệu trực tiếp </span>
 </div>
 <AdminCharts />
 </div>
 </div>
 );
}
