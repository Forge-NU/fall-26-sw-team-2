import type { LocationCategory, LocationResponse, PinnedLocation } from 'shared-types';

// Shared identities for the named places used by map, trip and save fixtures.
// IDs are explicit fixtures, not a runtime merge of places with similar names.
function place(
  id: string, providerPlaceId: string, name: string, city: string,
  latitude: number, longitude: number, category: LocationCategory,
  rating: LocationResponse['rating'] = null,
  area: string | null = null,
): PinnedLocation {
  return {
    id, provider: 'geoapify', providerPlaceId, name, city, area, latitude, longitude,
    address: null, region: null, countryCode: 'PT', category, rating,
  };
}

export const mockLocations = [
  place('map-timeout', 'mock-osm-map-timeout', 'Time Out Market', 'Lisbon', 38.707019, -9.145949, 'food', { average: 4.4, count: 90 }, 'Cais do Sodré'),
  place('map-lx', 'mock-osm-map-lx', 'LX Factory', 'Lisbon', 38.703275, -9.178535, 'activities', null, 'Alcântara'),
  place('map-lello', 'mock-osm-map-lello', 'Livraria Lello', 'Porto', 41.146861, -8.614889, 'sightseeing', { average: 4.3, count: 15 }, 'Vitória'),
  place('map-belem', 'mock.belem', 'Pastéis de Belém', 'Lisbon', 38.697464, -9.203213, 'food', { average: 4.7, count: 60 }, 'Belém'),
  place('map-castelo', 'mock-osm-map-castelo', 'Castelo de São Jorge', 'Lisbon', 38.7139, -9.1335, 'sightseeing', null, 'Alfama'),
  place('map-graca', 'mock.miradouro-graca', 'Miradouro da Graça', 'Lisbon', 38.716389, -9.131667, 'sightseeing', null, 'Graça'),
  place('mock-pena', 'mock.pena-palace', 'Pena Palace', 'Sintra', 38.787586, -9.390616, 'sightseeing'),
  place('mock-quinta', 'mock.quinta-regaleira', 'Quinta da Regaleira', 'Sintra', 38.796167, -9.395966, 'sightseeing'),
  place('mock-rainha', 'mock.praia-rainha', 'Praia da Rainha', 'Cascais', 38.696392, -9.420598, 'sightseeing'),
];
