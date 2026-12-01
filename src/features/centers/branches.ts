// Our own Prava On / Avtotest7 branches. Facts taken from the 2GIS and Yandex Maps
// listings of "Avtotest7" (checked 2026-12-01): addresses, shared phone, hours, coordinates.
export interface Branch {
  id: string;
  name: string;
  nameRu: string;
  address: string;
  addressRu: string;
  hours: string;
  phone: string;
  lat: number;
  lng: number;
  yandexUrl: string;
  gisUrl: string;
}

export const BRANCHES: Branch[] = [
  {
    id: 'tinchlik',
    name: 'Тинчлик филиали',
    nameRu: 'Филиал Тинчлик',
    address: 'Тошкент, Юнусобод тумани, 8-квартал, 23-уй (1-қават)',
    addressRu: 'Ташкент, Юнусабадский район, 8-й квартал, 23 (1 этаж)',
    hours: '09:00 – 22:00',
    phone: '+998 90 345 92 93',
    lat: 41.36951,
    lng: 69.281663,
    yandexUrl: 'https://yandex.uz/maps/?pt=69.281663,41.36951&z=17&l=map',
    gisUrl: 'https://2gis.uz/tashkent/firm/70000001113936535',
  },
  {
    id: 'novza',
    name: 'Новза филиали',
    nameRu: 'Филиал Новза',
    address: 'Тошкент, Беруний кўчаси, 83-уй (2-қават), Олмазор тумани',
    addressRu: 'Ташкент, проспект Беруни, 83 (2 этаж), Алмазарский район',
    hours: '09:00 – 22:00',
    phone: '+998 90 345 92 93',
    lat: 41.333891,
    lng: 69.217498,
    yandexUrl: 'https://yandex.uz/maps/org/avtotest7/190790744089/',
    gisUrl: 'https://2gis.uz/tashkent/firm/70000001118149618',
  },
];

export const branchGoogleUrl = (b: Branch) => `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`;
