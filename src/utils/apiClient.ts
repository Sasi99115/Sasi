export interface UploadPayload {
  originalFilename: string;
  mimeType: string;
  base64Data: string;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.xlsx',
  '.xls',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
]);

let onUnauthorizedCallback: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  url: string,
  token?: string | null,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    signal?: AbortSignal;
  },
): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let serializedBody: string | undefined;
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    method: options?.method ?? 'GET',
    headers,
    body: serializedBody,
    signal: options?.signal,
  });

  if (res.status === 401 && token) {
    onUnauthorizedCallback?.();
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const message =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Request failed with HTTP ${res.status}`;
    throw new ApiError(message, res.status, parsed);
  }

  return parsed as T;
}

export async function fileToUploadPayload(file: File): Promise<UploadPayload> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File "${file.name}" exceeds the 15 MB upload limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
    );
  }

  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format "${ext || 'unknown'}". Allowed formats: .pdf, .xlsx, .xls, .csv, .png, .jpg, .jpeg`,
    );
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Failed to encode file data.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });

  return {
    originalFilename: file.name,
    mimeType: file.type || 'application/octet-stream',
    base64Data,
  };
}

export async function fetchProtectedFileBlobUrl(
  storedName: string,
  token?: string | null,
  originalName?: string,
): Promise<{ blobUrl: string; mimeType: string }> {
  const qs = originalName ? `?name=${encodeURIComponent(originalName)}` : '';
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api/files/${encodeURIComponent(storedName)}${qs}`, {
    headers,
  });
  if (res.status === 401 && token) {
    onUnauthorizedCallback?.();
  }
  if (!res.ok) {
    throw new Error(`Unable to open file (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, mimeType: blob.type || 'application/octet-stream' };
}

export async function downloadProtectedFile(
  storedName: string,
  token?: string | null,
  originalName?: string,
): Promise<void> {
  const nameParam = encodeURIComponent(originalName || storedName);
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(
    `/api/files/${encodeURIComponent(storedName)}?name=${nameParam}&download=1`,
    {
      headers,
    },
  );
  if (res.status === 401 && token) {
    onUnauthorizedCallback?.();
  }
  if (!res.ok) {
    throw new Error(`Unable to download file (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = originalName || storedName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
