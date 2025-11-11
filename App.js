import { useState, useEffect, useRef } from "react";
import "@/App.css";
import axios from "axios";
import { Search, Play, Pause, Heart, Plus, List, Music2, Download, Volume2, SkipForward, SkipBack, Trash2, Edit2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  const [searchQuery, setSearchQuery] = useState("");
  const [songs, setSongs] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [currentSong, setCurrentSong] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(50);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [newPlaylistDesc, setNewPlaylistDesc] = useState("");
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [showAddToPlaylist, setShowAddToPlaylist] = useState(false);
  const [selectedSongToAdd, setSelectedSongToAdd] = useState(null);
  const [activeView, setActiveView] = useState("search");
  const [isLoading, setIsLoading] = useState(false);
  
  const audioRef = useRef(new Audio());

  useEffect(() => {
    fetchPlaylists();
    fetchFavorites();
    searchSongs("telugu hits");
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    audio.volume = volume / 100;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const updateDuration = () => setDuration(audio.duration);
    const handleEnded = () => setIsPlaying(false);

    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("loadedmetadata", updateDuration);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("loadedmetadata", updateDuration);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [volume]);

  const searchSongs = async (query = searchQuery) => {
    if (!query.trim()) return;
    setIsLoading(true);
    try {
      const response = await axios.get(`${API}/songs/search`, {
        params: { query, language: "telugu" }
      });
      setSongs(response.data.songs || []);
      setActiveView("search");
    } catch (error) {
      toast.error("Failed to search songs");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPlaylists = async () => {
    try {
      const response = await axios.get(`${API}/playlists`);
      setPlaylists(response.data);
    } catch (error) {
      console.error("Failed to fetch playlists", error);
    }
  };

  const fetchFavorites = async () => {
    try {
      const response = await axios.get(`${API}/favorites`);
      setFavorites(response.data.songs || []);
    } catch (error) {
      console.error("Failed to fetch favorites", error);
    }
  };

  const playSong = async (song) => {
    try {
      const response = await axios.get(`${API}/songs/${song.id}`);
      if (response.data.success && response.data.song) {
        const songData = response.data.song;
        
        // Try to get medium quality first (96kbps - index 2), fallback to highest
        const downloadUrls = songData.downloadUrl || [];
        const directUrl = downloadUrls[2]?.link || downloadUrls[2]?.url ||
                         downloadUrls[downloadUrls.length - 1]?.link || 
                         downloadUrls[downloadUrls.length - 1]?.url || 
                         songData.url;
        
        if (directUrl) {
          // Use backend proxy to handle CORS
          const streamUrl = `${API}/stream?url=${encodeURIComponent(directUrl)}`;
          audioRef.current.src = streamUrl;
          
          try {
            await audioRef.current.play();
            setCurrentSong(songData);
            setIsPlaying(true);
            toast.success("Playing now!");
          } catch (e) {
            console.error("Play error:", e);
            toast.error("Playback failed. Try again.");
          }
        } else {
          toast.error("Unable to play this song");
        }
      }
    } catch (error) {
      toast.error("Failed to play song");
      console.error(error);
    }
  };

  const togglePlayPause = () => {
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (value) => {
    audioRef.current.currentTime = value[0];
    setCurrentTime(value[0]);
  };

  const createPlaylist = async () => {
    if (!newPlaylistName.trim()) {
      toast.error("Playlist name is required");
      return;
    }
    try {
      await axios.post(`${API}/playlists`, {
        name: newPlaylistName,
        description: newPlaylistDesc
      });
      toast.success("Playlist created!");
      setNewPlaylistName("");
      setNewPlaylistDesc("");
      setShowCreatePlaylist(false);
      fetchPlaylists();
    } catch (error) {
      toast.error("Failed to create playlist");
    }
  };

  const deletePlaylist = async (playlistId) => {
    try {
      await axios.delete(`${API}/playlists/${playlistId}`);
      toast.success("Playlist deleted!");
      fetchPlaylists();
      if (selectedPlaylist?.id === playlistId) {
        setSelectedPlaylist(null);
        setActiveView("search");
      }
    } catch (error) {
      toast.error("Failed to delete playlist");
    }
  };

  const addToFavorites = async (song) => {
    try {
      await axios.post(`${API}/favorites`, song);
      toast.success("Added to favorites!");
      fetchFavorites();
    } catch (error) {
      if (error.response?.status === 400) {
        toast.info("Already in favorites");
      } else {
        toast.error("Failed to add to favorites");
      }
    }
  };

  const removeFromFavorites = async (songId) => {
    try {
      await axios.delete(`${API}/favorites/${songId}`);
      toast.success("Removed from favorites!");
      fetchFavorites();
    } catch (error) {
      toast.error("Failed to remove from favorites");
    }
  };

  const addSongToPlaylist = async (playlistId, song) => {
    try {
      await axios.post(`${API}/playlists/${playlistId}/songs`, song);
      toast.success("Added to playlist!");
      fetchPlaylists();
      setShowAddToPlaylist(false);
    } catch (error) {
      if (error.response?.status === 400) {
        toast.info("Already in playlist");
      } else {
        toast.error("Failed to add to playlist");
      }
    }
  };

  const removeSongFromPlaylist = async (playlistId, songId) => {
    try {
      await axios.delete(`${API}/playlists/${playlistId}/songs/${songId}`);
      toast.success("Removed from playlist!");
      fetchPlaylists();
    } catch (error) {
      toast.error("Failed to remove song");
    }
  };

  const downloadSong = async (song) => {
    try {
      const response = await axios.get(`${API}/songs/${song.id}`);
      if (response.data.success && response.data.song) {
        const songData = response.data.song;
        const downloadUrl = songData.downloadUrl?.[songData.downloadUrl.length - 1]?.link || 
                           songData.downloadUrl?.[songData.downloadUrl.length - 1]?.url;
        
        if (downloadUrl) {
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = `${songData.name}.mp3`;
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          toast.success("Download started!");
        } else {
          toast.error("Download URL not available");
        }
      }
    } catch (error) {
      toast.error("Failed to download song");
      console.error(error);
    }
  };

  const formatTime = (time) => {
    if (!time || isNaN(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  const openPlaylist = async (playlist) => {
    setSelectedPlaylist(playlist);
    setActiveView("playlist");
  };

  const SongCard = ({ song, showRemove = false, playlistId = null }) => {
    const isFavorite = favorites.some(f => f.id === song.id);
    
    return (
      <div className="song-card" data-testid={`song-card-${song.id}`}>
        <div className="song-image-container">
          <img 
            src={song.image || "https://via.placeholder.com/80"} 
            alt={song.name}
            className="song-image"
          />
          <button 
            className="play-overlay"
            onClick={() => playSong(song)}
            data-testid={`play-song-${song.id}`}
          >
            <Play size={24} />
          </button>
        </div>
        <div className="song-info">
          <h3 className="song-name">{song.name}</h3>
          <p className="song-artist">{song.artist}</p>
        </div>
        <div className="song-actions">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => isFavorite ? removeFromFavorites(song.id) : addToFavorites(song)}
            data-testid={`favorite-btn-${song.id}`}
          >
            <Heart size={18} fill={isFavorite ? "#ef4444" : "none"} color={isFavorite ? "#ef4444" : "currentColor"} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setSelectedSongToAdd(song);
              setShowAddToPlaylist(true);
            }}
            data-testid={`add-playlist-btn-${song.id}`}
          >
            <Plus size={18} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => downloadSong(song)}
            data-testid={`download-btn-${song.id}`}
          >
            <Download size={18} />
          </Button>
          {showRemove && playlistId && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => removeSongFromPlaylist(playlistId, song.id)}
              data-testid={`remove-song-btn-${song.id}`}
            >
              <X size={18} />
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="app-container" data-testid="music-app">
      <Toaster position="top-right" />
      
      {/* Sidebar */}
      <div className="sidebar">
        <div className="sidebar-header">
          <Music2 size={32} />
          <h1>Telugu Tunes</h1>
        </div>

        <div className="sidebar-menu">
          <button 
            className={`menu-item ${activeView === "search" ? "active" : ""}`}
            onClick={() => setActiveView("search")}
            data-testid="search-view-btn"
          >
            <Search size={20} />
            <span>Search</span>
          </button>
          
          <button 
            className={`menu-item ${activeView === "favorites" ? "active" : ""}`}
            onClick={() => setActiveView("favorites")}
            data-testid="favorites-view-btn"
          >
            <Heart size={20} />
            <span>Favorites</span>
          </button>
        </div>

        <div className="playlists-section">
          <div className="playlists-header">
            <h2>Playlists</h2>
            <Dialog open={showCreatePlaylist} onOpenChange={setShowCreatePlaylist}>
              <DialogTrigger asChild>
                <Button size="icon" variant="ghost" data-testid="create-playlist-btn">
                  <Plus size={20} />
                </Button>
              </DialogTrigger>
              <DialogContent data-testid="create-playlist-dialog">
                <DialogHeader>
                  <DialogTitle>Create New Playlist</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <Input
                    placeholder="Playlist name"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    data-testid="playlist-name-input"
                  />
                  <Input
                    placeholder="Description (optional)"
                    value={newPlaylistDesc}
                    onChange={(e) => setNewPlaylistDesc(e.target.value)}
                    data-testid="playlist-desc-input"
                  />
                </div>
                <DialogFooter>
                  <Button onClick={createPlaylist} data-testid="save-playlist-btn">Create</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <ScrollArea className="playlists-list">
            {playlists.map((playlist) => (
              <div key={playlist.id} className="playlist-item" data-testid={`playlist-${playlist.id}`}>
                <button
                  className="playlist-name"
                  onClick={() => openPlaylist(playlist)}
                >
                  <List size={16} />
                  <span>{playlist.name}</span>
                  <span className="song-count">({playlist.songs?.length || 0})</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deletePlaylist(playlist.id)}
                  data-testid={`delete-playlist-${playlist.id}`}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </ScrollArea>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {/* Search Bar */}
        {activeView === "search" && (
          <div className="search-bar">
            <Search className="search-icon" size={20} />
            <Input
              placeholder="Search Telugu songs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && searchSongs()}
              data-testid="search-input"
            />
            <Button onClick={() => searchSongs()} data-testid="search-btn">
              Search
            </Button>
          </div>
        )}

        {/* Content Area */}
        <ScrollArea className="content-scroll">
          {activeView === "search" && (
            <div className="songs-grid">
              <h2 className="section-title">Telugu Songs</h2>
              {isLoading ? (
                <p className="loading-text">Loading songs...</p>
              ) : songs.length > 0 ? (
                songs.map((song) => <SongCard key={song.id} song={song} />)
              ) : (
                <p className="no-results">Search for Telugu songs to get started</p>
              )}
            </div>
          )}

          {activeView === "favorites" && (
            <div className="songs-grid">
              <h2 className="section-title">Your Favorites</h2>
              {favorites.length > 0 ? (
                favorites.map((song) => <SongCard key={song.id} song={song} />)
              ) : (
                <p className="no-results">No favorites yet. Add some songs!</p>
              )}
            </div>
          )}

          {activeView === "playlist" && selectedPlaylist && (
            <div className="songs-grid">
              <div className="playlist-header-section">
                <h2 className="section-title">{selectedPlaylist.name}</h2>
                {selectedPlaylist.description && (
                  <p className="playlist-desc">{selectedPlaylist.description}</p>
                )}
              </div>
              {selectedPlaylist.songs?.length > 0 ? (
                selectedPlaylist.songs.map((song) => (
                  <SongCard 
                    key={song.id} 
                    song={song} 
                    showRemove={true}
                    playlistId={selectedPlaylist.id}
                  />
                ))
              ) : (
                <p className="no-results">No songs in this playlist yet</p>
              )}
            </div>
          )}
        </ScrollArea>

        {/* Music Player */}
        {currentSong && (
          <div className="music-player" data-testid="music-player">
            <div className="player-info">
              <img 
                src={currentSong.image || "https://via.placeholder.com/60"} 
                alt={currentSong.name}
                className="player-image"
              />
              <div className="player-song-info">
                <h3>{currentSong.name}</h3>
                <p>{currentSong.artist}</p>
              </div>
            </div>

            <div className="player-controls">
              <div className="control-buttons">
                <Button variant="ghost" size="icon">
                  <SkipBack size={20} />
                </Button>
                <Button 
                  size="icon" 
                  onClick={togglePlayPause}
                  data-testid="play-pause-btn"
                >
                  {isPlaying ? <Pause size={24} /> : <Play size={24} />}
                </Button>
                <Button variant="ghost" size="icon">
                  <SkipForward size={20} />
                </Button>
              </div>
              
              <div className="progress-bar">
                <span className="time-text">{formatTime(currentTime)}</span>
                <Slider
                  value={[currentTime]}
                  max={duration || 100}
                  step={1}
                  onValueChange={handleSeek}
                  className="slider"
                />
                <span className="time-text">{formatTime(duration)}</span>
              </div>
            </div>

            <div className="player-volume">
              <Volume2 size={20} />
              <Slider
                value={[volume]}
                max={100}
                step={1}
                onValueChange={(val) => setVolume(val[0])}
                className="volume-slider"
              />
            </div>
          </div>
        )}
      </div>

      {/* Add to Playlist Dialog */}
      <Dialog open={showAddToPlaylist} onOpenChange={setShowAddToPlaylist}>
        <DialogContent data-testid="add-to-playlist-dialog">
          <DialogHeader>
            <DialogTitle>Add to Playlist</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[300px]">
            {playlists.length > 0 ? (
              playlists.map((playlist) => (
                <button
                  key={playlist.id}
                  className="playlist-select-item"
                  onClick={() => addSongToPlaylist(playlist.id, selectedSongToAdd)}
                  data-testid={`select-playlist-${playlist.id}`}
                >
                  <List size={16} />
                  <span>{playlist.name}</span>
                </button>
              ))
            ) : (
              <p className="no-playlists-text">No playlists yet. Create one first!</p>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default App;