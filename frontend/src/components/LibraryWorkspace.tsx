import { FormEvent, useCallback, useEffect, useState } from "react";

import {
  createFolder,
  createProject,
  deleteFolder,
  deleteProject,
  deleteTrack,
  getProjectDetail,
  getTrackStreamUrl,
  listFolders,
  listProjects,
  updateProject,
  updateTrack,
  type Folder,
  type ProjectDetail,
  type ProjectSummary,
  type TrackSummary,
  type User,
} from "../api/client";
import { AudioPlayerBar, type PlayableTrack } from "./AudioPlayerBar";
import { DropUploadZone } from "./DropUploadZone";
import {
  ArrowLeftIcon,
  DiscIcon,
  EditIcon,
  FolderIcon,
  LinkIcon,
  LockIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from "./Icons";
import { ProjectCover } from "./ProjectCover";
import { SharePanel } from "./SharePanel";

type LibraryFilter = { kind: "all" } | { kind: "unfiled" } | { kind: "folder"; folderId: string };

interface LibraryWorkspaceProps {
  user: User;
  apiOnline: boolean;
  onSignOut: () => void;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatFormatBadge(mimeType: string | null): string {
  if (!mimeType) return "AUDIO";
  if (mimeType.includes("wav")) return "WAV";
  if (mimeType.includes("flac")) return "FLAC";
  if (mimeType.includes("mpeg")) return "MP3";
  if (mimeType.includes("mp4") || mimeType.includes("aac")) return "M4A";
  if (mimeType.includes("aiff")) return "AIFF";
  if (mimeType.includes("ogg") || mimeType.includes("opus")) return "OGG";
  return "AUDIO";
}

function formatTotalRuntime(tracks: TrackSummary[]): string {
  const total = tracks.reduce((acc, item) => acc + (item.duration_seconds ?? 0), 0);
  if (total <= 0) return "";
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  return `${mins}m ${secs}s`;
}

export function LibraryWorkspace({ user, apiOnline, onSignOut }: LibraryWorkspaceProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [filter, setFilter] = useState<LibraryFilter>({ kind: "all" });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [nowPlaying, setNowPlaying] = useState<PlayableTrack | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTrackTitle, setEditingTrackTitle] = useState("");
  const [editingProjectName, setEditingProjectName] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLibrary = useCallback(async (activeFilter: LibraryFilter) => {
    setError(null);
    try {
      const [folderRows, projectRows] = await Promise.all([
        listFolders(),
        activeFilter.kind === "all"
          ? listProjects()
          : activeFilter.kind === "unfiled"
            ? listProjects({ unfiled: true })
            : listProjects({ folder_id: activeFilter.folderId }),
      ]);
      setFolders(folderRows);
      setProjects(projectRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load library");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary(filter);
  }, [filter, loadLibrary]);

  async function handleCreateFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolderName.trim()) return;
    setError(null);
    try {
      const created = await createFolder({
        name: newFolderName,
        parent_id: filter.kind === "folder" ? filter.folderId : null,
      });
      setNewFolderName("");
      setNewFolderModalOpen(false);
      await loadLibrary(filter);
      setFilter({ kind: "folder", folderId: created.id });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create folder");
    }
  }

  async function handleDeleteFolder(folderId: string) {
    setError(null);
    try {
      await deleteFolder(folderId);
      const nextFilter: LibraryFilter =
        filter.kind === "folder" && filter.folderId === folderId ? { kind: "all" } : filter;
      setFilter(nextFilter);
      await loadLibrary(nextFilter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete folder");
    }
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newProjectName.trim()) return;
    setError(null);
    try {
      const created = await createProject({
        name: newProjectName,
        description: newProjectDesc.trim() || undefined,
        folder_id: filter.kind === "folder" ? filter.folderId : null,
      });
      setNewProjectName("");
      setNewProjectDesc("");
      setNewProjectModalOpen(false);
      await loadLibrary(filter);
      setSelectedProject(await getProjectDetail(created.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create project");
    }
  }

  async function handleOpenProject(projectId: string) {
    setError(null);
    setEditingProjectName(false);
    try {
      setSelectedProject(await getProjectDetail(projectId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load project");
    }
  }

  async function handleSaveProjectName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProject || !projectNameDraft.trim()) return;
    try {
      await updateProject(selectedProject.id, { name: projectNameDraft.trim() });
      setEditingProjectName(false);
      setSelectedProject(await getProjectDetail(selectedProject.id));
      await loadLibrary(filter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not rename project");
    }
  }

  async function handleMoveProject(projectId: string, folderId: string) {
    setError(null);
    try {
      await updateProject(
        projectId,
        folderId === "" ? { clear_folder: true } : { folder_id: folderId },
      );
      await loadLibrary(filter);
      if (selectedProject?.id === projectId) {
        setSelectedProject(await getProjectDetail(projectId));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not move project");
    }
  }

  async function handleDeleteProject(projectId: string) {
    setError(null);
    try {
      await deleteProject(projectId);
      if (selectedProject?.id === projectId) {
        setSelectedProject(null);
      }
      if (nowPlaying?.projectName && selectedProject?.id === projectId) {
        setNowPlaying(null);
      }
      await loadLibrary(filter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete project");
    }
  }

  async function handlePlayTrack(track: TrackSummary, projectName?: string, projectId?: string) {
    setError(null);
    try {
      const { stream_url } = await getTrackStreamUrl(track.id);
      setNowPlaying({
        track,
        streamUrl: stream_url,
        projectName: projectName ?? selectedProject?.name,
        projectId: projectId ?? selectedProject?.id,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not start playback");
    }
  }

  async function handleQuickPlayProject(project: ProjectSummary) {
    try {
      const detail = await getProjectDetail(project.id);
      setSelectedProject(detail);
      if (detail.tracks.length > 0) {
        await handlePlayTrack(detail.tracks[0], detail.name, detail.id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not play project");
    }
  }

  async function handleSaveTrackTitle(event: FormEvent<HTMLFormElement>, trackId: string) {
    event.preventDefault();
    if (!selectedProject || !editingTrackTitle.trim()) return;
    try {
      await updateTrack(trackId, { title: editingTrackTitle.trim() });
      setEditingTrackId(null);
      setSelectedProject(await getProjectDetail(selectedProject.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not rename track");
    }
  }

  async function handleDeleteTrack(trackId: string) {
    if (!selectedProject) return;
    setError(null);
    try {
      await deleteTrack(trackId);
      if (nowPlaying?.track.id === trackId) {
        setNowPlaying(null);
      }
      setSelectedProject(await getProjectDetail(selectedProject.id));
      await loadLibrary(filter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete track");
    }
  }

  const folderNameMap = new Map(folders.map((folder) => [folder.id, folder.name]));
  const activeTracks = selectedProject?.tracks ?? [];
  const playingIndex = nowPlaying
    ? activeTracks.findIndex((t) => t.id === nowPlaying.track.id)
    : -1;

  const filteredProjects = projects.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q);
  });

  const currentViewTitle =
    filter.kind === "all"
      ? "Library"
      : filter.kind === "unfiled"
        ? "Unfiled"
        : folderNameMap.get(filter.folderId) || "Folder";

  return (
    <div className="app-frame">
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">[demos]</span>
          <span className="status-dot-mini" title={apiOnline ? "API Online" : "API Offline"} data-online={apiOnline} />
        </div>

        <nav className="sidebar-nav">
          <span className="sidebar-section-label">WORKSPACE</span>
          <button
            type="button"
            className={!selectedProject && filter.kind === "all" ? "rail-item active" : "rail-item"}
            onClick={() => {
              setSelectedProject(null);
              setFilter({ kind: "all" });
            }}
          >
            <DiscIcon size={15} />
            <span>All projects</span>
          </button>
          <button
            type="button"
            className={!selectedProject && filter.kind === "unfiled" ? "rail-item active" : "rail-item"}
            onClick={() => {
              setSelectedProject(null);
              setFilter({ kind: "unfiled" });
            }}
          >
            <LockIcon size={14} />
            <span>Unfiled</span>
          </button>
        </nav>

        <div className="sidebar-nav sidebar-folders">
          <div className="sidebar-section-head">
            <span className="sidebar-section-label">FOLDERS</span>
            <button
              type="button"
              className="icon-ghost-btn"
              title="New folder"
              onClick={() => setNewFolderModalOpen(true)}
            >
              <PlusIcon size={14} />
            </button>
          </div>
          <ul className="folder-list">
            {folders.map((folder) => {
              const parentName = folder.parent_id ? folderNameMap.get(folder.parent_id) : null;
              const isActive =
                !selectedProject && filter.kind === "folder" && filter.folderId === folder.id;
              return (
                <li key={folder.id} className="folder-row">
                  <button
                    type="button"
                    className={isActive ? "rail-item active" : "rail-item"}
                    onClick={() => {
                      setSelectedProject(null);
                      setFilter({ kind: "folder", folderId: folder.id });
                    }}
                  >
                    <FolderIcon size={14} />
                    <span className="truncate-text">{folder.name}</span>
                    {parentName && <small className="mono-caption">{parentName}</small>}
                  </button>
                  <button
                    type="button"
                    className="icon-ghost-btn folder-del"
                    title="Delete folder"
                    onClick={() => void handleDeleteFolder(folder.id)}
                  >
                    <TrashIcon size={13} />
                  </button>
                </li>
              );
            })}
            {folders.length === 0 && <li className="empty-hint">No folders yet</li>}
          </ul>
        </div>

        <div className="sidebar-footer">
          <div className="user-badge">
            <div className="user-avatar">{user.display_name.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <strong className="truncate-text">{user.display_name}</strong>
              <span className="mono-caption truncate-text">{user.email}</span>
            </div>
          </div>
          <button type="button" className="pill-ghost-btn" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="app-content">
        {error && <div className="error-banner">{error}</div>}

        {selectedProject ? (
          <div className="project-detail-page">
            <div className="top-crumb-bar">
              <button
                type="button"
                className="pill-ghost-btn"
                onClick={() => setSelectedProject(null)}
              >
                <ArrowLeftIcon size={15} />
                Back to {currentViewTitle}
              </button>

              <div className="crumb-right-actions">
                <select
                  aria-label="Folder assignment"
                  className="minimal-select"
                  value={selectedProject.folder_id ?? ""}
                  onChange={(e) => void handleMoveProject(selectedProject.id, e.target.value)}
                >
                  <option value="">Unfiled</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-ghost-btn danger"
                  title="Delete project"
                  onClick={() => void handleDeleteProject(selectedProject.id)}
                >
                  <TrashIcon size={15} />
                </button>
              </div>
            </div>

            <section className="project-hero">
              <ProjectCover
                id={selectedProject.id}
                name={selectedProject.name}
                size="lg"
                onPlayClick={
                  selectedProject.tracks.length > 0
                    ? () => void handlePlayTrack(selectedProject.tracks[0])
                    : undefined
                }
              />

              <div className="project-hero-meta">
                <div className="hero-badges">
                  <span className={selectedProject.is_shared ? "status-tag live" : "status-tag"}>
                    {selectedProject.is_shared ? <LinkIcon size={12} /> : <LockIcon size={12} />}
                    {selectedProject.is_shared ? "Shared" : "Private"}
                  </span>
                  <span className="mono-caption">
                    {selectedProject.tracks.length} tracks
                    {formatTotalRuntime(selectedProject.tracks)
                      ? ` · ${formatTotalRuntime(selectedProject.tracks)}`
                      : ""}
                  </span>
                </div>

                {editingProjectName ? (
                  <form className="inline-edit-form" onSubmit={handleSaveProjectName}>
                    <input
                      type="text"
                      value={projectNameDraft}
                      onChange={(e) => setProjectNameDraft(e.target.value)}
                      autoFocus
                      maxLength={200}
                    />
                    <button type="submit" className="pill-primary-btn">
                      Save
                    </button>
                    <button
                      type="button"
                      className="pill-ghost-btn"
                      onClick={() => setEditingProjectName(false)}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="hero-title-row">
                    <h1>{selectedProject.name}</h1>
                    <button
                      type="button"
                      className="icon-ghost-btn"
                      title="Rename project"
                      onClick={() => {
                        setProjectNameDraft(selectedProject.name);
                        setEditingProjectName(true);
                      }}
                    >
                      <EditIcon size={14} />
                    </button>
                  </div>
                )}

                <p className="hero-description">
                  {selectedProject.description || "Work-in-progress collection"}
                </p>

                <div className="hero-actions">
                  <button
                    type="button"
                    className="pill-primary-btn"
                    disabled={selectedProject.tracks.length === 0}
                    onClick={() => {
                      if (selectedProject.tracks.length > 0) {
                        void handlePlayTrack(selectedProject.tracks[0]);
                      }
                    }}
                  >
                    <PlayIcon size={14} />
                    Play all
                  </button>
                  <button
                    type="button"
                    className="pill-secondary-btn"
                    onClick={() => setShareOpen(true)}
                  >
                    <LinkIcon size={14} />
                    Share &amp; Listeners
                  </button>
                </div>
              </div>
            </section>

            <DropUploadZone
              projectId={selectedProject.id}
              onTrackUploaded={(track) => {
                setSelectedProject((prev) =>
                  prev
                    ? {
                        ...prev,
                        tracks: [...prev.tracks, track],
                        track_count: prev.track_count + 1,
                      }
                    : prev,
                );
                void loadLibrary(filter);
              }}
            />

            <section className="tracklist-panel">
              <div className="tracklist-header">
                <span>#</span>
                <span>TITLE</span>
                <span>FORMAT</span>
                <span className="align-right">TIME</span>
                <span />
              </div>

              {selectedProject.tracks.length === 0 ? (
                <div className="empty-state-box">
                  <h3>No tracks in this project yet</h3>
                  <p>Drag audio files or a folder into the drop strip above to start listening.</p>
                </div>
              ) : (
                <ul className="studio-tracklist">
                  {selectedProject.tracks.map((track, idx) => {
                    const isPlaying = nowPlaying?.track.id === track.id;
                    const isEditing = editingTrackId === track.id;
                    return (
                      <li
                        key={track.id}
                        className={isPlaying ? "studio-track-row active" : "studio-track-row"}
                      >
                        <button
                          type="button"
                          className="track-play-cell"
                          onClick={() => void handlePlayTrack(track)}
                          aria-label={`Play ${track.title}`}
                        >
                          <span className="track-index">{String(idx + 1).padStart(2, "0")}</span>
                          <span className="track-hover-play">
                            <PlayIcon size={13} />
                          </span>
                        </button>

                        <div className="track-title-cell">
                          {isEditing ? (
                            <form
                              className="inline-edit-form"
                              onSubmit={(e) => void handleSaveTrackTitle(e, track.id)}
                            >
                              <input
                                type="text"
                                value={editingTrackTitle}
                                onChange={(e) => setEditingTrackTitle(e.target.value)}
                                autoFocus
                                maxLength={255}
                              />
                              <button type="submit" className="pill-secondary-btn">
                                Save
                              </button>
                            </form>
                          ) : (
                            <div className="track-title-wrap">
                              <button
                                type="button"
                                className="track-title-btn"
                                onClick={() => void handlePlayTrack(track)}
                              >
                                {track.title}
                              </button>
                              <button
                                type="button"
                                className="icon-ghost-btn row-hover-action"
                                title="Rename track"
                                onClick={() => {
                                  setEditingTrackId(track.id);
                                  setEditingTrackTitle(track.title);
                                }}
                              >
                                <EditIcon size={13} />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="track-format-cell">
                          <span className="format-pill">{formatFormatBadge(track.mime_type)}</span>
                        </div>

                        <span className="mono-caption align-right">
                          {formatDuration(track.duration_seconds)}
                        </span>

                        <button
                          type="button"
                          className="icon-ghost-btn row-hover-action danger"
                          title="Delete track"
                          onClick={() => void handleDeleteTrack(track.id)}
                        >
                          <TrashIcon size={13} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="library-home">
            <header className="library-topbar">
              <div>
                <span className="eyebrow-label">PERSONAL VAULT</span>
                <h1>{currentViewTitle}</h1>
              </div>

              <div className="topbar-controls">
                <div className="search-input-wrap">
                  <SearchIcon size={14} />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter projects..."
                  />
                </div>
                <button
                  type="button"
                  className="pill-primary-btn"
                  onClick={() => setNewProjectModalOpen(true)}
                >
                  <PlusIcon size={15} />
                  New project
                </button>
              </div>
            </header>

            {loading ? (
              <div className="empty-state-box">
                <p>Loading your vault...</p>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="empty-state-box">
                <h3>{searchQuery ? "No matching projects" : "Your vault is empty"}</h3>
                <p>
                  {searchQuery
                    ? "Try clearing your search filter."
                    : "Create your first project to organize demos, beats, and private share links."}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    className="pill-primary-btn"
                    onClick={() => setNewProjectModalOpen(true)}
                  >
                    <PlusIcon size={14} />
                    Create project
                  </button>
                )}
              </div>
            ) : (
              <div className="album-grid">
                {filteredProjects.map((project) => (
                  <article
                    key={project.id}
                    className="album-tile"
                    onClick={() => void handleOpenProject(project.id)}
                  >
                    <div className="album-tile-art">
                      <ProjectCover
                        id={project.id}
                        name={project.name}
                        size="md"
                        onPlayClick={() => void handleQuickPlayProject(project)}
                      />
                      <span className={project.is_shared ? "tile-badge live" : "tile-badge"}>
                        {project.is_shared ? <LinkIcon size={11} /> : <LockIcon size={11} />}
                      </span>
                    </div>

                    <div className="album-tile-info">
                      <div className="album-tile-row">
                        <strong className="truncate-text">{project.name}</strong>
                        <button
                          type="button"
                          className="icon-ghost-btn tile-del-btn"
                          title="Delete project"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteProject(project.id);
                          }}
                        >
                          <TrashIcon size={13} />
                        </button>
                      </div>
                      <span className="mono-caption">
                        {project.track_count} {project.track_count === 1 ? "track" : "tracks"}
                        {project.description ? ` · ${project.description}` : ""}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {shareOpen && selectedProject && (
        <SharePanel
          projectId={selectedProject.id}
          projectName={selectedProject.name}
          onClose={() => setShareOpen(false)}
          onShareStateChanged={() => {
            void handleOpenProject(selectedProject.id);
            void loadLibrary(filter);
          }}
        />
      )}

      {newProjectModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewProjectModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="eyebrow-label">NEW PROJECT</span>
                <h3>Create project</h3>
              </div>
              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => setNewProjectModalOpen(false)}
              >
                <XIcon size={16} />
              </button>
            </div>
            <form className="auth-form" onSubmit={handleCreateProject}>
              <label className="field">
                <span>Project title</span>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g. Late Night Tape"
                  autoFocus
                  required
                  maxLength={200}
                />
              </label>
              <label className="field">
                <span>Notes / BPM / vibe (optional)</span>
                <input
                  type="text"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder="e.g. 124 BPM · rough mixes"
                  maxLength={500}
                />
              </label>
              <button type="submit" className="pill-primary-btn full-width">
                Create project
              </button>
            </form>
          </div>
        </div>
      )}

      {newFolderModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewFolderModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="eyebrow-label">NEW FOLDER</span>
                <h3>Organize projects</h3>
              </div>
              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => setNewFolderModalOpen(false)}
              >
                <XIcon size={16} />
              </button>
            </div>
            <form className="auth-form" onSubmit={handleCreateFolder}>
              <label className="field">
                <span>Folder name</span>
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="e.g. 2026 Album Demos"
                  autoFocus
                  required
                  maxLength={160}
                />
              </label>
              <button type="submit" className="pill-primary-btn full-width">
                Create folder
              </button>
            </form>
          </div>
        </div>
      )}

      <AudioPlayerBar
        current={nowPlaying}
        hasPrev={playingIndex > 0}
        hasNext={playingIndex >= 0 && playingIndex < activeTracks.length - 1}
        onPrev={() => {
          if (playingIndex > 0) void handlePlayTrack(activeTracks[playingIndex - 1]);
        }}
        onNext={() => {
          if (playingIndex >= 0 && playingIndex < activeTracks.length - 1) {
            void handlePlayTrack(activeTracks[playingIndex + 1]);
          }
        }}
      />
    </div>
  );
}
