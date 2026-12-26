import json
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple


def _strip_accents(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFD", str(text).lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return s.replace("đ", "d")


_STOP_WORDS = {
    "tim", "kiem", "thong", "tin", "cua", "ve", "cho", "toi", "hoi", "co", "nao",
    "khong", "la", "gi", "o", "dau", "bao", "nhieu", "may", "xem", "giup", "voi",
    "va", "hay", "hoac", "duoc", "nhung", "cac", "mot", "cai", "nay", "kia",
}


def _meaningful_tokens(norm_text: str) -> List[str]:
    return [t for t in re.findall(r"[a-z0-9]+", norm_text) if len(t) >= 2 and t not in _STOP_WORDS]


def _fuzzy_token_score(q_tokens: List[str], target_text: str) -> float:
    if not q_tokens or not target_text:
        return 0.0
    nt = _strip_accents(target_text)
    t_tokens = set(re.findall(r"[a-z0-9]+", nt))
    if not t_tokens:
        return 0.0
    hits = sum(1 for qt in q_tokens if qt in t_tokens or any(qt in tt for tt in t_tokens if len(qt) >= 3))
    return hits / len(q_tokens)


def _extract_budget(norm_q: str) -> int:
    m = re.search(r"(\d+)\s*(k|nghin|ngan)", norm_q)
    if m:
        return int(m.group(1)) * 1000
    m2 = re.search(r"(\d{6,7})", norm_q)
    if m2:
        return int(m2.group(1))
    return 0


def _detect_pitch_type(norm_q: str) -> str:
    if "futsal" in norm_q:
        return "FUTSAL"
    if re.search(r"san\s*11|11\s*nguoi", norm_q):
        return "SAN_11"
    if re.search(r"san\s*7|7\s*nguoi", norm_q):
        return "SAN_7"
    if re.search(r"san\s*5|5\s*nguoi", norm_q):
        return "SAN_5"
    return ""


def _detect_area(norm_q: str) -> str:
    areas = [
        ("hai chau", "Hải Châu"),
        ("thanh khe", "Thanh Khê"),
        ("cam le", "Cẩm Lệ"),
        ("lien chieu", "Liên Chiểu"),
        ("son tra", "Sơn Trà"),
        ("ngu hanh son", "Ngũ Hành Sơn"),
        ("hoa vang", "Hòa Vang"),
    ]
    for key, label in areas:
        if key in norm_q:
            return label
    return ""


def _parse_bracket(t: Dict[str, Any]) -> Dict[str, Any]:
    raw = t.get("bracket") or t.get("bracketJson")
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return {}
    return {}


def _find_matching_tournament(norm_q: str, tournaments: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    best_t = None
    best_len = 0
    for t in tournaments:
        title = str(t.get("title") or "").strip()
        nt = _strip_accents(title)
        if nt and nt in norm_q and len(nt) > best_len:
            best_t = t
            best_len = len(nt)
            continue
        # Cho phep khop khi nguoi dung bo chu "giai" hoac go ngan gon
        short_nt = re.sub(r"^giai\s+", "", nt).strip()
        if len(short_nt) >= 4 and short_nt in norm_q and len(short_nt) > best_len:
            best_t = t
            best_len = len(short_nt)
    return best_t


def _collect_team_names_in_tournament(t: Dict[str, Any], bracket: Dict[str, Any]) -> List[str]:
    names: List[str] = []
    seen = set()
    for tm in (t.get("teams") or []):
        n = str(tm.get("teamName") or tm.get("name") or "").strip()
        if n and n not in seen:
            seen.add(n)
            names.append(n)
    for r in (bracket.get("rounds") or []):
        for m in (r.get("matches") or []):
            for side in ("teamA", "teamB"):
                node = m.get(side)
                if isinstance(node, dict):
                    n = str(node.get("name") or "").strip()
                    if n and not n.startswith(("Thắng ", "Nhất ", "Nhì ")) and n not in seen:
                        seen.add(n)
                        names.append(n)
    return names


def _find_matching_team(norm_q: str, candidate_names: List[str]) -> Optional[str]:
    best = None
    best_len = 0
    for name in candidate_names:
        nn = _strip_accents(name)
        if nn and nn in norm_q and len(nn) > best_len:
            best = name
            best_len = len(nn)
            continue
        short_nn = re.sub(r"^fc\s+", "", nn).strip()
        if len(short_nn) >= 4 and short_nn in norm_q and len(short_nn) > best_len:
            best = name
            best_len = len(short_nn)
    return best


def _compute_group_standings(bracket: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
    groups = bracket.get("groups") or []
    rounds = bracket.get("rounds") or []
    group_matches = []
    for r in rounds:
        r_name = str(r.get("name") or "")
        if r.get("groupStage") or r_name.startswith("Vòng Bảng"):
            group_matches.extend(r.get("matches") or [])

    result: Dict[str, List[Dict[str, Any]]] = {}
    for g in groups:
        g_name = str(g.get("name") or "Bảng A")
        stats: Dict[str, Dict[str, Any]] = {}
        for raw_tm in (g.get("teams") or []):
            t_name = raw_tm.get("name") if isinstance(raw_tm, dict) else str(raw_tm)
            if t_name:
                stats[t_name] = {
                    "team": t_name,
                    "played": 0,
                    "won": 0,
                    "drawn": 0,
                    "lost": 0,
                    "gf": 0,
                    "ga": 0,
                    "points": 0,
                }
        for m in group_matches:
            if str(m.get("groupName") or "") != g_name or m.get("status") != "DONE":
                continue
            ta = m.get("teamA") or {}
            tb = m.get("teamB") or {}
            na = str(ta.get("name") or "")
            nb = str(tb.get("name") or "")
            if not na or not nb:
                continue
            sa = int(m.get("scoreA") or 0)
            sb = int(m.get("scoreB") or 0)
            for nm in (na, nb):
                if nm not in stats:
                    stats[nm] = {"team": nm, "played": 0, "won": 0, "drawn": 0, "lost": 0, "gf": 0, "ga": 0, "points": 0}
            stats[na]["played"] += 1
            stats[nb]["played"] += 1
            stats[na]["gf"] += sa
            stats[na]["ga"] += sb
            stats[nb]["gf"] += sb
            stats[nb]["ga"] += sa
            if sa > sb:
                stats[na]["won"] += 1
                stats[na]["points"] += 3
                stats[nb]["lost"] += 1
            elif sb > sa:
                stats[nb]["won"] += 1
                stats[nb]["points"] += 3
                stats[na]["lost"] += 1
            else:
                stats[na]["drawn"] += 1
                stats[nb]["drawn"] += 1
                stats[na]["points"] += 1
                stats[nb]["points"] += 1

        ranked = list(stats.values())
        for row in ranked:
            row["gd"] = row["gf"] - row["ga"]
        ranked.sort(key=lambda x: (-x["points"], -x["gd"], -x["gf"], x["team"]))
        for idx, row in enumerate(ranked):
            row["rank"] = idx + 1
        result[g_name] = ranked
    return result


def _analyze_team_in_tournament(
    t: Dict[str, Any],
    bracket: Dict[str, Any],
    team_name: str,
) -> Dict[str, Any]:
    rounds = bracket.get("rounds") or []
    standings = _compute_group_standings(bracket)

    # 1. Tim thu hang trong bang (neu co)
    standing_line = ""
    for g_name, rows in standings.items():
        for row in rows:
            if row["team"].lower() == team_name.lower():
                standing_line = (
                    f"• Thứ hạng hiện tại: Hạng {row['rank']}/{len(rows)} tại {g_name} "
                    f"({row['points']} điểm · {row['played']} trận: {row['won']}T-{row['drawn']}H-{row['lost']}B · HS {row['gd']:+d})."
                )
                break

    # 2. Tim tat ca cac tran cua doi trong giai
    match_lines: List[str] = []
    for r in rounds:
        r_name = str(r.get("name") or "Vòng đấu")
        for m in (r.get("matches") or []):
            if m.get("status") == "BYE":
                bye_node = m.get("bye") or {}
                if str(bye_node.get("name") or "").lower() == team_name.lower():
                    match_lines.append(f"• {r_name} ({m.get('matchId')}): Được miễn vòng (BYE).")
                continue
            ta = m.get("teamA") or {}
            tb = m.get("teamB") or {}
            na = str(ta.get("name") or "")
            nb = str(tb.get("name") or "")
            if na.lower() != team_name.lower() and nb.lower() != team_name.lower():
                continue

            opponent = nb if na.lower() == team_name.lower() else na
            st = str(m.get("status") or "")
            time_info = ""
            if m.get("matchDate") or m.get("timeSlot"):
                time_info = f" ({m.get('matchDate') or ''} {m.get('timeSlot') or ''})".strip()
                time_info = f" · {time_info}"
            if st == "DONE":
                sa = int(m.get("scoreA") or 0)
                sb = int(m.get("scoreB") or 0)
                my_s, opp_s = (sa, sb) if na.lower() == team_name.lower() else (sb, sa)
                res_txt = "Thắng" if my_s > opp_s else ("Thua" if my_s < opp_s else "Hòa")
                match_lines.append(f"• {r_name} ({m.get('matchId')}): gặp {opponent} → {res_txt} {my_s}-{opp_s}{time_info}")
            else:
                match_lines.append(f"• {r_name} ({m.get('matchId')}): gặp {opponent} → Chưa đá{time_info}")

    header = f"Thông tin đội {team_name} tại giải {t.get('title')}:"
    parts = [header]
    if standing_line:
        parts.append(standing_line)
    if match_lines:
        parts.append("Các trận đấu:")
        parts.extend(match_lines[:6])
    else:
        parts.append("Hiện chưa có trận đấu nào của đội này được xếp lịch trong nhánh đấu.")

    return {
        "intent": "TOURNAMENT_TEAM_DETAIL",
        "answer": "\n".join(parts),
        "cards": [
            {
                "title": str(t.get("title") or "Giải đấu"),
                "subtitle": f"Xem đầy đủ nhánh đấu & BXH của {team_name}",
                "badge": "Mở giải",
                "href": f"/?tab=tournaments&tournamentId={t.get('id')}",
            }
        ],
    }


def _analyze_tournament_overview(t: Dict[str, Any], bracket: Dict[str, Any], norm_q: str) -> Dict[str, Any]:
    rounds = bracket.get("rounds") or []
    title = str(t.get("title") or "Giải đấu")

    # Kiem tra hoi vua pha luoi / ghi ban
    if any(k in norm_q for k in ["vua pha luoi", "ghi ban", "ban thang", "cau thu"]):
        scorer_totals: Dict[str, Tuple[str, int]] = {}
        for r in rounds:
            for m in (r.get("matches") or []):
                for sc in (m.get("scorers") or []):
                    p_name = str(sc.get("playerName") or "").strip()
                    tm_name = str(sc.get("teamName") or "").strip()
                    g = int(sc.get("goals") or 0)
                    if p_name and g > 0:
                        prev_tm, prev_g = scorer_totals.get(p_name, (tm_name, 0))
                        scorer_totals[p_name] = (prev_tm or tm_name, prev_g + g)
        if scorer_totals:
            top_scorers = sorted(scorer_totals.items(), key=lambda x: -x[1][1])[:5]
            lines = [f"Top ghi bàn tại giải {title}:"]
            for idx, (p_name, (tm_name, goals)) in enumerate(top_scorers, 1):
                lines.append(f"{idx}. {p_name} ({tm_name}) — {goals} bàn")
            return {
                "intent": "TOURNAMENT_TOP_SCORERS",
                "answer": "\n".join(lines),
                "cards": [
                    {
                        "title": title,
                        "subtitle": "Xem chi tiết bảng Vua phá lưới",
                        "badge": "Giải đấu",
                        "href": f"/giai-dau?tournamentId={t.get('id')}",
                    }
                ],
            }

    # Tong hop BXH hoac ket qua vo dich
    standings = _compute_group_standings(bracket)
    lines = [f"Tổng hợp giải {title}:"]
    if rounds:
        last_round = rounds[-1]
        last_matches = last_round.get("matches") or []
        if len(last_matches) == 1 and last_matches[0].get("status") == "DONE" and last_matches[0].get("winner"):
            fm = last_matches[0]
            lines.append(
                f"• Vô địch: {fm.get('winner')} (Chung kết: {fm.get('teamA', {}).get('name')} {fm.get('scoreA')}-{fm.get('scoreB')} {fm.get('teamB', {}).get('name')})."
            )
    if standings:
        for g_name, rows in standings.items():
            if rows:
                top_txt = ", ".join(f"{r['team']} ({r['points']}đ)" for r in rows[:2])
                lines.append(f"• {g_name} dẫn đầu: {top_txt}")
    elif not rounds:
        lines.append("• Giải đấu chưa bốc thăm chia nhánh.")

    return {
        "intent": "TOURNAMENT_DETAIL",
        "answer": "\n".join(lines),
        "cards": [
            {
                "title": title,
                "subtitle": f"{t.get('location') or 'Đà Nẵng'} · Trạng thái: {t.get('status')}",
                "badge": "Xem nhánh",
                "href": f"/?tab=tournaments&tournamentId={t.get('id')}",
            }
        ],
    }


def _dedupe_items(items: List[Dict[str, Any]], key_fn) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for item in items or []:
        k = _strip_accents(str(key_fn(item) or "")).strip()
        if not k:
            out.append(item)
            continue
        if k in seen:
            continue
        seen.add(k)
        out.append(item)
    return out


_ABBREVIATIONS = {
    "hc": "hai chau",
    "nhs": "ngu hanh son",
    "tk": "thanh khe",
    "lc": "lien chieu",
    "cl": "cam le",
    "st": "son tra",
    "hv": "hoa vang",
    "s5": "san 5",
    "s7": "san 7",
    "s11": "san 11",
    "sdt": "so dien thoai",
    "bxh": "bang xep hang",
    "clb": "cau lac bo",
    "giai": "giai dau",
    "tkb": "lich",
    "ok": "ok",
}


def _expand_abbreviations(norm_text: str) -> str:
    if not norm_text:
        return ""
    tokens = norm_text.split()
    out: List[str] = []
    for tok in tokens:
        clean = re.sub(r"[^a-z0-9]", "", tok)
        if clean in _ABBREVIATIONS:
            out.append(_ABBREVIATIONS[clean])
        else:
            out.append(tok)
    return " ".join(out)


def _extract_hour(norm_q: str) -> Optional[int]:
    m = re.search(r"\b(\d{1,2})\s*(?:h|gio|:00|:30)\b", norm_q)
    if m:
        h = int(m.group(1))
        if 5 <= h <= 23:
            return h
    return None


def _slot_matches_hour(time_slot: str, target_hour: int) -> bool:
    if not time_slot:
        return False
    m = re.match(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})", str(time_slot).strip())
    if not m:
        return str(target_hour) in str(time_slot)
    start_h = int(m.group(1))
    end_h = int(m.group(3))
    if end_h <= start_h:
        end_h = start_h + 2
    return start_h <= target_hour < end_h


def _format_vnd(amount: Any) -> str:
    try:
        n = int(amount or 0)
        return f"{n:,}đ".replace(",", ".")
    except Exception:
        return "0đ"


def _find_pitch_mentions(norm_text: str, pitches: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    hits: List[Tuple[int, int, Dict[str, Any]]] = []
    for p in pitches:
        name = str(p.get("name") or "").strip()
        nn = _strip_accents(name)
        if not nn:
            continue
        short_nn = re.sub(r"^(cum san|san bong|san)\s+", "", nn).strip()
        idx = norm_text.find(nn)
        matched_len = len(nn)
        if idx < 0 and len(short_nn) >= 4:
            idx = norm_text.find(short_nn)
            matched_len = len(short_nn)
        if idx >= 0:
            hits.append((idx, -matched_len, p))
    hits.sort(key=lambda x: (x[0], x[1]))
    seen_ids = set()
    out: List[Dict[str, Any]] = []
    for _, _, p in hits:
        pid = str(p.get("id") or p.get("name"))
        if pid in seen_ids:
            continue
        seen_ids.add(pid)
        out.append(p)
    return out


def _resolve_context_pitch(
    norm_q: str,
    pitches: List[Dict[str, Any]],
    history: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    direct = _find_pitch_mentions(norm_q, pitches)
    if direct:
        return direct[0]
    for h in reversed(history or []):
        text = _strip_accents(str(h.get("text") or ""))
        if not text:
            continue
        found = _find_pitch_mentions(text, pitches)
        if found:
            return found[0]
    return None


def _answer_compare_pitches(
    p1: Dict[str, Any],
    p2: Dict[str, Any],
    pitch_reviews: Dict[str, Any],
    availability_today: Dict[str, Any],
) -> Dict[str, Any]:
    def _summary(p: Dict[str, Any]) -> str:
        pid = str(p.get("id") or "")
        rev = pitch_reviews.get(pid) or {}
        avail = availability_today.get(pid) or {}
        empty_count = len(avail.get("emptySlots") or [])
        rating = float(rev.get("rating") or p.get("rating") or 5.0)
        rc = int(rev.get("reviewCount") or p.get("reviewCount") or 0)
        amens = ", ".join(p.get("amenities") or []) or "Cơ bản"
        types = ", ".join(p.get("pitchTypes") or []) or "Sân tiêu chuẩn"
        slot_txt = f"{empty_count} ca trống hôm nay" if avail else "Chưa rõ ca trống hôm nay"
        return (
            f"• {p.get('name')} ({p.get('area') or 'Đà Nẵng'})\n"
            f"  Giá: {_format_vnd(p.get('avgPricePerHour'))}/h · Đánh giá: ⭐ {rating:.1f} ({rc} lượt)\n"
            f"  Giờ mở: {p.get('openTime') or '14:00'}–{p.get('closeTime') or '22:30'} · {slot_txt}\n"
            f"  Loại sân: {types}\n"
            f"  Tiện ích: {amens}"
        )

    p1_price = int(p1.get("avgPricePerHour") or 0)
    p2_price = int(p2.get("avgPricePerHour") or 0)
    p1_rating = float((pitch_reviews.get(str(p1.get("id") or "")) or {}).get("rating") or p1.get("rating") or 0)
    p2_rating = float((pitch_reviews.get(str(p2.get("id") or "")) or {}).get("rating") or p2.get("rating") or 0)

    hints: List[str] = []
    if p1_price and p2_price and p1_price != p2_price:
        cheaper = p1 if p1_price < p2_price else p2
        diff = abs(p1_price - p2_price)
        hints.append(f"{cheaper.get('name')} rẻ hơn {_format_vnd(diff)}/h")
    if p1_rating != p2_rating:
        better = p1 if p1_rating > p2_rating else p2
        hints.append(f"{better.get('name')} được đánh giá cao hơn ({max(p1_rating, p2_rating):.1f}★)")

    conclusion = f"\nGợi ý nhanh: {'; '.join(hints)}." if hints else ""
    return {
        "intent": "COMPARE_PITCHES",
        "answer": f"So sánh 2 cụm sân:\n{_summary(p1)}\n{_summary(p2)}{conclusion}",
        "cards": [
            {
                "title": str(p.get("name") or "Cụm sân"),
                "subtitle": f"{p.get('area') or 'Đà Nẵng'} · {_format_vnd(p.get('avgPricePerHour'))}/h",
                "badge": f"⭐ {float(p.get('rating') or 5.0):.1f}",
                "href": f"/dat-san?pitchId={p.get('id')}",
            }
            for p in (p1, p2)
        ],
    }


def _answer_pitch_reviews(
    target_pitch: Optional[Dict[str, Any]],
    pitches: List[Dict[str, Any]],
    pitch_reviews: Dict[str, Any],
) -> Dict[str, Any]:
    if target_pitch:
        pid = str(target_pitch.get("id") or "")
        rev_data = pitch_reviews.get(pid) or {}
        reviews = rev_data.get("reviews") or []
        rating = float(rev_data.get("rating") or target_pitch.get("rating") or 5.0)
        count = int(rev_data.get("reviewCount") or len(reviews) or 0)
        lines = [f"Đánh giá cụm sân {target_pitch.get('name')}: ⭐ {rating:.1f}/5 ({count} lượt đánh giá)"]
        if reviews:
            for r in reviews[:4]:
                cmt = str(r.get("comment") or "").strip()
                stars = int(r.get("stars") or 5)
                who = str(r.get("reviewerName") or "Cầu thủ").strip()
                lines.append(f"• {who} ({stars}★): {cmt if cmt else 'Đánh giá tích cực.'}")
        else:
            lines.append("• Chưa có nhận xét chi tiết nào bằng chữ.")
        return {
            "intent": "PITCH_REVIEWS",
            "answer": "\n".join(lines),
            "cards": [
                {
                    "title": str(target_pitch.get("name")),
                    "subtitle": f"{rating:.1f}/5 ({count} đánh giá) · {target_pitch.get('area') or 'Đà Nẵng'}",
                    "badge": "Xem đánh giá",
                    "href": f"/dat-san?pitchId={target_pitch.get('id')}",
                }
            ],
        }

    ranked: List[Tuple[float, int, Dict[str, Any]]] = []
    for p in pitches:
        if p.get("active") is False:
            continue
        pid = str(p.get("id") or "")
        rev_data = pitch_reviews.get(pid) or {}
        rating = float(rev_data.get("rating") or p.get("rating") or 0.0)
        count = int(rev_data.get("reviewCount") or p.get("reviewCount") or 0)
        ranked.append((rating, count, p))
    ranked.sort(key=lambda x: (-x[0], -x[1]))
    top = ranked[:4]
    lines = ["Top cụm sân được đánh giá cao nhất:"]
    cards: List[Dict[str, Any]] = []
    for rating, count, p in top:
        lines.append(f"• {p.get('name')} ({p.get('area') or 'Đà Nẵng'}) — ⭐ {rating:.1f} ({count} lượt)")
        cards.append({
            "title": str(p.get("name")),
            "subtitle": f"{p.get('area') or 'Đà Nẵng'} · {_format_vnd(p.get('avgPricePerHour'))}/h",
            "badge": f"⭐ {rating:.1f}",
            "href": f"/dat-san?pitchId={p.get('id')}",
        })
    return {
        "intent": "PITCH_REVIEWS",
        "answer": "\n".join(lines) if top else "Hiện chưa có dữ liệu đánh giá sân.",
        "cards": cards,
    }


def _answer_availability(
    norm_q: str,
    pitches: List[Dict[str, Any]],
    availability_today: Dict[str, Any],
    context_pitch: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    area = _detect_area(norm_q)
    pitch_type = _detect_pitch_type(norm_q)
    max_budget = _extract_budget(norm_q)
    target_hour = _extract_hour(norm_q)
    want_evening = any(k in norm_q for k in ["toi nay", "buoi toi", "toi", "dem", "khuya"])

    candidate_pitches = [context_pitch] if (context_pitch and not area and not pitch_type) else pitches
    hits: List[Tuple[Dict[str, Any], List[Dict[str, Any]]]] = []
    for p in candidate_pitches:
        if not p or p.get("active") is False:
            continue
        p_loc = _strip_accents(f"{p.get('area') or ''} {p.get('address') or ''} {p.get('name') or ''}")
        if area and _strip_accents(area) not in p_loc:
            continue
        pid = str(p.get("id") or "")
        avail = availability_today.get(pid) or {}
        empty_slots = avail.get("emptySlots") or []
        filtered_slots: List[Dict[str, Any]] = []
        for s in empty_slots:
            court = str(s.get("court") or "")
            t_slot = str(s.get("time") or "")
            price = int(s.get("price") or 0)
            if pitch_type == "SAN_5" and "5" not in court:
                continue
            if pitch_type == "SAN_7" and "7" not in court:
                continue
            if pitch_type == "SAN_11" and "11" not in court:
                continue
            if max_budget > 0 and price > max_budget:
                continue
            if target_hour is not None and not _slot_matches_hour(t_slot, target_hour):
                continue
            if target_hour is None and want_evening:
                m = re.match(r"(\d{1,2}):", t_slot)
                if m and int(m.group(1)) < 17:
                    continue
            filtered_slots.append(s)
        if filtered_slots:
            hits.append((p, filtered_slots))

    if not hits:
        if not availability_today:
            return {
                "intent": "AVAILABILITY",
                "answer": "Hiện chưa nạp được dữ liệu lịch trống theo thời gian thực. Bạn bấm vào Ma trận Đặt sân để xem ca trống mới nhất nhé.",
                "cards": [{"title": "Mở Ma Trận Đặt Sân", "subtitle": "Xem lịch trống trực tiếp theo ngày", "badge": "Đặt sân", "href": "/?tab=booking"}],
            }
        return {
            "intent": "AVAILABILITY",
            "answer": "Hôm nay chưa thấy ca trống khớp đúng bộ lọc bạn hỏi (khu vực/giờ/giá). Bạn thử nới rộng khung giờ hoặc mở Ma trận Đặt sân xem các ngày khác nhé.",
            "cards": [{"title": "Mở Ma Trận Đặt Sân", "subtitle": "Kiểm tra ca trống ngày mai & tuần này", "badge": "Đặt sân", "href": "/?tab=booking"}],
        }

    cond_parts: List[str] = []
    if target_hour is not None:
        cond_parts.append(f"quanh {target_hour}h")
    elif want_evening:
        cond_parts.append("buổi tối")
    if area:
        cond_parts.append(f"tại {area}")
    if max_budget > 0:
        cond_parts.append(f"dưới {_format_vnd(max_budget)}")
    cond_txt = f" ({', '.join(cond_parts)})" if cond_parts else ""

    lines = [f"Ca trống hôm nay{cond_txt}:"]
    cards: List[Dict[str, Any]] = []
    for p, slots in hits[:4]:
        sample = ", ".join(f"{s.get('court')} ({s.get('time')} · {_format_vnd(s.get('price'))})" for s in slots[:3])
        more = f" +{len(slots) - 3} ca khác" if len(slots) > 3 else ""
        lines.append(f"• {p.get('name')}: {sample}{more}")
        cards.append({
            "title": str(p.get("name")),
            "subtitle": f"Còn {len(slots)} ca trống hôm nay · {p.get('area') or 'Đà Nẵng'}",
            "badge": "Đặt ngay",
            "href": f"/dat-san?pitchId={p.get('id')}",
        })
    return {
        "intent": "AVAILABILITY",
        "answer": "\n".join(lines),
        "cards": cards,
    }


def _answer_leaderboard(leaderboard: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not leaderboard:
        return {
            "intent": "LEADERBOARD",
            "answer": "Hiện chưa có dữ liệu bảng xếp hạng phong độ đội bóng. Hãy theo dõi mục Giải Đấu & Cộng Đồng để xem khi có kết quả mới.",
            "cards": [{"title": "Mở Cộng Đồng", "subtitle": "Xem BXH & phong độ đội bóng", "badge": "BXH", "href": "/?tab=community"}],
        }
    lines = ["Bảng xếp hạng phong độ đội bóng hàng đầu:"]
    for idx, row in enumerate(leaderboard[:6], start=1):
        rank = row.get("rank") or idx
        team = row.get("teamName") or row.get("fullName") or row.get("name") or f"Đội #{idx}"
        win_rate = int(row.get("winRate") or 0)
        played = int(row.get("played") if row.get("played") is not None else (row.get("matchesPlayed") or 0))
        record = row.get("record") or ""
        form = row.get("form") or ""
        elo = row.get("eloRating")
        extra_parts: List[str] = []
        if form:
            extra_parts.append(f"Phong độ: {form}")
        if elo:
            extra_parts.append(f"ELO {elo}")
        extra = f" · {' · '.join(extra_parts)}" if extra_parts else ""
        lines.append(f"{rank}. {team} — Thắng {win_rate}% ({played} trận{f', {record}' if record else ''}){extra}")
    return {
        "intent": "LEADERBOARD",
        "answer": "\n".join(lines),
        "cards": [{"title": "Xem BXH Phong Độ", "subtitle": "Theo dõi chuỗi thắng 5 trận gần nhất", "badge": "BXH", "href": "/?tab=community"}],
    }


def _answer_urgent_market(urgent_market: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not urgent_market:
        return {
            "intent": "URGENT_MARKET",
            "answer": "Hiện chưa có kèo khẩn cấp nào đang chờ đối thủ trên Chợ Kèo.",
            "cards": [{"title": "Mở Chợ Kèo", "subtitle": "Đăng kèo giao hữu hoặc nhận kèo mới", "badge": "Chợ kèo", "href": "/cho-keo"}],
        }
    lines = [f"Hiện có {len(urgent_market)} kèo giao hữu đang cần đối thủ gấp:"]
    cards: List[Dict[str, Any]] = []
    for item in urgent_market[:4]:
        team = str(item.get("teamName") or "Đội bóng")
        time_txt = str(item.get("time") or "Chờ chốt giờ")
        loc = str(item.get("location") or "Đà Nẵng")
        wr = item.get("winRate")
        rec = item.get("record") or ""
        fee = item.get("fee")
        stat = f"Tỷ lệ thắng {wr}% ({rec})" if wr is not None and rec else ""
        lines.append(f"• {team} — {time_txt} tại {loc}{f' · {stat}' if stat else ''}")
        cards.append({
            "title": str(item.get("matchTitle") or f"{team} cần đối thủ"),
            "subtitle": f"{time_txt} · {loc}{f' · {_format_vnd(fee)}' if fee else ''}",
            "badge": f"Thắng {wr}%" if wr is not None else "Kèo gấp",
            "href": "/cho-keo",
        })
    return {
        "intent": "URGENT_MARKET",
        "answer": "\n".join(lines),
        "cards": cards,
    }


def answer_turfzone_query(
    query: str,
    pitches: List[Dict[str, Any]],
    tournaments: List[Dict[str, Any]],
    matchmaking_posts: List[Dict[str, Any]],
    clubs: Optional[List[Dict[str, Any]]] = None,
    current_user: Optional[Dict[str, Any]] = None,
    top_scorers: Optional[List[Dict[str, Any]]] = None,
    my_bookings: Optional[List[Dict[str, Any]]] = None,
    history: Optional[List[Dict[str, Any]]] = None,
    leaderboard: Optional[List[Dict[str, Any]]] = None,
    urgent_market: Optional[List[Dict[str, Any]]] = None,
    pitch_reviews: Optional[Dict[str, Any]] = None,
    availability_today: Optional[Dict[str, Any]] = None,
    matched_users: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    raw_q = (query or "").strip()
    norm_q = _expand_abbreviations(_strip_accents(raw_q))
    clubs = clubs or []
    top_scorers = top_scorers or []
    my_bookings = my_bookings or []
    history = history or []
    leaderboard = leaderboard or []
    urgent_market = urgent_market or []
    pitch_reviews = pitch_reviews or {}
    availability_today = availability_today or {}
    matched_users = matched_users or []

    # Khử trùng lặp dữ liệu đầu vào để AI không bao giờ trả về các mục trùng tên
    pitches = _dedupe_items(pitches or [], lambda p: p.get("name"))
    tournaments = _dedupe_items(tournaments or [], lambda t: t.get("title"))
    matchmaking_posts = _dedupe_items(
        matchmaking_posts or [],
        lambda m: f"{m.get('teamName') or ''}|{m.get('pitchName') or ''}|{m.get('matchTime') or ''}",
    )
    clubs = _dedupe_items(clubs, lambda c: c.get("name"))

    # Nhớ thực thể sân từ lịch sử hội thoại cho các câu hỏi nối tiếp ("sân đó review sao?", "còn trống không?")
    context_pitch = _resolve_context_pitch(norm_q, pitches, history)

    # Nếu câu hỏi quá ngắn mang tính hỏi tiếp nối ("giá bao nhiêu", "ở đâu", "mấy giờ"),
    # ghép thêm ngữ cảnh từ câu trả lời gần nhất của trợ lý để suy luận chính xác.
    follow_up_triggers = ("gia bao nhieu", "o dau", "may gio", "con trong", "dia chi", "so dien thoai", "san do", "review", "danh gia")
    if len(norm_q.split()) <= 6 and any(t in norm_q for t in follow_up_triggers) and history:
        last_assistant = next((h for h in reversed(history) if h.get("role") == "assistant" and h.get("text")), None)
        if last_assistant and not _find_pitch_mentions(norm_q, pitches):
            norm_q = f"{norm_q} {_strip_accents(str(last_assistant.get('text') or ''))[:180]}"

    # 0a. So sánh trực tiếp 2 cụm sân
    if any(k in norm_q for k in ["so sanh", "khac gi", "chon cai nao", "cai nao tot hon", "nen chon"]):
        mentioned_pitches = _find_pitch_mentions(norm_q, pitches)
        if len(mentioned_pitches) >= 2:
            return _answer_compare_pitches(mentioned_pitches[0], mentioned_pitches[1], pitch_reviews, availability_today)

    # 0b. Hỏi ca trống thực tế hôm nay (ưu tiên trước lọc sân chung)
    if any(k in norm_q for k in ["con trong", "ca trong", "lich trong", "dat duoc khong", "trong toi nay", "trong hom nay"]):
        return _answer_availability(norm_q, pitches, availability_today, context_pitch)

    # 0c. Hỏi đánh giá / review thật của sân
    if any(k in norm_q for k in ["review", "danh gia", "nhan xet", "co tot khong", "chat luong san", "sao cao nhat", "uy tin nhat"]):
        mentioned = _find_pitch_mentions(norm_q, pitches)
        target_p = mentioned[0] if mentioned else (context_pitch if any(w in norm_q for w in ["san do", "nay", "do"]) else None)
        return _answer_pitch_reviews(target_p, pitches, pitch_reviews)

    # 0d. Bảng xếp hạng phong độ đội bóng thật
    if any(k in norm_q for k in ["bang xep hang", "phong do doi", "doi manh nhat", "top doi", "ty le thang"]):
        return _answer_leaderboard(leaderboard)

    # 0e. Kèo giao hữu khẩn cấp đang mở
    if any(k in norm_q for k in ["khan cap", "keo gap", "da ngay", "can doi gap", "cho keo khan"]):
        return _answer_urgent_market(urgent_market)

    if not raw_q:
        return {
            "intent": "GREETING",
            "answer": "Chào bạn! Mình là Trợ lý Turfzone. Bạn cần tìm sân bóng, bắt kèo giao hữu hay xem lịch giải đấu hôm nay?",
            "cards": [],
        }

    # Handle casual greetings cleanly and concisely
    greeting_phrases = {"xin chao", "chao", "chao ban", "hi", "hello", "alo", "hey", "chao ad", "chao tro ly"}
    if norm_q in greeting_phrases or (len(norm_q.split()) <= 4 and any(norm_q.startswith(g) for g in ("xin chao", "chao ", "hello", "hi "))):
        return {
            "intent": "GREETING",
            "answer": (
                "Chào bạn! Mình là Trợ lý Turfzone. Bạn muốn tra cứu nhanh gì hôm nay?\n"
                "• \"Tìm sân 7 Hải Châu dưới 300k\"\n"
                "• \"Giải nào đang mở đăng ký?\"\n"
                "• \"Cách đặt cọc sân qua VietQR\""
            ),
            "cards": [],
        }

    # 0. Uu tien kiem tra cau hoi sau ve 1 Giai dau cu the va/hoac 1 Doi bong cu the
    matched_t = _find_matching_tournament(norm_q, tournaments)
    if matched_t:
        bracket = _parse_bracket(matched_t)
        team_names = _collect_team_names_in_tournament(matched_t, bracket)
        matched_team = _find_matching_team(norm_q, team_names)
        if matched_team:
            return _analyze_team_in_tournament(matched_t, bracket, matched_team)
        return _analyze_tournament_overview(matched_t, bracket, norm_q)

    # Neu nguoi dung chi hoi ten 1 doi bong ma khong noi ten giai -> quet tat ca giai co doi do
    all_known_teams: List[Tuple[str, Dict[str, Any], Dict[str, Any]]] = []
    for t in tournaments:
        b = _parse_bracket(t)
        for tn in _collect_team_names_in_tournament(t, b):
            all_known_teams.append((tn, t, b))
    found_team_only = _find_matching_team(norm_q, [x[0] for x in all_known_teams])
    if found_team_only and any(k in norm_q for k in ["tran", "gap", "ket qua", "dung thu", "bang", "hang", "ty so", "da"]):
        for tn, t, b in all_known_teams:
            if tn == found_team_only:
                return _analyze_team_in_tournament(t, b, tn)

    # 0-sys. Thống kê tổng quan & So sánh cực trị (rẻ nhất, uy tín nhất, thưởng lớn nhất, thống kê hệ thống)
    if any(k in norm_q for k in ["thong ke", "tong quan", "bao nhieu san", "bao nhieu giai", "trung binh"]):
        active_pitches = [p for p in pitches if p.get("active") is not False]
        prices = [int(p.get("avgPricePerHour") or 0) for p in active_pitches if int(p.get("avgPricePerHour") or 0) > 0]
        avg_p = int(sum(prices) / len(prices)) if prices else 0
        min_p = min(prices) if prices else 0
        max_p = max(prices) if prices else 0
        open_t = sum(1 for t in tournaments if str(t.get("status") or "").upper() in ("OPEN", "ONGOING"))
        return {
            "intent": "SYSTEM_STATS",
            "answer": (
                f"Tổng quan hệ thống Turfzone hiện tại:\n"
                f"• Cụm sân đang hoạt động: {len(active_pitches)} cụm sân"
                + (f" (giá thuê từ {min_p:,}đ – {max_p:,}đ/h, trung bình {avg_p:,}đ/h)".replace(",", ".") if prices else "")
                + f"\n• Giải đấu: {len(tournaments)} giải ({open_t} giải đang mở / đang diễn ra)\n"
                f"• Chợ kèo & CLB: {len(matchmaking_posts)} tin kèo giao hữu, {len(clubs)} Câu Lạc Bộ đang hoạt động."
            ),
            "cards": [
                {"title": "Khám phá Cụm Sân", "subtitle": f"{len(active_pitches)} cụm sân sẵn sàng", "badge": "Đặt sân", "href": "/dat-san"},
                {"title": "Xem Giải Đấu", "subtitle": f"{len(tournaments)} giải đấu", "badge": "Giải đấu", "href": "/giai-dau"},
            ],
        }

    if any(k in norm_q for k in ["re nhat", "gia thap nhat", "tiet kiem nhat"]) and pitches:
        priced = [p for p in pitches if p.get("active") is not False and int(p.get("avgPricePerHour") or 0) > 0]
        if priced:
            best = min(priced, key=lambda p: int(p.get("avgPricePerHour") or 0))
            pr = int(best.get("avgPricePerHour") or 0)
            return {
                "intent": "CHEAPEST_PITCH",
                "answer": f"Cụm sân có giá tốt nhất hiện tại là {best.get('name')} ({best.get('area') or best.get('address') or 'Đà Nẵng'}) với mức giá tham khảo {pr:,}đ/giờ.".replace(",", "."),
                "cards": [{
                    "title": str(best.get("name")),
                    "subtitle": f"{best.get('area') or best.get('address') or ''} · {pr:,}đ/h".replace(",", "."),
                    "badge": "Giá tốt nhất",
                    "href": f"/dat-san?pitchId={best.get('id')}",
                }],
            }

    # 0-calc. Ước tính chi phí & chia tiền đầu người khi thuê sân (dựa trên giá thật từ hệ thống)
    if any(k in norm_q for k in ["chia tien", "moi nguoi", "1 nguoi", "mot nguoi", "het bao nhieu", "chi phi", "gop tien"]):
        ptype = _detect_pitch_type(norm_q) or "SAN_7"
        default_players = {"SAN_5": 10, "FUTSAL": 10, "SAN_7": 14, "SAN_11": 22}.get(ptype, 14)
        m_ppl = re.search(r"(\d+)\s*nguoi", norm_q)
        num_ppl = int(m_ppl.group(1)) if m_ppl and 2 <= int(m_ppl.group(1)) <= 40 else default_players
        m_hrs = re.search(r"(\d+(?:[.,]\d+)?)\s*(gio|tieng|h)\b", norm_q)
        hours = float(m_hrs.group(1).replace(",", ".")) if m_hrs else 1.5
        if hours <= 0 or hours > 6:
            hours = 1.5

        matching_p = [
            p for p in pitches
            if p.get("active") is not False
            and int(p.get("avgPricePerHour") or 0) > 0
            and (not p.get("pitchTypes") or ptype in [str(x).upper() for x in (p.get("pitchTypes") or [])])
        ]
        pool = matching_p or [p for p in pitches if int(p.get("avgPricePerHour") or 0) > 0]
        avg_rate = int(sum(int(p.get("avgPricePerHour") or 0) for p in pool) / len(pool)) if pool else 350000
        total_cost = int(avg_rate * hours)
        per_person = int(round(total_cost / num_ppl / 1000.0) * 1000)
        ptype_label = {"SAN_5": "Sân 5", "FUTSAL": "Futsal", "SAN_7": "Sân 7", "SAN_11": "Sân 11"}.get(ptype, "Sân 7")
        return {
            "intent": "COST_ESTIMATE",
            "answer": (
                f"Ước tính chi phí đá {ptype_label} ({hours:g} giờ, chia {num_ppl} người):\n"
                f"• Giá thuê trung bình trên hệ thống: ~{avg_rate:,}đ/giờ\n"
                f"• Tổng tiền sân dự kiến: ~{total_cost:,}đ\n"
                f"• Mỗi cầu thủ góp khoảng: ~{per_person:,}đ/người (chưa tính tiền nước/phụ thu đèn đêm)."
            ).replace(",", "."),
            "cards": [{"title": f"Đặt {ptype_label} ngay", "subtitle": f"Trung bình {avg_rate:,}đ/h".replace(",", "."), "badge": "Đặt sân", "href": "/dat-san"}],
        }

    # 0-amen. Lọc sân theo tiện ích hoặc giờ mở cửa sớm / muộn
    amenity_map = [
        ("wifi", "Wifi"),
        ("giu xe", "Giữ xe"),
        ("bai xe", "Bãi xe"),
        ("o to", "Ô tô"),
        ("nuoc", "Nước uống"),
        ("cang tin", "Căng tin"),
        ("phong thay do", "Phòng thay đồ"),
        ("den", "Đèn"),
    ]
    matched_amen = [label for kw, label in amenity_map if kw in norm_q]
    want_late = any(k in norm_q for k in ["mo muon", "sau 22", "dem", "toi muon", "khuya"])
    want_early = any(k in norm_q for k in ["mo som", "sang som", "6h", "6 gio"])
    has_other_pitch_filters = bool(_detect_area(norm_q) or _detect_pitch_type(norm_q) or _extract_budget(norm_q) > 0)
    if (matched_amen or want_late or want_early) and pitches and not has_other_pitch_filters:
        filtered_p = []
        for p in pitches:
            if p.get("active") is False:
                continue
            p_amens = _strip_accents(" ".join(str(a) for a in (p.get("amenities") or [])))
            if matched_amen and not all(any(w in p_amens for w in _strip_accents(am).split()) for am in matched_amen):
                continue
            if want_late:
                close_h = int(str(p.get("closeTime") or "22:30").split(":")[0] or 22)
                if close_h < 22:
                    continue
            if want_early:
                open_h = int(str(p.get("openTime") or "14:00").split(":")[0] or 14)
                if open_h > 8:
                    continue
            filtered_p.append(p)
        if filtered_p:
            cards = [
                {
                    "title": str(p.get("name")),
                    "subtitle": f"{p.get('area') or p.get('address') or 'Đà Nẵng'} · Mở {p.get('openTime') or '14:00'}–{p.get('closeTime') or '22:30'}",
                    "badge": ", ".join(matched_amen) if matched_amen else f"{p.get('openTime') or '14:00'}–{p.get('closeTime') or '22:30'}",
                    "href": f"/dat-san?pitchId={p.get('id')}",
                }
                for p in filtered_p[:4]
            ]
            desc = ", ".join(matched_amen) if matched_amen else ("mở muộn" if want_late else "mở sớm")
            return {
                "intent": "PITCH_AMENITY",
                "answer": f"Tìm thấy {len(filtered_p)} cụm sân đáp ứng tiêu chí ({desc}):",
                "cards": cards,
            }

    if any(k in norm_q for k in ["uy tin nhat", "tot nhat", "cao nhat", "chat luong nhat", "danh gia cao"]) and (pitches or tournaments):
        if "giai" in norm_q or "thuong" in norm_q:
            if tournaments:
                best_t = max(tournaments, key=lambda t: int(t.get("prizePool") or 0))
                prize = int(best_t.get("prizePool") or 0)
                return {
                    "intent": "TOP_TOURNAMENT",
                    "answer": f"Giải đấu có quỹ thưởng cao nhất hiện nay là {best_t.get('title')} (tổng giải thưởng {prize:,}đ).".replace(",", "."),
                    "cards": [{
                        "title": str(best_t.get("title")),
                        "subtitle": f"{best_t.get('location') or 'Đà Nẵng'} · Thưởng {prize:,}đ".replace(",", "."),
                        "badge": "Thưởng lớn",
                        "href": f"/giai-dau?tournamentId={best_t.get('id')}",
                    }],
                }
        elif pitches:
            best_p = max([p for p in pitches if p.get("active") is not False] or pitches, key=lambda p: float(p.get("rating") or 0))
            rt = float(best_p.get("rating") or 5.0)
            return {
                "intent": "TOP_PITCH",
                "answer": f"Cụm sân được đánh giá cao nhất hiện tại là {best_p.get('name')} ({rt:.1f}⭐) tại {best_p.get('area') or best_p.get('address') or 'Đà Nẵng'}.",
                "cards": [{
                    "title": str(best_p.get("name")),
                    "subtitle": f"{best_p.get('area') or best_p.get('address') or ''}",
                    "badge": f"⭐ {rt:.1f}",
                    "href": f"/dat-san?pitchId={best_p.get('id')}",
                }],
            }

    # 0-matches. Hỏi kết quả trận đấu hoặc lịch sắp đá trên toàn hệ thống (khi không nêu tên giải cụ thể)
    if any(k in norm_q for k in ["ket qua moi nhat", "ty so moi nhat", "tran sap da", "lich thi dau hom nay", "co tran nao"]):
        recent_results = []
        upcoming_matches = []
        for t in tournaments:
            b = _parse_bracket(t)
            for r in (b.get("rounds") or []):
                for m in (r.get("matches") or []):
                    ta = (m.get("teamA") or {}).get("name") if isinstance(m.get("teamA"), dict) else None
                    tb = (m.get("teamB") or {}).get("name") if isinstance(m.get("teamB"), dict) else None
                    if not ta or not tb:
                        continue
                    sa, sb = m.get("scoreA"), m.get("scoreB")
                    if m.get("played") or (sa is not None and sb is not None):
                        recent_results.append(f"• [{t.get('title')}] {ta} {sa} - {sb} {tb}")
                    else:
                        upcoming_matches.append(f"• [{t.get('title')}] {ta} vs {tb}")
        if recent_results or upcoming_matches:
            parts = []
            if upcoming_matches:
                parts.append("Trận sắp tới:\n" + "\n".join(upcoming_matches[:3]))
            if recent_results:
                parts.append("Kết quả gần nhất:\n" + "\n".join(recent_results[-3:]))
            return {
                "intent": "RECENT_MATCHES",
                "answer": "\n\n".join(parts),
                "cards": [{"title": "Xem toàn bộ Lịch & Nhánh đấu", "subtitle": "Cập nhật trực tiếp tại Giải Đấu", "badge": "Giải đấu", "href": "/giai-dau"}],
            }

    # 0a. Lịch đặt sân & ca đá cá nhân của người dùng đang đăng nhập
    if any(k in norm_q for k in ["lich dat", "don dat", "lich da cua toi", "san da dat", "ca da cua toi", "don cua toi"]):
        if not current_user:
            return {
                "intent": "MY_BOOKINGS",
                "answer": "Bạn chưa đăng nhập nên mình chưa xem được lịch đặt sân riêng của bạn. Hãy đăng nhập hoặc vào mục Đặt Sân để tra cứu bằng SĐT nhé!",
                "cards": [{"title": "Mở trang Đặt Sân", "subtitle": "Xem lịch trống & tra cứu đơn", "badge": "Đặt sân", "href": "/dat-san"}],
            }
        if not my_bookings:
            return {
                "intent": "MY_BOOKINGS",
                "answer": f"Hiện tài khoản {current_user.get('fullName') or ''} chưa có đơn đặt sân nào sắp tới trên hệ thống.",
                "cards": [{"title": "Đặt sân ngay", "subtitle": "Chọn cụm sân & giờ trống qua VietQR", "badge": "Đặt sân", "href": "/dat-san"}],
            }
        lines = []
        cards = []
        for b in my_bookings[:4]:
            p_name = b.get("pitchName") or "Cụm sân Turfzone"
            slot = f"{b.get('bookingDate') or ''} {b.get('timeSlot') or ''}".strip()
            st = str(b.get("status") or "")
            lines.append(f"• {p_name} ({slot}) — Trạng thái: {st}")
            cards.append({
                "title": str(p_name),
                "subtitle": slot or "Ca đặt sân",
                "badge": st or "Đã đặt",
                "href": "/dat-san",
            })
        return {
            "intent": "MY_BOOKINGS",
            "answer": f"Bạn hiện có {len(my_bookings)} đơn đặt sân:\n" + "\n".join(lines),
            "cards": cards,
        }

    # 0a-2. Bảng xếp hạng Vua phá lưới / Top ghi bàn toàn hệ thống
    if any(k in norm_q for k in ["vua pha luoi", "ghi ban nhieu", "top ghi ban", "chan sut", "ban thang nhieu"]):
        if top_scorers:
            lines = []
            for idx, s in enumerate(top_scorers[:5], 1):
                p_name = s.get("playerName") or s.get("name") or "Cầu thủ"
                t_name = s.get("teamName") or ""
                goals = s.get("goals") or 0
                lines.append(f"{idx}. {p_name}{f' ({t_name})' if t_name else ''} — {goals} bàn")
            return {
                "intent": "TOP_SCORERS",
                "answer": "Bảng xếp hạng Vua phá lưới nổi bật trên Turfzone:\n" + "\n".join(lines),
                "cards": [{"title": "Xem bảng xếp hạng giải đấu", "subtitle": "Chi tiết vua phá lưới từng giải", "badge": "Giải đấu", "href": "/giai-dau"}],
            }
        return {
            "intent": "TOP_SCORERS",
            "answer": "Hiện các giải đấu chưa có dữ liệu bàn thắng ghi nhận. Bạn có thể theo dõi trực tiếp khi các trận đấu bắt đầu tại mục Giải Đấu.",
            "cards": [{"title": "Mở Giải Đấu", "subtitle": "Xem lịch thi đấu & kết quả", "badge": "Giải đấu", "href": "/giai-dau"}],
        }

    # 0b. Tra cứu thông tin Cầu thủ / Thành viên / Chủ sân / Đội trưởng / Hồ sơ cá nhân
    is_self_query = any(k in norm_q for k in ["cua toi", "toi la ai", "ban than", "tai khoan cua toi"])
    is_player_query = is_self_query or any(
        k in norm_q
        for k in [
            "cau thu", "thanh vien", "nguoi choi", "nguoi dung", "tai khoan",
            "thong tin", "ho so", "la ai", "doi truong", "chu san",
        ]
    )
    if is_player_query:
        stop_pattern = (
            r"\b(tim kiem|tim|thong tin|ho so|tai khoan|nguoi dung|cua|ve|cau thu|"
            r"thanh vien|nguoi choi|la ai|o dau|o clb nao|da giai nao|hien tai|"
            r"ghi bao nhieu ban|nhu the nao|ra sao|giup|toi|cho|doi truong|chu san)\b"
        )
        clean_name = re.sub(stop_pattern, " ", norm_q)
        clean_name = re.sub(r"\s+", " ", clean_name).strip()

        # Giữ lại tên gốc có dấu tiếng Việt để hiển thị tự nhiên cho người dùng
        raw_display = re.sub(
            r"(?i)(?:tìm\s+kiếm|tìm|thông\s+tin|hồ\s+sơ|tài\s+khoản|người\s+dùng|của|về|cầu\s+thủ|"
            r"thành\s+viên|người\s+chơi|là\s+ai|ở\s+đâu|ở\s+clb\s+nào|đá\s+giải\s+nào|hiện\s+tại|"
            r"ghi\s+bao\s+nhiêu\s+bàn|như\s+thế\s+nào|ra\s+sao|giúp|tôi|cho|đội\s+trưởng|chủ\s+sân)",
            " ",
            raw_q,
        )
        display_name = re.sub(r"\s+", " ", raw_display).strip(" ,.;:?!\"'()")
        if not display_name:
            display_name = clean_name

        query_tokens = [tk for tk in clean_name.split() if len(tk) >= 2]

        def _name_matches(candidate: str) -> bool:
            cand_norm = _strip_accents(str(candidate or "")).strip()
            if not cand_norm:
                return False
            if clean_name and clean_name in cand_norm:
                return True
            if len(cand_norm) >= 4 and cand_norm in norm_q:
                return True
            if len(query_tokens) >= 2 and all(tk in cand_norm.split() or tk in cand_norm for tk in query_tokens):
                return True
            return False

        profile_lines: List[str] = []
        profile_cards: List[Dict[str, Any]] = []

        # Kiểm tra tài khoản đang đăng nhập (current_user)
        if isinstance(current_user, dict) and current_user.get("fullName"):
            cu_name = str(current_user.get("fullName") or "").strip()
            ncu = _strip_accents(cu_name)
            if is_self_query or (clean_name and clean_name in ncu) or (len(ncu) >= 4 and ncu in norm_q):
                role_vi = {
                    "PLAYER": "Cầu thủ",
                    "OWNER": "Chủ sân",
                    "ORGANIZER": "Ban tổ chức",
                    "ADMIN": "Quản trị viên",
                }.get(str(current_user.get("role") or "").upper(), "Thành viên")
                parts = [f"Vai trò: {role_vi}"]
                if current_user.get("position"):
                    parts.append(f"Vị trí: {current_user['position']}")
                if current_user.get("level"):
                    parts.append(f"Trình độ: {current_user['level']}")
                if current_user.get("area"):
                    parts.append(f"Khu vực: {current_user['area']}")
                if current_user.get("eloRating"):
                    parts.append(f"ELO: {current_user['eloRating']}")
                if current_user.get("currentClub"):
                    parts.append(f"CLB: {current_user['currentClub']}")
                profile_lines.append(f"• {cu_name} — " + " · ".join(parts))
                profile_cards.append({
                    "title": cu_name,
                    "subtitle": " · ".join(parts[:3]),
                    "badge": role_vi,
                    "href": "/ho-so",
                })

        # Kiểm tra tài khoản người dùng thật (từ /api/v1/chat/users)
        seen_profiles = set()
        for u in matched_users:
            if not isinstance(u, dict):
                continue
            u_name = str(u.get("name") or u.get("fullName") or "").strip()
            if not u_name or (clean_name and not _name_matches(u_name)):
                continue
            dedupe_key = _strip_accents(u_name) + "|" + str(u.get("role") or "")
            if dedupe_key in seen_profiles:
                continue
            seen_profiles.add(dedupe_key)
            r_vi = {
                "PLAYER": "Cầu thủ",
                "OWNER": "Chủ sân",
                "ORGANIZER": "Ban tổ chức",
                "ADMIN": "Quản trị viên",
            }.get(str(u.get("role") or "").upper(), "Thành viên")
            u_parts = [f"Vai trò: {r_vi}"]
            if u.get("position"):
                u_parts.append(f"Vị trí: {u['position']}")
            if u.get("level"):
                u_parts.append(f"Trình độ: {u['level']}")
            if u.get("area"):
                u_parts.append(f"Khu vực: {u['area']}")
            if u.get("eloRating"):
                u_parts.append(f"ELO: {u['eloRating']}")
            if u.get("currentClub"):
                u_parts.append(f"CLB: {u['currentClub']}")
            profile_lines.append(f"• {u_name} — " + " · ".join(u_parts))
            profile_cards.append({
                "title": u_name,
                "subtitle": " · ".join(u_parts[:3]),
                "badge": r_vi,
                "href": "/?tab=community",
            })

        # Kiểm tra Bảng xếp hạng cầu thủ (leaderboard)
        for row in leaderboard:
            if not isinstance(row, dict):
                continue
            l_name = str(row.get("fullName") or row.get("playerName") or row.get("name") or "").strip()
            if not l_name or not _name_matches(l_name):
                continue
            dedupe_key = _strip_accents(l_name) + "|LB"
            if dedupe_key in seen_profiles:
                continue
            seen_profiles.add(dedupe_key)
            l_parts = []
            if row.get("position"):
                l_parts.append(f"Vị trí: {row['position']}")
            if row.get("area"):
                l_parts.append(f"Khu vực: {row['area']}")
            if row.get("eloRating"):
                l_parts.append(f"ELO: {row['eloRating']}")
            if row.get("currentClub"):
                l_parts.append(f"CLB: {row['currentClub']}")
            if row.get("goals"):
                l_parts.append(f"{row['goals']} bàn thắng")
            detail = " · ".join(l_parts) if l_parts else "Có mặt trên Bảng xếp hạng cộng đồng"
            profile_lines.append(f"• {l_name} (BXH) — {detail}")
            profile_cards.append({
                "title": f"{l_name} · BXH",
                "subtitle": detail,
                "badge": "BXH",
                "href": "/?tab=community",
            })

        # Kiểm tra Top ghi bàn (top_scorers)
        for sc in top_scorers:
            if not isinstance(sc, dict):
                continue
            s_name = str(sc.get("playerName") or sc.get("name") or "").strip()
            if not s_name or not _name_matches(s_name):
                continue
            dedupe_key = _strip_accents(s_name) + "|SC"
            if dedupe_key in seen_profiles:
                continue
            seen_profiles.add(dedupe_key)
            t_team = sc.get("teamName") or ""
            goals = sc.get("goals") or 0
            detail = f"{goals} bàn thắng" + (f" · Đội {t_team}" if t_team else "")
            profile_lines.append(f"• {s_name} (Top ghi bàn) — {detail}")
            profile_cards.append({
                "title": f"{s_name} · Vua phá lưới",
                "subtitle": detail,
                "badge": "Ghi bàn",
                "href": "/?tab=tournaments",
            })

        # Kiểm tra bài đăng tìm kèo (matchmaking_posts)
        for post in matchmaking_posts:
            if not isinstance(post, dict):
                continue
            p_author = str(post.get("authorName") or post.get("captainName") or "").strip()
            if p_author and _name_matches(p_author):
                dedupe_key = _strip_accents(p_author) + "|POST|" + str(post.get("teamName") or "")
                if dedupe_key not in seen_profiles:
                    seen_profiles.add(dedupe_key)
                    team_str = f"đại diện {post.get('teamName')}" if post.get("teamName") else "đăng bài tìm kèo"
                    profile_lines.append(f"• {p_author} — {team_str} tại {post.get('pitchName') or post.get('area') or 'Đà Nẵng'}")

        # Kiểm tra chủ sân trong danh sách cụm sân
        for p in pitches:
            owner = str(p.get("ownerName") or "").strip()
            if owner and _name_matches(owner):
                p_name = str(p.get("name") or "Cụm sân")
                profile_lines.append(f"• {owner} là Chủ sân quản lý {p_name} ({p.get('address') or p.get('location') or 'Đà Nẵng'})")
                profile_cards.append({
                    "title": f"{owner} · Chủ sân",
                    "subtitle": p_name,
                    "badge": "Chủ sân",
                    "href": "/dat-san",
                })

        club_hits: List[Dict[str, Any]] = []
        for c in clubs:
            c_name = str(c.get("name") or "CLB Turfzone")
            members = c.get("members") or []
            for mb in members:
                if not isinstance(mb, dict):
                    continue
                m_name = str(mb.get("fullName") or mb.get("name") or mb.get("playerName") or "").strip()
                nm = _strip_accents(m_name)
                if m_name and ((clean_name and clean_name in nm) or (len(nm) >= 4 and nm in norm_q)):
                    club_hits.append({
                        "club": c_name,
                        "area": c.get("area") or "Đà Nẵng",
                        "name": m_name,
                        "role": mb.get("role") or "Thành viên",
                        "position": mb.get("position") or "",
                        "level": mb.get("level") or "",
                    })
            leader_name = str(c.get("leaderName") or c.get("captainName") or "").strip()
            nl = _strip_accents(leader_name)
            if leader_name and ((clean_name and clean_name in nl) or (len(nl) >= 4 and nl in norm_q)):
                if not any(h["club"] == c_name and _strip_accents(h["name"]) == nl for h in club_hits):
                    club_hits.append({
                        "club": c_name,
                        "area": c.get("area") or "Đà Nẵng",
                        "name": leader_name,
                        "role": "Đội trưởng / Quản lý CLB",
                        "position": "",
                        "level": "",
                    })

        tour_hits: List[Dict[str, Any]] = []
        for t in tournaments:
            t_id = t.get("id")
            t_title = str(t.get("title") or "Giải đấu")
            bracket = _parse_bracket(t)
            goals_count = 0
            mvp_count = 0
            matched_display = ""
            matched_team = ""

            for tm in (t.get("teams") or []):
                tm_name = str(tm.get("teamName") or tm.get("name") or "")
                cap_name = str(tm.get("captainName") or "").strip()
                if cap_name:
                    ncap = _strip_accents(cap_name)
                    if (clean_name and clean_name in ncap) or (len(ncap) >= 4 and ncap in norm_q):
                        matched_display = matched_display or f"{cap_name} (Đội trưởng)"
                        matched_team = matched_team or tm_name
                member_names_raw = str(tm.get("memberNames") or "").strip()
                if member_names_raw:
                    for raw_m in re.split(r"[,;\n]+", member_names_raw):
                        m_clean = raw_m.strip()
                        nmc = _strip_accents(m_clean)
                        if m_clean and ((clean_name and clean_name in nmc) or (len(nmc) >= 4 and nmc in norm_q)):
                            matched_display = matched_display or m_clean
                            matched_team = matched_team or tm_name
                for pl in (tm.get("players") or tm.get("members") or []):
                    p_name = str(pl.get("fullName") or pl.get("name") or pl if isinstance(pl, str) else "").strip()
                    np_name = _strip_accents(p_name)
                    if p_name and ((clean_name and clean_name in np_name) or (len(np_name) >= 4 and np_name in norm_q)):
                        matched_display = p_name
                        matched_team = tm_name

            for r in (bracket.get("rounds") or []):
                for m in (r.get("matches") or []):
                    for sc in (m.get("scorers") or []):
                        s_name = str(sc.get("playerName") or sc.get("name") or "").strip()
                        ns = _strip_accents(s_name)
                        if s_name and ((clean_name and clean_name in ns) or (len(ns) >= 4 and ns in norm_q)):
                            matched_display = matched_display or s_name
                            goals_count += int(sc.get("goals") or 1)
                    mvp_name = str(m.get("mvp") or "").strip()
                    nmvp = _strip_accents(mvp_name)
                    if mvp_name and ((clean_name and clean_name in nmvp) or (len(nmvp) >= 4 and nmvp in norm_q)):
                        matched_display = matched_display or mvp_name
                        mvp_count += 1

            if matched_display or goals_count > 0 or mvp_count > 0:
                tour_hits.append({
                    "tournamentId": t_id,
                    "title": t_title,
                    "name": matched_display or clean_name,
                    "team": matched_team,
                    "goals": goals_count,
                    "mvp": mvp_count,
                })

        if profile_lines or club_hits or tour_hits:
            lines = list(profile_lines[:3])
            cards = list(profile_cards[:3])
            for h in club_hits[:3]:
                extra = " · ".join([x for x in [h["role"], h["position"], h["level"]] if x])
                lines.append(f"• {h['name']} thuộc CLB {h['club']} ({h['area']}){f' — {extra}' if extra else ''}")
                cards.append({
                    "title": f"{h['name']} · {h['club']}",
                    "subtitle": extra or str(h["area"]),
                    "badge": "CLB",
                    "href": "/?tab=club",
                })
            for th in tour_hits[:3]:
                stat_parts = []
                if th["team"]:
                    stat_parts.append(f"Đội {th['team']}")
                if th["goals"] > 0:
                    stat_parts.append(f"{th['goals']} bàn thắng")
                if th["mvp"] > 0:
                    stat_parts.append(f"{th['mvp']} lần MVP")
                stat_txt = " · ".join(stat_parts) if stat_parts else "Tham gia thi đấu"
                lines.append(f"• Giải {th['title']}: {stat_txt}")
                cards.append({
                    "title": f"{th['name']} · {th['title']}",
                    "subtitle": stat_txt,
                    "badge": "Giải đấu",
                    "href": f"/?tab=tournaments&tournamentId={th['tournamentId']}",
                })
            return {
                "intent": "PLAYER_INFO",
                "answer": "Thông tin cầu thủ tìm thấy trên hệ thống:\n" + "\n".join(lines),
                "cards": cards,
            }

        target_label = display_name if display_name else "cầu thủ này"
        return {
            "intent": "PLAYER_INFO",
            "answer": (
                f"Chưa tìm thấy dữ liệu của \"{target_label}\" trong tài khoản, BXH, CLB hoặc giải đấu công khai.\n"
                "Bạn có thể mở mục Câu Lạc Bộ hoặc Cộng Đồng để tìm kiếm tài khoản trực tiếp."
            ),
            "cards": [
                {
                    "title": "Mở Câu Lạc Bộ",
                    "subtitle": "Xem danh sách CLB và thành viên",
                    "badge": "CLB",
                    "href": "/?tab=club",
                },
                {
                    "title": "Mở Cộng Đồng",
                    "subtitle": "Tìm người dùng và nhắn tin trực tiếp",
                    "badge": "Cộng đồng",
                    "href": "/?tab=community",
                },
            ],
        }

    # 1. Hỏi đáp nghiệp vụ VietQR / Check-in / POS / AI Hạt giống
    if any(k in norm_q for k in ["vietqr", "dat coc", "chuyen khoan", "hoan coc", "huy san", "check in", "checkin", "ma qr", "canteen", "pos"]):
        return {
            "intent": "FAQ_BOOKING",
            "answer": (
                "Quy trình đặt cọc & vận hành trên Turfzone:\n"
                "1) Chọn cụm sân, sân con (Sân 5/7/11) và ca đá còn trống trên Ma trận ca sân.\n"
                "2) Hệ thống sinh mã VietQR Napas 24/7 với số tiền cọc 50% giá ca sân và mã đơn.\n"
                "3) Sau khi thanh toán, ca chuyển sang ĐÃ CỌC và xuất Vé điện tử kèm mã QR Check-in; khi kết thúc trận chủ sân hỗ trợ POS Canteen và trừ cọc tự động."
            ),
            "cards": [
                {
                    "title": "Mở Ma Trận Đặt Sân",
                    "subtitle": "Xem lịch ca sân trực quan theo ngày",
                    "badge": "Đặt sân",
                    "href": "/?tab=booking",
                }
            ],
        }

    # 2. Tra cứu Câu lạc bộ (Clubs)
    if any(k in norm_q for k in ["clb", "cau lac bo", "club"]):
        active_clubs = clubs[:4]
        cards = [
            {
                "title": str(c.get("name") or "Câu lạc bộ Turfzone"),
                "subtitle": f"{c.get('area') or 'Đà Nẵng'} · ELO {c.get('eloRating') or 1200} · {c.get('memberCount') or len(c.get('members') or [])} thành viên",
                "badge": "CLB",
                "href": "/?tab=club",
            }
            for c in active_clubs
        ]
        return {
            "intent": "CLUBS",
            "answer": (
                f"Hệ thống hiện có {len(clubs)} câu lạc bộ đang hoạt động:"
                if cards
                else "Hiện chưa có dữ liệu câu lạc bộ."
            ),
            "cards": cards,
        }

    # 3. Tra cứu Giải đấu chung
    if any(k in norm_q for k in ["giai", "vo dich", "boc tham", "vong bang", "knockout", "loai truc tiep", "dang ky giai"]):
        want_open = any(k in norm_q for k in ["mo", "dang ky", "sap", "tham gia"])
        filtered = [t for t in tournaments if not want_open or str(t.get("status") or "").upper() == "OPEN"]
        if not filtered:
            filtered = tournaments[:4]
        else:
            filtered = sorted(filtered, key=lambda x: (0 if str(x.get("status") or "").upper() == "OPEN" else 1))[:4]

        status_vi = {"OPEN": "Đang mở đăng ký", "ONGOING": "Đang thi đấu", "COMPLETED": "Đã kết thúc", "FULL": "Đã đủ đội"}
        fmt_vi = {"KNOCKOUT": "Loại Trực Tiếp", "GROUP_STAGE": "Chia Bảng", "ROUND_ROBIN": "Vòng Tròn"}
        cards = []
        for t in filtered:
            st = str(t.get("status") or "OPEN").upper()
            fmt = str(t.get("format") or "KNOCKOUT").upper()
            fee = int(t.get("entryFee") or 0)
            fee_txt = f"{fee:,}đ".replace(",", ".") if fee > 0 else "Miễn phí"
            cards.append(
                {
                    "title": str(t.get("title") or "Giải đấu Turfzone"),
                    "subtitle": f"{fmt_vi.get(fmt, fmt)} · Lệ phí {fee_txt} · {t.get('location') or 'Đà Nẵng'}",
                    "badge": status_vi.get(st, st),
                    "href": f"/giai-dau?tournamentId={t.get('id')}",
                }
            )
        return {
            "intent": "TOURNAMENTS",
            "answer": f"Hiện có {len(tournaments)} giải đấu trên hệ thống. Dưới đây là các giải phù hợp nhất:" if cards else "Hiện chưa có giải đấu nào.",
            "cards": cards,
        }

    # 4. Tra cứu Kèo giao hữu
    if any(k in norm_q for k in ["keo", "doi thu", "giao huu", "bat ke", "ghep cap", "elo", "tim doi"]):
        pitch_type = _detect_pitch_type(norm_q)
        area = _detect_area(norm_q)
        matched = []
        for p in matchmaking_posts:
            if str(p.get("status") or "OPEN").upper() not in ("OPEN", "ACTIVE", ""):
                continue
            if pitch_type and pitch_type not in str(p.get("pitchType") or "").upper():
                continue
            if area and _strip_accents(area) not in _strip_accents(str(p.get("area") or "")):
                continue
            matched.append(p)
        matched = (matched or matchmaking_posts)[:4]

        cards = [
            {
                "title": f"{p.get('teamName') or 'Đội bóng'} · {p.get('pitchType') or 'Sân 7'}",
                "subtitle": f"{p.get('area') or 'Đà Nẵng'} · {p.get('matchDate') or ''} {p.get('timeSlot') or ''}".strip(),
                "badge": f"ELO {p.get('eloRating') or 1200}",
                "href": "/cho-keo",
            }
            for p in matched
        ]
        return {
            "intent": "MATCHMAKING",
            "answer": f"Tìm thấy {len(cards)} kèo giao hữu đang mở trên Chợ Kèo:" if cards else "Hiện chưa có kèo giao hữu nào đang mở.",
            "cards": cards,
        }

    # 5. Tra cứu & Gợi ý Cụm sân (kết hợp khu vực, địa chỉ, loại sân, giá, tiện ích, giờ mở cửa)
    if any(k in norm_q for k in ["san", "dat san", "tim san", "tim kiem san", "goi y san", "kiem san", "thue san", "san bong", "san 5", "san 7", "san 11", "gia", "re", "khu vuc", "o dau", "da bong", "futsal", "mo cua", "dong cua", "hai chau", "son tra", "cam le", "thanh khe", "ngu hanh son", "lien chieu", "hoa vang"]):
        area = _detect_area(norm_q)
        pitch_type = _detect_pitch_type(norm_q)
        max_budget = _extract_budget(norm_q)
        want_cheap = "re" in norm_q or "thap" in norm_q or "binh dan" in norm_q

        scored_pitches = []
        for p in pitches:
            if p.get("active") is False:
                continue
            p_loc = _strip_accents(f"{p.get('area') or ''} {p.get('address') or ''} {p.get('name') or ''}")
            p_types = [str(x).upper() for x in (p.get("pitchTypes") or [])]
            price = int(p.get("avgPricePerHour") or 0)
            p_amens = _strip_accents(" ".join(str(a) for a in (p.get("amenities") or [])))

            if area and _strip_accents(area) not in p_loc:
                continue
            if pitch_type and p_types and pitch_type not in p_types:
                continue
            if max_budget > 0 and price > max_budget:
                continue
            if matched_amen and not all(any(w in p_amens for w in _strip_accents(am).split()) for am in matched_amen):
                continue
            if want_late:
                close_h = int(str(p.get("closeTime") or "22:30").split(":")[0] or 22)
                if close_h < 22:
                    continue
            if want_early:
                open_h = int(str(p.get("openTime") or "14:00").split(":")[0] or 14)
                if open_h > 8:
                    continue

            rating = float(p.get("rating") or 4.5)
            scored_pitches.append((rating, -price if want_cheap else 0, p))

        scored_pitches.sort(key=lambda x: (-x[1] if want_cheap else -x[0], x[2].get("avgPricePerHour") or 0))
        top = [x[2] for x in scored_pitches[:5]]
        if not top and pitches:
            # Nới lỏng dần nếu bộ lọc quá chặt: ưu tiên giữ khu vực hoặc loại sân
            relaxed = []
            for p in pitches:
                if p.get("active") is False:
                    continue
                p_loc = _strip_accents(f"{p.get('area') or ''} {p.get('address') or ''} {p.get('name') or ''}")
                p_types = [str(x).upper() for x in (p.get("pitchTypes") or [])]
                if area and _strip_accents(area) in p_loc:
                    relaxed.append(p)
                elif not area and pitch_type and pitch_type in p_types:
                    relaxed.append(p)
            top = (relaxed or [p for p in pitches if p.get("active") is not False])[:5]
            prefix = "Không có sân khớp 100% mọi điều kiện, gợi ý các cụm sân gần tiêu chí nhất:"
        else:
            prefix = f"Tìm thấy {len(scored_pitches)} cụm sân phù hợp:"

        cards = []
        for p in top:
            price = int(p.get("avgPricePerHour") or 0)
            price_txt = f"{price:,}đ/h".replace(",", ".")
            hours = f"{p.get('openTime') or '14:00'}–{p.get('closeTime') or '22:30'}"
            cards.append(
                {
                    "title": str(p.get("name") or "Cụm sân Turfzone"),
                    "subtitle": f"{p.get('area') or p.get('address') or ''} · {price_txt} · Mở {hours}",
                    "badge": f"⭐ {float(p.get('rating') or 5.0):.1f}",
                    "href": f"/dat-san?pitchId={p.get('id')}",
                }
            )
        return {"intent": "PITCHES", "answer": prefix if cards else "Hiện chưa có dữ liệu cụm sân.", "cards": cards}

    # 6. Kho tri thức CLB, Tạo giải đấu, Luật bóng đá phủi & Chính sách VietQR/Hoàn cọc
    if any(k in norm_q for k in ["clb", "cau lac bo", "lap doi", "tao doi", "quy doi"]):
        club_cards = [
            {
                "title": str(c.get("name") or "CLB Turfzone"),
                "subtitle": f"{c.get('area') or 'Đà Nẵng'} · {(c.get('members') or []).__len__()} thành viên",
                "badge": "CLB",
                "href": "/cau-lac-bo",
            }
            for c in clubs[:4]
        ]
        return {
            "intent": "CLUBS",
            "answer": (
                f"Hệ thống hiện có {len(clubs)} Câu Lạc Bộ đang hoạt động. "
                "Bạn có thể vào mục Câu Lạc Bộ để tạo CLB mới, quản lý đội hình, thu chi quỹ đội, điểm danh lịch đá hoặc rủ kèo giao hữu."
            ),
            "cards": club_cards,
        }

    if any(k in norm_q for k in ["luat", "san 5", "san 7", "futsal", "viet vi", "the do", "the vang", "phat den"]):
        return {
            "intent": "RULES_FAQ",
            "answer": (
                "Tóm tắt luật bóng đá phủi phổ biến trên Turfzone:\n"
                "• Sân 5 / Futsal: 5 người/đội, không việt vị, thay người không giới hạn, đá biên (sân Futsal không dùng tay ném biên mà đặt bóng trên vạch biên).\n"
                "• Sân 7: 7 người/đội, không áp dụng luật việt vị (tùy điều lệ giải), bóng ngoài biên ném biên hoặc đá biên theo quy định giải.\n"
                "• Thẻ phạt: 2 thẻ vàng trong 1 trận = 1 thẻ đỏ gián tiếp (rời sân); thẻ đỏ trực tiếp nghỉ ít nhất trận kế tiếp."
            ),
            "cards": [{"title": "Xem Điều Lệ & Giải Đấu", "subtitle": "Theo dõi luật riêng từng giải", "badge": "Giải đấu", "href": "/giai-dau"}],
        }

    if any(k in norm_q for k in ["huy", "hoan coc", "hoan tien", "khieu nai", "su co", "treo"]):
        return {
            "intent": "POLICY_FAQ",
            "answer": (
                "Chính sách giữ chỗ & hoàn cọc trên Turfzone:\n"
                "• Đơn giữ chỗ qua VietQR được giữ trong 15 phút để chuyển khoản.\n"
                "• Nếu cần hủy ca đã đặt, bạn vào Lịch Hoạt Động hoặc liên hệ trực tiếp Chủ sân; trường hợp có tranh chấp/khiếu nại, Ban Quản Trị sẽ kiểm tra và hỗ trợ hoàn cọc theo quy định cụm sân."
            ),
            "cards": [{"title": "Quản lý lịch đặt sân", "subtitle": "Xem ca đã đặt & trạng thái cọc", "badge": "Đặt sân", "href": "/dat-san"}],
        }

    if any(k in norm_q for k in ["doi hinh", "chien thuat", "so do", "vi tri", "tang elo", "elo la gi"]):
        return {
            "intent": "TACTICS_ELO_FAQ",
            "answer": (
                "Gợi ý chiến thuật & cách tăng điểm ELO trên Turfzone:\n"
                "• Sân 5 / Futsal: Sơ đồ Kim Cương (1-2-1) kiểm soát bóng tốt hoặc 2-2 phòng ngự phản công.\n"
                "• Sân 7: Sơ đồ 2-3-1 cân bằng công thủ nhất, hoặc 3-2-1 chắc chắn trước đối thủ mạnh.\n"
                "• Cách tăng ELO: Giữ chuỗi thắng khi bắt kèo trên Chợ Kèo (thắng đội ELO cao hơn được cộng nhiều điểm hơn) và đá giải chính thức đều đặn."
            ),
            "cards": [{"title": "Tìm đối xứng tầm qua AI", "subtitle": "Ghép kèo theo ELO & phong độ", "badge": "Chợ kèo", "href": "/cho-keo"}],
        }

    if any(k in norm_q for k in ["to chuc giai", "tao giai", "bao nhieu tran", "boc tham", "the thuc"]):
        m_num = re.search(r"(\d+)\s*doi", norm_q)
        calc_note = ""
        if m_num:
            n = int(m_num.group(1))
            if 2 <= n <= 64:
                calc_note = f"\n• Với {n} đội: Loại trực tiếp cần {n - 1} trận (chưa tính tranh hạng 3); Vòng tròn 1 lượt cần {n * (n - 1) // 2} trận."
        return {
            "intent": "TOURNAMENT_GUIDE_FAQ",
            "answer": (
                "Hướng dẫn tổ chức giải đấu trên Turfzone:\n"
                "• Tạo giải ở mục Điều Hành Giải: chọn thể thức Loại trực tiếp, Vòng tròn hoặc Chia bảng.\n"
                "• Hệ thống hỗ trợ bốc thăm AI cân bằng hạt giống theo ELO, tự sinh lịch đấu và cập nhật BXH tự động." + calc_note
            ),
            "cards": [{"title": "Xem các Giải Đấu", "subtitle": "Khám phá thể thức & nhánh đấu", "badge": "Giải đấu", "href": "/giai-dau"}],
        }

    if any(k in norm_q for k in ["sos", "muon chan", "thieu nguoi", "kiem nguoi"]):
        return {
            "intent": "SOS_FAQ",
            "answer": (
                "Tính năng SOS Mượn Chân trên Chợ Kèo giúp đội đang thiếu người tìm ngay cầu thủ đá thế giờ chót! "
                "Bạn vào tab Chợ Kèo -> bấm Đăng Kèo / Tin SOS, chọn vị trí cần tuyển (GK, DF, MF, FW) và giờ đá để anh em nhận chân ngay."
            ),
            "cards": [{"title": "Mở Chợ Kèo & Tin SOS", "subtitle": "Đăng tin tìm đối hoặc mượn chân", "badge": "Chợ kèo", "href": "/cho-keo"}],
        }

    # 7. Khớp mờ đa token (tên cụm sân / CLB / tên người dù không gõ từ khóa "tìm")
    q_tokens = _meaningful_tokens(norm_q)
    if q_tokens:
        # 7a. Khớp mờ tên cụm sân
        best_p = None
        best_p_score = 0.0
        for p in pitches:
            sc = _fuzzy_token_score(q_tokens, f"{p.get('name') or ''} {p.get('address') or ''} {p.get('area') or ''}")
            if sc > best_p_score:
                best_p_score = sc
                best_p = p
        if best_p and best_p_score >= 0.5:
            price = int(best_p.get("avgPricePerHour") or 0)
            price_txt = f"{price:,}đ/h".replace(",", ".")
            hours = f"{best_p.get('openTime') or '14:00'}–{best_p.get('closeTime') or '22:30'}"
            amenities = ", ".join(best_p.get("amenities") or [])
            return {
                "intent": "PITCH_DETAIL",
                "answer": (
                    f"Thông tin {best_p.get('name')}:\n"
                    f"• Địa chỉ: {best_p.get('address') or best_p.get('area') or 'Đà Nẵng'}\n"
                    f"• Giá tham khảo: {price_txt} · Giờ mở cửa: {hours}\n"
                    + (f"• Tiện ích: {amenities}\n" if amenities else "")
                    + f"• Liên hệ: {best_p.get('phone') or 'Đặt trực tiếp trên hệ thống'}"
                ),
                "cards": [{
                    "title": str(best_p.get("name")),
                    "subtitle": f"{best_p.get('area') or best_p.get('address') or ''} · {price_txt}",
                    "badge": f"⭐ {float(best_p.get('rating') or 5.0):.1f}",
                    "href": f"/dat-san?pitchId={best_p.get('id')}",
                }],
            }

        # 7b. Khớp mờ tên CLB
        best_c = None
        best_c_score = 0.0
        for c in clubs:
            sc = _fuzzy_token_score(q_tokens, f"{c.get('name') or ''} {c.get('area') or ''}")
            if sc > best_c_score:
                best_c_score = sc
                best_c = c
        if best_c and best_c_score >= 0.5:
            return {
                "intent": "CLUB_DETAIL",
                "answer": f"CLB {best_c.get('name')} hoạt động tại {best_c.get('area') or 'Đà Nẵng'}, hiện có {len(best_c.get('members') or [])} thành viên.",
                "cards": [{
                    "title": str(best_c.get("name")),
                    "subtitle": f"{best_c.get('area') or 'Đà Nẵng'} · {len(best_c.get('members') or [])} thành viên",
                    "badge": "CLB",
                    "href": "/cau-lac-bo",
                }],
            }

    return {
        "intent": "GENERAL",
        "answer": (
            f"Hệ thống Turfzone hiện có {len(pitches)} cụm sân, {len(tournaments)} giải đấu, {len(matchmaking_posts)} kèo giao hữu và {len(clubs)} CLB. "
            "Bạn thử hỏi cụ thể hơn nhé, ví dụ:\n"
            "• \"Tìm sân 7 ở Hải Châu giá rẻ\"\n"
            "• \"Tìm thông tin của [Tên cầu thủ / chủ sân]\"\n"
            "• \"Giải nào đang mở đăng ký?\"\n"
            "• \"Luật bóng đá sân 7 / Cách đặt cọc VietQR\""
        ),
        "cards": [],
    }
