import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ObjectId } from 'mongodb';
import { UsersService } from '../users/users.service';
import { TwoFactorAuth } from './entities/two-factor-auth.entity';
import { TwoFactorService } from './two-factor.service';

describe('TwoFactorService', () => {
  let service: TwoFactorService;
  const usersService = {
    findById: jest.fn(),
  };
  const twoFactorRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((dto: unknown) => dto),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TwoFactorService,
        { provide: UsersService, useValue: usersService },
        { provide: getRepositoryToken(TwoFactorAuth), useValue: twoFactorRepo },
      ],
    }).compile();
    service = module.get<TwoFactorService>(TwoFactorService);
  });

  it('rejects setup when user does not exist', async () => {
    usersService.findById.mockResolvedValue(null);
    await expect(service.setupTwoFactor(new ObjectId().toHexString())).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns true verify when 2fa is not enabled', async () => {
    twoFactorRepo.findOne.mockResolvedValue({ enabled: false });
    await expect(service.verify(new ObjectId().toHexString(), '123456')).resolves.toBe(true);
  });

  it('enables 2fa when code is valid', async () => {
    twoFactorRepo.findOne.mockResolvedValue({ enabled: false, secret: 'A', userId: 'u1' });
    jest.spyOn(service as never, 'verifyTotp').mockReturnValue(true);

    const result = await service.verifyAndEnable('u1', '123456');

    expect(twoFactorRepo.save).toHaveBeenCalled();
    expect(result.success).toBe(true);
  });

  it('disables 2fa with valid verification', async () => {
    twoFactorRepo.findOne.mockResolvedValue({ enabled: true, secret: 'A', userId: 'u1', backupCodes: [] });
    jest.spyOn(service, 'verify').mockResolvedValue(true);

    const result = await service.disable('u1', '123456');

    expect(twoFactorRepo.delete).toHaveBeenCalled();
    expect(result.success).toBe(true);
  });

  it('throws disable when code is invalid', async () => {
    twoFactorRepo.findOne.mockResolvedValue({ enabled: true, secret: 'A', userId: 'u1', backupCodes: [] });
    jest.spyOn(service, 'verify').mockResolvedValue(false);

    await expect(service.disable('u1', '000000')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
