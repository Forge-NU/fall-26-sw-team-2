import {
  MAX_MAP_PINS,
  crossesAntimeridian,
  gridFor,
  inViewportSql,
  viewportWidth,
} from './map-viewport';

const lisbon = { north: 38.75, south: 38.68, east: -9.1, west: -9.2 };
// Fiji to Samoa, across the antimeridian
const pacific = { north: -10, south: -20, east: -170, west: 175 };

// How many grid cells a viewport touches along one axis
function cellsAcross(from: number, to: number, cell: number) {
  return Math.floor(to / cell) - Math.floor(from / cell) + 1;
}

describe('map viewport', () => {
  it('measures width across the antimeridian', () => {
    expect(crossesAntimeridian(lisbon)).toBe(false);
    expect(crossesAntimeridian(pacific)).toBe(true);
    expect(viewportWidth(lisbon)).toBeCloseTo(0.1);
    expect(viewportWidth(pacific)).toBeCloseTo(15);
  });

  it('uses one box, or two across the antimeridian', () => {
    expect(inViewportSql(lisbon).sql.match(/<@ box/g)).toHaveLength(1);
    const across = inViewportSql(pacific);
    expect(across.sql.match(/<@ box/g)).toHaveLength(2);
    expect(across.values).toEqual([175, -20, 180, -10, -180, -20, -170, -10]);
  });

  describe('gridFor', () => {
    it('halves the cell with each zoom, lined up with the world', () => {
      const { zoom, cell } = gridFor(lisbon);
      expect(cell).toBe(360 / 2 ** zoom);
      // Integer number of cells around the world, so one edge is on the
      // antimeridian
      expect(Number.isInteger(360 / cell)).toBe(true);
    });

    it('never has more cells in view than the pin cap', () => {
      const viewports = [
        lisbon,
        pacific,
        { north: 90, south: -90, east: 180, west: -180 },
        { north: 60, south: 30, east: 20, west: -10 },
        { north: 38.7001, south: 38.7, east: -9.1, west: -9.1001 },
        { north: 10, south: 9.999, east: 179.9, west: 179.8 },
      ];
      for (const bounds of viewports) {
        const { cell } = gridFor(bounds);
        const wide = cellsAcross(
          bounds.west + 180,
          bounds.west + 180 + viewportWidth(bounds),
          cell,
        );
        const tall = cellsAcross(bounds.south + 90, bounds.north + 90, cell);
        expect(wide).toBeLessThanOrEqual(17);
        expect(tall).toBeLessThanOrEqual(17);
        expect(wide * tall).toBeLessThanOrEqual(MAX_MAP_PINS);
      }
    });

    it('still has a grid for a zero-sized viewport', () => {
      const point = { north: 1, south: 1, east: 1, west: 1 };
      expect(gridFor(point).cell).toBeGreaterThan(0);
    });
  });
});
