/**
 * URL backend: ưu tiên biến môi trường, nếu thiếu thì tự chọn theo môi trường chạy
 * (production -> service thật, dev -> localhost) để không bao giờ rơi vào localhost
 * trên bản đã deploy — tránh lỗi "failed to fetch".
 */
import { toastInfo } from '@/lib/toast';
// Không tự chuyển sang offlineBackend để luôn đảm bảo dữ liệu thật từ MySQL.
const PROD_API_BASE_URL = 'https://turfzone-core-production.up.railway.app';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? PROD_API_BASE_URL : 'http://localhost:8080');

/**
 * Gọi API backend qua URL đã cấu hình (không hardcode localhost).
 * Dùng cho các chỗ gọi fetch trực tiếp ngoài apiRequest().
 */
export function apiUrl(path: string): string {
  if (path.startsWith('http')) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getAuthToken(role?: string): string | null {
  if (typeof window === 'undefined') return null;
  if (role) {
    const roleToken = sessionStorage.getItem(`Turfzone_token_${role}`) || localStorage.getItem(`Turfzone_token_${role}`);
    if (roleToken) return roleToken;
  }
  const defaultToken = sessionStorage.getItem('Turfzone_token') || localStorage.getItem('Turfzone_token');
  if (defaultToken) return defaultToken;

  // Fallback: check any existing Turfzone_token_* stored in sessionStorage or localStorage
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i);
    if (k && k.startsWith('Turfzone_token')) {
      const val = sessionStorage.getItem(k);
      if (val) return val;
    }
  }
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('Turfzone_token')) {
      const val = localStorage.getItem(k);
      if (val) return val;
    }
  }
  return null;
}

export function setAuthToken(token: string, role?: string) {
  if (typeof window !== 'undefined') {
    // Lưu đồng thời sessionStorage và localStorage để giữ đăng nhập khi F5 / mở tab mới
    sessionStorage.setItem('Turfzone_token', token);
    localStorage.setItem('Turfzone_token', token);
    if (role) {
      sessionStorage.setItem(`Turfzone_token_${role}`, token);
      localStorage.setItem(`Turfzone_token_${role}`, token);
    }
  }
}

export function removeAuthToken(role?: string) {
  if (typeof window !== 'undefined') {
    if (role) {
      sessionStorage.removeItem(`Turfzone_token_${role}`);
      localStorage.removeItem(`Turfzone_token_${role}`);
    }
    // Đăng xuất: Xoá TOÀN BỘ key token và tab role trong sessionStorage & localStorage
    const sessionKeys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('Turfzone_token') || k.startsWith('turfzone_'))) {
        sessionKeys.push(k);
      }
    }
    sessionKeys.forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.removeItem('turfzone_active_tab');
    sessionStorage.removeItem('Turfzone_token');

    const localKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('Turfzone_token')) {
        localKeys.push(k);
      }
    }
    localKeys.forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('Turfzone_token');
    localStorage.removeItem('Turfzone_user');

    // Dọn sạch mọi token theo vai trò
    ['PLAYER', 'OWNER', 'ORGANIZER', 'ADMIN'].forEach((r) => {
      sessionStorage.removeItem(`Turfzone_token_${r}`);
      localStorage.removeItem(`Turfzone_token_${r}`);
    });
  }
}

/**
 * Chặn ngay ở phía giao diện trước khi gọi endpoint bắt buộc đăng nhập.
 * Nếu không chặn, server trả 401 và người dùng chỉ thấy một thông báo lỗi kỹ thuật
 * khó hiểu. Trả về true nghĩa là đã đăng nhập, được phép gọi tiếp.
 */
export function ensureLoggedIn(action = 'thực hiện thao tác này'): boolean {
  if (getAuthToken()) return true;
  toastInfo(`Bạn cần đăng nhập để ${action}. Bấm nút "Đăng Nhập" ở góc trên bên phải nhé.`);
  return false;
}

/**
 * Gọi fetch và cập nhật trạng thái kết nối máy chủ.
 *
 * <p>Khi fetch ném lỗi (mất mạng / máy chủ sập) thì thay vì đẩy nguyên chuỗi
 * `TypeError: Failed to fetch` lên từng màn hình, ta ghi nhận trạng thái mất
 * kết nối để hiện thông báo toàn cục và ném lỗi thân thiện hơn.</p>
 *
 * <p>Hàm này import động module trạng thái để tránh vòng phụ thuộc
 * (backendStatus cần API_BASE_URL từ đây).</p>
 */
/** Thời gian chờ mặc định cho một lời gọi API (mili-giây). */
export const API_TIMEOUT_MS = 3500;

/** Circuit breaker: khi máy chủ cloud đang ngủ/khởi động lại, chuyển sang kho dữ liệu dự phòng tức thì trong 45s. */
export function markCloudOffline(_cooldownMs = 0) {
  // Đã tắt chế độ tự chuyển sang dữ liệu giả để luôn hiển thị dữ liệu thật từ MySQL.
}

export function isCloudOffline(): boolean {
  return false;
}

/**
 * fetch CÓ timeout + retry nhẹ 1 lần cho GET khi server trả 502/503/504.
 * Luôn làm việc với dữ liệu thật từ Backend MySQL (không lén tráo sang dữ liệu mẫu).
 */
