"use client";

import React from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";

interface WizardPageShellProps {
 backHref?: string;
 onBack?: () => void;
 backLabel: string;
 crumb: string;
 title: string;
 subtitle: string;
 children: React.ReactNode;
}

/**
 * Khung trang wizard dùng chung: header gọn + breadcrumb + container chuẩn
 * max-w-[1720px] px-[50px] theo quy chuẩn ui-design-consistency.
 */
export default function WizardPageShell({
 backHref,
 onBack,
 backLabel,
 crumb,
 title,
 subtitle,
 children,
}: WizardPageShellProps) {
 return (
 <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
 {/* Slim header (chỉ giữ logo để không lặp nút Quay lại với breadcrumb và chân form) */}
 <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
 <div className="max-w-[1720px] w-full mx-auto px-4 sm:px-8 lg:px-[50px] py-3 flex items-center justify-between gap-3">
 <Link
 href="/"
 className="flex items-center gap-2 font-bold text-lg tracking-tight text-slate-900 "
 >
 <span className="text-sky-800 ">Turf</span>Zone
 </Link>
 </div>
 </header>

 <main className="flex-1 max-w-[1720px] w-full mx-auto px-4 sm:px-8 lg:px-[50px] py-4 sm:py-8">
 <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5">
 {/* Breadcrumb */}
 <nav aria-label="Điều hướng" className="flex items-center gap-1.5 text-[14px] text-slate-500">
 <MapPin className="w-3.5 h-3.5" />
 <Link href="/" className="hover:underline font-semibold">Trang chủ</Link>
 <span aria-hidden>›</span>
 {onBack ? (
 <button type="button" onClick={onBack} className="hover:underline font-semibold cursor-pointer">
 {backLabel.replace(/^←\s*/, "").replace(/^Quay lại\s*/i, "") || "Danh sách"}
 </button>
 ) : (
 <Link href={backHref ?? "/"} className="hover:underline font-semibold">
 {backLabel.replace(/^←\s*/, "").replace(/^Quay lại\s*/i, "") || "Danh sách"}
 </Link>
 )}
 <span aria-hidden>›</span>
 <span className="font-bold text-sky-800 ">{crumb}</span>
 </nav>

 <div>
 <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 ">
 {title}
 </h1>
 <p className="mt-1 text-[14px] sm:text-sm text-slate-500">{subtitle}</p>
 </div>

 {children}
 </div>
 </main>

 <footer className="border-t border-slate-200 py-4">
 <p className="text-center text-[14px] text-slate-600 ">
 © 2026 Turfzone — Đồ Án Tốt Nghiệp: Hệ thống quản lý sân bóng & giải đấu phủi.
 </p>
 </footer>
 </div>
 );
}
