import {
  areaOf,
  categoryFromGeoapify,
  featureType,
  parseOsmId,
  stablePlaceId,
  toProviderPlace,
  toSuggestion,
  type GeoapifyFeature,
} from './geoapify-mapping';

// Trimmed from real responses (2026-12-04)
const tivoliDetails: GeoapifyFeature = {
  properties: {
    place_id: '519a967ece6b23294059024fae7f32d64b40f00102f901f1bcc21200',
    name: 'Tivoli',
    formatted: 'Tivoli Gardens, Vesterbrogade, 1609 Copenhagen, Denmark',
    address_line1: 'Tivoli Gardens',
    address_line2: 'Vesterbrogade, 1609 Copenhagen, Denmark',
    categories: ['entertainment', 'entertainment.theme_park', 'tourism.sights'],
    city: 'Copenhagen',
    state: 'Capital Region of Denmark',
    country_code: 'dk',
    lat: 55.6734161,
    lon: 12.5691819,
    datasource: {
      raw: { osm_type: 'w', osm_id: 314752241, 'name:en': 'Tivoli Gardens' },
    },
  },
};

describe('categoryFromGeoapify', () => {
  it.each([
    [['catering', 'catering.restaurant.portuguese'], 'food'],
    [['commercial.food_and_drink.bakery'], 'food'],
    [['accommodation.hotel', 'tourism.sights'], 'hotels'],
    [['entertainment.museum', 'tourism'], 'sightseeing'],
    [['entertainment.theme_park', 'tourism.sights'], 'activities'],
    [['religion.place_of_worship.buddhism'], 'sightseeing'],
    [['building.historic', 'heritage'], 'sightseeing'],
    [['beach'], 'activities'],
    [['sport.stadium'], 'activities'],
  ])('maps %p to %s', (categories, expected) => {
    expect(categoryFromGeoapify(categories)).toBe(expected);
  });

  it.each([[[]], [undefined], [['office.company']], [['cateringx']]])(
    'maps %p to null',
    (categories) => {
      expect(categoryFromGeoapify(categories)).toBeNull();
    },
  );
});

describe('place IDs', () => {
  it('uses the OpenStreetMap ID when there is one', () => {
    expect(stablePlaceId(tivoliDetails)).toBe('w314752241');
  });

  it("falls back to Geoapify's place_id", () => {
    const properties = { ...tivoliDetails.properties, datasource: undefined };
    expect(stablePlaceId({ properties })).toBe(properties.place_id);
  });

  it('parses only OSM IDs', () => {
    expect(parseOsmId('w314752241')).toEqual({
      osmType: 'w',
      osmId: '314752241',
    });
    expect(parseOsmId('5146f35bcf6b')).toBeNull();
    expect(parseOsmId('x1')).toBeNull();
  });
});

describe('toProviderPlace', () => {
  it('prefers the English name and drops it from the address', () => {
    expect(toProviderPlace(tivoliDetails)).toEqual({
      kind: 'place',
      placeId: 'w314752241',
      name: 'Tivoli Gardens',
      latitude: 55.6734161,
      longitude: 12.5691819,
      address: 'Vesterbrogade, 1609 Copenhagen, Denmark',
      city: 'Copenhagen',
      region: 'Capital Region of Denmark',
      countryCode: 'DK',
      area: null,
      category: 'activities',
    });
  });

  it('skips a place with no name', () => {
    expect(
      toProviderPlace({ properties: { place_id: 'ab', lat: 1, lon: 2 } }),
    ).toBeNull();
  });
});

describe('areaOf', () => {
  const props = (extra: Partial<GeoapifyFeature['properties']>) => ({
    place_id: 'ab',
    lat: 1,
    lon: 2,
    city: 'Lisbon',
    ...extra,
  });

  it('prefers the most local named area', () => {
    expect(
      areaOf(
        props({ suburb: 'Belém', district: 'Lisbon West' }),
        'Pastéis de Belém',
      ),
    ).toBe('Belém');
    expect(areaOf(props({ district: ' Alfama ' }), 'Castelo')).toBe('Alfama');
  });

  it('falls back to the street, as the address writes it', () => {
    expect(
      areaOf(
        props({
          address_line1: 'Pastéis de Belém',
          address_line2: 'R. de Belém 84-92, 1300-085 Lisboa, Portugal',
          street: 'R. de Belém',
          housenumber: '84-92',
        }),
        'Pastéis de Belém',
      ),
    ).toBe('R. de Belém 84-92');
  });

  it("uses the street field when the address doesn't name it", () => {
    expect(
      areaOf(
        props({
          address_line1: 'Museu',
          address_line2: 'Avenida X 3, Lisbon',
          street: 'Rua Augusta',
          housenumber: '24',
        }),
        'Museu',
      ),
    ).toBe('Rua Augusta 24');
    expect(areaOf(props({ street: 'Rua Augusta' }), 'Museu')).toBe(
      'Rua Augusta',
    );
  });

  it('never uses a postcode line when there is no street', () => {
    expect(
      areaOf(
        props({
          address_line1: 'Jardim',
          address_line2: '1100-148 Lisboa, Portugal',
        }),
        'Jardim',
      ),
    ).toBeNull();
  });

  it('skips anything that only repeats the name or the city', () => {
    expect(areaOf(props({ suburb: 'lisbon' }), 'Somewhere')).toBeNull();
    expect(
      areaOf(
        props({
          suburb: 'Belém',
          address_line1: 'Belém',
          address_line2: 'Lisbon, Portugal',
        }),
        'Belém',
      ),
    ).toBeNull();
    expect(areaOf(props({}), 'Somewhere')).toBeNull();
  });
});

describe('toSuggestion', () => {
  it('maps an autocomplete row', () => {
    expect(
      toSuggestion({
        place_id: '5146f35b',
        name: 'Tivoli Gardens',
        formatted: 'Tivoli Gardens, Vesterbrogade, 1609 Copenhagen, Denmark',
        address_line1: 'Tivoli Gardens',
        address_line2: 'Vesterbrogade, 1609 Copenhagen, Denmark',
        result_type: 'amenity',
        category: 'entertainment.theme_park',
        lat: 55.67,
        lon: 12.57,
      }),
    ).toEqual({
      placeId: '5146f35b',
      name: 'Tivoli Gardens',
      description: 'Vesterbrogade, 1609 Copenhagen, Denmark',
      featureType: 'poi',
      latitude: 55.67,
      longitude: 12.57,
      category: 'activities',
    });
  });

  it.each([
    ['city', 'place'],
    ['state', 'region'],
    ['country', 'country'],
    ['county', 'district'],
    ['unknown', 'address'],
    [undefined, 'address'],
  ])('maps result_type %p to %s', (resultType, expected) => {
    expect(featureType(resultType)).toBe(expected);
  });
});
