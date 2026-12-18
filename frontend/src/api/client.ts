const TOKEN_STORAGE_KEY = "demos_vault_access_token";

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface HealthPayload {
  status: string;
  service: string;
  environment: string;
}

export interface Folder {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface TrackSummary {
  id: string;
  project_id: string;
  title: string;
  duration_seconds: number | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  position: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectSummary {
  id: string;
  owner_id: string;
  folder_id: string | null;
  name: string;
  description: string | null;
  track_count: number;
  is_shared: boolean;
  cover_version: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectDetail extends ProjectSummary {
  tracks: TrackSummary[];
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api/v1${path}`, { ...init, headers });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: string | Array<{ msg?: string }> };
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        message = data.detail[0].msg;
      }
    } catch {
      // Ignore JSON parse failures on non-JSON error responses
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function getHealth(): Promise<HealthPayload> {
  return apiRequest<HealthPayload>("/health");
}

export function register(payload: {
  email: string;
  password: string;
  display_name: string;
}): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(payload: { email: string; password: string }): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getMe(): Promise<User> {
  return apiRequest<User>("/auth/me");
}

export function listFolders(): Promise<Folder[]> {
  return apiRequest<Folder[]>("/folders");
}

export function createFolder(payload: {
  name: string;
  parent_id?: string | null;
}): Promise<Folder> {
  return apiRequest<Folder>("/folders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateFolder(
  folderId: string,
  payload: { name?: string; parent_id?: string | null; clear_parent?: boolean },
): Promise<Folder> {
  return apiRequest<Folder>(`/folders/${folderId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteFolder(folderId: string): Promise<void> {
  return apiRequest<void>(`/folders/${folderId}`, { method: "DELETE" });
}

export function listProjects(params?: {
  folder_id?: string;
  unfiled?: boolean;
}): Promise<ProjectSummary[]> {
  const search = new URLSearchParams();
  if (params?.folder_id) search.set("folder_id", params.folder_id);
  if (params?.unfiled) search.set("unfiled", "true");
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return apiRequest<ProjectSummary[]>(`/projects${suffix}`);
}

export function createProject(payload: {
  name: string;
  description?: string;
  folder_id?: string | null;
}): Promise<ProjectSummary> {
  return apiRequest<ProjectSummary>("/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getProjectDetail(projectId: string): Promise<ProjectDetail> {
  return apiRequest<ProjectDetail>(`/projects/${projectId}`);
}

export function updateProject(
  projectId: string,
  payload: {
    name?: string;
    description?: string;
    folder_id?: string | null;
    clear_folder?: boolean;
  },
): Promise<ProjectSummary> {
  return apiRequest<ProjectSummary>(`/projects/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteProject(projectId: string): Promise<void> {
  return apiRequest<void>(`/projects/${projectId}`, { method: "DELETE" });
}

export function uploadTrackWithProgress(
  projectId: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<TrackSummary> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1/projects/${projectId}/tracks/upload`);
    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText) as TrackSummary);
        return;
      }
      let message = `Upload failed (${xhr.status})`;
      try {
        const parsed = JSON.parse(xhr.responseText) as { detail?: string };
        if (parsed.detail) message = parsed.detail;
      } catch {
        // ignore
      }
      reject(new Error(message));
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));

    const formData = new FormData();
    formData.append("file", file);
    xhr.send(formData);
  });
}

export function uploadProjectCover(projectId: string, file: Blob): Promise<ProjectSummary> {
  const form = new FormData();
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  form.append("file", file, `cover.${extension}`);
  return apiRequest<ProjectSummary>(`/projects/${projectId}/cover`, { method: "PUT", body: form });
}

export function removeProjectCover(projectId: string): Promise<ProjectSummary> {
  return apiRequest<ProjectSummary>(`/projects/${projectId}/cover`, { method: "DELETE" });
}

