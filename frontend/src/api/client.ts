export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

const base = import.meta.env.VITE_API_BASE_URL || '/api';
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Request failed. Please try again.', response.status);
  return data as T;
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export type User = { id: string; name: string; email: string; role: 'ADMIN' | 'STUDENT' };
export type Page<T> = { items: T[]; page: number; limit: number; hasMore: boolean };
export type Exam = {
  id: string; title: string; description: string; duration_minutes: number;
  total_marks: string; passing_marks: string; starts_at: string | null; ends_at: string | null;
  status?: string; question_count: number; attempt_count?: number; attempt_id?: string | null; attempt_status?: string | null;
};
export type Option = { id: string; label: string; isCorrect?: boolean; position?: number };
export type Question = { id: string; prompt: string; position?: number; options: Option[]; selected_option_id?: string | null };
export type Result = { id: string; examId: string; examTitle: string; score: string | null; totalMarks: string | null; passed: boolean | null; status: string; submittedAt: string | null; submitReason: string | null };
