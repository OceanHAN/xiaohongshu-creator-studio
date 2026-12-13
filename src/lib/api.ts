import type {
  AppConfig,
  CreatorNoteSample,
  CreatorProfile,
  NoteDraft,
  TopicSuggestion,
} from '../../shared/types';

export interface XhsAccountInfo {
  nickname: string;
  redId: string;
  userId: string;
  profileUrl: string;
}

export interface XhsSessionStatus {
  hasChrome: boolean;
  loggedIn: boolean;
  lastLoginAt: string | null;
  profileExists: boolean;
  account: XhsAccountInfo | null;
}

export interface ClientConfigResponse extends AppConfig {
  text: AppConfig['text'] & { hasKey: boolean; maskedKey: string };
  image: AppConfig['image'] & { hasKey: boolean; maskedKey: string };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const api = {
  getConfig: () => request<ClientConfigResponse>('/api/config'),
  saveConfig: (payload: Partial<AppConfig>) =>
    request<{
      ok: boolean;
      updatedAt: string;
      textHasKey: boolean;
      textMaskedKey: string;
      imageHasKey: boolean;
      imageMaskedKey: string;
    }>('/api/config', { method: 'PUT', body: JSON.stringify(payload) }),
  testText: (payload: Partial<AppConfig>) =>
    request<{ ok: boolean; latencyMs: number; message: string }>('/api/config/test-text', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testImage: (payload: Partial<AppConfig>) =>
    request<{ ok: boolean; latencyMs: number; previewDataUrl: string; message: string }>(
      '/api/config/test-image',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  testMcp: (mcpEndpoint: string) =>
    request<{ ok: boolean; status: number; message: string }>('/api/config/test-mcp', {
      method: 'POST',
      body: JSON.stringify({ mcpEndpoint }),
    }),

  getCreators: () => request<CreatorProfile[]>('/api/creators'),
  createCreator: (payload: Partial<CreatorProfile>) =>
    request<CreatorProfile>('/api/creators', { method: 'POST', body: JSON.stringify(payload) }),
  updateCreator: (id: string, payload: Partial<CreatorProfile>) =>
    request<CreatorProfile>(`/api/creators/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCreator: (id: string) =>
    request<{ ok: boolean }>(`/api/creators/${id}`, { method: 'DELETE' }),
  addCreatorNote: (creatorId: string, payload: Partial<CreatorNoteSample>) =>
    request<CreatorProfile>(`/api/creators/${creatorId}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCreatorNote: (creatorId: string, noteId: string) =>
    request<CreatorProfile>(`/api/creators/${creatorId}/notes/${noteId}`, {
      method: 'DELETE',
    }),
  extractUrl: (url: string) =>
    request<{ ok: boolean; title?: string; content?: string; message?: string; needsManualPaste?: boolean }>(
      '/api/extract-url',
      { method: 'POST', body: JSON.stringify({ url }) }
    ),
  getXhsSession: () => request<XhsSessionStatus>('/api/xhs/session'),
  openXhsLogin: () =>
    request<{ ok: boolean; loggedIn: boolean; account: XhsAccountInfo | null; message: string }>(
      '/api/xhs/login',
      { method: 'POST' }
    ),
  logoutXhs: () =>
    request<{ ok: boolean; message: string }>('/api/xhs/logout', { method: 'POST' }),
  publishDraftBrowser: (
    draftId: string,
    payload: { renderedImagesBase64: string[]; autoClickPublish: boolean }
  ) =>
    request<{ ok: boolean; published: boolean; message: string; draft: NoteDraft }>(
      `/api/drafts/${draftId}/publish-browser`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  autoSyncCreator: (creatorId: string, opts?: { maxNotes?: number; autoAnalyze?: boolean }) =>
    request<{
      ok: boolean;
      creator: CreatorProfile;
      fetchedCount: number;
      addedCount: number;
      analyzed: boolean;
      needsLogin?: boolean;
      message: string;
    }>(`/api/creators/${creatorId}/auto-sync`, {
      method: 'POST',
      body: JSON.stringify(opts || { maxNotes: 6, autoAnalyze: true }),
    }),
  analyzeCreator: (creatorId: string) =>
    request<CreatorProfile>(`/api/creators/${creatorId}/analyze`, { method: 'POST' }),
  suggestTopics: (creatorId: string) =>
    request<{ suggestions: TopicSuggestion[] }>(`/api/creators/${creatorId}/suggest-topics`, {
      method: 'POST',
    }),

  getDrafts: () => request<NoteDraft[]>('/api/drafts'),
  generateDraft: (payload: {
    creatorId: string;
    topic: string;
    angle?: string;
    upgradeStrategies: string[];
    slideCount: number;
    targetWords: number;
    extraNotes?: string;
  }) => request<NoteDraft>('/api/drafts/generate', { method: 'POST', body: JSON.stringify(payload) }),
  updateDraft: (id: string, payload: Partial<NoteDraft>) =>
    request<NoteDraft>(`/api/drafts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDraft: (id: string) =>
    request<{ ok: boolean }>(`/api/drafts/${id}`, { method: 'DELETE' }),
  generateSlideImage: (draftId: string, slideId: string, prompt?: string) =>
    request<NoteDraft>(`/api/drafts/${draftId}/slides/${slideId}/generate-image`, {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
  publishDraft: (draftId: string, mode: 'mcp' | 'mark-published') =>
    request<{ ok: boolean; draft: NoteDraft; raw?: string }>(`/api/drafts/${draftId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),
};
