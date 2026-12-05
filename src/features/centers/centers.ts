// The 14 official exam centers (imtihon markazlari), transcribed by hand from the
// screenshots of the official bot the owner sent (2026-11-16). Addresses are the
// official ones, kept here in Uzbek Cyrillic (converted once from the Latin
// originals and checked by hand); t() shows them in Latin for «O‘zbekcha (lotin)». Map links are built from the coordinates in
// the Google links of those screenshots.

export interface ExamCenter {
  id: string;
  name: string;
  nameRu: string;
  address: string;
  /** Bus / metro, only where the source gives it. */
  transport?: string;
  transportRu?: string;
  phones: string[];
  email: string;
  lat: number;
  lng: number;
}

const COMMON_PHONE = '+998 55 510 20 02';
const COMMON_EMAIL = 'info@yim.uz';

export const EXAM_CENTERS: ExamCenter[] = [
  {
    id: 'toshkent-shahri',
    name: 'Тошкент шаҳри',
    nameRu: 'город Ташкент',
    address: '100012, Тошкент ш., Янгиҳаёт тумани, Файзли МФЙ, 87-уй',
    transport: 'Автобус: 40, 58, 62, 66, 105, 126, 143; Метро: Турон бекати',
    transportRu: 'Автобус: 40, 58, 62, 66, 105, 126, 143; Метро: станция Turon',
    phones: ['+998 55 513 20 02', COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 41.20725,
    lng: 69.24436,
  },
  {
    id: 'toshkent-viloyati',
    name: 'Тошкент вилояти',
    nameRu: 'Ташкентская область',
    address: 'Тошкент вилояти, Оҳангарон тумани, Убайд МФЙ ҳудудида',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.93416,
    lng: 69.59209,
  },
  {
    id: 'fargona-viloyati',
    name: 'Фарғона вилояти',
    nameRu: 'Ферганская область',
    address: 'Фарғона шаҳри, Ўрташура МФЙ, Водий кўчаси, 60А',
    transport: 'Автобус: 6-А, 6-Б',
    transportRu: 'Автобус: 6-А, 6-Б',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.370621,
    lng: 71.757844,
  },
  {
    id: 'andijon-viloyati',
    name: 'Андижон вилояти',
    nameRu: 'Андижанская область',
    address: 'Андижон тумани, Тошлоқ МФЙ, Тошлоқ кўчаси, 553-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.715834,
    lng: 72.296228,
  },
  {
    id: 'sirdaryo-viloyati',
    name: 'Сирдарё вилояти',
    nameRu: 'Сырдарьинская область',
    address: 'Сирдарё вилояти, Сайхунобод тумани, Бахмалсой МФЙ',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.617398,
    lng: 68.8281,
  },
  {
    id: 'jizzax-viloyati',
    name: 'Жиззах вилояти',
    nameRu: 'Джизакская область',
    address: 'Жиззах вилояти, Шароф Рашидов тумани',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.21134,
    lng: 67.938327,
  },
  {
    id: 'namangan-viloyati',
    name: 'Наманган вилояти',
    nameRu: 'Наманганская область',
    address: 'Наманган шаҳри, Юксалиш МФЙ, Нуробод-7 кўчаси, 31-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 41.032183,
    lng: 71.539529,
  },
  {
    id: 'qashqadaryo-viloyati',
    name: 'Қашқадарё вилояти',
    nameRu: 'Кашкадарьинская область',
    address: 'Қарши шаҳри, Қавали МФЙ, Жанубий саноат зонаси, 115-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 38.798938,
    lng: 65.812593,
  },
  {
    id: 'samarqand-viloyati',
    name: 'Самарқанд вилояти',
    nameRu: 'Самаркандская область',
    address: 'Пастдарғом тумани, Камолот МФЙ, Камолот қишлоғи, 369-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 39.667623,
    lng: 66.811112,
  },
  {
    id: 'buxoro-viloyati',
    name: 'Бухоро вилояти',
    nameRu: 'Бухарская область',
    address: 'Бухоро тумани, Истиқбол МФЙ, Кобдун кўчаси, 189-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 39.841361,
    lng: 64.496064,
  },
  {
    id: 'navoiy-viloyati',
    name: 'Навоий вилояти',
    nameRu: 'Навоийская область',
    address: 'Кармана тумани, Янги ариқ кўчаси, 712-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 40.066251,
    lng: 65.356825,
  },
  {
    id: 'qoraqalpogiston',
    name: 'Қорақалпоғистон Республикаси',
    nameRu: 'Республика Каракалпакстан',
    address: 'Нукус шаҳри, Тахиатош шоҳ кўчаси, Наукан боғи кўчаси, 30-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 42.411405,
    lng: 59.633039,
  },
  {
    id: 'xorazm-viloyati',
    name: 'Хоразм вилояти',
    nameRu: 'Хорезмская область',
    address: 'Урганч тумани, Комилжон Отаниёзов МФЙ, Истиқлол кўчаси, 27/1-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 41.638021,
    lng: 60.687047,
  },
  {
    id: 'surxondaryo-viloyati',
    name: 'Сурхондарё вилояти',
    nameRu: 'Сурхандарьинская область',
    address: 'Термиз шаҳри, Янгиобод МФЙ, Лимонзор кўчаси, 99-уй',
    phones: [COMMON_PHONE],
    email: COMMON_EMAIL,
    lat: 37.280899,
    lng: 67.198739,
  },
];

export const googleMapsUrl = (c: ExamCenter) => `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`;
export const yandexMapsUrl = (c: ExamCenter) => `https://yandex.uz/maps/?pt=${c.lng},${c.lat}&z=16&l=map`;
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
