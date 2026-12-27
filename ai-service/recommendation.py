import math
from typing import List, Dict, Any

# Alias PITCH_* -> ma chuan cua backend (SAN_*)
_PITCH_TYPE_ALIASES = {
    "PITCH_5": "SAN_5",
    "PITCH_7": "SAN_7",
    "PITCH_11": "SAN_11",
    "PITCH_FUTSAL": "FUTSAL",
    "FUTSAL": "FUTSAL",
}


def _norm_type(value) -> str:
    """Chuan hoa ma loai san ve dung backend (SAN_5/SAN_7/SAN_11/FUTSAL)."""
    t = str(value or "").strip().upper()
    return _PITCH_TYPE_ALIASES.get(t, t)


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate distance in kilometers between two GPS coordinates."""
    R = 6371.0  # Earth radius in kilometers
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlon / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def score_pitch_cluster(cluster: Dict[str, Any], user_pref: Dict[str, Any]) -> float:
    """
    Compute recommendation compatibility score (0 to 100) for a pitch cluster based on:
    - Distance proximity (32% weight)
    - Budget compatibility (23% weight)
    - Pitch type match (30% weight)
    - Average user rating & popularity (15% weight)
    """
    # 1. Distance Score
    user_lat = user_pref.get("latitude", 16.0544)
    user_lon = user_pref.get("longitude", 108.2022)
    pitch_lat = cluster.get("latitude", 16.0544)
    pitch_lon = cluster.get("longitude", 108.2022)
    
    dist_km = haversine_distance(user_lat, user_lon, pitch_lat, pitch_lon)
    # Max distance threshold 20km
    distance_score = max(0.0, 100.0 * (1.0 - (dist_km / 20.0)))
    
    # 2. Budget Score
    budget = user_pref.get("max_budget", 500000)
    avg_price = cluster.get("avg_price_per_hour", 300000)
    if not budget or budget <= 0:
        # Chia cho 0 -> ZeroDivisionError (HTTP 500)
        budget_score = 0.0
    elif avg_price <= budget:
        budget_score = 100.0
    else:
        diff_ratio = (avg_price - budget) / budget
        # Clamp ca tren va duoi: truoc day budget am lam score bay len 7.000.106
        budget_score = min(100.0, max(0.0, 100.0 * (1.0 - diff_ratio)))

    # 3. Pitch Type Score (5-a-side, 7-a-side, 11-a-side, Futsal)
    pref_raw = str(user_pref.get("pitch_type", "SAN_7") or "SAN_7").strip().upper()
    if pref_raw == "ALL":
        type_score = 100.0
    else:
        pref_type = _norm_type(pref_raw)
        types_available = cluster.get("pitch_types", ["SAN_7"])
        norm_types = [_norm_type(t) for t in types_available if t]
        if norm_types and norm_types[0] == pref_type:
            # Primary pitch type matches exactly
            type_score = 100.0
        elif pref_type in norm_types:
            # Secondary/multi-type pitch cluster supports the requested type
            type_score = 82.0
        else:
            type_score = 0.0

    # 4. Rating & Quality Score (neutral 3.5 default when a pitch has no reviews yet)
    raw_rating = cluster.get("rating")
    rating = float(raw_rating) if raw_rating not in (None, 0, "") else 3.5
    rating_score = (rating / 5.0) * 100.0

    # Final Weighted Formula
    total_score = (
        0.32 * distance_score +
        0.23 * budget_score +
        0.30 * type_score +
        0.15 * rating_score
    )
    
    return round(total_score, 2)

def recommend_pitches(clusters: List[Dict[str, Any]], user_pref: Dict[str, Any], top_n: int = 5) -> List[Dict[str, Any]]:
    """Return top N unique recommended pitches sorted by compatibility score."""
    scored_list = []
    user_lat = user_pref.get("latitude", 16.0544)
    user_lon = user_pref.get("longitude", 108.2022)
    
    for cluster in clusters:
        score = score_pitch_cluster(cluster, user_pref)
        dist = haversine_distance(user_lat, user_lon, cluster.get("latitude", 16.0544), cluster.get("longitude", 108.2022))
        
        item = dict(cluster)
        item["compatibility_score"] = score
        item["distance_km"] = round(dist, 2)
        scored_list.append(item)
        
    scored_list.sort(key=lambda x: x["compatibility_score"], reverse=True)

    # Khử trùng lặp theo tên cụm sân (giữ bản ghi có điểm cao nhất)
    unique_list: List[Dict[str, Any]] = []
    seen_names = set()
    for item in scored_list:
        key = str(item.get("name") or item.get("id") or "").strip().lower()
        if key and key in seen_names:
            continue
        if key:
            seen_names.add(key)
        unique_list.append(item)
        if len(unique_list) >= top_n:
            break

    return unique_list
