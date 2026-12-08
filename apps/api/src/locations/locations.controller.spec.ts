import { PATH_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { ResolveLocationDto } from './dto/resolve-location.dto';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';
import { RateLimitModule } from '../common/throttling/rate-limit.module';

describe('LocationsController', () => {
  let controller: LocationsController;

  const mockLocationsService = {
    resolve: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      imports: [RateLimitModule],
      controllers: [LocationsController],
      providers: [
        {
          provide: LocationsService,
          useValue: mockLocationsService,
        },
      ],
    }).compile();

    controller = module.get<LocationsController>(LocationsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  // The global 'api' prefix comes from main.ts, so the path must not repeat it (#87)
  it('is mounted at locations', () => {
    expect(Reflect.getMetadata(PATH_METADATA, LocationsController)).toBe(
      'locations',
    );
  });

  describe('resolve', () => {
    it('returns the resolved location from the service', async () => {
      const dto = {
        kind: 'custom',
        name: "Tia Rosa's kitchen",
      } as ResolveLocationDto;
      const result = { kind: 'custom', name: "Tia Rosa's kitchen" };
      mockLocationsService.resolve.mockResolvedValue(result);

      await expect(controller.resolve('user_1', dto)).resolves.toEqual(result);

      expect(mockLocationsService.resolve).toHaveBeenCalledWith('user_1', dto);
    });

    it('propagates errors from the service', async () => {
      mockLocationsService.resolve.mockRejectedValue(new Error('boom'));

      await expect(
        controller.resolve('user_1', { kind: 'custom', name: 'x' }),
      ).rejects.toThrow('boom');
    });
  });
});
