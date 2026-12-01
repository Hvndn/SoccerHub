import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Khởi Tạo Giải Đấu Mới",
  description:
    "Tạo giải đấu bóng đá sân 5, sân 7, sân 11 hoặc Futsal trên Turfzone với tính năng bốc thăm chia nhánh số hóa, xếp lịch tự động và bảng xếp hạng trực tiếp.",
  alternates: { canonical: "/tournaments/new" },
  openGraph: {
    title: "Khởi Tạo Giải Đấu Mới | Turfzone",
    description:
      "Thiết lập giải đấu bóng đá phong trào chuyên nghiệp trên Turfzone trong vài bước.",
    url: "/tournaments/new",
  },
};

export default function NewTournamentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
