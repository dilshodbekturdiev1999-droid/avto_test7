// The practice opponent. A "bot" is shown to the student as an ordinary player with a
// human name. It answers 80% of the questions correctly, always (never humiliates a
// student), keeps pace with the student, and sometimes sends stickers.

const FIRST = [
  'Azizbek', 'Malika', 'Jasur', 'Dilnoza', 'Sardor', 'Madina', 'Bekzod', 'Nodira', 'Otabek', 'Shahzoda',
  'Rustam', 'Gulnora', 'Akmal', 'Zarina', 'Timur', 'Kamola', 'Sanjar', 'Lola', 'Javohir', 'Feruza',
  'Umid', 'Sevara', 'Doston', 'Mohira', 'Ulugbek', 'Aziza', 'Farhod', 'Nigora', 'Islom', 'Laylo',
];

export function randomBotName(): string {
  const f = FIRST[Math.floor(Math.random() * FIRST.length)];
  const style = Math.floor(Math.random() * 5);
  const n = 1 + Math.floor(Math.random() * 99);
  const y = 1996 + Math.floor(Math.random() * 12);
  const low = f.toLowerCase();
  switch (style) {
    case 0: return f;
    case 1: return `${low}_${String(n).padStart(2, '0')}`;
    case 2: return `${f}${y}`;
    case 3: return `${low}.${['drive', 'pdd', 'test', 'avto'][Math.floor(Math.random() * 4)]}`;
    default: return `${f}_${n}`;
  }
}

/** Which questions the bot gets right: exactly 80% of them, in random places. */
export function planBotAnswers(total: number, accuracy = 0.8): boolean[] {
  const right = Math.round(total * accuracy);
  const plan = Array.from({ length: total }, (_, i) => i < right);
  for (let i = plan.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [plan[i], plan[j]] = [plan[j], plan[i]];
  }
  return plan;
}

// ---- pace ------------------------------------------------------------------------------
// The bot stays close to the student: at most 2 questions ahead, it hurries when it is 3
// behind, and once the student is done it finishes within 15 seconds.
const MAX_LEAD = 2;
const MAX_LAG = 2;

export interface BotClock {
  /** when the next answer is due; null = not thinking */
  due: number | null;
  /** how long the current answer takes, ms */
  think: number;
  /** set once the student has finished */
  deadline: number | null;
}

export const newBotClock = (): BotClock => ({ due: null, think: 0, deadline: null });

export interface BotView {
  now: number;
  start: number;
  total: number;
  botDone: number;
  studentDone: number;
}

/** Call a few times per second. Returns true when the bot answers its next question now. */
export function botTick(c: BotClock, v: BotView, random: () => number = Math.random): boolean {
  const left = v.total - v.botDone;
  if (left <= 0) return false;
  if (v.studentDone >= v.total) {
    if (c.deadline === null) {
      c.deadline = v.now + Math.min(3000 + random() * 10000, left * 3500);
      c.think = (c.deadline - v.now) / left;
      c.due = v.now + c.think;
    }
  } else {
    if (v.botDone - v.studentDone >= MAX_LEAD) {
      c.due = null; // waits for the student
      return false;
    }
    if (c.due === null) {
      const average = v.studentDone > 0 ? (v.now - v.start) / v.studentDone : 5000 + random() * 4000;
      c.think = Math.min(19000, Math.max(1000, average * (0.7 + random() * 0.55)));
      c.due = v.now + c.think;
    }
    if (v.studentDone - v.botDone > MAX_LAG) c.due = Math.min(c.due, v.now + 500);
  }
  if (v.now < (c.due as number)) return false;
  if (c.deadline === null) c.due = null;
  else {
    c.think = Math.max(0, c.deadline - v.now) / Math.max(1, left - 1);
    c.due = v.now + c.think;
  }
  return true;
}

export type BotMoment = 'start' | 'bot-right-fast' | 'bot-wrong' | 'player-wrong' | 'player-right-fast' | 'win' | 'lose' | 'draw';

/** A sticker id the bot may send, or null for silence. */
export function botSticker(event: BotMoment): string | null {
  const roll = Math.random();
  const pick = (ids: string[], chance: number) => (roll < chance ? ids[Math.floor(Math.random() * ids.length)] : null);
  switch (event) {
    case 'start': return pick(['hi', 'cool', 'devil'], 0.6);
    case 'bot-right-fast': return pick(['cool', 'fire', 'rocket'], 0.3);
    case 'bot-wrong': return pick(['oops', 'cry', 'think'], 0.4);
    case 'player-wrong': return pick(['laugh', 'think'], 0.3);
    case 'player-right-fast': return pick(['clap', 'muscle', 'fire'], 0.3);
    case 'win': return pick(['gg', 'clap', 'muscle'], 0.9);
    case 'lose': return pick(['laugh', 'cool', 'rocket'], 0.9);
    case 'draw': return pick(['gg', 'think'], 0.9);
  }
}
