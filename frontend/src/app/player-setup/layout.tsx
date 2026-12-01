import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Thiết Lập Hồ Sơ Cầu Thủ",
  robots: { index: false, follow: false },
};

export default function PlayerSetupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
