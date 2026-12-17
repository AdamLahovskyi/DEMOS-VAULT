interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  file(successCallback: (file: File) => void, errorCallback?: (err: unknown) => void): void;
}

interface FileSystemDirectoryReaderLike {
  readEntries(
    successCallback: (entries: FileSystemEntryLike[]) => void,
    errorCallback?: (err: unknown) => void,
  ): void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  createReader(): FileSystemDirectoryReaderLike;
}

function readAllDirectoryEntries(reader: FileSystemDirectoryReaderLike): Promise<FileSystemEntryLike[]> {
  return new Promise((resolve, reject) => {
    const collected: FileSystemEntryLike[] = [];
    function readNextBatch() {
      reader.readEntries((entries) => {
        if (entries.length === 0) {
          resolve(collected);
          return;
        }
        collected.push(...entries);
        readNextBatch();
      }, reject);
    }
    readNextBatch();
  });
}

async function traverseEntry(entry: FileSystemEntryLike): Promise<File[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntryLike;
    return new Promise((resolve, reject) => {
      fileEntry.file((file) => resolve([file]), reject);
    });
  }

  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntryLike;
    const entries = await readAllDirectoryEntries(dirEntry.createReader());
    const nested = await Promise.all(entries.map((child) => traverseEntry(child)));
    return nested.flat();
  }

  return [];
}

/** Extract files from a DataTransfer drop event, supporting both files and desktop folders. */
export async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === "function"
        ? (item.webkitGetAsEntry() as FileSystemEntryLike | null)
        : null,
    )
    .filter((entry): entry is FileSystemEntryLike => entry !== null);

  if (entries.length > 0) {
    const groups = await Promise.all(entries.map((entry) => traverseEntry(entry)));
    return groups.flat();
  }

  return Array.from(dataTransfer.files ?? []);
}
