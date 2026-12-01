// Our own Prava On / Avtotest7 branches (the owner's words, 2026-12-02):
//  - Tinchlik: the "Avtotest7" card on Yandex Maps, Beruniy 83, next to the Tinchlik metro;
//  - Novza: next to the Novza metro (no street address on file: the map buttons search for it).
// No phone numbers here on purpose.
export interface Branch {
  id: string;
  name: string;
  nameRu: string;
  address: string;
  addressRu: string;
  hours?: string;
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
    yandexUrl: 'https://yandex.uz/maps/?text=Avtotest7%20Novza',
    gisUrl: 'https://2gis.uz/tashkent/search/Avtotest7%20Novza',
    googleUrl: 'https://www.google.com/maps/search/?api=1&query=Avtotest7+Novza+metro',
  },
];

export const branchGoogleUrl = (b: Branch) => b.googleUrl;
