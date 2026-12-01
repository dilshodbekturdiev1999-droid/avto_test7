import { useCallback, useEffect, useRef, useState } from 'react';
import { functionsSupabase } from '@/integrations/supabase/functionsClient';
import { useT } from '@/hooks/useT';
import { cn } from '@/lib/utils';
import { STICKERS, stickerById, type Sticker } from './stickers';
import './tournament.css';

export interface ShownSticker {
  key: number;
  sticker: Sticker;
  /** true = sent by me */
  mine: boolean;
  from: string;
}

/** Stickers currently floating on screen (each lives ~2.6 s). */
export function useStickerFeed() {
  const [items, setItems] = useState<ShownSticker[]>([]);
  const counter = useRef(0);
  const show = useCallback((id: unknown, mine: boolean, from: string) => {
    const sticker = stickerById(id);
    if (!sticker) return;
    const key = ++counter.current;
    setItems((prev) => [...prev.slice(-3), { key, sticker, mine, from }]);
    window.setTimeout(() => setItems((prev) => prev.filter((i) => i.key !== key)), 2700);
  }, []);
  return { items, show };
}

/**
 * Sticker exchange between the two players of a real duel. A tiny broadcast message
 * (just the sticker id) goes over a channel named after the duel, which only the two
 * players know. It costs nothing in the database.
 */
export function useDuelStickers(duelId: string | undefined, onIncoming: (stickerId: string) => void) {
  const channelRef = useRef<ReturnType<typeof functionsSupabase.channel> | null>(null);
  const cbRef = useRef(onIncoming);
  cbRef.current = onIncoming;

  useEffect(() => {
    if (!duelId) return;
    const channel = functionsSupabase.channel(`duel-react-${duelId}`, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'sticker' }, ({ payload }: { payload: { id?: unknown } }) => {
      if (stickerById(payload?.id)) cbRef.current(payload.id as string);
    });
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      void functionsSupabase.removeChannel(channel);
    };
  }, [duelId]);

  return useCallback((id: string) => {
    void channelRef.current?.send({ type: 'broadcast', event: 'sticker', payload: { id } });
  }, []);
}

/** The floating stickers: mine on the right, the opponent's on the left, with the sender's name. */
export function StickerLayer({ items }: { items: ShownSticker[] }) {
  const t = useT();
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col gap-2 px-4" style={{ top: 'calc(env(safe-area-inset-top) + 4.25rem)' }} aria-live="polite">
      {items.map((i) => (
        <div key={i.key} className={cn('t-sticker flex', i.mine ? 'justify-end' : 'justify-start')}>
          <div className={cn('flex items-center gap-3 rounded-3xl px-4 py-2.5 shadow-xl', i.mine ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground ring-1 ring-border')}>
            <span className="text-[2.75rem] leading-none" role="img" aria-label={i.sticker.ru}>{i.sticker.emoji}</span>
            <span className="flex flex-col leading-tight">
              <span className={cn('max-w-[9rem] truncate text-[11px] font-semibold', i.mine ? 'opacity-80' : 'text-muted-foreground')}>{i.mine ? t('Сиз', 'Вы') : i.from}</span>
              <span className="text-sm font-extrabold">{t(i.sticker.uz, i.sticker.ru)}</span>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Round button in the duel header; opens a grid of stickers under it. */
export function StickerPicker({ onSend, cooldownMs = 1200 }: { onSend: (id: string) => void; cooldownMs?: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const last = useRef(0);
  const send = (id: string) => {
    const now = Date.now();
    if (now - last.current < cooldownMs) return;
    last.current = now;
    onSend(id);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('Стикер юбориш', 'Отправить стикер')}
        aria-expanded={open}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-lg active:scale-95"
      >
        😀
      </button>
      {open && (
        <>
          <button type="button" aria-label="close" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div
            className="fixed inset-x-3 z-50 mx-auto max-w-md rounded-3xl border border-border bg-card p-3 shadow-2xl"
            style={{ top: 'calc(env(safe-area-inset-top) + 3.5rem)' }}
          >
            <div className="grid grid-cols-5 gap-1.5">
              {STICKERS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => send(s.id)}
                  className="flex flex-col items-center gap-0.5 rounded-2xl px-1 py-2 active:scale-90 active:bg-secondary"
                >
                  <span className="text-[1.9rem] leading-none" role="img" aria-label={s.ru}>{s.emoji}</span>
                  <span className="w-full truncate text-center text-[10px] font-semibold text-muted-foreground">{t(s.uz, s.ru)}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