const inflightGetRequests = new Map<string, Promise<Response>>();

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = API_TIMEOUT_MS
): Promise<Response> {
  const isAuthEndpoint = url.includes('/api/v1/auth/');
  const method = String(options.method || 'GET').toUpperCase();
  const canRetryOnce = method === 'GET' && !isAuthEndpoint;
  const effectiveTimeoutMs =
    isAuthEndpoint && timeoutMs === API_TIMEOUT_MS ? 20000 : Math.max(timeoutMs, 28000);

  const token = getAuthToken();
  const canDedupe = method === 'GET' && !options.signal && !isAuthEndpoint;
  const dedupeKey = canDedupe ? `${url}::${token ? token.slice(-12) : 'anon'}` : '';

  if (canDedupe && inflightGetRequests.has(dedupeKey)) {
    const sharedRes = await inflightGetRequests.get(dedupeKey)!;
    return sharedRes.clone();
  }

  const attemptFetch = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);

    const external = options.signal;
    if (external) {
      if (external.aborted) controller.abort();
      else external.addEventListener('abort', () => controller.abort(), { once: true });
    }

    try {
      const headers: Record<string, string> = {
        ...((options.headers as Record<string, string>) || {}),
      };
      if (token && !headers.Authorization && !headers.authorization) {
        headers.Authorization = `Bearer ${token}`;
      }
      return await fetch(url, { ...options, headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const runPromise = (async (): Promise<Response> => {
    let res = await attemptFetch();
    if (canRetryOnce && (res.status === 502 || res.status === 503 || res.status === 504)) {
      await new Promise((r) => setTimeout(r, 700));
      res = await attemptFetch();
    }
    return res;
  })();

  if (canDedupe) {
    inflightGetRequests.set(dedupeKey, runPromise);
    runPromise.finally(() => {
      inflightGetRequests.delete(dedupeKey);
    });
  }

  try {
    const res = await runPromise;
    return canDedupe ? res.clone() : res;
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new Error(
        'Máy chủ phản hồi quá chậm. Vui lòng kiểm tra kết nối hoặc thử lại sau.'
      );
    }
    throw e;
  }
}

/**
 * fetch + đánh dấu trạng thái backend (reachable / unreachable).
 *
 * <p>Dùng thay cho {@link fetchWithTimeout} ở các nơi cần banner "mất kết nối máy chủ"
 * hiện toàn cục. Mọi lời gọi qua {@link apiRequest} đã tự đánh dấu; các module gọi
 * fetch trực tiếp (ví dụ danh sách giải đấu dùng response tĩnh) nên dùng hàm này.</p>
 */
export async function fetchWithStatus(url: string, options: RequestInit): Promise<Response> {
  let statusMod: typeof import('@/lib/backendStatus');
  try {
    statusMod = await import('@/lib/backendStatus');
  } catch {
    statusMod = null as any;
  }

  try {
    // Dùng fetchWithTimeout để MỌI lời gọi API đều bị chặn trần thời gian. Trước đây
    // gọi fetch() trần nên khi backend treo, request đứng im tới lúc TCP tự hết hạn
    // (hàng chục giây → vài phút) — khiến trang "Khởi tạo hồ sơ cầu thủ" quay rất lâu.
    const res = await fetchWithTimeout(url, options);
    // Máy chủ trả lỗi HTTP vẫn là "sống" (chỉ là endpoint lỗi) — đánh dấu online.
    statusMod?.markBackendReachable();
    return res;
  } catch (e: any) {
    statusMod?.markBackendUnreachable(
      'Không kết nối được tới máy chủ Turfzone. Hệ thống có thể đang bảo trì hoặc mất kết nối.'
    );
    // Giữ thông điệp timeout rõ ràng của fetchWithTimeout; các lỗi khác thì thay
    // bằng câu thân thiện để không lộ chi tiết kỹ thuật.
    const msg = String(e?.message || '');
    if (msg.includes('quá chậm')) throw e;
    throw new Error('Không kết nối được tới máy chủ. Vui lòng thử lại sau ít phút.');
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  // Mobile-friendly fetch options
  const fetchOptions: RequestInit = {
    ...options,
    headers,
    credentials: 'include', // Important for cookies/auth on mobile Safari
    cache: 'no-store', // Prevent caching issues on mobile
  };

  const response = await fetchWithStatus(url, fetchOptions);

  let data: any;
  try {
    data = await response.json();
  } catch (e) {
    data = null;
  }

  if (!response.ok) {
    // Backend trả "message" ở hầu hết endpoint, nhưng một số endpoint (đăng ký đội,
    // duyệt lệ phí...) dùng key "error" -> đọc cả hai để không mất thông điệp gốc.
    const errorMessage =
      data?.message || data?.error || `Lỗi yêu cầu: ${response.status} ${response.statusText}`;
    // Gắn mã HTTP vào Error để tầng gọi phân biệt "máy chủ từ chối phiên" (401/403)
    // với "không kết nối được" (timeout/mất mạng) — tránh xóa token oan khi backend chết.
    const err: any = new Error(errorMessage);
    err.status = response.status;
    throw err;
  }

  return data as T;
}
