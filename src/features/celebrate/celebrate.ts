// Celebrations: which moment plays which scene, the words in each language, and the
// small "already shown" memory so a once-only scene does not repeat.
import { safeStorage } from '@/lib/safeStorage';
import { EXAM_DATE_KEY, saveExamDate } from './examDateSync';

export type CelebrationKind = 'passed' | 'failed' | 'final' | 'q200' | 'q1200' | 'examday' | 'alllessons';

export interface CelebrationRequest {
  kind: CelebrationKind;
  value: number;
}

const EVENT = 'pravaon:celebrate';

/**
 * Results now carry their own celebration (ResultStage on each result screen). Only the moments that
 * have no screen of their own, the exam day and all lessons done, are shown over the app by
 * CelebrationHost.
 */
const HOST_KINDS: CelebrationKind[] = ['examday', 'alllessons'];

/** Ask the app to play a celebration over the current screen. */
export function celebrate(kind: CelebrationKind, value = 0): void {
  if (typeof window === 'undefined' || !HOST_KINDS.includes(kind)) return;
  window.dispatchEvent(new CustomEvent<CelebrationRequest>(EVENT, { detail: { kind, value: Math.round(value) } }));
}

export function onCelebrate(handler: (r: CelebrationRequest) => void): () => void {
  const fn = (e: Event) => handler((e as CustomEvent<CelebrationRequest>).detail);
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

// ---- once-only scenes
const ALL_DONE_KEY = 'celebrated_all_lessons';
const EXAM_SHOWN_KEY = 'exam_day_shown';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** All lessons reached 100%: play once per device. */
export function celebrateAllLessonsOnce(): void {
  if (safeStorage.getItem(ALL_DONE_KEY)) return;
  safeStorage.setItem(ALL_DONE_KEY, '1');
  celebrate('alllessons', 100);
}

export function getExamDate(): string {
  return safeStorage.getItem(EXAM_DATE_KEY) ?? '';
}

// Saved on the server too, so the date follows the student to every device.
export function setExamDate(date: string): void {
  saveExamDate(date);
}

/** On the exam day, the first time the app is opened: wish good luck. */
export function celebrateExamDayIfDue(): void {
  const d = getExamDate();
  if (!d || d !== today() || safeStorage.getItem(EXAM_SHOWN_KEY) === d) return;
  safeStorage.setItem(EXAM_SHOWN_KEY, d);
  celebrate('examday');
}
