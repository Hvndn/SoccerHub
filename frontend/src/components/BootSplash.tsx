"use client";

/**
 * SEO-first initial paint: không dùng màn phủ full-screen chặn SSR/LCP.
 * Giữ component export để tương thích layout, trả về null để nội dung chính hiển thị ngay lập tức.
 */
export default function BootSplash() {
  return null;
}