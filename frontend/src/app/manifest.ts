import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Turfzone - Đặt Sân Bóng Đá & Tổ Chức Giải Đấu",
    short_name: "Turfzone",
    description:
      "Nền tảng đặt sân bóng đá trực tuyến, thanh toán cọc VietQR 24/7, bắt kèo giao hữu và tổ chức giải đấu phong trào.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0369a1",
    lang: "vi",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/turfzone-logo.png",
        sizes: "1024x341",
        type: "image/png",
      },
    ],
  };
}
