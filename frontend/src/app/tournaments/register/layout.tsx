import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng Ký Tham Gia Giải Đấu",
  description:
    "Đăng ký đội bóng tham gia giải đấu trên Turfzone: liên kết nhanh danh sách thành viên từ Câu lạc bộ, bổ sung cầu thủ và thanh toán lệ phí trực tuyến.",
  alternates: { canonical: "/tournaments/register" },
  openGraph: {
    title: "Đăng Ký Tham Gia Giải Đấu | Turfzone",
    description:
      "Nạp nhanh đội hình từ Câu lạc bộ và đăng ký tranh tài giải đấu bóng đá phong trào trên Turfzone.",
    url: "/tournaments/register",
  },
};

export default function RegisterTournamentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
