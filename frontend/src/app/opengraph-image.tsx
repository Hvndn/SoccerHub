import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Turfzone - Đặt Sân Bóng Đá Trực Tuyến & Tổ Chức Giải Đấu";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #f8fafc 0%, #e0f2fe 55%, #f0f9ff 100%)",
          fontFamily: "sans-serif",
          color: "#0f172a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              background: "#0369a1",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 900,
            }}
          >
            T
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: "28px", fontWeight: 900, color: "#0369a1" }}>
              Turfzone
            </span>
            <span style={{ fontSize: "16px", fontWeight: 600, color: "#475569" }}>
              Hệ sinh thái bóng đá phong trào Đà Nẵng
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: "54px",
              fontWeight: 900,
              lineHeight: 1.15,
              color: "#0f172a",
            }}
          >
            Đặt Sân Bóng Đá Trực Tuyến & Tổ Chức Giải Đấu
          </div>
          <div style={{ fontSize: "24px", fontWeight: 500, color: "#334155", lineHeight: 1.4 }}>
            Giữ ca nhanh VietQR 24/7 • Ghép kèo cân sức ELO • Bốc thăm & Bảng xếp hạng trực tiếp
          </div>
        </div>

        <div style={{ display: "flex", gap: "16px", fontSize: "18px", fontWeight: 700 }}>
          <div
            style={{
              padding: "10px 20px",
              borderRadius: "999px",
              background: "#0369a1",
              color: "#ffffff",
            }}
          >
            Sân 5 • Sân 7 • Sân 11
          </div>
          <div
            style={{
              padding: "10px 20px",
              borderRadius: "999px",
              background: "#ffffff",
              color: "#0f172a",
              border: "1px solid #cbd5e1",
            }}
          >
            Cọc VietQR Tự Động
          </div>
          <div
            style={{
              padding: "10px 20px",
              borderRadius: "999px",
              background: "#ffffff",
              color: "#0f172a",
              border: "1px solid #cbd5e1",
            }}
          >
            Điều Hành Giải Đấu
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
