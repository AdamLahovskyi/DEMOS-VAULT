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
  type Folder,
  type ProjectDetail,
  type ProjectSummary,
  type TrackSummary,
  type User,
} from "../api/client";
import { AudioPlayerBar, type PlayableTrack } from "./AudioPlayerBar";
import { DropUploadZone } from "./DropUploadZone";
import { SharePanel } from "./SharePanel";

type LibraryFilter = { kind: "all" } | { kind: "unfiled" } | { kind: "folder"; folderId: string };

interface LibraryWorkspaceProps {
  user: User;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function LibraryWorkspace({ user }: LibraryWorkspaceProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [filter, setFilter] = useState<LibraryFilter>({ kind: "all" });
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [nowPlaying, setNowPlaying] = useState<PlayableTrack | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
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
      await loadLibrary(filter);
      setSelectedProject(await getProjectDetail(created.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create project");
    }
  }

  async function handleOpenProject(projectId: string) {
    setError(null);
    try {
      setSelectedProject(await getProjectDetail(projectId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load project");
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
      if (nowPlaying?.track.project_id === projectId) {
        setNowPlaying(null);
      }
      await loadLibrary(filter);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete project");
    }
  }

  async function handlePlayTrack(track: TrackSummary) {
    setError(null);
    try {
      const { stream_url } = await getTrackStreamUrl(track.id);
      setNowPlaying({ track, streamUrl: stream_url });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not start playback");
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

  return (
    <>
      <div className="workspace-layout">
        <aside className="sidebar">
          <div className="sidebar-section">
            <div className="sidebar-title">{user.display_name}&apos;s Library</div>
            <button
              type="button"
              className={filter.kind === "all" ? "nav-item active" : "nav-item"}
              onClick={() => {
                setSelectedProject(null);
                setFilter({ kind: "all" });
              }}
            >
              All Projects
            </button>
            <button
              type="button"
              className={filter.kind === "unfiled" ? "nav-item active" : "nav-item"}
              onClick={() => {
                setSelectedProject(null);
                setFilter({ kind: "unfiled" });
              }}
            >
              Unfiled
            </button>
          </div>

          <div className="sidebar-section">
            <div className="sidebar-title">Folders</div>
            <ul className="folder-list">
              {folders.map((folder) => {
                const parentName = folder.parent_id ? folderNameMap.get(folder.parent_id) : null;
                const isActive = filter.kind === "folder" && filter.folderId === folder.id;
                return (
                  <li key={folder.id} className="folder-row">
                    <button
                      type="button"
                      className={isActive ? "nav-item active" : "nav-item"}
                      onClick={() => {
                        setSelectedProject(null);
                        setFilter({ kind: "folder", folderId: folder.id });
                      }}
                    >
                      <span>{folder.name}</span>
                      {parentName && <small className="muted-tag">in {parentName}</small>}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Delete folder"
                      onClick={() => void handleDeleteFolder(folder.id)}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
              {folders.length === 0 && <li className="empty-hint">No folders yet</li>}
            </ul>

            <form className="inline-form" onSubmit={handleCreateFolder}>
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name"
                maxLength={160}
              />
              <button type="submit" className="secondary-btn">
                + Folder
              </button>
            </form>
          </div>
        </aside>

        <section className="workspace-main">
          {error && <div className="error-banner">{error}</div>}

          {selectedProject ? (
            <div className="project-detail">
              <div className="detail-header">
                <div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setSelectedProject(null)}
                  >
                    ← Back to projects
                  </button>
                  <h2>{selectedProject.name}</h2>
                  {selectedProject.description && (
                    <p className="vault-subtitle">{selectedProject.description}</p>
                  )}
                </div>
                <div className="detail-actions">
                  <span className="privacy-badge">
                    {selectedProject.is_shared ? "Shared link active" : "Private"}
                  </span>
                  <select
                    aria-label="Folder assignment"
                    value={selectedProject.folder_id ?? ""}
                    onChange={(e) => void handleMoveProject(selectedProject.id, e.target.value)}
                  >
                    <option value="">Unfiled (Library root)</option>
                    {folders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="danger-btn"
                    onClick={() => void handleDeleteProject(selectedProject.id)}
                  >
                    Delete project
                  </button>
                </div>
              </div>

              <DropUploadZone
                projectId={selectedProject.id}
                onTrackUploaded={(track) => {
                  setSelectedProject((prev) =>
                    prev ? { ...prev, tracks: [...prev.tracks, track], track_count: prev.track_count + 1 } : prev,
                  );
                  void loadLibrary(filter);
                }}
              />

              <div className="vault-card">
                <h3>Tracks ({selectedProject.tracks.length})</h3>
                {selectedProject.tracks.length === 0 ? (
                  <p>Drop audio files or a folder above to add your first demo.</p>
                ) : (
                  <ul className="track-list">
                    {selectedProject.tracks.map((track, idx) => {
                      const isPlaying = nowPlaying?.track.id === track.id;
                      return (
                        <li key={track.id} className={isPlaying ? "track-row active" : "track-row"}>
                          <div className="track-info">
                            <span className="muted-tag">{idx + 1}.</span>
                            <strong>{track.title}</strong>
                            <span className="muted-tag">{formatDuration(track.duration_seconds)}</span>
                          </div>
                          <div className="track-actions">
                            <button
                              type="button"
                              className="secondary-btn"
                              onClick={() => void handlePlayTrack(track)}
                            >
                              {isPlaying ? "Playing" : "Play"}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Delete track"
                              onClick={() => void handleDeleteTrack(track.id)}
                            >
                              ×
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <SharePanel
                projectId={selectedProject.id}
                onShareStateChanged={() => {
                  void handleOpenProject(selectedProject.id);
                  void loadLibrary(filter);
                }}
              />
            </div>
          ) : (
            <>
              <form className="create-project-bar" onSubmit={handleCreateProject}>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="New project name (e.g. Late Night Demos)"
                  required
                  maxLength={200}
                />
                <input
                  type="text"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder="Notes / BPM / vibe (optional)"
                  maxLength={500}
                />
                <button type="submit" className="primary-btn">
                  Create project
                </button>
              </form>

              {loading ? (
                <div className="vault-card">
                  <p>Loading library...</p>
                </div>
              ) : projects.length === 0 ? (
                <div className="vault-card">
                  <h2>No projects here yet</h2>
                  <p>Create your first project above to start organizing demos and beats.</p>
                </div>
              ) : (
                <div className="vault-grid">
                  {projects.map((project) => (
                    <article key={project.id} className="vault-card project-card">
                      <div className="project-card-top">
                        <span className="privacy-badge">
                          {project.is_shared ? "Shared" : "Private"}
                        </span>
                        <span className="muted-tag">{project.track_count} tracks</span>
                      </div>
                      <h3>{project.name}</h3>
                      <p>{project.description || "No description"}</p>
                      <div className="project-card-footer">
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => void handleOpenProject(project.id)}
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => void handleDeleteProject(project.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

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
    </>
  );
}
