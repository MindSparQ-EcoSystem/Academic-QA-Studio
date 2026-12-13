import { getFreshIdToken } from './firebase';
import { ByokSettings } from '../types';

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  byok?: ByokSettings
): Promise<T> {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error('Please sign in with Google to access your private thesis workspace.');
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (byok && byok.provider !== 'managed' && byok.apiKey.trim()) {
    headers.set('x-byok-provider', byok.provider);
    headers.set('x-byok-key', byok.apiKey.trim());
    if (byok.model.trim()) {
      headers.set('x-byok-model', byok.model.trim());
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) errMsg = payload.error;
    } catch {
      // non-json error body
    }
    throw new Error(errMsg);
  }

  return (await response.json()) as T;
}

export async function downloadProtectedFile(url: string, fallbackFileName: string) {
  const token = await getFreshIdToken();
  if (!token) throw new Error('Sign in required to download document.');

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`Export failed (${response.status})`);
  }

  const blob = await response.blob();
  const contentDisposition = response.headers.get('Content-Disposition') || '';
  const match = contentDisposition.match(/filename="([^"]+)"/);
  const fileName = match?.[1] || fallbackFileName;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
