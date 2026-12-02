// Our own Prava On / Avtotest7 branches (the owner's words, 2026-12-02):
//  - Tinchlik: the "Avtotest7" card on Yandex Maps, Beruniy 83, next to the Tinchlik metro;
//  - Novza: the point and the phone number the owner sent.
// One phone number for both branches (the owner, 2026-12-02).
export interface Branch {
  id: string;
  name: string;
  nameRu: string;
  address: string;
  addressRu: string;
  hours?: string;
  phone?: string;
  /** exact point, when we have it */
  lat?: number;
  lng?: number;
  yandexUrl: string;
  gisUrl: string;
  googleUrl: string;
}

export const BRANCHES: Branch[] = [
  {
    id: 'tinchlik',
    name: 'Тинчлик филиали',
    nameRu: 'Филиал Тинчлик',
    address: 'Тошкент, Беруний кўчаси, 83-уй (Тинчлик метроси яқинида)',
    addressRu: 'Ташкент, улица Беруни, 83 (рядом с метро Тинчлик)',
    hours: '09:00 – 22:00',
    phone: '+998 55 513 27 77',
    lat: 41.333688,
    lng: 69.218005,
    yandexUrl: 'https://yandex.uz/maps/org/avtotest7/190790744089/?ll=69.218005%2C41.333688&z=16',
    gisUrl: 'https://2gis.uz/tashkent/firm/70000001118149618',
    googleUrl: 'https://www.google.com/maps/search/?api=1&query=41.333688,69.218005',
  },
  {
    id: 'novza',
    name: 'Новза филиали',
    nameRu: 'Филиал Новза',
    address: 'Тошкент, Новза метроси яқинида',
    addressRu: 'Ташкент, рядом с метро Новза',
    phone: '+998 55 513 27 77',
    lat: 41.288832,
    lng: 69.229788,
    yandexUrl: 'https://yandex.uz/maps/?pt=69.229788%2C41.288832&ll=69.229788%2C41.288832&z=16',
    gisUrl: 'https://2gis.uz/tashkent/geo/69.229788%2C41.288832',
    googleUrl: 'https://www.google.com/maps?q=41.288832,69.229788&ll=41.288832,69.229788&z=16',
  },
];

export const branchGoogleUrl = (b: Branch) => b.googleUrl;
