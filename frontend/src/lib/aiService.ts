/** Gọi AI service (FastAPI, không cần auth). Trả null khi AI offline. */
const AI_BASE_URL =
  (typeof process !== "undefined" &&
    ((process.env as any)?.NEXT_PUBLIC_AI_BASE_URL || (process.env as any)?.AI_BASE_URL)) ||
  (typeof process !== "undefined" && (process.env as any)?.NODE_ENV === "production"
    ? "https://soccerhub-ai-service-production.up.railway.app"
    : "http://localhost:8000");

/** Use Next.js API proxy to avoid CORS issues on mobile */
const USE_PROXY = typeof window !== 'undefined';

export interface AiPitchCluster {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  avg_price_per_hour: number;
  pitch_types: string[];
  rating?: number;
  image_url?: string | null;
  address?: string | null;
  compatibility_score?: number;
}

export interface AiRecommendResult {
  status: string;
  total_evaluated: number;
  recommendations: AiPitchCluster[];
}

export interface AiTeam {
  id: string;
  name: string;
  win_rate: number;
  elo_rating?: number;
  /** Số trận đã đá: 0 = chưa có dữ liệu (khác với 0% thắng). */
  played?: number;
  /** Thành tích T-H-B, ví dụ "3-1-2". */
  record?: string;
  recent_form?: string;
  reputation_score?: number;
  preferred_pitch_type?: string;
  contact_phone?: string | null;
  win_rate_diff?: number;
  elo_diff?: number;
  form_score?: number;
  match_window?: number;
  rank_info?: {
    rank: string;
    tier: string;
    badge: string;
  };
}

// Mobile-friendly timeout (Render cold start can take 30-60s)
const MOBILE_TIMEOUT_MS = 60000; // 60s cho cold start trên mobile (mạng di động chậm hơn)
const DEFAULT_TIMEOUT_MS = 15000; // 15s bình thường trên desktop

/**
 * Tổng thời gian tối đa người dùng phải chờ cho một lần hỏi AI.
 * Trước đây 3 lần thử x 15s + backoff = có thể hơn 45s im lặng, rất dễ bị tưởng là treo.
 */
const TOTAL_BUDGET_MS = 32000;

function getTimeout(): number {
  if (typeof window === 'undefined') return DEFAULT_TIMEOUT_MS;
  // Detect mobile - longer timeout for cold starts
  const isMobile = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
  return isMobile ? MOBILE_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
}

async function postAi<T>(path: string, body: unknown, retries = 2): Promise<T | null> {
  const timeoutMs = getTimeout();
  // Use proxy route on client side to avoid CORS
  const baseUrl = USE_PROXY ? '/api/ai' : AI_BASE_URL;
  const startedAt = Date.now();

  for (let attempt = 0; attempt <= retries; attempt++) {
    // Không khởi động lượt thử mới nếu đã hết ngân sách thời gian
    if (attempt > 0 && Date.now() - startedAt > TOTAL_BUDGET_MS) break;

    try {
      const ctrl = new AbortController();
      // Mỗi lượt không được vượt quá phần ngân sách còn lại
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      const timer = setTimeout(() => ctrl.abort(), Math.max(3000, Math.min(timeoutMs, remaining)));

      const res = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
        credentials: 'omit', // AI service doesn't use cookies
        cache: 'no-store',
      });
      clearTimeout(timer);

      if (!res.ok) {
        // Don't retry on client errors (4xx)
        if (res.status >= 400 && res.status < 500) return null;
        throw new Error(`HTTP ${res.status}`);
      }

      return (await res.json()) as T;
    } catch (error) {
      const isLastAttempt = attempt === retries;

      if (isLastAttempt) {
        // Log error for debugging (only on last attempt)
        if (typeof window !== 'undefined') {
          console.warn(`[AI Service] ${path} failed after ${retries + 1} attempts:`, error);
        }
        return null;
      }

      // Wait before retry (exponential backoff)
      const delay = Math.min(1000 * Math.pow(2, attempt), 3000);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  return null;
}

export function getAiBaseUrl(): string {
  return AI_BASE_URL;
}

export async function recommendPitches(
  clusters: AiPitchCluster[],
  preference: {
    latitude?: number;
    longitude?: number;
    max_budget?: number;
    pitch_type?: string;
    top_n?: number;
  }
): Promise<AiRecommendResult | null> {
  if (!clusters.length) return null;
  return postAi<AiRecommendResult>("/recommend-pitches", {
    user_preference: {
      latitude: preference.latitude ?? 16.0544,
      longitude: preference.longitude ?? 108.2022,
      max_budget: preference.max_budget ?? 500000,
      pitch_type: preference.pitch_type ?? "SAN_7",
      top_n: preference.top_n ?? 3,
    },
    clusters,
  });
}

export async function matchmakingAi(
  myTeam: AiTeam,
  candidates: AiTeam[],
  maxWinRateDiff = 15,
  matchWindow: number = 5,
  maxEloDiff?: number
): Promise<{ matched_opponents: AiTeam[]; my_team_elo?: number; match_window?: number } | null> {
  if (!candidates.length) return null;
  return postAi("/matchmaking", {
    my_team: myTeam,
    candidate_teams: candidates,
    max_win_rate_diff: maxWinRateDiff,
    match_window: matchWindow,
    max_elo_diff: maxEloDiff,
  });
}

export interface AiAssistantCard {
  title: string;
  subtitle: string;
  badge: string;
  href: string;
}

export interface AiAssistantResult {
  status: string;
  intent: string;
  answer: string;
  cards: AiAssistantCard[];
}

export async function queryAiAssistant(payload: {
  query: string;
  pitches: any[];
  tournaments: any[];
  matchmaking_posts: any[];
  clubs?: any[];
  current_user?: Record<string, any>;
  top_scorers?: any[];
  my_bookings?: any[];
  history?: Array<{ role: string; text: string }>;
  leaderboard?: any[];
  urgent_market?: any[];
  pitch_reviews?: Record<string, any>;
  availability_today?: Record<string, any>;
  matched_users?: any[];
}): Promise<AiAssistantResult | null> {
  return postAi<AiAssistantResult>("/assistant-query", payload);
}
