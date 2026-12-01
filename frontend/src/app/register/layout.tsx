import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng Ký Tài Khoản",
  description:
    "Đăng ký tài khoản Turfzone miễn phí cho Cầu thủ, Chủ cụm sân bóng đá và Ban tổ chức giải đấu để đặt sân VietQR, bắt kèo ELO và quản lý đội bóng.",
  alternates: { canonical: "/register" },
  openGraph: {
    title: "Đăng Ký Tài Khoản | Turfzone",
    description:
      "Tham gia cộng đồng bóng đá phong trào Turfzone: đặt sân nhanh, bắt kèo cân sức và tổ chức giải đấu chuyên nghiệp.",
    url: "/register",
  },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
