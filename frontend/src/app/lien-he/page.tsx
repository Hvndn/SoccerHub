import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, MapPin, Phone, Clock } from "lucide-react";
import ContactFormClient from "./ContactFormClient";

export const metadata: Metadata = {
  title: "Liên Hệ Hỗ Trợ Đặt Sân & Hợp Tác Cụm Sân Đà Nẵng",
  description:
    "Liên hệ đội ngũ Turfzone tại Đà Nẵng để được hỗ trợ đặt sân, đối soát cọc VietQR, hợp tác cụm sân đối tác và tổ chức giải đấu.",
  alternates: {
    canonical: "/lien-he",
  },
};

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <Link href="/" className="font-bold text-xl tracking-tight text-slate-900">
            Turf<span className="text-[#0369a1]">Zone</span>
          </Link>
          <div className="flex items-center gap-3 text-[13px] font-semibold">
            <Link href="/gioi-thieu" className="text-slate-600 hover:text-[#0369a1]">
              Giới thiệu
            </Link>
            <Link href="/chinh-sach" className="text-slate-600 hover:text-[#0369a1]">
              Chính sách
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Trang chủ</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h1 className="text-2xl font-bold text-slate-900">Liên hệ Turfzone</h1>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Hỗ trợ đặt sân, đối soát cọc VietQR, hợp tác chủ sân và tư vấn tổ chức giải đấu tại Đà Nẵng.
            </p>
            <div className="space-y-3 pt-2 text-[14px] text-slate-700">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#0369a1] shrink-0 mt-1" />
                <span>Địa chỉ: 12 Phan Đăng Lưu, Hòa Cường Nam, Quận Hải Châu, TP. Đà Nẵng</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#0369a1] shrink-0" />
                <span>Hotline: 0905 123 456</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#0369a1] shrink-0" />
                <span>Email: hotro@turfzone.vn</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[#0369a1] shrink-0" />
                <span>Giờ hỗ trợ: 06:00 – 23:00 mỗi ngày</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Gửi thông tin liên hệ</h2>
          <ContactFormClient />
        </div>

        <section className="lg:col-span-12 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Câu hỏi thường gặp khi liên hệ Turfzone</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[14px]">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <h3 className="font-bold text-slate-900">Làm sao đăng ký cụm sân lên Turfzone?</h3>
              <p className="text-slate-600 leading-relaxed">
                Chủ sân tại Đà Nẵng chọn mục Hợp tác mở cụm sân đối tác ở biểu mẫu trên hoặc đăng ký tài khoản Chủ sân để cấu hình sơ đồ sân, bảng giá và tài khoản nhận cọc VietQR.
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <h3 className="font-bold text-slate-900">Thời gian đối soát &amp; hoàn cọc khi trời mưa?</h3>
              <p className="text-slate-600 leading-relaxed">
                Khi cụm sân xác nhận tạm hoãn do thời tiết hoặc khách hủy trước 24 giờ, hệ thống ghi nhận hoàn 100% tiền cọc VietQR và hỗ trợ dời lịch sang khung giờ khác.
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <h3 className="font-bold text-slate-900">Hỗ trợ tổ chức giải đấu như thế nào?</h3>
              <p className="text-slate-600 leading-relaxed">
                Ban tổ chức được cấp cổng quản lý riêng: mở đăng ký đội, bốc thăm chia nhánh công khai, xếp lịch tránh trùng ca sân và cập nhật bảng xếp hạng trực tiếp.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
