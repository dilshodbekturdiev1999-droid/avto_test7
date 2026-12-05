import logoOnDark from '@/assets/logo-prava-dark.png';

// Optional artwork: put auth-art.webp / .png / .jpg into src/assets and it appears on the sign-in screen.
/** Only the 9 digits of an Uzbek number: the number keypad opens (inputMode numeric) and a
 * pasted "+998 88 512-80-80" becomes "885128080". */
function phoneDigits(v: string): string {
  let d = v.replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
}

const AUTH_ART: string | null =
  Object.values(import.meta.glob('@/assets/auth-art.{webp,png,jpg,jpeg}', { eager: true, import: 'default' }) as Record<string, string>)[0] ?? null;
const AUTH_GRADIENT = 'linear-gradient(155deg, #1d4ed8 0%, #255dff 45%, #0b1f66 100%)';

function AuthArt() {
  return AUTH_ART ? (
    <img src={AUTH_ART} alt="" className="absolute inset-0 h-full w-full object-cover" />
  ) : (
    <svg aria-hidden viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full opacity-[0.22]">
      <path d="M-20 250 C 110 190, 190 260, 420 150" fill="none" stroke="#fff" strokeWidth="46" strokeLinecap="round" />
      <path d="M-20 250 C 110 190, 190 260, 420 150" fill="none" stroke="#0b1f66" strokeWidth="3" strokeDasharray="14 16" strokeLinecap="round" />
      <circle cx="330" cy="62" r="92" fill="none" stroke="#fff" strokeWidth="2" opacity=".5" />
      <circle cx="330" cy="62" r="56" fill="none" stroke="#fff" strokeWidth="2" opacity=".35" />
    </svg>
  );
}
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, CheckCircle2, Send, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { invokeFunction } from '@/integrations/supabase/functionsClient';
import { getDeviceId } from '@/lib/deviceId';
import { hydrateProgressFromServer } from '@/lib/progress';
import { setAccessInfo } from '@/hooks/useAuth';
import { safeStorage } from '@/lib/safeStorage';
import { logClientError } from '@/lib/clientLog';
import { takePendingTariff } from '@/lib/pendingTariff';
import { useT } from '@/hooks/useT';

const ERROR_MESSAGES: Record<string, [string, string]> = {
  phone_not_allowed: ['Бу телефон рақами базада топилмади', 'Этот номер телефона не найден в базе'],
  phone_already_registered: ['Бу телефон рақами билан аккаунт аллақачон яратилган', 'Аккаунт с этим номером телефона уже создан'],
  login_taken: ['Бу логин банд, бошқасини танланг', 'Этот логин занят, выберите другой'],
  invalid_credentials: ['Логин ёки парол нотўғри', 'Неверный логин или пароль'],
  access_revoked: ['Сизнинг рухсатингиз бекор қилинди', 'Ваш доступ отменён'],
  invalid_input: ['Маълумотларни тўғри киритинг', 'Введите данные правильно'],
  phone_not_verified: ['Телефон рақами ҳали тасдиқланмаган', 'Номер телефона ещё не подтверждён'],
  verification_expired: ['Тасдиқлаш муддати тугади, қайта уриниб кўринг', 'Время подтверждения истекло, попробуйте ещё раз'],
  phone_not_registered: ['Бу рақам билан аккаунт топилмади', 'Аккаунт с этим номером не найден'],
  ip_not_allowed: ['Бу аккаунт фақат ўқув марказидан ишлайди', 'Этот аккаунт работает только из учебного центра'],
  internal_error: ['Серверда хатолик юз берди (internal_error)', 'Ошибка на сервере (internal_error)'],
  network_error: ['Интернет билан боғланиш йўқ (network_error)', 'Нет подключения к интернету (network_error)'],
  device_mismatch: ['Янги қурилма: Telegram орқали тасдиқлаш керак', 'Новое устройство: нужно подтвердить через Telegram'],
  storage_blocked: ['Браузер маълумот сақлашга рухсат бермаяпти. Инкогнито режимидан чиқинг ёки cookie/сайт маълумотларига рухсат беринг.', 'Браузер не разрешает сохранять данные. Выйдите из режима инкогнито или разрешите cookie/данные сайта.'],
};