/** Fetch an owner-only cover with the auth header and return a blob URL for <img>. */
export async function fetchProjectCoverUrl(projectId: string, version: string): Promise<string> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(
    `/api/v1/projects/${projectId}/cover?v=${encodeURIComponent(version)}`,
    { headers },
  );
  if (!response.ok) throw new Error(`Cover unavailable (${response.status})`);
  return URL.createObjectURL(await response.blob());
}

export function sharedCoverUrl(token: string, version: string): string {
  return `/api/v1/share/${encodeURIComponent(token)}/cover?v=${encodeURIComponent(version)}`;
}

export function getTrackStreamUrl(trackId: string): Promise<{ stream_url: string }> {
  return apiRequest<{ stream_url: string }>(`/tracks/${trackId}/stream-token`, {
    method: "POST",
  });
}

export function getTrackWaveform(trackId: string): Promise<{ peaks: number[] }> {
  return apiRequest<{ peaks: number[] }>(`/tracks/${trackId}/waveform`);
}

export function getSharedTrackWaveform(
  token: string,
  trackId: string,
): Promise<{ peaks: number[] }> {
  return apiRequest<{ peaks: number[] }>(
    `/share/${encodeURIComponent(token)}/tracks/${trackId}/waveform`,
  );
}

export function replaceTrackAudio(trackId: string, file: File): Promise<TrackSummary> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<TrackSummary>(`/tracks/${trackId}/audio`, { method: "PUT", body: form });
}

export function reorderTracks(projectId: string, trackIds: string[]): Promise<TrackSummary[]> {
  return apiRequest<TrackSummary[]>(`/projects/${projectId}/tracks/order`, {
    method: "PUT",
    body: JSON.stringify({ track_ids: trackIds }),
  });
}

export function updateTrack(
  trackId: string,
  payload: { title?: string; position?: number },
): Promise<TrackSummary> {
  return apiRequest<TrackSummary>(`/tracks/${trackId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export interface ShareLinkSummary {
  id: string;
  project_id: string;
  label: string | null;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface ShareLinkCreated extends ShareLinkSummary {
  share_token: string;
  share_url: string;
}

export interface SharedProject {
  id: string;
  name: string;
  description: string | null;
  owner_display_name: string;
  cover_version: string | null;
  tracks: TrackSummary[];
}

export interface ListenActivityItem {
  id: number;
  track_id: string;
  track_title: string;
  listener_display: string;
  share_link_label: string | null;
  played_at: string;
}

export function deleteTrack(trackId: string): Promise<void> {
  return apiRequest<void>(`/tracks/${trackId}`, { method: "DELETE" });
}

export function createShareLink(
  projectId: string,
  payload: { label?: string; expires_in_hours?: number },
): Promise<ShareLinkCreated> {
  return apiRequest<ShareLinkCreated>(`/projects/${projectId}/share-links`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listShareLinks(projectId: string): Promise<ShareLinkSummary[]> {
  return apiRequest<ShareLinkSummary[]>(`/projects/${projectId}/share-links`);
}

export function setShareLinkActive(linkId: string, isActive: boolean): Promise<ShareLinkSummary> {
  return apiRequest<ShareLinkSummary>(`/share-links/${linkId}`, {
    method: "PATCH",
    body: JSON.stringify({ is_active: isActive }),
  });
}

export function deleteShareLink(linkId: string): Promise<void> {
  return apiRequest<void>(`/share-links/${linkId}`, { method: "DELETE" });
}

export function getProjectActivity(projectId: string): Promise<ListenActivityItem[]> {
  return apiRequest<ListenActivityItem[]>(`/projects/${projectId}/activity`);
}

export function getSharedProject(token: string): Promise<SharedProject> {
  return apiRequest<SharedProject>(`/share/${encodeURIComponent(token)}`);
}

export function recordSharedListen(
  token: string,
  trackId: string,
  listenerName?: string,
): Promise<{ listen_event_id: number }> {
  return apiRequest<{ listen_event_id: number }>(
    `/share/${encodeURIComponent(token)}/tracks/${trackId}/listen`,
    {
      method: "POST",
      body: JSON.stringify({ listener_name: listenerName || null }),
    },
  );
}
