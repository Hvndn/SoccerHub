import { NextRequest, NextResponse } from 'next/server';

const LOCAL_AI_BASE_URL = 'http://localhost:8000';
const PROD_AI_BASE_URL = 'https://soccerhub-ai-service-production.up.railway.app';

function resolveAiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_AI_BASE_URL || process.env.AI_BASE_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  return process.env.NODE_ENV === 'production' ? PROD_AI_BASE_URL : LOCAL_AI_BASE_URL;
}

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const ALLOWED_ACTIONS = new Set(['data', 'action']);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> }
) {
  const { action } = await params;
  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json({ ok: false, message: 'Endpoint không hợp lệ.' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Body JSON không hợp lệ.' }, { status: 400 });
  }

  const aiBaseUrl = resolveAiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(`${aiBaseUrl}/api/v1/telegram/miniapp/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await res.text();
    try {
      const data = JSON.parse(text);
      return NextResponse.json(data, { status: res.status });
    } catch {
      return NextResponse.json(
        { ok: false, message: 'AI service trả về dữ liệu không hợp lệ.' },
        { status: 502 }
      );
    }
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json(
      { ok: false, message: isTimeout ? 'Kết nối quá thời gian chờ.' : 'Không kết nối được AI service.' },
      { status: isTimeout ? 504 : 503 }
    );
  } finally {
    clearTimeout(timer);
  }
}
