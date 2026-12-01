// Stickers the players send each other during a duel. Only the id travels over the
// network; the picture and the caption always come from this list, so a sticker can never
// carry text from the other player. The caption is shown under the emoji so it still reads
// on a phone whose font lacks that emoji.
export interface Sticker {
  id: string;
  emoji: string;
  uz: string;
  ru: string;
}

export const STICKERS: Sticker[] = [
  { id: 'hi', emoji: '👋', uz: 'Салом', ru: 'Привет' },
  { id: 'laugh', emoji: '😂', uz: 'Ҳа-ҳа', ru: 'Ха-ха' },
  { id: 'cool', emoji: '😎', uz: 'Осон', ru: 'Легко' },
  { id: 'fire', emoji: '🔥', uz: 'Олов', ru: 'Огонь' },
  { id: 'clap', emoji: '👏', uz: 'Баракалла', ru: 'Браво' },
  { id: 'muscle', emoji: '💪', uz: 'Куч', ru: 'Сила' },
  { id: 'think', emoji: '🤔', uz: 'Ҳм...', ru: 'Хм...' },
  { id: 'yawn', emoji: '🥱', uz: 'Зерикдим', ru: 'Скучно' },
  { id: 'clown', emoji: '🤡', uz: 'Масхарабоз', ru: 'Клоун' },
  { id: 'devil', emoji: '😈', uz: 'Енгаман', ru: 'Разгромлю' },
  { id: 'cry', emoji: '😭', uz: 'Ий', ru: 'Ой' },
  { id: 'oops', emoji: '🙈', uz: 'Упс', ru: 'Упс' },
  { id: 'gg', emoji: '🤝', uz: 'GG', ru: 'GG' },
  { id: 'snail', emoji: '🐌', uz: 'Шошил!', ru: 'Быстрее!' },
  { id: 'rocket', emoji: '🚀', uz: 'Учиб кетдим', ru: 'Улетаю' },
];

export const stickerById = (id: unknown): Sticker | undefined =>
  typeof id === 'string' ? STICKERS.find((s) => s.id === id) : undefined;
