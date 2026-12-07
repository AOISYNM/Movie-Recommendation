import asyncio
import logging
import os
import pickle
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

load_dotenv()
logger = logging.getLogger("movie-api")
logging.basicConfig(level=logging.INFO)

TMDB_API_KEY = os.getenv("TMDB_API_KEY")
if not TMDB_API_KEY:
    raise RuntimeError("TMDB_API_KEY missing. Set it in .env locally or in Render's Environment tab.")

TMDB_BASE = "https://api.themoviedb.org/3"
TMDB_IMG_500 = "https://image.tmdb.org/t/p/w500"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DF_PATH = os.path.join(BASE_DIR, "df.pkl")
INDICES_PATH = os.path.join(BASE_DIR, "indices.pkl")
TFIDF_MATRIX_PATH = os.path.join(BASE_DIR, "tfidf_matrix.pkl")

# ---------- Global state (filled at startup) ----------
http_client: Optional[httpx.AsyncClient] = None
df: Optional[pd.DataFrame] = None
TITLES: List[str] = []
tfidf_matrix: Any = None
TITLE_TO_IDX: Dict[str, int] = {}


# =========================
# MODELS
# =========================
class Genre(BaseModel):
    id: int
    name: str


class TMDBMovie(BaseModel):
    tmdb_id: int
    title: str
    poster_url: Optional[str] = None
    release_date: Optional[str] = None
    vote_average: Optional[float] = None


class TMDBMovieDetails(BaseModel):
    tmdb_id: int
    title: str
    overview: Optional[str] = None
    poster_url: Optional[str] = None
    release_date: Optional[str] = None
    backdrop_url: Optional[str] = None
    genres: List[Genre] = []


class TFIDFRecItem(BaseModel):
    title: str
    score: float
    tmdb: Optional[TMDBMovie] = None


class SearchBundleResponse(BaseModel):
    query: str
    movie_details: TMDBMovieDetails
    tfidf_recommendations: List[TFIDFRecItem]
    genre_recommendations: List[TMDBMovie]


# =========================
# HELPERS
# =========================
def _norm_title(t: str) -> str:
    return str(t).strip().lower()


def make_img_url(path: Optional[str]) -> Optional[str]:
    return f"{TMDB_IMG_500}{path}" if path else None


def build_title_to_idx_map(indices: Any) -> Dict[str, int]:
    """indices.pkl can be a dict or a pandas Series (title -> row index)."""
    try:
        return {_norm_title(k): int(v) for k, v in indices.items()}
    except Exception:
        raise RuntimeError("indices.pkl must be dict or pandas Series-like (with .items())")


# =========================
# LIFESPAN (replaces deprecated on_event)
# =========================
@asynccontextmanager
async def lifespan(app: FastAPI):
    global http_client, df, TITLES, tfidf_matrix, TITLE_TO_IDX

    # Only unpickle files you created yourself - pickle can execute arbitrary code.
    with open(DF_PATH, "rb") as f:
        df = pickle.load(f)
    with open(INDICES_PATH, "rb") as f:
        indices_obj = pickle.load(f)
    with open(TFIDF_MATRIX_PATH, "rb") as f:
        tfidf_matrix = pickle.load(f)

    if "title" not in df.columns:
        raise RuntimeError("df.pkl must contain a DataFrame with a 'title' column")

    TITLES = df["title"].astype(str).tolist()
    TITLE_TO_IDX = build_title_to_idx_map(indices_obj)

    # One shared client: connection pooling, API key set once.
    http_client = httpx.AsyncClient(
        base_url=TMDB_BASE,
        timeout=httpx.Timeout(10.0),
        params={"api_key": TMDB_API_KEY},
    )
    logger.info("Startup complete: %d titles loaded", len(TITLES))

    yield

    await http_client.aclose()


app = FastAPI(title="Movie Recommender API", lifespan=lifespan)

origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,  # no cookies used; keeps CORS config tighter
    allow_methods=["GET"],    # this API is read-only
    allow_headers=["*"],
)


