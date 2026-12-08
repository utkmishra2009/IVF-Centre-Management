/* Learning progress per demo user, persisted in localStorage. */
import { useEffect, useState } from 'react';

export interface Progress {
  lessons: Record<string, { status: 'in-progress' | 'completed'; at: string; section: number }>;
  quizzes: Record<string, { best: number; last: number; total: number; attempts: number; passed: boolean; at: string }>;
  flows: Record<string, { completedAt: string; mode?: string }>;
  recent: string[];
  bookmarks: string[];
}

const EMPTY: Progress = { lessons: {}, quizzes: {}, flows: {}, recent: [], bookmarks: [] };
const key = (userId: string) => `sofscript-academy:${userId}`;
const EVT = 'academy-progress';

export function readProgress(userId: string): Progress {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

function write(userId: string, p: Progress) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(p));
  } catch {
    /* storage unavailable — progress lives for this session only */
  }
  window.dispatchEvent(new CustomEvent(EVT));
}

export function updateProgress(userId: string, fn: (p: Progress) => Progress) {
  write(userId, fn(readProgress(userId)));
}

export function touchLesson(userId: string, lessonId: string, section: number, completed = false) {
  updateProgress(userId, (p) => {
    const prev = p.lessons[lessonId];
    const status = completed || prev?.status === 'completed' ? 'completed' : 'in-progress';
    return {
      ...p,
      lessons: { ...p.lessons, [lessonId]: { status, at: new Date().toISOString(), section: Math.max(section, prev?.section ?? 0) } },
      recent: [lessonId, ...p.recent.filter((r) => r !== lessonId)].slice(0, 6),
    };
  });
}

export function recordQuiz(userId: string, quizId: string, score: number, total: number) {
  updateProgress(userId, (p) => {
    const prev = p.quizzes[quizId];
    const passed = score / total >= 0.6;
    return { ...p, quizzes: { ...p.quizzes, [quizId]: { best: Math.max(score, prev?.best ?? 0), last: score, total, attempts: (prev?.attempts ?? 0) + 1, passed: passed || !!prev?.passed, at: new Date().toISOString() } } };
  });
}

export function recordFlow(userId: string, flowId: string, mode?: string) {
  updateProgress(userId, (p) => ({ ...p, flows: { ...p.flows, [flowId]: { completedAt: new Date().toISOString(), mode } } }));
}

export function toggleBookmark(userId: string, lessonId: string) {
  updateProgress(userId, (p) => ({ ...p, bookmarks: p.bookmarks.includes(lessonId) ? p.bookmarks.filter((b) => b !== lessonId) : [...p.bookmarks, lessonId] }));
}

export function resetProgress(userId: string) {
  write(userId, { ...EMPTY });
}

export function useProgress(userId: string | undefined): Progress {
  const [p, setP] = useState<Progress>(() => (userId ? readProgress(userId) : EMPTY));
  useEffect(() => {
    if (!userId) return;
    setP(readProgress(userId));
    const h = () => setP(readProgress(userId));
    window.addEventListener(EVT, h);
    window.addEventListener('storage', h);
    return () => {
      window.removeEventListener(EVT, h);
      window.removeEventListener('storage', h);
    };
  }, [userId]);
  return p;
}
