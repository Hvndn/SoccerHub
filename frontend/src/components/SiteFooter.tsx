"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MapPin, Phone, Mail, FileText, ShieldCheck, ChevronUp } from "lucide-react";
import { useSiteConfig } from "@/components/SiteConfigContext";

export default function SiteFooter({
  showBottomNav,
  onNavigateTab,
}: {
  showBottomNav: boolean;
  onNavigateTab?: (tab: string) => void;
}) {
  const { config } = useSiteConfig();
  const [openPolicy, setOpenPolicy] = useState<"terms" | "refund" | null>(null);

  if (!config.footer.enabled) return null;

  return (
    <footer
      className={`bg-white border-t border-slate-200 pt-8 transition-colors duration-300 ${
        showBottomNav ? "pb-28 lg:pb-8" : "pb-8"
      }`}
    >
      <div
        className="w-full mx-auto px-4 sm:px-6 xl:px-8 2xl:px-[50px] space-y-6"
        style={{ maxWidth: config.theme.containerWidth || "1720px" }}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Cột Thương hiệu */}
          <div className="md:col-span-5 space-y-2.5">
            <div className="flex items-center gap-2.5">
              {config.theme.logoUrl && (
                <img
                  src={config.theme.logoUrl}
                  alt={config.theme.brandName}
                  className="h-8 w-auto object-contain"
                />
              )}
              <span className="text-xl font-bold text-slate-900">
                {config.theme.brandName || "Turfzone"}
              </span>
            </div>
            <p className="text-[14px] text-slate-600 leading-relaxed max-w-md">
              {config.footer.description}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {config.footer.facebookUrl && (
                <a
                  href={config.footer.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[13px] font-bold transition-colors"
                >
                  Facebook
                </a>
              )}
              {config.footer.zaloUrl && (
                <a
                  href={config.footer.zaloUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[13px] font-bold transition-colors"
                >
                  Zalo OA
                </a>
              )}
              {config.footer.tiktokUrl && (
                <a
                  href={config.footer.tiktokUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[13px] font-bold transition-colors"
                >
                  TikTok
                </a>
              )}
            </div>
          </div>

          {/* Cột Điều hướng nhanh */}
          <div className="md:col-span-3 space-y-2.5">
            <h4 className="text-[14px] font-bold text-slate-900">Khám Phá Nhanh</h4>
            <div className="flex flex-col items-start gap-1.5 text-[14px] text-slate-600">
              <button
                type="button"
                onClick={() => onNavigateTab?.("home")}
                className="hover:text-[#0369a1] font-medium cursor-pointer"
              >
                {config.navbarLabels.home}
              </button>
              {config.sections.showBookingTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("booking")}
                  className="hover:text-[#0369a1] font-medium cursor-pointer"
                >
                  {config.navbarLabels.booking}
                </button>
              )}
              {config.sections.showMatchmakingTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("matchmaking")}
                  className="hover:text-[#0369a1] font-medium cursor-pointer"
                >
                  {config.navbarLabels.matchmaking}
                </button>
              )}
              {config.sections.showTournamentsTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("tournaments")}
                  className="hover:text-[#0369a1] font-medium cursor-pointer"
                >
                  {config.navbarLabels.tournaments}
                </button>
              )}
              <Link href="/gioi-thieu" className="hover:text-[#0369a1] font-medium">
                Giới thiệu doanh nghiệp
              </Link>
              <Link href="/lien-he" className="hover:text-[#0369a1] font-medium">
                Liên hệ hỗ trợ
              </Link>
              <Link href="/chinh-sach" className="hover:text-[#0369a1] font-medium">
                Chính sách &amp; điều khoản
              </Link>
            </div>
          </div>

          {/* Cột Liên hệ & Chính sách */}
          <div className="md:col-span-4 space-y-2.5">
            <h4 className="text-[14px] font-bold text-slate-900">Liên Hệ & Chính Sách</h4>
            <div className="space-y-1.5 text-[14px] text-slate-600">
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#0369a1] shrink-0 mt-0.5" />
                <span>
                  Địa chỉ: {config.footer.address || "12 Phan Đăng Lưu, Hòa Cường Nam, Hải Châu, Đà Nẵng"}
                </span>
              </p>
              {config.theme.hotline && (
                <p className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#0369a1] shrink-0" />
                  <span>Hotline: {config.theme.hotline}</span>
                </p>
              )}
              {config.theme.contactEmail && (
                <p className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0369a1] shrink-0" />
                  <span>{config.theme.contactEmail}</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpenPolicy((p) => (p === "terms" ? null : "terms"))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[13px] font-bold text-slate-700 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Điều khoản sử dụng</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenPolicy((p) => (p === "refund" ? null : "refund"))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[13px] font-bold text-slate-700 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Chính sách hoàn cọc</span>
              </button>
            </div>
          </div>
        </div>

        {/* Khối chính sách mở rộng inline (không dùng modal) */}
        {openPolicy && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-[14px] font-bold text-slate-900">
                {openPolicy === "terms" ? "Điều khoản sử dụng sàn" : "Chính sách hoàn cọc & bảo lưu"}
              </h5>
              <button
                type="button"
                onClick={() => setOpenPolicy(null)}
                className="inline-flex items-center gap-1 text-[13px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
                <span>Thu gọn</span>
              </button>
            </div>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              {openPolicy === "terms" ? config.footer.termsText : config.footer.refundPolicyText}
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-[13px] text-slate-500">
          <p>{config.footer.copyrightText}</p>
          <p className="font-semibold text-slate-600">{config.theme.brandTagline}</p>
        </div>
      </div>
    </footer>
  );
}
