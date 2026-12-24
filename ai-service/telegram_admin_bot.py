"""TurfZone Telegram Admin Bot handler for FastAPI (zero extra dependencies).

Required environment variables (never hardcode secrets):
  - TELEGRAM_BOT_TOKEN: Bot token from @BotFather
  - TELEGRAM_ADMIN_CHAT_ID: Allowed Telegram chat ID(s), comma-separated
  - TELEGRAM_WEBHOOK_SECRET: Optional secret checked via X-Telegram-Bot-Api-Secret-Token
  - BACKEND_API_BASE_URL: Default https://turfzone-core-production.up.railway.app
  - TURFZONE_ADMIN_JWT: Optional pre-issued Admin JWT
  - TURFZONE_ADMIN_EMAIL / TURFZONE_ADMIN_PASSWORD: Optional auto-login credentials
"""

from __future__ import annotations

import hmac
import json
import logging
import os
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("turfzone.telegram_bot")

DEFAULT_BACKEND_URL = "https://turfzone-core-production.up.railway.app"
_HTTP_TIMEOUT_SEC = 12

# In-memory JWT cache when auto-login credentials are configured
_jwt_cache: Dict[str, Any] = {"token": "", "expires_at": 0.0}


def _env(key: str, default: str = "") -> str:
    return (os.getenv(key) or default).strip()


def get_allowed_chat_ids() -> set[str]:
    raw = _env("TELEGRAM_ADMIN_CHAT_ID")
    if not raw:
        return set()
    return {x.strip() for x in raw.split(",") if x.strip()}


def is_bot_configured() -> bool:
    return bool(_env("TELEGRAM_BOT_TOKEN") and get_allowed_chat_ids())


def verify_webhook_secret(header_secret: Optional[str]) -> bool:
    expected = _env("TELEGRAM_WEBHOOK_SECRET")
    if not expected:
        return True
    if not header_secret:
        return False
    return hmac.compare_digest(header_secret.strip(), expected)


def _backend_url(path: str) -> str:
    base = _env("BACKEND_API_BASE_URL", DEFAULT_BACKEND_URL).rstrip("/")
    return f"{base}{path}"


def _format_vnd(value: Any) -> str:
    try:
        return f"{int(value or 0):,}đ".replace(",", ".")
    except Exception:
        return "0đ"


