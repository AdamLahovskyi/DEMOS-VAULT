import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

import {
  createFolder,
  createProject,
  deleteFolder,
  deleteProject,
  deleteTrack,
  getProjectDetail,
  getTrackStreamUrl,
  getTrackWaveform,
  listFolders,
  listProjects,
  removeProjectCover,
  reorderTracks,
  replaceTrackAudio,
  updateProject,
  updateTrack,
  uploadProjectCover,
  type Folder,
  type ProjectDetail,
  type ProjectSummary,
  type TrackSummary,
  type User,
} from "../api/client";
import { COVER_ACCEPT, prepareCoverImage } from "../utils/coverImage";
import { formatRuntime, pluralize } from "../utils/format";
import { ActionMenu, type ActionMenuEntry } from "./ActionMenu";
import { AudioPlayerBar, type PlayableTrack, type PlayerControls } from "./AudioPlayerBar";
import { BrandMark } from "./BrandMark";
import { ConfirmDialog, type ConfirmRequest } from "./ConfirmDialog";
import { DropUploadZone } from "./DropUploadZone";
import {
  ArrowLeftIcon,
  DiscIcon,
  EditIcon,
  FolderIcon,
  ExpandIcon,
  FolderInputIcon,
  ImageIcon,
  InboxIcon,
  LinkIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "./Icons";
import { CoverViewer, type CoverViewerTarget } from "./CoverViewer";
import { ProjectCover } from "./ProjectCover";
import { SharePanel } from "./SharePanel";
import { TrackList } from "./TrackList";

type LibraryFilter = { kind: "all" } | { kind: "unfiled" } | { kind: "folder"; folderId: string };

interface LibraryWorkspaceProps {
  user: User;
  apiOnline: boolean;
  onSignOut: () => void;
}

interface QueueOwner {
  id: string;
  name: string;
  tracks: TrackSummary[];
  cover_version?: string | null;
}

export function LibraryWorkspace({ user, apiOnline, onSignOut }: LibraryWorkspaceProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [filter, setFilter] = useState<LibraryFilter>({ kind: "all" });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [nowPlaying, setNowPlaying] = useState<PlayableTrack | null>(null);
  const [queue, setQueue] = useState<TrackSummary[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const playerControls = useRef<PlayerControls | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const coverTargetRef = useRef<string | null>(null);
  const [coverBusyId, setCoverBusyId] = useState<string | null>(null);
  const [viewerTarget, setViewerTarget] = useState<CoverViewerTarget | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioTargetRef = useRef<TrackSummary | null>(null);
  const [replacingIds, setReplacingIds] = useState<ReadonlySet<string>>(new Set());
  const closeViewer = useCallback(() => setViewerTarget(null), []);

  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");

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
      setError(err instanceof Error ? err.message : "Could not load the library");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary(filter);
  }, [filter, loadLibrary]);

  const closeConfirm = useCallback(() => setConfirm(null), []);

  function fail(fallback: string) {
    return (err: unknown) => setError(err instanceof Error ? err.message : fallback);
  }

  async function refreshProject(projectId: string) {
    const detail = await getProjectDetail(projectId);
    setSelectedProject(detail);
    if (nowPlaying?.projectId === projectId) setQueue(detail.tracks);
    return detail;
  }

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
      setSelectedProject(null);
      setFilter({ kind: "folder", folderId: created.id });
    } catch (err: unknown) {
      fail("Could not create the folder")(err);
    }
  }

  function askDeleteFolder(folder: Folder) {
    setConfirm({
      title: `Delete ${folder.name}?`,
      body: "Its projects move back to the library. No tracks are deleted.",
      confirmLabel: "Delete folder",
      onConfirm: async () => {
        try {
          await deleteFolder(folder.id);
          const nextFilter: LibraryFilter =
            filter.kind === "folder" && filter.folderId === folder.id ? { kind: "all" } : filter;
          setFilter(nextFilter);
          await loadLibrary(nextFilter);
        } catch (err: unknown) {
          fail("Could not delete the folder")(err);
        }
      },
    });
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
      await refreshProject(created.id);
    } catch (err: unknown) {
      fail("Could not create the project")(err);
    }
  }

  async function handleOpenProject(projectId: string) {
    setError(null);
    setEditingProjectName(false);
    try {
      await refreshProject(projectId);
      window.scrollTo({ top: 0 });
    } catch (err: unknown) {
      fail("Could not open the project")(err);
    }
  }

  async function handleSaveProjectName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProject || !projectNameDraft.trim()) return;
    try {
      await updateProject(selectedProject.id, { name: projectNameDraft.trim() });
      setEditingProjectName(false);
      await refreshProject(selectedProject.id);
      await loadLibrary(filter);
    } catch (err: unknown) {
      fail("Could not rename the project")(err);
    }
  }

  async function handleMoveProject(projectId: string, folderId: string | null) {
    setError(null);
    try {
      await updateProject(
        projectId,
        folderId === null ? { clear_folder: true } : { folder_id: folderId },
      );
      await loadLibrary(filter);
      if (selectedProject?.id === projectId) await refreshProject(projectId);
    } catch (err: unknown) {
      fail("Could not move the project")(err);
    }
  }

  function askDeleteProject(project: { id: string; name: string; track_count: number }) {
    setConfirm({
      title: `Delete ${project.name}?`,
      body:
        project.track_count > 0
          ? `${pluralize(project.track_count, "track")} and every share link for it are deleted for good.`
          : "Every share link for it is deleted too.",
      confirmLabel: "Delete project",
      onConfirm: async () => {
        try {
          await deleteProject(project.id);
          if (selectedProject?.id === project.id) setSelectedProject(null);
          if (nowPlaying?.projectId === project.id) {
            setNowPlaying(null);
            setQueue([]);
          }
          await loadLibrary(filter);
        } catch (err: unknown) {
          fail("Could not delete the project")(err);
        }
      },
    });
  }

  async function handlePlayTrack(track: TrackSummary, owner: QueueOwner) {
    setError(null);
    if (nowPlaying?.track.id === track.id) {
      playerControls.current?.toggle();
      return;
    }
    try {
      const { stream_url } = await getTrackStreamUrl(track.id);
      setQueue(owner.tracks);
      setNowPlaying({
        track,
        streamUrl: stream_url,
        projectName: owner.name,
        projectId: owner.id,
        cover: { projectId: owner.id, version: owner.cover_version ?? null },
        loadWaveform: () => getTrackWaveform(track.id).then((res) => res.peaks),
      });
    } catch (err: unknown) {
      fail("Could not start playback")(err);
    }
  }

  async function handleQuickPlayProject(project: ProjectSummary) {
    try {
      const detail = await getProjectDetail(project.id);
      if (detail.tracks.length > 0) await handlePlayTrack(detail.tracks[0], detail);
    } catch (err: unknown) {
      fail("Could not play the project")(err);
    }
  }

  async function handleRenameTrack(track: TrackSummary, title: string) {
    try {
      await updateTrack(track.id, { title });
      if (selectedProject) await refreshProject(selectedProject.id);
      if (nowPlaying?.track.id === track.id) {
        setNowPlaying({ ...nowPlaying, track: { ...nowPlaying.track, title } });
      }
    } catch (err: unknown) {
      fail("Could not rename the track")(err);
    }
  }

  async function handleReorderTracks(projectId: string, next: TrackSummary[]) {
    const previous = selectedProject?.id === projectId ? selectedProject.tracks : null;
    const apply = (tracks: TrackSummary[]) => {
      setSelectedProject((prev) => (prev && prev.id === projectId ? { ...prev, tracks } : prev));
      if (nowPlaying?.projectId === projectId) setQueue(tracks);
    };
    apply(next);
    try {
      await reorderTracks(
        projectId,
        next.map((track) => track.id),
      );
    } catch (err: unknown) {
      if (previous) apply(previous);
      fail("Could not save the new order")(err);
      void refreshProject(projectId);
    }
  }

  function pickReplacementAudio(track: TrackSummary) {
    audioTargetRef.current = track;
    audioInputRef.current?.click();
  }

  async function handleReplaceAudio(file: File) {
    const track = audioTargetRef.current;
    audioTargetRef.current = null;
    if (!track) return;
    setError(null);
    setReplacingIds((prev) => new Set(prev).add(track.id));
    try {
      const updated = await replaceTrackAudio(track.id, file);
      setSelectedProject((prev) =>
        prev
          ? { ...prev, tracks: prev.tracks.map((t) => (t.id === updated.id ? updated : t)) }
          : prev,
      );
      setQueue((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      // The player switches to the new audio if this track is loaded
      if (nowPlaying?.track.id === updated.id) {
        const { stream_url } = await getTrackStreamUrl(updated.id);
        setNowPlaying((prev) =>
          prev && prev.track.id === updated.id
            ? { ...prev, track: updated, streamUrl: stream_url }
            : prev,
        );
      }
    } catch (err: unknown) {
      fail(`Could not replace the audio for ${track.title}`)(err);
    } finally {
      setReplacingIds((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }
  }

  function askDeleteTrack(track: TrackSummary) {
    setConfirm({
      title: `Delete ${track.title}?`,
      body: "The audio file is removed from storage. This cannot be undone.",
      confirmLabel: "Delete track",
      onConfirm: async () => {
        if (!selectedProject) return;
        try {
          await deleteTrack(track.id);
          if (nowPlaying?.track.id === track.id) setNowPlaying(null);
          await refreshProject(selectedProject.id);
          await loadLibrary(filter);
        } catch (err: unknown) {
          fail("Could not delete the track")(err);
        }
      },
    });
  }

  function pickCover(projectId: string) {
    coverTargetRef.current = projectId;
    coverInputRef.current?.click();
  }

  function applyCoverVersion(projectId: string, version: string | null) {
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, cover_version: version } : p)),
    );
    setSelectedProject((prev) =>
      prev && prev.id === projectId ? { ...prev, cover_version: version } : prev,
    );
    setNowPlaying((prev) =>
      prev && prev.projectId === projectId
        ? { ...prev, cover: { projectId, version } }
        : prev,
    );
  }

  async function handleCoverFile(file: File) {
    const projectId = coverTargetRef.current;
    coverTargetRef.current = null;
    if (!projectId) return;
    setError(null);
    setCoverBusyId(projectId);
    try {
      const image = await prepareCoverImage(file);
      const updated = await uploadProjectCover(projectId, image);
      applyCoverVersion(projectId, updated.cover_version);
    } catch (err: unknown) {
      fail("Could not set the cover")(err);
    } finally {
      setCoverBusyId(null);
    }
  }

  function askRemoveCover(project: { id: string; name: string }) {
    setConfirm({
      title: "Remove this cover?",
      body: `${project.name} goes back to its generated cover. The image is deleted.`,
      confirmLabel: "Remove cover",
      onConfirm: async () => {
        try {
          const updated = await removeProjectCover(project.id);
          applyCoverVersion(project.id, updated.cover_version);
        } catch (err: unknown) {
          fail("Could not remove the cover")(err);
        }
      },
    });
  }

  function viewCover(project: {
    id: string;
    name: string;
    cover_version: string | null;
    track_count?: number;
  }) {
    const count = project.track_count;
    setViewerTarget({
      id: project.id,
      name: project.name,
      subtitle:
        count === undefined
          ? user.display_name
          : `${user.display_name} · ${pluralize(count, "track")}`,
      cover: { projectId: project.id, version: project.cover_version },
    });
  }

  function coverMenu(project: {
    id: string;
    name: string;
    cover_version: string | null;
    track_count?: number;
  }) {
    const entries: ActionMenuEntry[] = [
      {
        label: "View cover",
        icon: <ExpandIcon size={16} />,
        onSelect: () => viewCover(project),
      },
      {
        label: project.cover_version ? "Change cover" : "Set cover",
        icon: <ImageIcon size={16} />,
        onSelect: () => pickCover(project.id),
      },
    ];
    if (project.cover_version) {
      entries.push({
        label: "Remove cover",
        icon: <XIcon size={16} />,
        onSelect: () => askRemoveCover(project),
      });
    }
    return entries;
  }

  const folderNameMap = new Map(folders.map((folder) => [folder.id, folder.name]));
  const playingIndex = nowPlaying ? queue.findIndex((t) => t.id === nowPlaying.track.id) : -1;

  function playQueueAt(index: number) {
    if (!nowPlaying?.projectId || index < 0 || index >= queue.length) return;
    void handlePlayTrack(queue[index], {
      id: nowPlaying.projectId,
      name: nowPlaying.projectName ?? "",
      tracks: queue,
      cover_version: nowPlaying.cover?.version ?? null,
    });
  }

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

  function goToFilter(next: LibraryFilter) {
    setSelectedProject(null);
    setShareOpen(false);
    setFilter(next);
  }

  function projectMenu(project: ProjectDetail): ActionMenuEntry[] {
    return [
      {
        label: "Rename",
        icon: <EditIcon size={16} />,
        onSelect: () => {
          setProjectNameDraft(project.name);
          setEditingProjectName(true);
        },
      },
      ...coverMenu(project),
      { kind: "divider" },
      { kind: "heading", label: "Move to" },
      {
        label: "Unfiled",
        icon: <InboxIcon size={16} />,
        checked: project.folder_id === null,
        onSelect: () => void handleMoveProject(project.id, null),
      },
      ...folders.map<ActionMenuEntry>((folder) => ({
        label: folder.name,
        icon: <FolderIcon size={16} />,
        checked: project.folder_id === folder.id,
        onSelect: () => void handleMoveProject(project.id, folder.id),
      })),
      { kind: "divider" },
      {
        label: "Delete project",
        icon: <TrashIcon size={16} />,
        danger: true,
        onSelect: () => askDeleteProject({ ...project, track_count: project.tracks.length }),
      },
    ];
  }

  function renderProjectPage(project: ProjectDetail) {
    const isThisProjectPlaying = nowPlaying?.projectId === project.id && isPlaying;
    const runtime = formatRuntime(project.tracks);
    const folderName = project.folder_id ? folderNameMap.get(project.folder_id) : null;

    return (
      <DropUploadZone
        projectId={project.id}
        projectName={project.name}
        onTrackUploaded={(track) => {
          setSelectedProject((prev) =>
            prev && prev.id === project.id
              ? { ...prev, tracks: [...prev.tracks, track], track_count: prev.track_count + 1 }
              : prev,
          );
          void loadLibrary(filter);
        }}
      >
        {({ pickFiles, pickFolder }) => (
          <div className="project-detail-page">
            <div className="top-crumb-bar">
              <button
                type="button"
                className="tool-btn"
                aria-label={`Back to ${currentViewTitle}`}
                title={`Back to ${currentViewTitle}`}
                onClick={() => {
                  setSelectedProject(null);
                  setShareOpen(false);
                }}
              >
                <ArrowLeftIcon size={18} />
              </button>

              <div className="crumb-right-actions">
                <button
                  type="button"
                  className="tool-btn"
                  aria-label="Share"
                  title="Share"
                  onClick={() => setShareOpen(true)}
                >
                  <LinkIcon size={18} />
                </button>
                <ActionMenu variant="tool" label="Project actions" entries={projectMenu(project)} />
              </div>
            </div>

            <section className="project-hero">
              <div className="hero-cover">
                <ProjectCover
                  id={project.id}
                  name={project.name}
                  size="lg"
                  cover={{ projectId: project.id, version: project.cover_version }}
                  busy={coverBusyId === project.id}
                  playing={isThisProjectPlaying}
                />
                <button
                  type="button"
                  className="cover-view-btn"
                  aria-label={`View ${project.name} cover`}
                  onClick={() => viewCover({ ...project, track_count: project.tracks.length })}
                />
                <button
                  type="button"
                  className="cover-edit-btn"
                  onClick={() => pickCover(project.id)}
                  disabled={coverBusyId === project.id}
                >
                  <ImageIcon size={16} />
                  {coverBusyId === project.id
                    ? "Uploading"
                    : project.cover_version
                      ? "Change cover"
                      : "Set cover"}
                </button>
              </div>

              <div className="project-hero-meta">
                {editingProjectName ? (
                  <form className="inline-edit-form hero-rename" onSubmit={handleSaveProjectName}>
                    <input
                      type="text"
                      value={projectNameDraft}
                      onChange={(e) => setProjectNameDraft(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && setEditingProjectName(false)}
                      aria-label="Project name"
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
                    <h1>{project.name}</h1>
                    <button
                      type="button"
                      className="hero-play-btn"
                      disabled={project.tracks.length === 0}
                      aria-label={isThisProjectPlaying ? "Pause" : "Play"}
                      onClick={() => {
                        if (nowPlaying?.projectId === project.id) {
                          playerControls.current?.toggle();
                        } else if (project.tracks.length > 0) {
                          void handlePlayTrack(project.tracks[0], project);
                        }
                      }}
                    >
                      {isThisProjectPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
                    </button>
                  </div>
                )}

                <p className="meta-line">
                  {user.display_name} · {pluralize(project.tracks.length, "track")}
                  {runtime ? ` · ${runtime}` : ""}
                </p>

                {project.description && <p className="hero-description">{project.description}</p>}

                <div className="hero-actions">
                  <button type="button" className="pill-secondary-btn" onClick={pickFiles}>
                    <UploadIcon size={16} />
                    Add files
                  </button>
                  <button
                    type="button"
                    className="pill-secondary-btn"
                    onClick={() => setShareOpen(true)}
                  >
                    <LinkIcon size={16} />
                    {project.is_shared ? "Shared" : "Share"}
                  </button>
                  <span className="hero-place">
                    {folderName ? <FolderIcon size={16} /> : <InboxIcon size={16} />}
                    {folderName ?? "Unfiled"}
                  </span>
                </div>
              </div>
            </section>

            {project.tracks.length === 0 ? (
              <div className="empty-drop">
                <UploadIcon size={20} />
                <h3>Drop audio here</h3>
                <p>Files or a whole folder. MP3, WAV, FLAC, AIFF, M4A, AAC, OGG and OPUS</p>
                <div className="empty-drop-actions">
                  <button type="button" className="pill-primary-btn" onClick={pickFiles}>
                    Choose files
                  </button>
                  <button type="button" className="pill-ghost-btn" onClick={pickFolder}>
                    <FolderInputIcon size={16} />
                    Choose a folder
                  </button>
                </div>
              </div>
            ) : (
              <TrackList
                tracks={project.tracks}
                activeTrackId={nowPlaying?.track.id ?? null}
                isPlaying={isPlaying}
                onPlay={(track) => void handlePlayTrack(track, project)}
                onRename={handleRenameTrack}
                onReorder={(next) => void handleReorderTracks(project.id, next)}
                busyIds={replacingIds}
                menuFor={(track, startRename) => [
                  { label: "Rename", icon: <EditIcon size={16} />, onSelect: startRename },
                  {
                    label: "Replace audio file",
                    icon: <UploadIcon size={16} />,
                    onSelect: () => pickReplacementAudio(track),
                  },
                  { kind: "divider" },
                  {
                    label: "Delete track",
                    icon: <TrashIcon size={16} />,
                    danger: true,
                    onSelect: () => askDeleteTrack(track),
                  },
                ]}
              />
            )}
          </div>
        )}
      </DropUploadZone>
    );
  }

  return (
    <div className={nowPlaying ? "app-frame has-player" : "app-frame"}>
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <BrandMark />
          <span
            className="status-dot-mini"
            title={apiOnline ? "Server online" : "Server offline"}
            data-online={apiOnline}
          />
        </div>

        <nav className="sidebar-nav" aria-label="Library">
          <button
            type="button"
            className={!selectedProject && filter.kind === "all" ? "rail-item active" : "rail-item"}
            onClick={() => goToFilter({ kind: "all" })}
          >
            <DiscIcon size={16} />
            <span>All projects</span>
          </button>
          <button
            type="button"
            className={
              !selectedProject && filter.kind === "unfiled" ? "rail-item active" : "rail-item"
            }
            onClick={() => goToFilter({ kind: "unfiled" })}
          >
            <InboxIcon size={16} />
            <span>Unfiled</span>
          </button>
        </nav>

        <div className="sidebar-nav sidebar-folders">
          <div className="sidebar-section-head">
            <span className="sidebar-section-label">Folders</span>
            <button
              type="button"
              className="icon-ghost-btn"
              title="New folder"
              aria-label="New folder"
              onClick={() => setNewFolderModalOpen(true)}
            >
              <PlusIcon size={16} />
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
                    onClick={() => goToFilter({ kind: "folder", folderId: folder.id })}
                    title={parentName ? `${parentName} / ${folder.name}` : folder.name}
                  >
                    <FolderIcon size={16} />
                    <span className="truncate-text">{folder.name}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-ghost-btn folder-del"
                    title="Delete folder"
                    aria-label={`Delete folder ${folder.name}`}
                    onClick={() => askDeleteFolder(folder)}
                  >
                    <TrashIcon size={16} />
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
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="icon-ghost-btn"
              aria-label="Dismiss"
              onClick={() => setError(null)}
            >
              <XIcon size={16} />
            </button>
          </div>
        )}

        {selectedProject ? (
          renderProjectPage(selectedProject)
        ) : (
          <div className="library-home">
            <header className="library-topbar">
              <h1>{currentViewTitle}</h1>

              <div className="topbar-controls">
                <label className="search-input-wrap">
                  <SearchIcon size={16} />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search"
                    aria-label="Search projects"
                  />
                </label>
                <button
                  type="button"
                  className="pill-primary-btn"
                  onClick={() => setNewProjectModalOpen(true)}
                >
                  <PlusIcon size={16} />
                  New project
                </button>
              </div>
            </header>

            {loading ? (
              <div className="empty-state-box">
                <p>Loading</p>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="empty-state-box">
                <h3>{searchQuery ? "No matching projects" : "No projects yet"}</h3>
                <p>
                  {searchQuery
                    ? "Try another name"
                    : "A project holds the versions of one song or tape. Create one, then drop audio into it"}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    className="pill-primary-btn"
                    onClick={() => setNewProjectModalOpen(true)}
                  >
                    <PlusIcon size={16} />
                    New project
                  </button>
                )}
              </div>
            ) : (
              <div className="album-grid">
                {filteredProjects.map((project) => {
                  const isTilePlaying = nowPlaying?.projectId === project.id && isPlaying;
                  return (
                    <article
                      key={project.id}
                      className="album-tile"
                      tabIndex={0}
                      onClick={() => void handleOpenProject(project.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && e.target === e.currentTarget) {
                          void handleOpenProject(project.id);
                        }
                      }}
                    >
                      <div className="album-tile-art">
                        <ProjectCover
                          id={project.id}
                          name={project.name}
                          size="md"
                          cover={{ projectId: project.id, version: project.cover_version }}
                          busy={coverBusyId === project.id}
                          playing={isTilePlaying}
                          onPlayClick={
                            project.track_count > 0
                              ? () => {
                                  if (nowPlaying?.projectId === project.id) {
                                    playerControls.current?.toggle();
                                  } else {
                                    void handleQuickPlayProject(project);
                                  }
                                }
                              : undefined
                          }
                        />
                      </div>

                      <div className="album-tile-info">
                        <div className="album-tile-row">
                          <strong className="truncate-text">{project.name}</strong>
                          <ActionMenu
                            label={`More actions for ${project.name}`}
                            entries={[
                              ...coverMenu(project),
                              { kind: "divider" },
                              {
                                label: "Delete project",
                                icon: <TrashIcon size={16} />,
                                danger: true,
                                onSelect: () => askDeleteProject(project),
                              },
                            ]}
                          />
                        </div>
                        <span className="meta-line truncate-text">
                          {pluralize(project.track_count, "track")}
                          {project.is_shared ? " · Shared" : ""}
                          {project.description ? ` · ${project.description}` : ""}
                        </span>
                      </div>
                    </article>
                  );
                })}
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
            void refreshProject(selectedProject.id);
            void loadLibrary(filter);
          }}
        />
      )}

      {newProjectModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewProjectModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <h3>New project</h3>
              <button
                type="button"
                className="icon-circle-btn"
                aria-label="Close"
                onClick={() => setNewProjectModalOpen(false)}
              >
                <XIcon size={16} />
              </button>
            </div>
            <form className="auth-form" onSubmit={handleCreateProject}>
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Late Night Tape"
                  autoFocus
                  required
                  maxLength={200}
                />
              </label>
              <label className="field">
                <span>Notes, optional</span>
                <input
                  type="text"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder="124 BPM · rough mixes"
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
              <h3>New folder</h3>
              <button
                type="button"
                className="icon-circle-btn"
                aria-label="Close"
                onClick={() => setNewFolderModalOpen(false)}
              >
                <XIcon size={16} />
              </button>
            </div>
            <form className="auth-form" onSubmit={handleCreateFolder}>
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="2026 album demos"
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

      <ConfirmDialog request={confirm} onClose={closeConfirm} />
      <CoverViewer target={viewerTarget} onClose={closeViewer} />

      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.m4a,.aiff,.aif,.ogg"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleReplaceAudio(file);
          else audioTargetRef.current = null;
        }}
      />

      <input
        ref={coverInputRef}
        type="file"
        accept={COVER_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleCoverFile(file);
          else coverTargetRef.current = null;
        }}
      />

      <AudioPlayerBar
        current={nowPlaying}
        controlRef={playerControls}
        onPlayingChange={setIsPlaying}
        hasPrev={playingIndex > 0}
        hasNext={playingIndex >= 0 && playingIndex < queue.length - 1}
        onPrev={() => playQueueAt(playingIndex - 1)}
        onNext={() => playQueueAt(playingIndex + 1)}
      />
    </div>
  );
}
