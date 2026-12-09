import {
  categoryFromGoogle,
  googleAreaOf,
  googleFeatureType,
  placeProviderOf,
  toProviderPlaceFromGoogle,
  toSuggestionFromGoogle,
  type GooglePlace,
} from './google-mapping';

describe('categoryFromGoogle', () => {
  it.each([
    [['cafe', 'bakery', 'food_store'], 'food'],
    [['ramen_restaurant', 'restaurant'], 'food'],
    [['lodging', 'restaurant'], 'hotels'],
    [['museum', 'tourist_attraction'], 'sightseeing'],
    [['amusement_park', 'tourist_attraction'], 'activities'],
    [['park'], 'sightseeing'],
    [['place_of_worship'], 'sightseeing'],
    [['night_club', 'bar'], 'food'],
    [['beach'], 'activities'],
    [['secondary_school', 'school'], null],
    [[], null],
  ] as const)('%p is %p', (types, category) => {
    expect(categoryFromGoogle(types)).toBe(category);
  });

  it('is null without types', () => {
    expect(categoryFromGoogle(undefined)).toBeNull();
  });
});

describe('googleFeatureType', () => {
  it.each([
    [['establishment', 'point_of_interest', 'cafe'], 'poi'],
    [['locality', 'political'], 'place'],
    [['country', 'political'], 'country'],
    [['administrative_area_level_1', 'political'], 'region'],
    [['neighborhood', 'political'], 'neighborhood'],
    [['route'], 'street'],
    [['secondary_school'], 'poi'],
  ] as const)('%p is %p', (types, featureType) => {
    expect(googleFeatureType(types)).toBe(featureType);
  });
});

describe('placeProviderOf', () => {
  it.each([
    ['ChIJN1t_tDeuEmsRUsoyG83frY4', 'google'],
    ['EiQxMjMgTWFpbiBTdCwgQm9zdG9u', 'google'],
    ['w314752241', 'geoapify'],
    ['n398922337', 'geoapify'],
    ['51a8b2c3d4e5f60718293a4b5c6d7e8f90', 'geoapify'],
  ] as const)('%p is %p', (id, provider) => {
    expect(placeProviderOf(id)).toBe(provider);
  });
});

const tatte: GooglePlace = {
  id: 'ChIJ_tatte',
  displayName: { text: 'Tatte Bakery & Cafe' },
  formattedAddress: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
  location: { latitude: 42.3726, longitude: -71.117 },
  types: ['cafe', 'bakery'],
  addressComponents: [
    { longText: '1288', shortText: '1288', types: ['street_number'] },
    {
      longText: 'Massachusetts Avenue',
      shortText: 'Massachusetts Ave',
      types: ['route'],
    },
    {
      longText: 'Harvard Square',
      shortText: 'Harvard Square',
      types: ['neighborhood', 'political'],
    },
    { longText: 'Cambridge', shortText: 'Cambridge', types: ['locality'] },
    {
      longText: 'Massachusetts',
      shortText: 'MA',
      types: ['administrative_area_level_1'],
    },
    { longText: 'United States', shortText: 'US', types: ['country'] },
  ],
};

describe('toProviderPlaceFromGoogle', () => {
  it('maps a Place Details response', () => {
    expect(toProviderPlaceFromGoogle(tatte)).toEqual({
      kind: 'place',
      placeId: 'ChIJ_tatte',
      name: 'Tatte Bakery & Cafe',
      latitude: 42.3726,
      longitude: -71.117,
      address: '1288 Massachusetts Ave, Cambridge, MA 02138, USA',
      city: 'Cambridge',
      region: 'Massachusetts',
      countryCode: 'US',
      area: 'Harvard Square',
      category: 'food',
    });
  });

  it('is null without a name or a location', () => {
    expect(
      toProviderPlaceFromGoogle({ ...tatte, displayName: undefined }),
    ).toBeNull();
    expect(
      toProviderPlaceFromGoogle({ ...tatte, location: undefined }),
    ).toBeNull();
  });
});

describe('googleAreaOf', () => {
  const withoutNeighborhood = {
    ...tatte,
    addressComponents: tatte.addressComponents!.filter(
      (c) => !c.types?.includes('neighborhood'),
    ),
  };

  it('falls back to the street and number', () => {
    expect(googleAreaOf(withoutNeighborhood, 'Tatte')).toBe(
      'Massachusetts Ave 1288',
    );
  });

  it('skips a neighbourhood that only repeats the city', () => {
    const place = {
      ...tatte,
      addressComponents: [
        { longText: 'Cambridge', types: ['neighborhood'] },
        { longText: 'Cambridge', types: ['locality'] },
      ],
    };
    expect(googleAreaOf(place, 'Tatte')).toBeNull();
  });
});

describe('toSuggestionFromGoogle', () => {
  it('maps a prediction, with no coordinates', () => {
    expect(
      toSuggestionFromGoogle({
        placeId: 'ChIJ_ichiran',
        structuredFormat: {
          mainText: { text: 'Ichiran Shibuya' },
          secondaryText: { text: 'Shibuya City, Tokyo, Japan' },
        },
        types: ['ramen_restaurant', 'establishment'],
      }),
    ).toEqual({
      placeId: 'ChIJ_ichiran',
      name: 'Ichiran Shibuya',
      description: 'Shibuya City, Tokyo, Japan',
      featureType: 'poi',
      latitude: null,
      longitude: null,
      category: 'food',
    });
  });
});
