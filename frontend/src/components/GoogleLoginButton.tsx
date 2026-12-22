"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { LogIn, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { setAuthToken, API_BASE_URL } from "@/lib/api";
import { markPlayerSetupPending } from "@/components/PlayerSetup";

/**
 * Nút "Đăng nhập bằng Google".
 *
 * Dùng Google Identity Services (GSI) — script được load từ CDN của Google.
 * Cần biến môi trường NEXT_PUBLIC_GOOGLE_CLIENT_ID (đặt ở Railway/Netlify).
 *
 * Flow:
 *   1. Người dùng bấm nút → Google popup → người dùng chọn tài khoản
 *   2. Google trả về ID token (JWT) chứa email, tên, ảnh
 *   3. Frontend gửi ID token tới backend /api/v1/auth/google
 *   4. Backend xác minh với Google, tạo/tìm tài khoản, trả về JWT của Turfzone
 *   5. Frontend lưu token + cập nhật user state
 */
export default function GoogleLoginButton({
  mode = "login",
  role,
  disabled = false,
  className = "",
  onSuccess,
}: {
  mode?: "login" | "register";
  role?: "PLAYER" | "OWNER" | "ORGANIZER";
  disabled?: boolean;
  className?: string;
  onSuccess?: (user: any) => void;
}) {
  const { login } = useAuth();
  const buttonRef = useRef<HTMLDivElement>(null);
  const roleRef = useRef(role);
  const modeRef = useRef(mode);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clientId =
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    "494798256995-7p449g3n8mqm8gmaag0vgrgkulvv2tso.apps.googleusercontent.com";

  // Đánh thức backend + MySQL trên Railway ngay khi mở form đăng nhập/đăng ký
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/v1/pitches`, { method: "GET", cache: "no-store" }).catch(() => {});
  }, []);

  // Gửi ID token về backend với cơ chế tự động thử lại khi máy chủ đang thức dậy từ trạng thái Sleeping
  const postGoogleTokenWithRetry = useCallback(async (idToken: string) => {
    const maxAttempts = 8;
    const retryDelayMs = 1500;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt > 1) {
          setStatusText("Đang kết nối máy chủ…");
        } else {
          setStatusText("Đang đăng nhập…");
        }

        const r = await fetch(`${API_BASE_URL}/api/v1/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idToken,
            mode: modeRef.current,
            ...(roleRef.current ? { role: roleRef.current } : {}),
          }),
        });

        let data: any = null;
        try {
          data = await r.json();
        } catch {
          data = null;
        }

        if (r.ok) {
          return data;
        }

        // Lỗi 5xx thường xảy ra khi MySQL vừa tỉnh sau Sleeping -> thử lại
        if (r.status >= 500 && attempt < maxAttempts) {
          lastError = new Error(data?.message || "Máy chủ đang khởi động lại.");
          await new Promise((res) => setTimeout(res, retryDelayMs));
          continue;
        }

        throw new Error(data?.message || "Đăng nhập Google thất bại.");
      } catch (err: any) {
        const msg = String(err?.message || "");
        const isNetworkError =
          err instanceof TypeError ||
          /failed to fetch|networkerror|load failed|network request failed/i.test(msg);

        if (isNetworkError && attempt < maxAttempts) {
          lastError = err;
          await new Promise((res) => setTimeout(res, retryDelayMs));
          continue;
        }

        if (isNetworkError) {
          throw new Error(
            "Không thể kết nối tới máy chủ (máy chủ đang khởi động lại). Vui lòng thử lại sau vài giây."
          );
        }
        throw err;
      }
    }

    throw lastError || new Error("Không thể kết nối tới máy chủ. Vui lòng thử lại.");
  }, []);

  // Khởi tạo GSI khi component mount
  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    const init = () => {
      const g = (window as any).google;
      if (!g?.accounts?.id) return false;
      if (cancelled) return true;
      try {
        g.accounts.id.initialize({
          client_id: clientId,
          callback: async (resp: any) => {
            if (!resp?.credential) {
              setError("Không nhận được ID token từ Google.");
              return;
            }
            setLoading(true);
            setError(null);
            setStatusText("Đang xác thực với Google…");
            try {
              const data = await postGoogleTokenWithRetry(resp.credential);
              const token = data.token;
              if (token) {
                setAuthToken(token, data.user?.role);
              }
              // Chỉ PLAYER mới cần chuyển sang trang khởi tạo hồ sơ cầu thủ (/player-setup).
              // OWNER / ORGANIZER sẽ đi thẳng vào quy trình onboarding riêng ở trang chủ.
              const needsPlayerSetup =
                data.user?.role === "PLAYER" &&
                (data.user?.profileCompleted === false ||
                  !data.user?.area ||
                  !data.user?.position);
              if (needsPlayerSetup && data.user?.email) {
                markPlayerSetupPending(data.user.email);
              }
              onSuccessRef.current?.(data.user);
              if (needsPlayerSetup) {
                window.location.href = "/player-setup";
              } else {
                window.location.href = "/";
              }
            } catch (e: any) {
              setError(e?.message || "Đăng nhập Google thất bại.");
            } finally {
              setLoading(false);
              setStatusText(null);
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        setReady(true);
      } catch (e: any) {
        setError("Không khởi tạo được Google Sign-In.");
      }
      return true;
    };

    if (init()) return () => { cancelled = true; };

    // Script chưa load — chờ
    const interval = window.setInterval(() => {
      if (init()) window.clearInterval(interval);
    }, 300);
    const timeout = window.setTimeout(() => window.clearInterval(interval), 10000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [clientId, postGoogleTokenWithRetry]);

  // Render nút Google chính thức (có logo Google, đúng chuẩn branding)
  useEffect(() => {
    if (!ready || !buttonRef.current) return;
    const g = (window as any).google;
    if (!g?.accounts?.id) return;
    try {
      // Xóa nút cũ (nếu re-render)
      buttonRef.current.innerHTML = "";
      g.accounts.id.renderButton(buttonRef.current, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "signin",
        shape: "rectangular",
        logo_alignment: "left",
        width: 240,
      });
    } catch {
      /* ignore */
    }
  }, [ready, mode]);

  if (!clientId) {
    return (
      <div className="w-full space-y-2">
        <div className="grid grid-cols-2 gap-2.5 w-full">
          {/* Nút Google */}
          <button
            type="button"
            onClick={() => {
              setError("Đang kết nối Google Sign-In... Vui lòng cấu hình NEXT_PUBLIC_GOOGLE_CLIENT_ID trong .env.local để liên kết tài khoản thật.");
              setTimeout(() => setError(null), 4000);
            }}
            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[14px] shadow-xs transition-colors active:scale-95 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
              />
            </svg>
            <span>Google</span>
          </button>

          {/* Nút Facebook */}
          <button
            type="button"
            onClick={() => {
              setError("Đăng nhập Facebook đang trong giai đoạn đăng ký Meta App Review.");
              setTimeout(() => setError(null), 4000);
            }}
            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[14px] shadow-xs transition-colors active:scale-95 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" fill="#1877F2" viewBox="0 0 24 24">
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
            </svg>
            <span>Facebook</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="text-[14px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-center animate-fade-in font-medium">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-2">
      <div className="grid grid-cols-2 gap-2.5 w-full">
        {/* Nút Google: hiển thị gọn [Logo G] Google, phủ SDK Google trong suốt lên trên để click trực tiếp */}
        <div
          className={`relative overflow-hidden h-[40px] rounded border border-slate-300 bg-white hover:bg-slate-50 shadow-xs transition-colors cursor-pointer ${
            disabled || loading ? "opacity-60 pointer-events-none" : ""
          }`}
          title="Đăng nhập bằng Google"
        >
          <div className="flex items-center justify-center gap-2 h-full w-full text-slate-700 font-bold text-[14px] pointer-events-none select-none">
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
              />
            </svg>
            <span>Google</span>
          </div>
          <div
            ref={buttonRef}
            className={`absolute inset-0 flex items-center justify-center opacity-[0.01] cursor-pointer ${className}`}
          />
        </div>

        {/* Nút Facebook đồng hành bên cạnh */}
        <button
          type="button"
          onClick={() => {
            setError("Đăng nhập Facebook đang trong giai đoạn xét duyệt Meta App.");
            setTimeout(() => setError(null), 4000);
          }}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[14px] shadow-xs transition-colors active:scale-95 cursor-pointer h-[40px] w-full"
          title="Đăng nhập bằng Facebook"
        >
          <svg className="w-4 h-4 shrink-0" fill="#1877F2" viewBox="0 0 24 24">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
          </svg>
          <span>Facebook</span>
        </button>
      </div>

      {loading && (
        <p className="text-[14px] text-slate-500 text-center flex items-center justify-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0369a1]" />
          {statusText || "Đang xác thực với Google…"}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[14px] text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-center animate-fade-in font-medium">
          {error}
        </p>
      )}
    </div>
  );
}