import { useLandingLang } from '@/hooks/useLandingLang';
import { PageShell } from '@/components/PageShell';
import { LangSwitcher } from '@/components/landing/LangSwitcher';

// Public page "how to delete your Prava On account" -- the web link Google Play asks for in
// the Data safety form (prava-on.com/#/delete-account). Account deletion itself is in
// Profile -> "Delete account" (app and site), server function delete-account.
const TEXT = {
  uz: {
    title: 'Ҳисобни ўчириш',
    intro: 'Prava On ҳисобингизни ва унинг маълумотларини истаган пайтда ўчиришингиз мумкин.',
    stepsTitle: 'Илова ёки сайтда:',
    steps: ['Prava On иловаси ёки prava-on.com сайтига киринг.', 'Профиль бўлимини очинг.', '«Ҳисобни ўчириш» тугмасини босинг ва тасдиқланг.'],
    whatTitle: 'Нима ўчирилади',
    what: ['Логин, телефон рақами, исм, Telegram боғланиши ва профил расми.', 'Ўқув прогресси, хатолар, сақланганлар, дуэль ва турнир натижалари.', 'Тўловлар ҳақидаги ёзувлар бухгалтерия ҳисоби учун шахсий маълумотларсиз сақланиб қолади.'],
    helpTitle: 'Иловага кира олмасангиз',
    help: 'Telegram @avto_test7, телефон +998 55 513 27 77 ёки developer@prava-on.com га ёзинг — ҳисобингизни 7 кун ичида ўчирамиз.',
  },
  ru: {
    title: 'Удаление аккаунта',
    intro: 'Вы можете в любой момент удалить свой аккаунт Prava On и его данные.',
    stepsTitle: 'В приложении или на сайте:',
    steps: ['Войдите в приложение Prava On или на сайт prava-on.com.', 'Откройте раздел «Профиль».', 'Нажмите «Удалить аккаунт» и подтвердите.'],
    whatTitle: 'Что удаляется',
    what: ['Логин, номер телефона, имя, привязка Telegram и фото профиля.', 'Учебный прогресс, ошибки, сохранённое, результаты дуэлей и турнира.', 'Записи о платежах сохраняются без персональных данных для бухгалтерского учёта.'],
    helpTitle: 'Если не можете войти',
    help: 'Напишите в Telegram @avto_test7, позвоните +998 55 513 27 77 или на developer@prava-on.com — удалим аккаунт в течение 7 дней.',
  },
  en: {
    title: 'Delete your account',
    intro: 'You can delete your Prava On account and its data at any time.',
    stepsTitle: 'In the app or on the website:',
    steps: ['Sign in to the Prava On app or prava-on.com.', 'Open Profile.', 'Tap "Delete account" and confirm.'],
    whatTitle: 'What is deleted',
    what: ['Login, phone number, name, Telegram link and profile photo.', 'Study progress, mistakes, saved items, duel and tournament results.', 'Payment records are kept without personal data for accounting.'],
    helpTitle: 'If you cannot sign in',
    help: 'Message Telegram @avto_test7, call +998 55 513 27 77 or email developer@prava-on.com, and we will delete the account within 7 days.',
  },
};

const LAT: Record<string, string> = { А:'A',Б:'B',В:'V',Г:'G',Д:'D',Е:'E',Ё:'Yo',Ж:'J',З:'Z',И:'I',Й:'Y',К:'K',Қ:'Q',Л:'L',М:'M',Н:'N',О:'O',П:'P',Р:'R',С:'S',Т:'T',У:'U',Ў:"O'",Ф:'F',Х:'X',Ҳ:'H',Ц:'Ts',Ч:'Ch',Ш:'Sh',Ъ:"'",Ы:'I',Ь:'',Э:'E',Ю:'Yu',Я:'Ya' };
const lat = (s: string) => [...s].map((c) => LAT[c] ?? (LAT[c.toUpperCase()] ? LAT[c.toUpperCase()].toLowerCase() : c)).join('');

export default function DeleteAccountInfoPage() {
  const { lang, setLang } = useLandingLang();
  const base = lang === 'ru' ? TEXT.ru : lang === 'en' ? TEXT.en : TEXT.uz;
  const tx = (s: string) => (lang === 'uzl' ? lat(s) : s);
  return (
    <div className="min-h-screen relative">
      <div className="landing-glow" aria-hidden />
      <PageShell title={tx(base.title)} actions={<LangSwitcher lang={lang} setLang={setLang} />}>
        <div className="space-y-8 text-sm leading-relaxed text-muted-foreground">
          <p>{tx(base.intro)}</p>
          <section>
            <h2 className="mb-3 font-display text-lg font-bold text-foreground">{tx(base.stepsTitle)}</h2>
            <ol className="list-decimal space-y-2 pl-5">{base.steps.map((s) => <li key={s}>{tx(s)}</li>)}</ol>
          </section>
          <section>
            <h2 className="mb-3 font-display text-lg font-bold text-foreground">{tx(base.whatTitle)}</h2>
            <ul className="list-disc space-y-2 pl-5">{base.what.map((s) => <li key={s}>{tx(s)}</li>)}</ul>
          </section>
          <section>
            <h2 className="mb-3 font-display text-lg font-bold text-foreground">{tx(base.helpTitle)}</h2>
            <p>{tx(base.help)}</p>
          </section>
        </div>
      </PageShell>
    </div>
  );
}