# =========================
# TMDB LAYER
# =========================
async def tmdb_get(path: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """
    Safe TMDB GET. Details are logged server-side, not leaked to clients.
    - network error -> 502
    - TMDB 404      -> 404
    - other errors  -> 502
    """
    assert http_client is not None, "HTTP client not initialised"
    try:
        r = await http_client.get(path, params=params or {})
    except httpx.RequestError as e:
        logger.warning("TMDB request error on %s: %s", path, type(e).__name__)
        raise HTTPException(status_code=502, detail="Upstream movie service unreachable")

    if r.status_code == 404:
        raise HTTPException(status_code=404, detail="Not found on TMDB")
    if r.status_code != 200:
        logger.warning("TMDB error %s on %s", r.status_code, path)
        raise HTTPException(status_code=502, detail="Upstream movie service error")

    return r.json()


def tmdb_cards_from_results(results: List[dict], limit: int = 20) -> List[TMDBMovie]:
    return [
        TMDBMovie(
            tmdb_id=int(m["id"]),
            title=m.get("title") or m.get("name") or "",
            poster_url=make_img_url(m.get("poster_path")),
            release_date=m.get("release_date"),
            vote_average=m.get("vote_average"),
        )
        for m in (results or [])[:limit]
    ]


async def tmdb_movie_details(movie_id: int) -> TMDBMovieDetails:
    data = await tmdb_get(f"/movie/{movie_id}", {"language": "en-US"})
    return TMDBMovieDetails(
        tmdb_id=int(data["id"]),
        title=data.get("title") or "",
        overview=data.get("overview"),
        release_date=data.get("release_date"),
        poster_url=make_img_url(data.get("poster_path")),
        backdrop_url=make_img_url(data.get("backdrop_path")),
        genres=data.get("genres") or [],
    )


async def tmdb_search_movies(query: str, page: int = 1) -> Dict[str, Any]:
    return await tmdb_get(
        "/search/movie",
        {"query": query, "include_adult": "false", "language": "en-US", "page": page},
    )


async def tmdb_search_first(query: str) -> Optional[dict]:
    data = await tmdb_search_movies(query=query, page=1)
    results = data.get("results", [])
    return results[0] if results else None


async def genre_recommendations(details: TMDBMovieDetails, limit: int) -> List[TMDBMovie]:
    """Popular movies in the first genre of the given movie (shared by 2 routes)."""
    if not details.genres:
        return []
    discover = await tmdb_get(
        "/discover/movie",
        {
            "with_genres": details.genres[0].id,
            "language": "en-US",
            "sort_by": "popularity.desc",
            "page": 1,
        },
    )
    cards = tmdb_cards_from_results(discover.get("results", []), limit=limit + 1)
    return [c for c in cards if c.tmdb_id != details.tmdb_id][:limit]


async def attach_tmdb_card_by_title(title: str) -> Optional[TMDBMovie]:
    """Fetch poster/card for a local title. Returns None on any failure."""
    try:
        m = await tmdb_search_first(title)
        if not m:
            return None
        return TMDBMovie(
            tmdb_id=int(m["id"]),
            title=m.get("title") or title,
            poster_url=make_img_url(m.get("poster_path")),
            release_date=m.get("release_date"),
            vote_average=m.get("vote_average"),
        )
    except Exception:
        return None


async def attach_cards_concurrently(titles: List[str]) -> List[Optional[TMDBMovie]]:
    sem = asyncio.Semaphore(6)  # be polite to TMDB's rate limit

    async def one(t: str):
        async with sem:
            return await attach_tmdb_card_by_title(t)

    return await asyncio.gather(*(one(t) for t in titles))


# =========================
# TF-IDF LAYER
# =========================
def tfidf_recommend_titles(query_title: str, top_n: int = 10) -> List[Tuple[str, float]]:
    if tfidf_matrix is None or not TITLES:
        raise HTTPException(status_code=500, detail="TF-IDF resources not loaded")

    key = _norm_title(query_title)
    if key not in TITLE_TO_IDX:
        raise HTTPException(status_code=404, detail=f"Title not found in local dataset: '{query_title}'")
    idx = TITLE_TO_IDX[key]

    res = tfidf_matrix @ tfidf_matrix[idx].T
    scores = (res.toarray() if hasattr(res, "toarray") else np.asarray(res)).ravel().astype(float)
    scores[idx] = -1.0  # exclude the query movie itself

    k = min(top_n, len(scores) - 1)
    if k <= 0:
        return []
    top = np.argpartition(-scores, k - 1)[:k]       # O(n) instead of full sort
    top = top[np.argsort(-scores[top])]             # sort only the top k

    return [(TITLES[int(i)], float(scores[int(i)])) for i in top if int(i) < len(TITLES)]


# =========================
# ROUTES
# =========================
@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/home", response_model=List[TMDBMovie])
async def home(
    category: str = Query("popular"),
    limit: int = Query(24, ge=1, le=50),
):
    """category: trending | popular | top_rated | upcoming | now_playing"""
    if category == "trending":
        data = await tmdb_get("/trending/movie/day", {"language": "en-US"})
    elif category in {"popular", "top_rated", "upcoming", "now_playing"}:
        data = await tmdb_get(f"/movie/{category}", {"language": "en-US", "page": 1})
    else:
        raise HTTPException(status_code=400, detail="Invalid category")
    return tmdb_cards_from_results(data.get("results", []), limit=limit)


@app.get("/tmdb/search")
async def tmdb_search(
    query: str = Query(..., min_length=1, max_length=200),
    page: int = Query(1, ge=1, le=10),
):
    """Raw TMDB shape with a 'results' list (for suggestions / grid)."""
    return await tmdb_search_movies(query=query, page=page)


@app.get("/movie/id/{tmdb_id}", response_model=TMDBMovieDetails)
async def movie_details_route(tmdb_id: int):
    return await tmdb_movie_details(tmdb_id)


@app.get("/recommend/genre", response_model=List[TMDBMovie])
async def recommend_genre(
    tmdb_id: int = Query(...),
    limit: int = Query(18, ge=1, le=50),
):
    details = await tmdb_movie_details(tmdb_id)
    return await genre_recommendations(details, limit)


@app.get("/recommend/tfidf")
def recommend_tfidf(  # plain def: FastAPI runs it in a threadpool, so it won't block the event loop
    title: str = Query(..., min_length=1, max_length=200),
    top_n: int = Query(10, ge=1, le=50),
):
    return [{"title": t, "score": s} for t, s in tfidf_recommend_titles(title, top_n)]


@app.get("/movie/search", response_model=SearchBundleResponse)
async def search_bundle(
    query: str = Query(..., min_length=1, max_length=200),
    tfidf_top_n: int = Query(12, ge=1, le=30),
    genre_limit: int = Query(12, ge=1, le=30),
):
    """Best TMDB match for `query` + details + TF-IDF recs + genre recs."""
    best = await tmdb_search_first(query)
    if not best:
        raise HTTPException(status_code=404, detail=f"No TMDB movie found for query: {query}")

    details = await tmdb_movie_details(int(best["id"]))

    # TF-IDF recs: try TMDB's title first, then the raw query. Never fail the endpoint.
    recs: List[Tuple[str, float]] = []
    for candidate in (details.title, query):
        try:
            recs = await run_in_threadpool(tfidf_recommend_titles, candidate, tfidf_top_n)
            break
        except HTTPException:
            continue

    # Run TMDB poster lookups + genre discovery concurrently
    cards, genre_recs = await asyncio.gather(
        attach_cards_concurrently([t for t, _ in recs]),
        genre_recommendations(details, genre_limit),
    )

    tfidf_items = [
        TFIDFRecItem(title=t, score=s, tmdb=card)
        for (t, s), card in zip(recs, cards)
    ]

    return SearchBundleResponse(
        query=query,
        movie_details=details,
        tfidf_recommendations=tfidf_items,
        genre_recommendations=genre_recs,
    )