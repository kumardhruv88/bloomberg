/** Voice agent: POST /v1/voice/session and /v1/voice/tool (services/api/.../routers/voice.py). */

import { fetchAwake } from './wake';
import { API_BASE, ApiError } from './client';

export interface VoiceSession {
  /** Single-use ephemeral token; the setup it carries is locked by the server. */
  token: string;
  ws_url: string;
  model: string;
  language: string;
  voice: string;
  expires_at: string;
  tools: string[];
}

export interface VoiceToolResult {
  result?: unknown;
  error?: string;
  source?: string | null;
  as_of?: string | null;
  label?: string;
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetchAwake(API_BASE, `${API_BASE}${path}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const problem = (await res.json()) as { detail?: unknown; title?: string };
      detail = typeof problem.detail === 'string' ? problem.detail : (problem.title ?? detail);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export async function createVoiceSession(
  language: string,
  voice: string,
  signal?: AbortSignal,
): Promise<VoiceSession> {
  const body = await post<{ data: VoiceSession }>('/voice/session', { language, voice }, signal);
  return body.data;
}

export function runVoiceTool(name: string, args: unknown): Promise<VoiceToolResult> {
  return post<VoiceToolResult>('/voice/tool', { name, args });
}

export const VOICE_LANGUAGES = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'hi-IN', label: 'हिन्दी Hindi' },
  { value: 'bn-IN', label: 'বাংলা Bengali' },
  { value: 'ta-IN', label: 'தமிழ் Tamil' },
  { value: 'te-IN', label: 'తెలుగు Telugu' },
  { value: 'mr-IN', label: 'मराठी Marathi' },
  { value: 'gu-IN', label: 'ગુજરાતી Gujarati' },
  { value: 'kn-IN', label: 'ಕನ್ನಡ Kannada' },
  { value: 'ml-IN', label: 'മലയാളം Malayalam' },
  { value: 'pa-IN', label: 'ਪੰਜਾਬੀ Punjabi' },
  { value: 'ur-IN', label: 'اردو Urdu' },
  { value: 'es-ES', label: 'Español' },
  { value: 'fr-FR', label: 'Français' },
  { value: 'de-DE', label: 'Deutsch' },
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'ja-JP', label: '日本語 Japanese' },
  { value: 'ko-KR', label: '한국어 Korean' },
  { value: 'zh-CN', label: '中文 Mandarin' },
  { value: 'ar-XA', label: 'العربية Arabic' },
  { value: 'id-ID', label: 'Bahasa Indonesia' },
  { value: 'ru-RU', label: 'Русский Russian' },
] as const;

export const VOICE_NAMES = ['Kore', 'Puck', 'Charon', 'Aoede', 'Fenrir', 'Leda', 'Orus', 'Zephyr'];
