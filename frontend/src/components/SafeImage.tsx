"use client";

import React, { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

type SafeImageProps = React.ImgHTMLAttributes<HTMLImageElement> & {
 /** Nhãn hiện trên khung placeholder khi ảnh không tải được */
 fallbackLabel?: string;
 /** Nội dung thay thế hoàn toàn khi ảnh lỗi (ví dụ chữ viết tắt của avatar) */
 fallback?: React.ReactNode;
 /** Ưu tiên tải ngay cho ảnh vùng đầu trang (LCP), tắt lazy loading */
 priority?: boolean;
 /** Ảnh dự phòng nếu src chính bị lỗi tải */
 fallbackSrc?: string;
};

function normalizeBrokenExternalUrl(url?: string): string | undefined {
 if (!url) return url;
 if (url.includes("photo-1529900241452-f47268d87ec9")) return "/images/pitch-7.jpg";
 if (url.includes("photo-1508098682722-e99c43a406b2")) return "/images/pitch-11.jpg";
 return url;
}

/**
 * <img> có ảnh dự phòng.
 *
 * Trước đây mọi ảnh đều render thẳng; khi URL hỏng (ảnh sân bị xóa trên hosting,
 * link Unsplash hết hạn, mạng yếu) trình duyệt hiện đúng biểu tượng "ảnh vỡ" —
 * trông như lỗi ứng dụng khi thực ra chỉ là ảnh không tải được.
 */
export default function SafeImage({
 src,
 alt,
 className = "",
 fallbackLabel,
 fallback,
 priority = false,
 fallbackSrc,
 loading,
 decoding,
 ...rest
}: SafeImageProps) {
 const normalizedSrc = normalizeBrokenExternalUrl(src);
 const [failed, setFailed] = useState(false);
 const [usedFallbackSrc, setUsedFallbackSrc] = useState(false);

 // Đổi sang ảnh khác thì thử lại từ đầu
 useEffect(() => {
 setFailed(false);
 setUsedFallbackSrc(false);
 }, [normalizedSrc, fallbackSrc]);

 const activeSrc = usedFallbackSrc && fallbackSrc ? fallbackSrc : normalizedSrc;

 if (!activeSrc || failed) {
 // Avatar và các chỗ cần giữ bố cục: cho phép truyền nội dung thay thế riêng
 if (fallback) return <>{fallback}</>;
 return (
 <div
 role="img"
 aria-label={alt || "Ảnh không tải được"}
 className={`${className} flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-500`}
 >
 <ImageOff className="w-6 h-6 shrink-0" />
 <span className="text-[14px] font-bold text-center px-2 leading-tight">
 {fallbackLabel || alt || "Ảnh không tải được"}
 </span>
 </div>
 );
 }

 return (
 // eslint-disable-next-line @next/next/no-img-element
 <img
  src={activeSrc}
  alt={alt}
  className={className}
  loading={loading ?? (priority ? "eager" : "lazy")}
  decoding={decoding ?? "async"}
  fetchPriority={priority ? "high" : undefined}
  onError={() => {
   if (!usedFallbackSrc && fallbackSrc && fallbackSrc !== activeSrc) {
    setUsedFallbackSrc(true);
   } else {
    setFailed(true);
   }
  }}
  {...rest}
 />
 );
}