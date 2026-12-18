import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Chính Sách & Điều Khoản",
  description:
    "Chính sách bảo mật thông tin, điều khoản sử dụng và quy định đặt cọc, dời lịch, hoàn cọc VietQR trên Turfzone.",
  alternates: {
    canonical: "/chinh-sach",
  },
};

export default function PolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <Link href="/" className="font-bold text-xl tracking-tight text-slate-900">
            Turf<span className="text-[#0369a1]">Zone</span>
          </Link>
          <div className="flex items-center gap-3 text-[13px] font-semibold">
            <Link href="/gioi-thieu" className="text-slate-600 hover:text-[#0369a1]">
              Giới thiệu
            </Link>
            <Link href="/lien-he" className="text-slate-600 hover:text-[#0369a1]">
              Liên hệ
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

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-2">
          <h1 className="text-2xl font-bold text-slate-900">Chính Sách &amp; Điều Khoản Turfzone</h1>
          <p className="text-[14px] text-slate-600">
            Áp dụng cho toàn bộ người chơi, chủ cụm sân đối tác và ban tổ chức giải đấu tại Đà Nẵng.
          </p>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-lg font-bold text-slate-900">Chính sách đặt cọc, dời lịch và hoàn cọc</h2>
          </div>
          <ul className="space-y-2 text-[14px] text-slate-700 leading-relaxed list-disc pl-5">
            <li>Hoàn 100% tiền cọc VietQR nếu hủy lịch trước giờ thi đấu từ 24 giờ trở lên hoặc cụm sân thông báo tạm ngưng do thời tiết xấu.</li>
            <li>Hoàn 50% tiền cọc nếu hủy trước giờ thi đấu từ 6 đến dưới 24 giờ.</li>
            <li>Hủy sát giờ thi đấu (dưới 6 giờ) không hoàn cọc; người đặt có thể nhượng lại ca trên Sàn Nhượng Ca.</li>
            <li>Mọi giao dịch chuyển khoản đều được đối soát theo mã vé đặt sân tại hệ thống.</li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#0369a1]" />
            <h2 className="text-lg font-bold text-slate-900">Chính sách bảo mật và sử dụng dịch vụ</h2>
          </div>
          <ul className="space-y-2 text-[14px] text-slate-700 leading-relaxed list-disc pl-5">
            <li>Thông tin cá nhân (họ tên, số điện thoại, email) chỉ dùng cho mục đích xác nhận lịch đặt sân, điều hành giải đấu và liên hệ ghép kèo.</li>
            <li>Cầu thủ và đội bóng có trách nhiệm có mặt đúng giờ, bảo quản tài sản sân và bàn giao sân khi kết thúc ca.</li>
            <li>Chủ cụm sân chịu trách nhiệm đảm bảo mặt sân, hệ thống đèn chiếu sáng và xác thực đúng tọa độ, bảng giá niêm yết.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
