// The practice opponent. A "bot" is shown to the student as an ordinary player with a
// human name. It answers 80% of the questions correctly, always (never humiliates a
// student), thinks between 3 and 20 seconds per question, and sometimes sends stickers.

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

export type BotPace = 'fast' | 'normal' | 'slow';

export function randomPace(): BotPace {
  const r = Math.random();
  return r < 0.3 ? 'fast' : r < 0.75 ? 'normal' : 'slow';
}

/** Seconds the bot spends on one question: 3 s at the very quickest, 19 s at the slowest. */
export function botThinkSeconds(pace: BotPace): number {
  const [lo, hi] = pace === 'fast' ? [3, 8] : pace === 'normal' ? [6, 14] : [11, 19];
  let s = lo + Math.random() * (hi - lo);
  const r = Math.random();
  if (r < 0.1) s = 3 + Math.random() * 2; // sometimes it knows at once
  else if (r > 0.92) s = 15 + Math.random() * 4; // sometimes it doubts
  return Math.min(19, Math.max(3, s));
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
    case 'player-wrong': return pick(['laugh', 'clown', 'think'], 0.3);
    case 'player-right-fast': return pick(['clap', 'muscle', 'fire'], 0.3);
    case 'win': return pick(['gg', 'clap', 'muscle'], 0.9);
    case 'lose': return pick(['laugh', 'cool', 'rocket'], 0.9);
    case 'draw': return pick(['gg', 'think'], 0.9);
  }
}
