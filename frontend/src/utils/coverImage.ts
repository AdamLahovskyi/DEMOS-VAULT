import { useEffect, useState } from "react";

import { fetchProjectCoverUrl, sharedCoverUrl } from "../api/client";

/** Where a project's custom cover can be loaded from. */
export interface CoverSource {
  projectId: string;
  version: string | null;
  /** Set on the public share page, where covers are read through the link */
  shareToken?: string;
}

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_EDGE = 1600;
const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export const COVER_ACCEPT = ACCEPTED_TYPES.join(",");

const ownerCoverCache = new Map<string, Promise<string>>();

/** Resolve a cover to an <img> URL, or null for the generated tape-box art. */
export function useCoverUrl(source: CoverSource | null | undefined): string | null {
  const projectId = source?.projectId;
  const version = source?.version ?? null;
  const shareToken = source?.shareToken;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId || !version) {
      setUrl(null);
      return;
    }
    if (shareToken) {
      setUrl(sharedCoverUrl(shareToken, version));
      return;
    }
    const key = `${projectId}:${version}`;
    let pending = ownerCoverCache.get(key);
    if (!pending) {
      pending = fetchProjectCoverUrl(projectId, version);
      ownerCoverCache.set(key, pending);
      pending.catch(() => ownerCoverCache.delete(key));
    }
    let cancelled = false;
    pending
      .then((value) => {
        if (!cancelled) setUrl(value);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, version, shareToken]);

  return url;
}

/**
 * Check a picked image and shrink it to at most 1600px on its longest edge, so a
 * 12 MB phone photo uploads as a few hundred KB. Small images are sent untouched.
 */
export async function prepareCoverImage(file: File): Promise<Blob> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new Error("Choose a JPEG, PNG or WebP image");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("That image is larger than 40 MB");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= MAX_EDGE && file.size <= 2 * 1024 * 1024) return file;

    const scale = Math.min(1, MAX_EDGE / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.88),
    );
    if (blob && blob.type === "image/webp") return blob;
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88),
    );
    return jpeg ?? file;
  } finally {
    bitmap.close();
  }
}
