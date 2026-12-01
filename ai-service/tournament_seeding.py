import math
from typing import Any, Dict, List, Optional


def _calc_form_points(recent_form: str, window: int = 5) -> float:
    if not recent_form:
        return 0.0
    score = 0.0
    for ch in recent_form.strip().upper()[:window]:
        if ch == "W":
            score += 3.0
        elif ch == "D":
            score += 1.0
    return score


def compute_tournament_seeding(
    teams: List[Dict[str, Any]],
    tournament_format: str = "KNOCKOUT",
    num_groups: Optional[int] = None,
    seeding_criteria: str = "AI_COMBINED",
) -> Dict[str, Any]:
    """
    AI Seeding & Group Balancing cho giải đấu Turfzone.
    Hỗ trợ 4 tiêu chí xác định hạt giống:
    - AI_COMBINED: Tổng hợp ELO + Phong độ gần đây + Thành tích giải
    - ELO: Xếp theo điểm ELO
    - FORM: Xếp theo phong độ 5 trận gần nhất & tỷ lệ thắng
    - ACHIEVEMENT: Xếp theo thành tích giải (số trận thắng tích lũy & hiệu suất)
    """
    if not teams:
        return {
            "seeded_teams": [],
            "ordered_names": [],
            "groups": [],
            "balance_score": 100.0,
            "seeding_criteria": seeding_criteria,
            "summary": "Chưa có đội nào để xếp hạt giống.",
        }

    criteria = (seeding_criteria or "AI_COMBINED").strip().upper()
    scored: List[Dict[str, Any]] = []
    for t in teams:
        elo = float(t.get("elo_rating") or 1200)
        win_rate = float(t.get("win_rate") if t.get("win_rate") is not None else 50.0)
        played = int(t.get("played") or 0)
        wins = int(t.get("wins") or 0)
        form_str = str(t.get("recent_form") or "")
        form_pts = _calc_form_points(form_str, 5)

        combined_score = elo + ((win_rate - 50.0) * 1.5 if played > 0 else 0.0) + form_pts * 4.0 + wins * 5.0
        if criteria == "ELO":
            sort_score = elo
        elif criteria == "FORM":
            sort_score = form_pts * 100.0 + (win_rate if played > 0 else 0.0)
        elif criteria == "ACHIEVEMENT":
            sort_score = wins * 100.0 + (win_rate if played > 0 else 0.0) + played * 2.0
        else:
            criteria = "AI_COMBINED"
            sort_score = combined_score

        scored.append(
            {
                "name": str(t.get("name") or ""),
                "elo_rating": int(elo),
                "win_rate": round(win_rate, 1),
                "played": played,
                "wins": wins,
                "recent_form": form_str,
                "form_points": round(form_pts, 1),
                "power_score": round(sort_score, 2),
                "combined_score": round(combined_score, 2),
            }
        )

    scored.sort(key=lambda x: (-x["power_score"], -x["elo_rating"], x["name"]))

    n = len(scored)
    pot_count = 4 if n >= 8 else (2 if n >= 4 else 1)
    pot_size = max(1, math.ceil(n / pot_count))

    for idx, item in enumerate(scored):
        item["seed"] = idx + 1
        item["pot"] = min(pot_count, (idx // pot_size) + 1)

    ordered_names = [x["name"] for x in scored]
    fmt = (tournament_format or "KNOCKOUT").strip().upper()
    groups_out: List[Dict[str, Any]] = []
    balance_score = 98.0

    criteria_label = {
        "AI_COMBINED": "Tổng hợp AI (ELO + Phong độ + Thành tích)",
        "ELO": "Điểm ELO",
        "FORM": "Phong độ gần đây",
        "ACHIEVEMENT": "Thành tích giải",
    }.get(criteria, "Tổng hợp AI")

    if fmt == "GROUP_STAGE" and n >= 4:
        g_count = num_groups if num_groups and num_groups >= 2 else (8 if n >= 32 else (4 if n >= 12 else 2))
        g_count = min(g_count, max(2, n // 2))
        buckets: List[List[Dict[str, Any]]] = [[] for _ in range(g_count)]

        for idx, item in enumerate(scored):
            row = idx // g_count
            col = idx % g_count
            target_idx = col if row % 2 == 0 else (g_count - 1 - col)
            buckets[target_idx].append(item)

        avgs: List[float] = []
        letters = "ABCDEFGH"
        for gi, b in enumerate(buckets):
            avg_power = round(sum(x["combined_score"] for x in b) / max(1, len(b)), 1)
            avgs.append(avg_power)
            groups_out.append(
                {
                    "name": f"Bảng {letters[gi] if gi < len(letters) else gi + 1}",
                    "avg_power": avg_power,
                    "teams": [x["name"] for x in b],
                }
            )

        mean_avg = sum(avgs) / len(avgs)
        variance = sum((a - mean_avg) ** 2 for a in avgs) / len(avgs)
        std_dev = math.sqrt(variance)
        balance_score = round(max(65.0, min(99.8, 100.0 - std_dev / 8.0)), 1)
        summary = f"Hạt giống theo {criteria_label} · Cân bằng {g_count} bảng đạt {balance_score}%"
    else:
        top_names = ", ".join(ordered_names[: min(2, n)])
        summary = f"Xếp {n} hạt giống theo {criteria_label} (Hạt giống đầu: {top_names})"

    return {
        "seeded_teams": scored,
        "ordered_names": ordered_names,
        "groups": groups_out,
        "balance_score": balance_score,
        "pot_count": pot_count,
        "seeding_criteria": criteria,
        "summary": summary,
    }