interface AuthUser {
  id: string;
  login: string;
  avatar_url: string | null;
}

function saveSession(
  user: AuthUser,
  sessionToken: string,
  fullAccess?: boolean,
  tariff?: string | null,
  accessExpiresAt?: string | null,
  trialExpiresAt?: string | null,
) {
  safeStorage.setItem('session_token', sessionToken);
  safeStorage.setItem('login', user.login);
  safeStorage.setItem('user_id', user.id);
  if (user.avatar_url) safeStorage.setItem('avatar_url', user.avatar_url);
  else safeStorage.removeItem('avatar_url');
  // Trial vs full (paid) access. Absent flag = treat as full (existing users).
  if (typeof fullAccess === 'boolean') safeStorage.setItem('full_access', fullAccess ? '1' : '0');
  setAccessInfo(tariff, accessExpiresAt, trialExpiresAt);
}

// If the visitor picked a tariff on the landing page before logging in
// (or registering), send them straight to checkout for it instead of the
// study app.
function postAuthPath(): string {
  const tariff = takePendingTariff();
  return tariff ? `/checkout?tariff=${tariff}` : '/';
}

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className={`${props.className ?? ''} pr-10`} />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setVisible((v) => !v)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
      >
        {visible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  );
}

type RegisterStep = 'phone' | 'verify' | 'credentials';
type ResetStep = 'phone' | 'verify' | 'password';

interface PendingVerification {
  verificationId: string;
  botUrl: string;
  // Set once the bot confirms the phone. If the password is still in memory
  // (no reload happened) we finish the login automatically; if a mobile
  // reload wiped it, we ask once for the password instead of re-verifying.
  verified?: boolean;
}

// Mobile browsers (Samsung Internet, Chrome on Android) frequently reload
// the tab when it's backgrounded to open the Telegram app -- all React
// state is lost. Mirror the in-progress verification flow to localStorage
// so a reload can resume exactly where the user left off instead of
// dumping them back on an empty form that looks like "start over".
const FLOW_KEY = 'auth_flow_v1';

interface FlowState {
  mode: 'login' | 'register' | 'reset';
  registerStep: RegisterStep;
  resetStep: ResetStep;
  verificationId: string | null;
  botUrl: string | null;
  phone: string;
  login: string;
  deviceVerification: PendingVerification | null;
}

