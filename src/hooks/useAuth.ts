import { useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { tr } from '@/hooks/useT';
import { getTestLang } from '@/lib/testLang';
import { invokeFunction } from '@/integrations/supabase/functionsClient';
import { getDeviceId } from '@/lib/deviceId';
import { hydrateProgressFromServer, resetProgress } from '@/lib/progress';
import { clearStudyState } from '@/features/study/studyState';
import { clearExamDate } from '@/features/celebrate/examDateSync';
import { clearStudyQueue, hydrateStudyFromServer } from '@/features/study/studySync';
import { safeStorage } from '@/lib/safeStorage';
import { useUserEvent } from '@/hooks/usePresence';

// Used to be a 30s poll for EVERY open tab, all the time -- the two things
// it actually needs to catch (access granted by a payment, or this device
// getting revoked elsewhere) are either pushed instantly now
// ('access_granted', see useUserEvent below) or caught on tab focus / socket
// reconnect (see below). This interval is now just the last-resort fallback
// for a tab that stays focused for hours with a silently dead socket that
// never fires a visible reconnect -- rare, so it can be long.
const SESSION_CHECK_SAFETY_NET_INTERVAL = 30 * 60 * 1000;

// Reading safeStorage.full_access directly during render (as Index.tsx does)
// doesn't subscribe a component to later changes: when checkSession() below
// upgrades a student to full access after their number is added to
// allowed_phones, the lesson list wouldn't re-render to reflect it -- it kept
// showing "call the office" locks until the student happened to trigger some
// unrelated re-render (or hard-refreshed). notifyFullAccessChanged() + the
// useFullAccess() hook (via useSyncExternalStore) make that reactive.
const _fullAccessListeners = new Set<() => void>();

export function notifyFullAccessChanged(): void {
  _fullAccessListeners.forEach((l) => l());
}

function subscribeFullAccess(listener: () => void): () => void {
  _fullAccessListeners.add(listener);
  return () => _fullAccessListeners.delete(listener);
}

function getFullAccessSnapshot(): boolean {
  return safeStorage.getItem('full_access') !== '0';
}

export function useFullAccess(): boolean {
  return useSyncExternalStore(subscribeFullAccess, getFullAccessSnapshot);
}

// The site's extras (Avtodrom, 1200+, tournament, final test 50/100/200) are
// open to every signed-in student (owner, 2026-12-11). The server lets site
// requests through as well (_shared/origin.ts). The app keeps the paid rules.
export const EXTRAS_OPEN = true;
export function useExtrasAccess(): boolean {
  const full = useFullAccess();
  return EXTRAS_OPEN || full;
}

// null tariff (legacy manual grant) is treated as having every feature,
// including video -- see getAccessInfo() on the server for why.
export interface AccessInfo {
  tariff: string | null;
  expiresAt: string | null;
  trialExpiresAt: string | null;
}

const accessInfoSnapshotCache: AccessInfo = { tariff: null, expiresAt: null, trialExpiresAt: null };
function getAccessInfoSnapshot(): AccessInfo {
  const tariff = safeStorage.getItem('tariff');
  const expiresAt = safeStorage.getItem('access_expires_at');
  const trialExpiresAt = safeStorage.getItem('trial_expires_at');
  // Stable object identity when nothing changed, so useSyncExternalStore
  // doesn't think the snapshot changed on every render.
  if (
    accessInfoSnapshotCache.tariff !== tariff ||
    accessInfoSnapshotCache.expiresAt !== expiresAt ||
    accessInfoSnapshotCache.trialExpiresAt !== trialExpiresAt
  ) {
    accessInfoSnapshotCache.tariff = tariff;
    accessInfoSnapshotCache.expiresAt = expiresAt;
    accessInfoSnapshotCache.trialExpiresAt = trialExpiresAt;
  }
  return accessInfoSnapshotCache;
}

export function useAccessInfo(): AccessInfo {
  return useSyncExternalStore(subscribeFullAccess, getAccessInfoSnapshot);
}

// Video is hidden only for a PAID Standard/Pro tariff (tests-only tiers).
// Trial (not paid at all) keeps video -- they only ever reach lesson 1
// anyway, and seeing a video there is meant to build trust before buying.
// Max tariff and legacy manual grants (tariff=null) always keep video.
export function useHasVideoAccess(): boolean {
  // Max was removed: every student (trial and paid) keeps the site videos.
  return true;
}

export function setAccessInfo(
  tariff: string | null | undefined,
  expiresAt: string | null | undefined,
  trialExpiresAt?: string | null | undefined,
): void {
  if (tariff) safeStorage.setItem('tariff', tariff);
  else safeStorage.removeItem('tariff');
  if (expiresAt) safeStorage.setItem('access_expires_at', expiresAt);
  else safeStorage.removeItem('access_expires_at');
  if (trialExpiresAt) safeStorage.setItem('trial_expires_at', trialExpiresAt);
  else safeStorage.removeItem('trial_expires_at');
  notifyFullAccessChanged();
}

export function clearSession(): void {
  clearStudyState();
  clearStudyQueue();
  clearExamDate();
  // Lesson progress of this account must not flow into the next account opened in this
  // browser (it used to be uploaded into a re-registered account).
  resetProgress();
  for (const k of ['pdd_allq_session', 'celebrated_all_lessons', 'exam_day_shown', 'user_stats_cache', 'checkout_first_name', 'checkout_last_name']) {
    safeStorage.removeItem(k);
  }
  safeStorage.removeItem('session_token');
  safeStorage.removeItem('login');
  safeStorage.removeItem('user_id');
  safeStorage.removeItem('avatar_url');
  safeStorage.removeItem('full_access');
  safeStorage.removeItem('tariff');
  safeStorage.removeItem('access_expires_at');
  safeStorage.removeItem('trial_expires_at');
  notifyFullAccessChanged();
}

export function useAuth() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const hydratedRef = useRef(false);

  const logOut = useCallback((message: string) => {
    clearSession();
    toast({
      title: tr(getTestLang(), 'Сессия тугади', 'Сессия завершена'),
      description: message,
      variant: 'destructive',
    });
    navigate('/auth');
  }, [navigate, toast]);

  const checkSession = useCallback(async () => {
    const sessionToken = safeStorage.getItem('session_token');
    if (!sessionToken) return;

    const { data, error } = await invokeFunction<{
      user: { fullAccess?: boolean; tariff?: string | null; accessExpiresAt?: string | null; trialExpiresAt?: string | null; avatar_url?: string | null };
    }>('session-check', {
      session_token: sessionToken,
      device_id: getDeviceId(),
    });

    if (error === 'network_error') return; // transient: don't log out

    if (error === 'device_revoked') {
      logOut(tr(getTestLang(), 'Сизнинг ҳисобингиздан бошқа қурилмада кирилди', 'В ваш аккаунт вошли с другого устройства'));
      return;
    }
    if (error === 'access_revoked' || error === 'invalid_session') {
      logOut(tr(getTestLang(), 'Сизнинг рухсатингиз бекор қилинди', 'Ваш доступ отменён'));
      return;
    }

    // Keep the trial/full flag fresh (upgrade after purchase, downgrade on expiry)
    // without forcing a re-login.
    if (data?.user && typeof data.user.fullAccess === 'boolean') {
      safeStorage.setItem('full_access', data.user.fullAccess ? '1' : '0');
      setAccessInfo(data.user.tariff, data.user.accessExpiresAt, data.user.trialExpiresAt);
      // the photo may have been changed on another device: keep it current (presence re-sends it)
      if (data.user.avatar_url !== undefined) {
        if (data.user.avatar_url) safeStorage.setItem('avatar_url', data.user.avatar_url);
        else safeStorage.removeItem('avatar_url');
      }
    }

    if (data?.user && !hydratedRef.current) {
      hydratedRef.current = true;
      hydrateProgressFromServer();
      void hydrateStudyFromServer();
    }
  }, [logOut]);

  useUserEvent('access_granted', checkSession);
  useUserEvent('__reconnected', checkSession);

  useEffect(() => {
    const sessionToken = safeStorage.getItem('session_token');
    if (!sessionToken) return;

    checkSession();
    const interval = setInterval(checkSession, SESSION_CHECK_SAFETY_NET_INTERVAL);

    // Also check right away when the student comes back to the tab -- the
    // most common case a push can miss (socket was closed while backgrounded).
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkSession();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkSession]);
}