def _http_json(
    url: str,
    method: str = "GET",
    payload: Optional[Dict[str, Any]] = None,
    headers: Optional[Dict[str, str]] = None,
    timeout: int = _HTTP_TIMEOUT_SEC,
) -> Tuple[int, Any]:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = {"Accept": "application/json", **(headers or {})}
    if body is not None:
        req_headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=body, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.getcode(), (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(raw) if raw else {}
        except Exception:
            data = {"message": raw[:300]}
        return e.code, data
    except Exception as exc:
        logger.warning("[TelegramBot] HTTP error %s %s: %s", method, url, exc)
        return 0, {"message": str(exc)}


def _get_admin_jwt(force_refresh: bool = False) -> str:
    static_jwt = _env("TURFZONE_ADMIN_JWT")
    if static_jwt:
        return static_jwt

    now = time.time()
    if not force_refresh and _jwt_cache["token"] and now < _jwt_cache["expires_at"]:
        return str(_jwt_cache["token"])

    email = _env("TURFZONE_ADMIN_EMAIL")
    password = _env("TURFZONE_ADMIN_PASSWORD")
    if not email or not password:
        return ""

    status, data = _http_json(
        _backend_url("/api/v1/auth/login"),
        method="POST",
        payload={"email": email, "password": password},
    )
    if status == 200 and isinstance(data, dict):
        token = str(data.get("token") or data.get("accessToken") or "").strip()
        if token:
            _jwt_cache["token"] = token
            # Cache for 45 minutes; auto-refresh if backend returns 401
            _jwt_cache["expires_at"] = now + 45 * 60
            return token
    logger.warning("[TelegramBot] Admin auto-login failed (HTTP %s)", status)
    return ""


def _backend_admin_call(
    method: str,
    path: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Tuple[int, Any]:
    token = _get_admin_jwt()
    if not token:
        return 401, {"message": "Chưa cấu hình TURFZONE_ADMIN_JWT hoặc TURFZONE_ADMIN_EMAIL/PASSWORD trên Railway."}
    headers = {"Authorization": f"Bearer {token}"}
    status, data = _http_json(_backend_url(path), method=method, payload=payload, headers=headers)
    if status == 401 and not _env("TURFZONE_ADMIN_JWT"):
        refreshed = _get_admin_jwt(force_refresh=True)
        if refreshed:
            status, data = _http_json(
                _backend_url(path),
                method=method,
                payload=payload,
                headers={"Authorization": f"Bearer {refreshed}"},
            )
    return status, data


def send_telegram_message(
    chat_id: str,
    text: str,
    reply_markup: Optional[Dict[str, Any]] = None,
) -> Tuple[int, Any]:
    bot_token = _env("TELEGRAM_BOT_TOKEN")
    if not bot_token:
        return 0, {"message": "Missing TELEGRAM_BOT_TOKEN"}
    payload: Dict[str, Any] = {
        "chat_id": chat_id,
        "text": text[:3900],
        "disable_web_page_preview": True,
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    return _http_json(url, method="POST", payload=payload)


def answer_callback_query(callback_query_id: str, text: str = "") -> None:
    bot_token = _env("TELEGRAM_BOT_TOKEN")
    if not bot_token or not callback_query_id:
        return
    url = f"https://api.telegram.org/bot{bot_token}/answerCallbackQuery"
    _http_json(url, method="POST", payload={"callback_query_id": callback_query_id, "text": text[:180]})


def _main_menu_keyboard() -> Dict[str, Any]:
    return {
        "inline_keyboard": [
            [
                {"text": "📊 Tổng quan", "callback_data": "cmd:overview"},
                {"text": "🩺 Trạng thái", "callback_data": "cmd:status"},
            ],
            [
                {"text": "🏟 Chủ sân chờ duyệt", "callback_data": "cmd:pending"},
                {"text": "📅 Đơn mới nhất", "callback_data": "cmd:bookings"},
            ],
            [
                {"text": "📝 Nhật ký hệ thống", "callback_data": "cmd:logs"},
            ],
        ]
    }


def _handle_command(text: str) -> Tuple[str, Optional[Dict[str, Any]]]:
    parts = (text or "").strip().split()
    cmd = parts[0].split("@")[0].lower() if parts else "/start"

    if cmd in ("/start", "/help", "/menu"):
        return (
            "🤖 TurfZone Admin Bot\n"
            "Chọn nút bên dưới hoặc gõ lệnh:\n"
            "• /status — Kiểm tra server & DB\n"
            "• /overview — Tổng quan hệ thống\n"
            "• /pending — Chủ sân chờ duyệt\n"
            "• /bookings — 5 đơn đặt sân gần nhất\n"
            "• /logs — Nhật ký thao tác mới nhất\n"
            "• /lock <id> — Khóa tài khoản (có xác nhận)\n"
            "• /unlock <id> — Mở khóa tài khoản",
            _main_menu_keyboard(),
        )

    if cmd == "/status":
        status, data = _http_json(_backend_url("/api/v1/health"), method="GET", timeout=8)
        be_ok = status == 200
        be_msg = "ONLINE" if be_ok else f"OFFLINE (HTTP {status})"
        detail = ""
        if isinstance(data, dict) and data.get("status"):
            detail = f" ({data.get('status')})"
        return (
            "🩺 Trạng thái hệ thống TurfZone\n"
            f"• ai-service (FastAPI): ONLINE\n"
            f"• backend-core (Spring Boot): {be_msg}{detail}",
            _main_menu_keyboard(),
        )

    if cmd == "/overview":
        status, data = _backend_admin_call("GET", "/api/v1/admin/overview")
        if status != 200 or not isinstance(data, dict):
            return (f"⚠️ Không lấy được tổng quan (HTTP {status}): {data.get('message', '') if isinstance(data, dict) else data}", None)
        roles = data.get("countByRole") or {}
        role_txt = ", ".join(f"{k}: {v}" for k, v in roles.items()) if isinstance(roles, dict) else ""
        return (
            "📊 Tổng quan TurfZone\n"
            f"• Người dùng: {data.get('totalUsers', 0)}\n"
            f"  ({role_txt})\n"
            f"• Cụm sân: {data.get('totalPitches', 0)}\n"
            f"• Đơn đặt sân: {data.get('totalBookings', 0)}\n"
            f"• Giải đấu: {data.get('totalTournaments', 0)} (mở: {data.get('openTournaments', 0)})\n"
            f"• Kèo giao hữu: {data.get('totalMatchmakingPosts', 0)}\n"
            f"• Tổng doanh thu: {_format_vnd(data.get('totalRevenue', 0))}",
            _main_menu_keyboard(),
        )

    if cmd == "/pending":
        status, data = _backend_admin_call("GET", "/api/v1/admin/pending-owners")
        if status != 200 or not isinstance(data, list):
            return (f"⚠️ Không lấy được danh sách chủ sân (HTTP {status}).", None)
        pending = [o for o in data if str(o.get("approvalStatus") or "").upper() == "PENDING_APPROVAL"]
        if not pending:
            return ("✅ Hiện không có chủ sân nào đang chờ duyệt.", _main_menu_keyboard())
        lines = [f"🏟 Chủ sân chờ duyệt ({len(pending)}):"]
        rows: List[List[Dict[str, str]]] = []
        for o in pending[:5]:
            oid = o.get("id")
            name = o.get("fullName") or o.get("email") or f"User #{oid}"
            pitch = o.get("pitchName") or "Chưa khai sân"
            area = o.get("area") or "Đà Nẵng"
            lines.append(f"• #{oid} {name} — {pitch} ({area})")
            rows.append([
                {"text": f"✅ Duyệt #{oid}", "callback_data": f"approve:{oid}"},
                {"text": f"❌ Từ chối #{oid}", "callback_data": f"ask_reject:{oid}"},
            ])
        return ("\n".join(lines), {"inline_keyboard": rows})

    if cmd == "/bookings":
        status, data = _backend_admin_call("GET", "/api/v1/admin/bookings")
        if status != 200 or not isinstance(data, list):
            return (f"⚠️ Không lấy được danh sách đơn (HTTP {status}).", None)
        if not data:
            return ("Chưa có đơn đặt sân nào.", _main_menu_keyboard())
        lines = ["📅 5 đơn đặt sân gần nhất:"]
        rows = []
        for b in data[:5]:
            bid = b.get("id")
            st = str(b.get("status") or "")
            who = b.get("customerName") or b.get("userEmail") or "Khách"
            slot = f"{b.get('bookingDate') or ''} {b.get('timeSlot') or ''}".strip()
            lines.append(f"• #{bid} | {who} | {slot} | {st}")
            if st not in ("CANCELLED", "COMPLETED"):
                rows.append([{"text": f"🗑 Hủy đơn #{bid}", "callback_data": f"ask_cancel:{bid}"}])
        rows.append([{"text": "📊 Về menu", "callback_data": "cmd:overview"}])
        return ("\n".join(lines), {"inline_keyboard": rows})

    if cmd == "/logs":
        status, data = _backend_admin_call("GET", "/api/v1/admin/audit-logs")
        if status != 200:
            return (f"⚠️ Không lấy được nhật ký (HTTP {status}).", None)
        items = data if isinstance(data, list) else (data.get("content") if isinstance(data, dict) else [])
        if not items:
            return ("Chưa có nhật ký thao tác.", _main_menu_keyboard())
        lines = ["📝 Nhật ký thao tác mới nhất:"]
        for log in items[:8]:
            action = log.get("action") or "ACTION"
            target = log.get("target") or ""
            detail = str(log.get("detail") or log.get("description") or "")[:90]
            lines.append(f"• {action} ({target}): {detail}")
        kb = {"inline_keyboard": [[{"text": "📦 Nén log ngay", "callback_data": "archive_logs"}]]}
        return ("\n".join(lines), kb)

    if cmd in ("/lock", "/unlock"):
        if len(parts) < 2 or not parts[1].isdigit():
            return (f"Cú pháp: {cmd} <user_id>\nVí dụ: {cmd} 123", None)
        uid = parts[1]
        if cmd == "/lock":
            kb = {
                "inline_keyboard": [[
                    {"text": f"🔒 Xác nhận khóa #{uid}", "callback_data": f"do_lock:{uid}"},
                    {"text": "Hủy bỏ", "callback_data": "noop"},
                ]]
            }
            return (f"⚠️ Bạn chắc chắn muốn KHÓA tài khoản #{uid}?", kb)
        status, data = _backend_admin_call("PATCH", f"/api/v1/admin/users/{uid}/status", {"enabled": True})
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'✅' if status == 200 else '⚠️'} Mở khóa #{uid} (HTTP {status}): {msg}", None)

    return ("Lệnh chưa hỗ trợ. Gõ /help để xem danh sách lệnh.", _main_menu_keyboard())


def _handle_callback(cb_data: str) -> Tuple[str, Optional[Dict[str, Any]], str]:
    if cb_data.startswith("cmd:"):
        text, kb = _handle_command("/" + cb_data.split(":", 1)[1])
        return text, kb, "Đã cập nhật"

    if cb_data == "noop":
        return "Đã hủy thao tác.", _main_menu_keyboard(), "Đã hủy"

    if cb_data.startswith("approve:"):
        oid = cb_data.split(":", 1)[1]
        if not oid.isdigit():
            return "ID không hợp lệ.", None, "Lỗi ID"
        status, data = _backend_admin_call(
            "PATCH",
            f"/api/v1/admin/owners/{oid}/approval",
            {"status": "APPROVED", "reason": "Phê duyệt bởi Super Admin qua Telegram Bot."},
        )
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'✅' if status == 200 else '⚠️'} Duyệt chủ sân #{oid} (HTTP {status}): {msg}", _main_menu_keyboard(), "Xong")

    if cb_data.startswith("ask_reject:"):
        oid = cb_data.split(":", 1)[1]
        kb = {
            "inline_keyboard": [[
                {"text": f"❌ Xác nhận từ chối #{oid}", "callback_data": f"do_reject:{oid}"},
                {"text": "Hủy bỏ", "callback_data": "noop"},
            ]]
        }
        return (f"⚠️ Xác nhận TỪ CHỐI chủ sân #{oid}?", kb, "Cần xác nhận")

    if cb_data.startswith("do_reject:"):
        oid = cb_data.split(":", 1)[1]
        if not oid.isdigit():
            return "ID không hợp lệ.", None, "Lỗi ID"
        status, data = _backend_admin_call(
            "PATCH",
            f"/api/v1/admin/owners/{oid}/approval",
            {"status": "REJECTED", "reason": "Từ chối bởi Super Admin qua Telegram Bot."},
        )
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'✅' if status == 200 else '⚠️'} Từ chối chủ sân #{oid} (HTTP {status}): {msg}", _main_menu_keyboard(), "Xong")

    if cb_data.startswith("ask_cancel:"):
        bid = cb_data.split(":", 1)[1]
        kb = {
            "inline_keyboard": [[
                {"text": f"🗑 Xác nhận hủy đơn #{bid}", "callback_data": f"do_cancel:{bid}"},
                {"text": "Hủy bỏ", "callback_data": "noop"},
            ]]
        }
        return (f"⚠️ Xác nhận HỦY đơn đặt sân #{bid}?", kb, "Cần xác nhận")

    if cb_data.startswith("do_cancel:"):
        bid = cb_data.split(":", 1)[1]
        if not bid.isdigit():
            return "ID không hợp lệ.", None, "Lỗi ID"
        status, data = _backend_admin_call(
            "POST",
            f"/api/v1/admin/bookings/{bid}/cancel",
            {"reason": "Admin hủy đơn qua Telegram Bot"},
        )
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'✅' if status == 200 else '⚠️'} Hủy đơn #{bid} (HTTP {status}): {msg}", _main_menu_keyboard(), "Xong")

    if cb_data.startswith("do_lock:"):
        uid = cb_data.split(":", 1)[1]
        if not uid.isdigit():
            return "ID không hợp lệ.", None, "Lỗi ID"
        status, data = _backend_admin_call("PATCH", f"/api/v1/admin/users/{uid}/status", {"enabled": False})
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'✅' if status == 200 else '⚠️'} Khóa tài khoản #{uid} (HTTP {status}): {msg}", _main_menu_keyboard(), "Xong")

    if cb_data == "archive_logs":
        status, data = _backend_admin_call("POST", "/api/v1/admin/audit-logs/archive-now", {})
        msg = data.get("message", "") if isinstance(data, dict) else str(data)
        return (f"{'📦' if status == 200 else '⚠️'} Nén log (HTTP {status}): {msg}", _main_menu_keyboard(), "Xong")

    return "Hành động không hợp lệ.", _main_menu_keyboard(), "Không hợp lệ"