function saveFlow(state: FlowState) {
  try {
    safeStorage.setItem(FLOW_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage errors (private mode, quota, etc.) */
  }
}

function loadFlow(): FlowState | null {
  try {
    const raw = safeStorage.getItem(FLOW_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearFlow() {
  try {
    safeStorage.removeItem(FLOW_KEY);
  } catch {
    /* storage blocked -- nothing to clean up then */
  }
}

// A blocked/full localStorage (private mode, in-app browsers, quota) throws on
// write. That used to surface as a bare "server error", which sent us hunting
// the backend for a problem that was never there.
function isStorageError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name ?? '';
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    name === 'SecurityError' ||
    /quota|storage|localStorage|exceeded/i.test(msg)
  );
}

function describeError(err: unknown): string {
  const name = (err as { name?: string } | null)?.name;
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return `${name ? name + ': ' : ''}${msg}`.slice(0, 140);
}

const AuthPage = () => {
  const t = useT();
  const restored = useRef(loadFlow());
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(restored.current?.mode ?? 'login');
  const [registerStep, setRegisterStep] = useState<RegisterStep>(restored.current?.registerStep ?? 'phone');
  const [resetStep, setResetStep] = useState<ResetStep>(restored.current?.resetStep ?? 'phone');
  const [phone, setPhone] = useState(restored.current?.phone ?? '');
  const [login, setLogin] = useState(restored.current?.login ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [verificationId, setVerificationId] = useState<string | null>(restored.current?.verificationId ?? null);
  const [botUrl, setBotUrl] = useState<string | null>(restored.current?.botUrl ?? null);
  // Deliberately NOT restored from the saved flow: signing in no longer asks
  // for a Telegram confirmation, so a verification left half-finished before
  // that change would otherwise resurface as a stale "open Telegram" screen.
  const [deviceVerification, setDeviceVerification] = useState<PendingVerification | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  // Persist on every change so a mid-flow reload can resume.
  useEffect(() => {
    if (mode === 'login' && !deviceVerification) {
      clearFlow();
      return;
    }
    if (mode === 'register' && registerStep === 'phone' && !verificationId) {
      clearFlow();
      return;
    }
    if (mode === 'reset' && resetStep === 'phone' && !verificationId) {
      clearFlow();
      return;
    }
    saveFlow({ mode, registerStep, resetStep, verificationId, botUrl, phone, login, deviceVerification });
  }, [mode, registerStep, resetStep, verificationId, botUrl, phone, login, deviceVerification]);

  useEffect(() => {
    if (safeStorage.getItem('session_token')) {
      navigate(postAuthPath());
    }
  }, [navigate]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const showError = (errCode: string | null, detail?: string) => {
    const msg = ERROR_MESSAGES[errCode ?? ''];
    const base = msg ? t(msg[0], msg[1]) : t(`Хатолик: ${errCode ?? 'номаълум'}`, `Ошибка: ${errCode ?? 'неизвестно'}`);
    // Every failed auth attempt is reported silently so we can see the REAL
    // codes students hit (they retell everything as "server error").
    logClientError(`auth:${mode}`, errCode, `${detail ?? ''} | login=${login.trim()}`);
    toast({
      title: t('Хатолик', 'Ошибка'),
      description: detail ? `${base} — ${detail}` : base,
      variant: 'destructive',
    });
  };

  // Shared by both the registration verify step and the device-switch verify
  // step -- checks status immediately (not just after the first 2s tick, so
  // a resumed-after-reload session that was already verified jumps forward
  // right away) then polls every 2s.
  const pollVerification = (
    verifId: string,
    onVerified: (accountLogin: string | null) => void,
    onExpired: () => void,
  ) => {
    if (pollRef.current) clearInterval(pollRef.current);

    const check = async () => {
      const { data: status } = await invokeFunction<{ verified: boolean; expired: boolean; account_login: string | null }>(
        'phone-verify',
        { action: 'status', verification_id: verifId },
      );
      if (status?.verified) {
        if (pollRef.current) clearInterval(pollRef.current);
        onVerified(status.account_login ?? null);
      } else if (status?.expired) {
        if (pollRef.current) clearInterval(pollRef.current);
        onExpired();
      }
    };

    check();
    pollRef.current = setInterval(check, 2000);
  };

  // Resume any in-progress verification after a mount (including a mobile
  // tab reload mid-flow).
  // If the password is still in memory (no reload happened) we can finish
  // login automatically; a mobile reload wipes it, so instead of forcing a
  // second Telegram round-trip we just mark this verified and ask once for
  // the password.
  const handleDeviceVerified = (verifId: string, currentPassword: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (currentPassword) {
      resetDeviceVerification();
      setIsLoading(true);
      attemptLogin(verifId).finally(() => setIsLoading(false));
    } else {
      setDeviceVerification((dv) => (dv ? { ...dv, verified: true } : dv));
    }
  };

  useEffect(() => {
    const urlVerifyId = searchParams.get('verify');

    // The "return to site" link from the bot carries verification_id in the
    // URL -- resolve it directly against the server (via status, which now
    // also returns purpose/account_login) so resuming works even if this is
    // a brand new tab with no localStorage at all.
    if (urlVerifyId) {
      (async () => {
        const { data: status } = await invokeFunction<{
          verified: boolean;
          expired: boolean;
          purpose: 'register' | 'login' | 'reset';
          account_login: string | null;
        }>('phone-verify', { action: 'status', verification_id: urlVerifyId });

        if (!status || status.expired) {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          return;
        }

        if (status.purpose === 'login') {
          setMode('login');
          if (status.account_login) setLogin(status.account_login);
          if (status.verified) {
            setDeviceVerification({ verificationId: urlVerifyId, botUrl: '', verified: true });
          } else {
            setDeviceVerification({ verificationId: urlVerifyId, botUrl: '' });
            pollVerification(
              urlVerifyId,
              () => handleDeviceVerified(urlVerifyId, ''),
              () => {
                toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
                resetDeviceVerification();
              },
            );
          }
        } else if (status.purpose === 'reset') {
          setMode('reset');
          setVerificationId(urlVerifyId);
          if (status.account_login) setLogin(status.account_login);
          if (status.verified) {
            setResetStep('password');
          } else {
            setResetStep('verify');
            pollVerification(
              urlVerifyId,
              () => setResetStep('password'),
              () => {
                toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
                resetResetFlow();
              },
            );
          }
        } else {
          setMode('register');
          setVerificationId(urlVerifyId);
          if (status.verified) {
            setRegisterStep('credentials');
          } else {
            setRegisterStep('verify');
            pollVerification(
              urlVerifyId,
              () => setRegisterStep('credentials'),
              () => {
                toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
                resetRegisterFlow();
              },
            );
          }
        }
      })();
      return;
    }

    if (deviceVerification && !deviceVerification.verified) {
      pollVerification(
        deviceVerification.verificationId,
        () => handleDeviceVerified(deviceVerification.verificationId, password),
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetDeviceVerification();
        },
      );
    } else if (mode === 'register' && registerStep === 'verify' && verificationId) {
      pollVerification(
        verificationId,
        () => setRegisterStep('credentials'),
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetRegisterFlow();
        },
      );
    } else if (mode === 'reset' && resetStep === 'verify' && verificationId) {
      pollVerification(
        verificationId,
        (accountLogin) => {
          if (accountLogin) setLogin(accountLogin);
          setResetStep('password');
        },
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetResetFlow();
        },
      );
    }
    // Only run once on mount to resume a saved flow; new verifications are
    // started explicitly by handleStartVerification / attemptLogin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetRegisterFlow = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setRegisterStep('phone');
    setVerificationId(null);
    setBotUrl(null);
    clearFlow();
  };

  const resetResetFlow = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setResetStep('phone');
    setVerificationId(null);
    setBotUrl(null);
    clearFlow();
  };

  const resetDeviceVerification = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setDeviceVerification(null);
    clearFlow();
  };

  const handleStartVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Телефон рақамини киритинг', 'Введите номер телефона'), variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await invokeFunction<{ verification_id: string; bot_url: string }>('phone-verify', {
        action: 'start',
        phone,
      });

      if (error === 'phone_already_registered') {
        toast({
          title: t('Аккаунт мавжуд', 'Аккаунт уже есть'),
          description: t('Бу телефон рақами билан аккаунт аллақачон яратилган. Логин ва пароль билан киринг.', 'Аккаунт с этим номером уже создан. Войдите по логину и паролю.'),
        });
        setMode('login');
        resetRegisterFlow();
        return;
      }

      if (error || !data) {
        showError(error);
        return;
      }

      setVerificationId(data.verification_id);
      setBotUrl(data.bot_url);
      setRegisterStep('verify');
      // Save synchronously before opening Telegram -- on Android, switching
      // to the Telegram app can suspend this page's JS before the React
      // effect that normally persists this state gets a chance to run,
      // which was silently dropping the in-progress verification.
      saveFlow({
        mode: 'register',
        registerStep: 'verify',
        resetStep,
        verificationId: data.verification_id,
        botUrl: data.bot_url,
        phone,
        login,
        deviceVerification: null,
      });
      window.open(data.bot_url, '_blank');

      pollVerification(
        data.verification_id,
        () => setRegisterStep('credentials'),
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetRegisterFlow();
        },
      );
    } catch (err) {
      console.error('start verification failed:', err);
      showError(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || password.length < 6) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Маълумотларни тўғри киритинг (парол камида 6 белги)', 'Введите данные правильно (пароль не короче 6 символов)'), variant: 'destructive' });
      return;
    }
    if (password !== confirmPassword) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Пароллар мос келмади', 'Пароли не совпадают'), variant: 'destructive' });
      return;
    }
    if (!verificationId) {
      resetRegisterFlow();
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await invokeFunction<{
        user: AuthUser;
        session_token: string;
        full_access?: boolean;
        tariff?: string | null;
        access_expires_at?: string | null;
        trial_expires_at?: string | null;
      }>('auth-register', {
        verification_id: verificationId,
        login: login.trim(),
        password,
        device_id: getDeviceId(),
      });

      if (error || !data) {
        showError(error);
        // A verification_id that expired (or was somehow never actually
        // confirmed) has no path forward from this screen -- retrying
        // "Register" with it just fails the same way forever. Send the
        // user back to re-verify instead of leaving them stuck with no
        // way out.
        if (error === 'verification_expired' || error === 'phone_not_verified') {
          resetRegisterFlow();
        }
        return;
      }

      clearFlow();
      saveSession(data.user, data.session_token, data.full_access, data.tariff, data.access_expires_at, data.trial_expires_at);
      // Progress sync is best-effort — the account exists and the session is
      // saved, so never block entry to the app on it.
      try {
        await hydrateProgressFromServer();
      } catch (err) {
        console.error('progress sync failed (non-fatal):', err);
      }

      navigate(postAuthPath());
    } catch (err) {
      console.error('register failed:', err);
      showError(isStorageError(err) ? 'storage_blocked' : null, describeError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Телефон рақамини киритинг', 'Введите номер телефона'), variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await invokeFunction<{ verification_id: string; bot_url: string }>('phone-verify', {
        action: 'start_reset',
        phone,
      });

      if (error || !data) {
        showError(error);
        return;
      }

      setVerificationId(data.verification_id);
      setBotUrl(data.bot_url);
      setResetStep('verify');
      // Save synchronously before opening Telegram -- see handleStartVerification.
      saveFlow({
        mode: 'reset',
        registerStep: 'phone',
        resetStep: 'verify',
        verificationId: data.verification_id,
        botUrl: data.bot_url,
        phone,
        login,
        deviceVerification: null,
      });
      window.open(data.bot_url, '_blank');

      pollVerification(
        data.verification_id,
        (accountLogin) => {
          if (accountLogin) setLogin(accountLogin);
          setResetStep('password');
        },
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetResetFlow();
        },
      );
    } catch (err) {
      console.error('start reset failed:', err);
      showError(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Парол камида 6 белгидан иборат бўлиши керак', 'Пароль должен быть не короче 6 символов'), variant: 'destructive' });
      return;
    }
    if (password !== confirmPassword) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Пароллар мос келмади', 'Пароли не совпадают'), variant: 'destructive' });
      return;
    }
    if (!verificationId) {
      resetResetFlow();
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await invokeFunction<{ ok: boolean }>('auth-reset-password', {
        verification_id: verificationId,
        new_password: password,
      });

      if (error || !data) {
        showError(error);
        if (error === 'verification_expired' || error === 'phone_not_verified') {
          resetResetFlow();
        }
        return;
      }

      clearFlow();
      setPassword('');
      setConfirmPassword('');
      setMode('login');
      resetResetFlow();

      toast({ title: t('Муваффақият', 'Готово'), description: t('Парол ўзгартирилди. Энди янги парол билан киринг', 'Пароль изменён. Теперь войдите с новым паролем') });
    } catch (err) {
      console.error('reset password failed:', err);
      showError(null);
    } finally {
      setIsLoading(false);
    }
  };

  const attemptLogin = async (verifyId?: string) => {
    const { data, error } = await invokeFunction<{
      user: AuthUser;
      session_token: string;
      verification_id?: string;
      bot_url?: string;
      full_access?: boolean;
      tariff?: string | null;
      access_expires_at?: string | null;
      trial_expires_at?: string | null;
    }>('auth-login', {
      login: login.trim(),
      password,
      device_id: getDeviceId(),
      verification_id: verifyId,
    });

    if (error === 'device_mismatch' && data?.verification_id && data?.bot_url) {
      setDeviceVerification({ verificationId: data.verification_id, botUrl: data.bot_url });
      // See handleStartVerification -- persist before opening Telegram so
      // an Android app-switch can't drop this state before React's effect
      // runs.
      saveFlow({
        mode: 'login',
        registerStep: 'phone',
        resetStep: 'phone',
        verificationId: null,
        botUrl: null,
        phone,
        login,
        deviceVerification: { verificationId: data.verification_id, botUrl: data.bot_url },
      });
      window.open(data.bot_url, '_blank');

      pollVerification(
        data.verification_id,
        () => handleDeviceVerified(data.verification_id, password),
        () => {
          toast({ title: t('Муддат тугади', 'Время истекло'), description: t('Қайта уриниб кўринг', 'Попробуйте ещё раз'), variant: 'destructive' });
          resetDeviceVerification();
        },
      );
      return;
    }

    if (error || !data) {
      showError(error);
      return;
    }

    clearFlow();
    saveSession(data.user, data.session_token, data.full_access, data.tariff, data.access_expires_at, data.trial_expires_at);
    // Pulling progress is a nice-to-have: the session is already saved, so a
    // failure here must never block getting the user into the app.
    try {
      await hydrateProgressFromServer();
    } catch (err) {
      console.error('progress hydrate failed (non-fatal):', err);
    }

    navigate(postAuthPath());
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) {
      toast({ title: t('Хатолик', 'Ошибка'), description: t('Логин ва паролни киритинг', 'Введите логин и пароль'), variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    try {
      await attemptLogin();
    } catch (err) {
      // Without this the button looked completely dead: any throw skipped the
      // toast+navigate and surfaced nothing at all to the user.
      console.error('login failed:', err);
      showError(isStorageError(err) ? 'storage_blocked' : null, describeError(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <aside className="relative hidden flex-col justify-end overflow-hidden px-16 pb-16 text-white lg:flex xl:px-20" style={{ background: AUTH_GRADIENT }}>
        <AuthArt />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-[rgb(8_16_50/0.55)]" />
        <div className="relative max-w-[520px]">
          <img src={logoOnDark} alt="Prava On" style={{ height: 40 }} className="w-auto brightness-0 invert" />
          <h2 className="w-title mt-7 mb-2.5 text-[2.5rem]">{t('Имтиҳонни биринчи уринишда топширинг', 'Сдайте экзамен с первой попытки')}</h2>
          <p className="mb-8 text-base opacity-85">{t('Ҳақиқий имтиҳон саволлари, изоҳ ва хатолар устида ишлаш', 'Настоящие экзаменационные вопросы, пояснения и работа над ошибками')}</p>
          <div className="flex gap-9">
            {[['1300+', t('савол', 'вопросов')], ['44', t('мавзу', 'тем')], ['14', t('имтиҳон маркази', 'экзаменационных центров')]].map(([x, y]) => (
              <div key={y}><p className="w-num text-3xl font-bold">{x}</p><p className="text-[13px] opacity-80">{y}</p></div>
            ))}
          </div>
        </div>
      </aside>
      <div className="flex items-center justify-center px-4 py-10 bg-card lg:bg-card relative">
      <div className="landing-glow" aria-hidden />
      <span
        aria-hidden
        className="auth-numeral font-display pointer-events-none select-none absolute -z-10 leading-none"
        style={{ right: '-4%', bottom: '-8%', fontSize: 'clamp(220px, 40vw, 520px)', color: 'rgba(37,93,255,0.05)', letterSpacing: '-0.06em' }}
      >
        7
      </span>
      <div className="w-full max-w-md reveal reveal-show relative z-10">
        <Link
          to="/"
          className="inline-block mb-4 font-mono text-[12px] uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
        >
          {t('← Бош саҳифага', '← На главную')}
        </Link>
        <div className="py-2">
          <div className="mb-7">
            <div className="relative mb-7 overflow-hidden rounded-3xl p-5 text-white lg:hidden" style={{ background: AUTH_GRADIENT }}>
              <AuthArt />
              <div className="relative">
                <img src={logoOnDark} alt="Prava On" style={{ height: 28 }} className="w-auto brightness-0 invert" />
                <p className="w-title mt-4 text-[1.35rem]">{t('Имтиҳонни биринчи уринишда топширинг', 'Сдайте экзамен с первой попытки')}</p>
                <p className="mt-1 text-sm opacity-85">{t('1300+ савол · 44 мавзу · 14 марказ', '1300+ вопросов · 44 темы · 14 центров')}</p>
              </div>
            </div>
            <h1 className="w-title text-[1.875rem] text-foreground mb-1">
              {mode === 'login' ? t('Тизимга кириш', 'Вход в систему') : mode === 'reset' ? t('Паролни тиклаш', 'Восстановление пароля') : t('Рўйхатдан ўтиш', 'Регистрация')}
            </h1>
            <p className="text-muted-foreground">{t('Логин ва паролингизни киритинг', 'Введите логин и пароль')}</p>
          </div>

          {deviceVerification?.verified ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!password) {
                  toast({ title: t('Хатолик', 'Ошибка'), description: t('Паролни киритинг', 'Введите пароль'), variant: 'destructive' });
                  return;
                }
                setIsLoading(true);
                try {
                  await attemptLogin(deviceVerification.verificationId);
                } catch (err) {
                  console.error('login after verification failed:', err);
                  showError(null);
                } finally {
                  setIsLoading(false);
                }
              }}
              className="space-y-4"
              autoComplete="off"
            >
              <div className="flex items-center gap-2 text-green-600 text-sm justify-center">
                <CheckCircle2 className="h-4 w-4" />
                {t('Телефон рақами тасдиқланди', 'Номер телефона подтверждён')}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Паролингизни киритинг', 'Введите пароль')}</label>
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Кириш', 'Вход')}
              </Button>
            </form>
          ) : deviceVerification ? (
            <div className="space-y-4 text-center">
              <p className="text-foreground">
                {t('Бу ҳисоб бошқа қурилмада очиқ. Шу қурилмадан кириш учун телефон рақамингизни Telegram орқали тасдиқланг — фақат ҳақиқий эгаси буни қила олади:', 'Этот аккаунт открыт на другом устройстве. Чтобы войти с этого, подтвердите номер телефона через Telegram — это может сделать только настоящий владелец:')}
              </p>
              <Button asChild className="cta-primary w-full h-12 text-lg font-bold rounded-full">
                <a href={deviceVerification.botUrl} target="_blank" rel="noreferrer">
                  <Send className="mr-2 h-5 w-5" />
                  {t('Telegram-ни очиш', 'Открыть Telegram')}
                </a>
              </Button>
              <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('Тасдиқлаш кутилмоқда... Telegram-да "Сайтга қайтиш" тугмасини босинг — эски вкладкага қайтманг!', 'Ждём подтверждения... В Telegram нажмите кнопку «Сайтга қайтиш» — не возвращайтесь на старую вкладку!')}
              </div>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground underline"
                onClick={resetDeviceVerification}
              >
                {t('Ортга', 'Назад')}
              </button>
            </div>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4" autoComplete="off">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Логин', 'Логин')}</label>
                <Input
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Парол', 'Пароль')}</label>
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Кириш', 'Вход')}
              </Button>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground underline"
                onClick={() => {
                  setMode('reset');
                  resetResetFlow();
                }}
              >
                {t('Паролни унутдингизми?', 'Забыли пароль?')}
              </button>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground underline"
                onClick={() => {
                  setMode('register');
                  resetRegisterFlow();
                }}
              >
                {t('Аккаунтингиз йўқми? Рўйхатдан ўтинг', 'Нет аккаунта? Зарегистрируйтесь')}
              </button>
            </form>
          ) : mode === 'reset' && resetStep === 'phone' ? (
            <form onSubmit={handleStartReset} className="space-y-4" autoComplete="off">
              <p className="text-sm text-muted-foreground text-center">
                {t('Рўйхатдан ўтишда кўрсатган телефон рақамингизни киритинг — логинингизни эслаб қолиш шарт эмас, бот ўзи топади.', 'Введите номер телефона, указанный при регистрации, — логин помнить не нужно, бот найдёт его сам.')}
              </p>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Телефон рақамингиз', 'Ваш номер телефона')}</label>
                <Input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="885128080"
                  value={phone}
                  onChange={(e) => setPhone(phoneDigits(e.target.value))}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Давом этиш', 'Продолжить')}
              </Button>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground underline"
                onClick={() => setMode('login')}
              >
                {t('Ортга', 'Назад')}
              </button>
            </form>
          ) : mode === 'reset' && resetStep === 'verify' ? (
            <div className="space-y-4 text-center">
              <p className="text-foreground">
                {t('Telegram орқали рақамингизни тасдиқланг. Агар бот очилмаган бўлса — тугмани босинг:', 'Подтвердите номер через Telegram. Если бот не открылся — нажмите кнопку:')}
              </p>
              <Button asChild className="cta-primary w-full h-12 text-lg font-bold rounded-full">
                <a href={botUrl ?? '#'} target="_blank" rel="noreferrer">
                  <Send className="mr-2 h-5 w-5" />
                  {t('Telegram-ни очиш', 'Открыть Telegram')}
                </a>
              </Button>
              <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('Тасдиқлаш кутилмоқда... Telegram-да "Сайтга қайтиш" тугмасини босинг — эски вкладкага қайтманг!', 'Ждём подтверждения... В Telegram нажмите кнопку «Сайтга қайтиш» — не возвращайтесь на старую вкладку!')}
              </div>
              <button type="button" className="w-full text-sm text-muted-foreground underline" onClick={resetResetFlow}>
                {t('Ортга', 'Назад')}
              </button>
            </div>
          ) : mode === 'reset' && resetStep === 'password' ? (
            <form onSubmit={handleResetPassword} className="space-y-4" autoComplete="off">
              <div className="flex items-center gap-2 text-green-600 text-sm justify-center">
                <CheckCircle2 className="h-4 w-4" />
                {t('Телефон рақами тасдиқланди', 'Номер телефона подтверждён')}
              </div>
              {login && (
                <p className="text-center text-foreground">
                  {t('Логинингиз:', 'Ваш логин:')} <span className="font-semibold">{login}</span>
                </p>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Янги парол (камида 6 белги)', 'Новый пароль (не короче 6 символов)')}</label>
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Янги паролни такрорланг', 'Повторите новый пароль')}</label>
                <PasswordInput
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Паролни ўзгартириш', 'Изменить пароль')}
              </Button>
            </form>
          ) : registerStep === 'phone' ? (
            <form onSubmit={handleStartVerification} className="space-y-4" autoComplete="off">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Телефон рақамингиз', 'Ваш номер телефона')}</label>
                <Input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="885128080"
                  value={phone}
                  onChange={(e) => setPhone(phoneDigits(e.target.value))}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Давом этиш', 'Продолжить')}
              </Button>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground underline"
                onClick={() => setMode('login')}
              >
                {t('Аккаунтингиз бор? Киринг', 'Уже есть аккаунт? Войдите')}
              </button>
            </form>
          ) : registerStep === 'verify' ? (
            <div className="space-y-4 text-center">
              <p className="text-foreground">
                {t('Telegram орқали рақамингизни тасдиқланг. Агар бот очилмаган бўлса — тугмани босинг:', 'Подтвердите номер через Telegram. Если бот не открылся — нажмите кнопку:')}
              </p>
              <Button asChild className="cta-primary w-full h-12 text-lg font-bold rounded-full">
                <a href={botUrl ?? '#'} target="_blank" rel="noreferrer">
                  <Send className="mr-2 h-5 w-5" />
                  {t('Telegram-ни очиш', 'Открыть Telegram')}
                </a>
              </Button>
              <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('Тасдиқлаш кутилмоқда... Telegram-да "Сайтга қайтиш" тугмасини босинг — эски вкладкага қайтманг!', 'Ждём подтверждения... В Telegram нажмите кнопку «Сайтга қайтиш» — не возвращайтесь на старую вкладку!')}
              </div>
              <button type="button" className="w-full text-sm text-muted-foreground underline" onClick={resetRegisterFlow}>
                {t('Ортга', 'Назад')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4" autoComplete="off">
              <div className="flex items-center gap-2 text-green-600 text-sm justify-center">
                <CheckCircle2 className="h-4 w-4" />
                {t('Телефон рақами тасдиқланди', 'Номер телефона подтверждён')}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Логин ўйлаб топинг', 'Придумайте логин')}</label>
                <Input
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Парол (камида 6 белги)', 'Пароль (не короче 6 символов)')}</label>
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('Паролни такрорланг', 'Повторите пароль')}</label>
                <PasswordInput
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="text-lg h-12"
                  disabled={isLoading}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" className="cta-primary w-full h-12 text-lg font-bold rounded-full" disabled={isLoading}>
                {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : t('Рўйхатдан ўтиш', 'Регистрация')}
              </Button>
            </form>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};

export default AuthPage;
