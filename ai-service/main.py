from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from recommendation import recommend_pitches
from form_matchmaking import find_matchmaking_opponents
from tournament_seeding import compute_tournament_seeding
from assistant import answer_turfzone_query
from telegram_admin_bot import (
    execute_miniapp_action,
    fetch_miniapp_data,
    is_bot_configured,
    process_telegram_update,
    verify_telegram_init_data,
    verify_webhook_secret,
)

app = FastAPI(
    title="Turfzone AI Recommendation & Form Matchmaking API",
    description="Microservice AI gợi ý sân bóng và ghép đội theo phong độ thi đấu cho hệ thống Turfzone",
    version="2.0.0"
)

# Cho phép frontend gọi trực tiếp từ trình duyệt
import os

allowed_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:3001,https://soccer-hub-wheat.vercel.app,https://turfzone-wheat.vercel.app,https://turfzonedn.vercel.app",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,  # AI service không dùng auth/cookie
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Data Schemas ---
class UserPreferenceRequest(BaseModel):
    latitude: float = 16.0544
    longitude: float = 108.2022
    # gt=0: max_budget = 0 se gay ZeroDivisionError o recommendation.py (HTTP 500)
    max_budget: float = Field(default=500000.0, gt=0, le=100_000_000)
    pitch_type: str = "SAN_7"  # ma chuan cua backend (SAN_5/SAN_7/SAN_11/FUTSAL)
    top_n: int = Field(default=5, ge=1, le=50)  # -1 se lam mat 1 ket qua