def process_telegram_update(update: Dict[str, Any]) -> Dict[str, Any]:
    """Process an incoming Telegram Update safely (whitelisted admin chat IDs only)."""
    allowed = get_allowed_chat_ids()
    if not allowed:
        logger.warning("[TelegramBot] TELEGRAM_ADMIN_CHAT_ID is not set; ignoring update.")
        return {"ok": True, "ignored": "not_configured"}

    callback = update.get("callback_query")
    if isinstance(callback, dict):
        cb_id = str(callback.get("id") or "")
        msg = callback.get("message") or {}
        chat = msg.get("chat") or {}
        chat_id = str(chat.get("id") or "")
        if chat_id not in allowed:
            logger.warning("[TelegramBot] Unauthorized callback from chat_id=%s", chat_id)
            answer_callback_query(cb_id, "Không có quyền truy cập.")
            return {"ok": True, "ignored": "unauthorized"}
        cb_data = str(callback.get("data") or "")
        reply_text, kb, toast = _handle_callback(cb_data)
        answer_callback_query(cb_id, toast)
        send_telegram_message(chat_id, reply_text, kb)
        return {"ok": True, "handled": "callback", "data": cb_data}

    message = update.get("message") or update.get("edited_message")
    if not isinstance(message, dict):
        return {"ok": True, "ignored": "unsupported_update"}

    chat = message.get("chat") or {}
    chat_id = str(chat.get("id") or "")
    if chat_id not in allowed:
        logger.warning("[TelegramBot] Unauthorized message from chat_id=%s", chat_id)
        return {"ok": True, "ignored": "unauthorized"}

    text = str(message.get("text") or "").strip()
    reply_text, kb = _handle_command(text)
    send_telegram_message(chat_id, reply_text, kb)
    return {"ok": True, "handled": "command", "command": text.split()[0] if text else ""}
