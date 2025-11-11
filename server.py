from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# JioSaavn API base URL
JIOSAAVN_API = "https://jiosaavn-api-privatecvc2.vercel.app"

# Define Models
class Song(BaseModel):
    id: str
    name: str
    artist: str
    album: Optional[str] = None
    image: Optional[str] = None
    duration: Optional[int] = None
    url: Optional[str] = None
    downloadUrl: Optional[List[dict]] = None

class Playlist(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: Optional[str] = None
    songs: List[Song] = []
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PlaylistCreate(BaseModel):
    name: str
    description: Optional[str] = None

class PlaylistUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class FavoritesList(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = "favorites"
    songs: List[Song] = []

# Search songs from JioSaavn
@api_router.get("/songs/search")
async def search_songs(query: str, language: str = "telugu"):
    try:
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            # Using saavn.me API for search
            response = await client.get(f"{JIOSAAVN_API}/search/songs", params={
                "query": query,
                "limit": 20
            })
            
            if response.status_code == 200:
                data = response.json()
                songs = []
                
                # Handle different API response formats
                if data.get("status") == "SUCCESS":
                    results = data.get("data", {}).get("results", [])
                else:
                    results = []
                
                for item in results:
                    # Filter Telugu songs or include all based on language match
                    song_language = item.get("language", "").lower()
                    if language.lower() == "all" or language.lower() in song_language:
                        # Handle artist info
                        artists = item.get("primaryArtists", "") or item.get("singers", "")
                        if isinstance(item.get("artists", {}), dict):
                            primary_artists = item.get("artists", {}).get("primary", [])
                            if primary_artists:
                                artists = ", ".join([a.get("name", "") for a in primary_artists])
                        
                        # Handle image
                        image_url = None
                        if isinstance(item.get("image"), list) and len(item["image"]) > 0:
                            image_url = item["image"][-1].get("link") or item["image"][-1].get("url")
                        elif isinstance(item.get("image"), str):
                            image_url = item["image"]
                        
                        songs.append({
                            "id": item.get("id"),
                            "name": item.get("name") or item.get("title") or item.get("song", "Unknown"),
                            "artist": artists or "Unknown Artist",
                            "album": item.get("album", {}).get("name") if isinstance(item.get("album"), dict) else item.get("album", ""),
                            "image": image_url,
                            "duration": item.get("duration"),
                            "url": item.get("url") or item.get("perma_url"),
                            "downloadUrl": item.get("downloadUrl")
                        })
                
                return {"success": True, "songs": songs}
            else:
                return {"success": False, "songs": [], "error": f"API returned status {response.status_code}"}
    except Exception as e:
        logging.error(f"Error searching songs: {str(e)}")
        return {"success": False, "songs": [], "error": str(e)}

# Get song details by ID
@api_router.get("/songs/{song_id}")
async def get_song_details(song_id: str):
    try:
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            response = await client.get(f"{JIOSAAVN_API}/songs", params={"id": song_id})
            
            if response.status_code == 200:
                data = response.json()
                
                if data.get("status") == "SUCCESS":
                    results = data.get("data", [])
                    
                    if results:
                        item = results[0] if isinstance(results, list) else results
                        
                        # Handle artist info
                        artists = item.get("primaryArtists", "") or item.get("singers", "")
                        if isinstance(item.get("artists", {}), dict):
                            primary_artists = item.get("artists", {}).get("primary", [])
                            if primary_artists:
                                artists = ", ".join([a.get("name", "") for a in primary_artists])
                        
                        # Handle image
                        image_url = None
                        if isinstance(item.get("image"), list) and len(item["image"]) > 0:
                            image_url = item["image"][-1].get("link") or item["image"][-1].get("url")
                        elif isinstance(item.get("image"), str):
                            image_url = item["image"]
                        
                        return {
                            "success": True,
                            "song": {
                                "id": item.get("id"),
                                "name": item.get("name") or item.get("title") or item.get("song", "Unknown"),
                                "artist": artists or "Unknown Artist",
                                "album": item.get("album", {}).get("name") if isinstance(item.get("album"), dict) else item.get("album", ""),
                                "image": image_url,
                                "duration": item.get("duration"),
                                "url": item.get("url") or item.get("perma_url"),
                                "downloadUrl": item.get("downloadUrl")
                            }
                        }
            return {"success": False, "error": "Song not found"}
    except Exception as e:
        logging.error(f"Error fetching song details: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# Playlists CRUD
@api_router.post("/playlists", response_model=Playlist)
async def create_playlist(playlist_input: PlaylistCreate):
    playlist = Playlist(name=playlist_input.name, description=playlist_input.description)
    doc = playlist.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    await db.playlists.insert_one(doc)
    return playlist

@api_router.get("/playlists", response_model=List[Playlist])
async def get_playlists():
    playlists = await db.playlists.find({}, {"_id": 0}).to_list(1000)
    for playlist in playlists:
        if isinstance(playlist.get('created_at'), str):
            playlist['created_at'] = datetime.fromisoformat(playlist['created_at'])
    return playlists

@api_router.get("/playlists/{playlist_id}", response_model=Playlist)
async def get_playlist(playlist_id: str):
    playlist = await db.playlists.find_one({"id": playlist_id}, {"_id": 0})
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    if isinstance(playlist.get('created_at'), str):
        playlist['created_at'] = datetime.fromisoformat(playlist['created_at'])
    return playlist

@api_router.put("/playlists/{playlist_id}", response_model=Playlist)
async def update_playlist(playlist_id: str, playlist_update: PlaylistUpdate):
    update_data = {k: v for k, v in playlist_update.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    result = await db.playlists.update_one({"id": playlist_id}, {"$set": update_data})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Playlist not found")
    
    return await get_playlist(playlist_id)

@api_router.delete("/playlists/{playlist_id}")
async def delete_playlist(playlist_id: str):
    result = await db.playlists.delete_one({"id": playlist_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"success": True, "message": "Playlist deleted"}

# Add song to playlist
@api_router.post("/playlists/{playlist_id}/songs")
async def add_song_to_playlist(playlist_id: str, song: Song):
    playlist = await db.playlists.find_one({"id": playlist_id}, {"_id": 0})
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    
    songs = playlist.get("songs", [])
    # Check if song already exists
    if any(s.get("id") == song.id for s in songs):
        raise HTTPException(status_code=400, detail="Song already in playlist")
    
    songs.append(song.model_dump())
    await db.playlists.update_one({"id": playlist_id}, {"$set": {"songs": songs}})
    return {"success": True, "message": "Song added to playlist"}

# Remove song from playlist
@api_router.delete("/playlists/{playlist_id}/songs/{song_id}")
async def remove_song_from_playlist(playlist_id: str, song_id: str):
    playlist = await db.playlists.find_one({"id": playlist_id}, {"_id": 0})
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    
    songs = [s for s in playlist.get("songs", []) if s.get("id") != song_id]
    await db.playlists.update_one({"id": playlist_id}, {"$set": {"songs": songs}})
    return {"success": True, "message": "Song removed from playlist"}

# Favorites
@api_router.get("/favorites")
async def get_favorites():
    favorites = await db.favorites.find_one({"id": "favorites"}, {"_id": 0})
    if not favorites:
        return {"id": "favorites", "songs": []}
    return favorites

@api_router.post("/favorites")
async def add_to_favorites(song: Song):
    favorites = await db.favorites.find_one({"id": "favorites"})
    
    if not favorites:
        favorites = {"id": "favorites", "songs": []}
        await db.favorites.insert_one(favorites)
    
    songs = favorites.get("songs", [])
    # Check if song already exists
    if any(s.get("id") == song.id for s in songs):
        raise HTTPException(status_code=400, detail="Song already in favorites")
    
    songs.append(song.model_dump())
    await db.favorites.update_one({"id": "favorites"}, {"$set": {"songs": songs}}, upsert=True)
    return {"success": True, "message": "Song added to favorites"}

@api_router.delete("/favorites/{song_id}")
async def remove_from_favorites(song_id: str):
    favorites = await db.favorites.find_one({"id": "favorites"})
    if not favorites:
        raise HTTPException(status_code=404, detail="Favorites not found")
    
    songs = [s for s in favorites.get("songs", []) if s.get("id") != song_id]
    await db.favorites.update_one({"id": "favorites"}, {"$set": {"songs": songs}})
    return {"success": True, "message": "Song removed from favorites"}

# Proxy endpoint to stream audio (to handle CORS)
from fastapi.responses import Response

@api_router.get("/stream")
async def stream_audio(url: str):
    try:
        async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
            response = await client.get(url)
            
            if response.status_code == 200:
                return Response(
                    content=response.content,
                    media_type="audio/mpeg",
                    headers={
                        "Accept-Ranges": "bytes",
                        "Content-Type": "audio/mpeg",
                        "Cache-Control": "public, max-age=3600",
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Methods": "GET, OPTIONS",
                        "Access-Control-Allow-Headers": "*"
                    }
                )
            else:
                raise HTTPException(status_code=response.status_code, detail="Failed to fetch audio")
    except Exception as e:
        logging.error(f"Error streaming audio: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()