class PitchClusterItem(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    avg_price_per_hour: float
    pitch_types: List[str]
    rating: float = 4.5
    image_url: Optional[str] = None
    address: Optional[str] = None

class PitchRecommendationRequest(BaseModel):
    user_preference: UserPreferenceRequest
    clusters: List[PitchClusterItem]

class TeamItem(BaseModel):
    id: str
    name: str
    win_rate: float = 50.0
    elo_rating: Optional[int] = 1200
    # So tran da da: 0 = CHUA DA gi (khac voi 0% thang)
    played: int = 0
    record: str = ""
    recent_form: str = ""
    reputation_score: float = 95.0
    preferred_pitch_type: str = "SAN_7"
    contact_phone: Optional[str] = None

class MatchmakingRequest(BaseModel):
    my_team: TeamItem
    candidate_teams: List[TeamItem]
    max_win_rate_diff: float = 15.0
    match_window: int = 5
    max_elo_diff: Optional[float] = None


class SeedingTeamItem(BaseModel):
    name: str
    elo_rating: Optional[int] = 1200
    win_rate: Optional[float] = 50.0
    played: Optional[int] = 0
    wins: Optional[int] = 0
    recent_form: Optional[str] = ""


class TournamentSeedingRequest(BaseModel):
    tournament_format: str = "KNOCKOUT"
    num_groups: Optional[int] = None
    seeding_criteria: str = "AI_COMBINED"
    teams: List[SeedingTeamItem]


class AssistantQueryRequest(BaseModel):
    query: str
    pitches: List[Dict[str, Any]] = []
    tournaments: List[Dict[str, Any]] = []
    matchmaking_posts: List[Dict[str, Any]] = []
    clubs: List[Dict[str, Any]] = []
    current_user: Optional[Dict[str, Any]] = None
    top_scorers: List[Dict[str, Any]] = []
    my_bookings: List[Dict[str, Any]] = []
    history: List[Dict[str, Any]] = []
    leaderboard: List[Dict[str, Any]] = []
    urgent_market: List[Dict[str, Any]] = []
    pitch_reviews: Dict[str, Any] = {}
    availability_today: Dict[str, Any] = {}
    matched_users: List[Dict[str, Any]] = []

# --- API Endpoints ---
@app.get("/")
def root():
    return {
        "service": "Turfzone AI Engine",
        "status": "ONLINE",
        "endpoints": ["/api/v1/ai/recommend-pitches", "/api/v1/ai/matchmaking"]
    }


# OpenAI-compatible /v1/models endpoint for local dev tools / IDE extensions
@app.get("/v1/models")
def get_v1_models():
    return {
        "object": "list",
        "data": [
            {
                "id": "turfzone-ai-recommender",
                "object": "model",
                "created": 1700000000,
                "owned_by": "turfzone"
            }
        ]
    }

@app.get("/health")
def health():
    return {"status": "ONLINE"}

@app.post("/api/v1/ai/recommend-pitches")
def api_recommend_pitches(req: PitchRecommendationRequest):
    clusters_dict = [c.model_dump() for c in req.clusters]
    pref_dict = req.user_preference.model_dump()
    recommended = recommend_pitches(clusters_dict, pref_dict, top_n=req.user_preference.top_n)
    return {
        "status": "SUCCESS",
        "total_evaluated": len(clusters_dict),
        "recommendations": recommended
    }

@app.post("/api/v1/ai/matchmaking")
def api_matchmaking(req: MatchmakingRequest):
    my_team_dict = req.my_team.model_dump()
    candidates_dict = [c.model_dump() for c in req.candidate_teams]
    opponents = find_matchmaking_opponents(
        my_team_dict,
        candidates_dict,
        max_win_rate_diff=req.max_win_rate_diff,
        match_window=req.match_window,
        max_elo_diff=req.max_elo_diff,
    )
    return {
        "status": "SUCCESS",
        "my_team_win_rate": req.my_team.win_rate,
        "my_team_elo": req.my_team.elo_rating or 1200,
        "match_window": req.match_window,
        "matched_opponents": opponents
    }


@app.post("/api/v1/ai/tournament-seeding")
def api_tournament_seeding(req: TournamentSeedingRequest):
    teams_dict = [t.model_dump() for t in req.teams]
    result = compute_tournament_seeding(
        teams_dict,
        tournament_format=req.tournament_format,
        num_groups=req.num_groups,
        seeding_criteria=req.seeding_criteria,
    )
    return {
        "status": "SUCCESS",
        **result,
    }


@app.post("/api/v1/ai/assistant-query")
def api_assistant_query(req: AssistantQueryRequest):
    result = answer_turfzone_query(
        req.query,
        pitches=req.pitches,
        tournaments=req.tournaments,
        matchmaking_posts=req.matchmaking_posts,
        clubs=req.clubs,
        current_user=req.current_user,
        top_scorers=req.top_scorers,
        my_bookings=req.my_bookings,
        history=req.history,
        leaderboard=req.leaderboard,
        urgent_market=req.urgent_market,
        pitch_reviews=req.pitch_reviews,
        availability_today=req.availability_today,
        matched_users=req.matched_users,
    )
    return {
        "status": "SUCCESS",
        **result,
    }


@app.get("/api/v1/telegram/status")
def api_telegram_status():
    return {
        "status": "CONFIGURED" if is_bot_configured() else "NOT_CONFIGURED",
        "webhook_path": "/api/v1/telegram/webhook",
    }


@app.post("/api/v1/telegram/webhook")
async def api_telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(default=None),
):
    if not verify_webhook_secret(x_telegram_bot_api_secret_token):
        raise HTTPException(status_code=403, detail="Invalid Telegram webhook secret")
    try:
        update = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON update")
    if not isinstance(update, dict):
        raise HTTPException(status_code=400, detail="Update must be a JSON object")
    return process_telegram_update(update)


class MiniAppDataRequest(BaseModel):
    initData: str
    tab: str = "overview"
    search: str = ""


class MiniAppActionRequest(BaseModel):
    initData: str
    action: str
    targetId: Optional[int] = None
    reason: str = ""


@app.post("/api/v1/telegram/miniapp/data")
def api_telegram_miniapp_data(req: MiniAppDataRequest):
    ok, tg_user, err = verify_telegram_init_data(req.initData)
    if not ok:
        raise HTTPException(status_code=403, detail=err)
    status, data = fetch_miniapp_data(req.tab, req.search)
    if status != 200:
        raise HTTPException(status_code=status if 400 <= status < 600 else 502, detail=data.get("message", "Lỗi tải dữ liệu"))
    return {"ok": True, "admin": {"id": tg_user.get("id"), "firstName": tg_user.get("first_name")}, **data}


@app.post("/api/v1/telegram/miniapp/action")
def api_telegram_miniapp_action(req: MiniAppActionRequest):
    ok, _, err = verify_telegram_init_data(req.initData)
    if not ok:
        raise HTTPException(status_code=403, detail=err)
    status, data = execute_miniapp_action(req.action, req.targetId, req.reason)
    if status != 200:
        raise HTTPException(status_code=status if 400 <= status < 600 else 502, detail=data.get("message", "Thao tác thất bại"))
    return {"ok": True, "result": data}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port)

