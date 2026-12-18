import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPin, ShieldCheck, Trophy, Users, Calendar } from "lucide-react";

export const metadata: Metadata = {
  title: "Giới Thiệu Doanh Nghiệp",
  description:
    "Tìm hiểu về Turfzone - nền tảng đặt sân bóng đá cỏ nhân tạo, ghép kèo ELO và tổ chức giải đấu phong trào tại Đà Nẵng.",
  alternates: {
    canonical: "/gioi-thieu",
  },
};

const PARTNER_PITCHES = [
  { name: "Cụm Sân Bóng Đá Đại Nắng", area: "Quận Hải Châu, Đà Nẵng", type: "Sân 5 · Sân 7" },
  { name: "Cụm Sân Tuyên Sơn Sport", area: "Quận Hải Châu, Đà Nẵng", type: "Sân 7 · Sân 11" },
  { name: "Sân Mini Hải Châu Arena", area: "Quận Hải Châu, Đà Nẵng", type: "Sân 5 · Sân 7" },
  { name: "Cụm Sân Cẩm Lệ Futsal", area: "Quận Cẩm Lệ, Đà Nẵng", type: "Futsal · Sân 5" },
];

const TESTIMONIALS = [
  {
    author: "Nguyễn Văn An",
    role: "Đội trưởng FC Phù Đổng Hải Châu",
    quote: "Đặt sân theo giờ thực và cọc VietQR rất rõ ràng, không còn cảnh trùng ca hay mất cọc khi đổi lịch mưa.",
  },
  {
    author: "Trần Thị Lan",
    role: "Quản lý Cụm Sân Đại Nắng",
    quote: "Bảng ma trận ca sân giúp quầy kiểm soát tiền cọc và bàn giao ca đúng giờ dễ dàng hơn hẳn sổ tay trước đây.",
  },
  {
    author: "Lê Văn Minh",
    role: "Ban Tổ Chức Cúp Đà Nẵng",
    quote: "Tính năng bốc thăm chia nhánh và cập nhật tỷ số trực tiếp giúp các đội theo dõi bảng xếp hạng minh bạch.",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <Link href="/" className="font-bold text-xl tracking-tight text-slate-900">
            Turf<span className="text-[#0369a1]">Zone</span>
          </Link>
          <div className="flex items-center gap-3 text-[13px] font-semibold">
            <Link href="/lien-he" className="text-slate-600 hover:text-[#0369a1]">
              Liên hệ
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

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
          <p className="text-[13px] font-semibold text-[#0369a1]">Về Turfzone Đà Nẵng</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Nền tảng kết nối đặt sân, ghép kèo và tổ chức giải đấu tại Đà Nẵng
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
            Turfzone được xây dựng từ năm 2025 tại Đà Nẵng với mục tiêu số hóa quy trình thuê sân bóng đá cỏ nhân tạo,
            giúp cầu thủ xem lịch trống theo thời gian thực, thanh toán cọc minh bạch qua VietQR và hỗ trợ chủ sân,
            ban tổ chức vận hành giải đấu bài bản.
          </p>
          <div className="pt-2 flex flex-wrap gap-3 text-[13px] text-slate-700">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <MapPin className="w-4 h-4 text-[#0369a1]" />
              <span>Địa chỉ: 12 Phan Đăng Lưu, Hòa Cường Nam, Hải Châu, Đà Nẵng</span>
            </span>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <Calendar className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-base font-bold text-slate-900">Đặt sân theo giờ thực</h2>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Hiển thị chính xác ca trống theo từng cụm sân tại Đà Nẵng, giữ chỗ tức thì bằng VietQR và hỗ trợ dời lịch linh hoạt.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <Users className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-base font-bold text-slate-900">Ghép kèo cân sức ELO</h2>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Tìm đối thủ giao hữu hoặc bổ sung người giờ chót dựa trên trình độ ELO, phong độ gần nhất và khu vực thi đấu.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <Trophy className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-base font-bold text-slate-900">Điều hành giải đấu</h2>
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Quản lý đăng ký đội, bốc thăm chia nhánh công khai, xếp lịch tránh trùng giờ sân và cập nhật bảng xếp hạng tự động.
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Cụm sân đối tác tiêu biểu</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PARTNER_PITCHES.map((p) => (
              <div key={p.name} className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-bold text-slate-900">{p.name}</p>
                  <p className="text-[13px] text-slate-600 mt-0.5">{p.area}</p>
                </div>
                <span className="text-[13px] font-semibold text-[#0369a1] shrink-0">{p.type}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-lg font-bold text-slate-900">Phản hồi từ người dùng tại Đà Nẵng</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {TESTIMONIALS.map((item) => (
              <div key={item.author} className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
                <p className="text-[14px] text-slate-700 leading-relaxed">&ldquo;{item.quote}&rdquo;</p>
                <div>
                  <p className="text-[14px] font-bold text-slate-900">{item.author}</p>
                  <p className="text-[13px] text-slate-500">{item.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Cần tư vấn hợp tác cụm sân hoặc tổ chức giải?</h2>
            <p className="text-[14px] text-slate-600 mt-0.5">Đội ngũ Turfzone hỗ trợ trực tiếp tại Đà Nẵng và trực tuyến 24/7.</p>
          </div>
          <Link
            href="/lien-he"
            className="px-4 py-2.5 rounded-lg bg-[#0369a1] hover:bg-[#075985] text-white text-[14px] font-semibold text-center shrink-0"
          >
            Liên Hệ Ngay
          </Link>
        </section>
      </main>
    </div>
  );
}
