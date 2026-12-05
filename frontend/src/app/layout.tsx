import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthProvider } from "@/context/AuthContext";
import BootSplash from "@/components/BootSplash";
import Toaster from "@/components/Toaster";
import GlobalMaintenanceBanner from "@/components/GlobalMaintenanceBanner";
import SmartAnnouncementTicker from "@/components/SmartAnnouncementTicker";
import { SiteConfigProvider } from "@/components/SiteConfigContext";
import SiteAiAssistantSlot from "@/components/SiteAiAssistantSlot";

/**
 * Be Vietnam Pro: font thiết kế cho tiếng Việt, hỗ trợ đầy đủ dấu và toàn bộ
 * dải weight (400 → 900). Dùng next/font để self-host, không phụ thuộc request
 * ra fonts.googleapis.com — tránh tình trạng "chữ đậm chữ nhạt" do fallback font
 * khi tải font thất bại trên mạng di động.
 */
const beVietnamPro = Be_Vietnam_Pro({
 subsets: ["latin", "vietnamese"],
 weight: ["400", "500", "600", "700", "800", "900"],
 style: ["normal", "italic"],
 variable: "--font-sans",
 display: "swap",
 fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

const jetbrainsMono = JetBrains_Mono({
 subsets: ["latin", "vietnamese"],
 weight: ["500", "600", "700", "800"],
 variable: "--font-mono",
 display: "swap",
 fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://soccer-hub-wheat.vercel.app";

export const metadata: Metadata = {
 metadataBase: new URL(SITE_URL),
 title: {
  default: "Turfzone - Đặt Sân Bóng Đá Trực Tuyến & Tổ Chức Giải Đấu",
  template: "%s | Turfzone",
 },
 description:
  "Nền tảng đặt sân bóng đá cỏ nhân tạo trực tuyến theo thời gian thực, thanh toán cọc VietQR 24/7, ghép kèo giao hữu cân sức theo ELO và tổ chức giải đấu chuyên nghiệp.",
 keywords: [
  "đặt sân bóng đá",
  "thuê sân cỏ nhân tạo",
  "đặt sân bóng Đà Nẵng",
  "tổ chức giải đấu bóng đá",
  "tìm đối thủ giao hữu",
  "Turfzone",
  "VietQR đặt sân",
 ],
 authors: [{ name: "Turfzone Team" }],
 creator: "Turfzone",
 publisher: "Turfzone",
 alternates: {
  canonical: "/",
 },
 openGraph: {
  type: "website",
  locale: "vi_VN",
  url: SITE_URL,
  siteName: "Turfzone",
  title: "Turfzone - Đặt Sân Bóng Đá Trực Tuyến & Tổ Chức Giải Đấu",
  description:
   "Tìm sân bóng gần nhất, đặt cọc tức thì qua VietQR 24/7, bắt kèo cân sức ELO và điều hành giải đấu bóng đá phong trào chuyên nghiệp.",
  images: [
   {
    url: "/turfzone-logo.png",
    width: 1024,
    height: 341,
    alt: "Turfzone - Hệ thống đặt sân bóng đá và tổ chức giải đấu",
   },
  ],
 },
 twitter: {
  card: "summary_large_image",
  title: "Turfzone - Đặt Sân Bóng Đá & Tổ Chức Giải Đấu",
  description:
   "Đặt sân bóng đá trực tuyến, thanh toán cọc VietQR 24/7, tìm đối thủ cân sức và tổ chức giải đấu chuyên nghiệp.",
  images: ["/turfzone-logo.png"],
 },
 robots: {
  index: true,
  follow: true,
  googleBot: {
   index: true,
   follow: true,
   "max-image-preview": "large",
   "max-snippet": -1,
  },
 },
 icons: {
  icon: "/icon.svg",
  apple: "/turfzone-logo.png",
 },
};

export const viewport: Viewport = {
 width: "device-width",
 initialScale: 1,
 maximumScale: 5,
 viewportFit: "cover",
 // Giao diện SÁNG HOÀN TOÀN: không khai báo theme-color cho prefers-color-scheme: dark
 // để thanh trình duyệt / mobile không đổi nền tối khi hệ điều hành ở chế độ tối.
 themeColor: "#ffffff",
};

export default function RootLayout({
 children,
}: {
 children: React.ReactNode;
}) {
 const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
   {
    "@type": "WebSite",
    name: "Turfzone",
    url: SITE_URL,
    description:
     "Nền tảng đặt sân bóng đá cỏ nhân tạo trực tuyến, thanh toán cọc VietQR 24/7, ghép kèo giao hữu và tổ chức giải đấu.",
    inLanguage: "vi-VN",
   },
   {
    "@type": "SportsActivityLocation",
    name: "Turfzone - Hệ Thống Sân Bóng Đá & Giải Đấu",
    url: SITE_URL,
    sport: "Soccer",
    areaServed: "Đà Nẵng, Việt Nam",
   },
  ],
 };

 return (
 <html
 lang="vi"
 suppressHydrationWarning
 className={`${beVietnamPro.variable} ${jetbrainsMono.variable} overflow-x-hidden`}
 >
 <body className="min-h-screen bg-slate-50 text-slate-900 transition-colors duration-300 overflow-x-hidden antialiased">
  <script
   type="application/ld+json"
   dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
  />
  <script async defer src="https://accounts.google.com/gsi/client"></script>
 <AuthProvider>
 <SiteConfigProvider>
 <ThemeProvider>
 {/* Vòng xoay hiện ngay khi F5, tự ẩn sau khi React mount */}
 <BootSplash />
 {/* Thông báo nhỏ góc phải, thay cho window.alert */}
 <Toaster />
 <GlobalMaintenanceBanner />
 <SmartAnnouncementTicker />
 {children}
 <SiteAiAssistantSlot />
 </ThemeProvider>
 </SiteConfigProvider>
 </AuthProvider>
 </body>
 </html>
 );
}
