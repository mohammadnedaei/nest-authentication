import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ObjectId } from 'mongodb';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { MobileOtp } from './entities/mobile-otp.entity';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let jwtService: jest.Mocked<JwtService>;
  let mobileOtpRepo: { find: jest.Mock; save: jest.Mock; create: jest.Mock };

  const userFactory = (overrides?: Partial<Record<string, unknown>>) => ({
    id: new ObjectId(),
    email: 'john@example.com',
    mobile: null,
    passwordHash: '$2b$10$hash',
    refreshTokenHash: null,
    name: 'john',
    isPremium: false,
    isAdmin: false,
    ...overrides,
  });

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      createEmailUser: jest.fn(),
      toPublicUser: jest.fn(),
      updateRefreshTokenHash: jest.fn(),
      findByMobile: jest.fn(),
      createMobileUser: jest.fn(),
      findById: jest.fn(),
      setPasswordAndClearRefresh: jest.fn(),
      setPasswordHash: jest.fn(),
    } as unknown as jest.Mocked<UsersService>;

    jwtService = {
      signAsync: jest.fn(),
      verifyAsync: jest.fn(),
    } as unknown as jest.Mocked<JwtService>;

    mobileOtpRepo = {
      find: jest.fn(),
      save: jest.fn(),
      create: jest.fn(dto => dto),
    };
    mobileOtpRepo.find.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'JWT_SECRET') return 'secret';
              if (key === 'JWT_REFRESH_SECRET') return 'refresh-secret';
              if (key === 'ACCESS_TOKEN_EXPIRES_IN') return '15m';
              if (key === 'REFRESH_TOKEN_EXPIRES_IN') return '7d';
              if (key === 'PASSWORD_HASH_ROUNDS') return '10';
              if (key === 'OTP_HASH_ROUNDS') return '8';
              if (key === 'NODE_ENV') return 'test';
              return undefined;
            }),
            getOrThrow: jest.fn(() => 'secret'),
          },
        },
        { provide: getRepositoryToken(PasswordResetToken), useValue: { find: jest.fn(), save: jest.fn(), create: jest.fn() } },
        { provide: getRepositoryToken(MobileOtp), useValue: mobileOtpRepo },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('registers an email user and issues tokens', async () => {
    const user = userFactory();
    usersService.findByEmail.mockResolvedValue(null);
    usersService.createEmailUser.mockResolvedValue(user as never);
    usersService.toPublicUser.mockReturnValue({ id: user.id.toHexString(), email: user.email } as never);
    jwtService.signAsync.mockResolvedValueOnce('access').mockResolvedValueOnce('refresh');

    const result = await service.register({ email: 'john@example.com', password: 'Strong!Pass123' });

    expect(usersService.createEmailUser).toHaveBeenCalled();
    expect(jwtService.signAsync).toHaveBeenCalledTimes(2);
    expect(usersService.updateRefreshTokenHash).toHaveBeenCalled();
    expect(result.accessToken).toBe('access');
    expect(result.refreshToken).toBe('refresh');
  });

  it('rejects duplicate email registration', async () => {
    usersService.findByEmail.mockResolvedValue(userFactory() as never);

    await expect(service.register({ email: 'john@example.com', password: 'Strong!Pass123' })).rejects.toBeDefined();
  });

  it('routes OTP request by signup intent', async () => {
    usersService.findByMobile.mockResolvedValue(null);
    mobileOtpRepo.save.mockResolvedValue({});

    const result = await service.requestMobileOtp('+1234567890', 'signup');

    expect(mobileOtpRepo.save).toHaveBeenCalled();
    expect(result).toHaveProperty('message', 'OTP sent');
  });

  it('routes OTP request by signin intent and rejects unknown mobile', async () => {
    usersService.findByMobile.mockResolvedValue(null);
    await expect(service.requestMobileOtp('+1234567890', 'signin')).rejects.toBeDefined();
  });

  it('completes mobile signup auth with valid OTP', async () => {
    const otp = '123456';
    const hashed = await bcrypt.hash(otp, 8);
    const user = userFactory({ email: null, mobile: '+1234567890', passwordHash: null });
    usersService.findByMobile.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    usersService.createMobileUser.mockResolvedValue(user as never);
    usersService.toPublicUser.mockReturnValue({ id: user.id.toHexString(), mobile: user.mobile } as never);
    jwtService.signAsync.mockResolvedValueOnce('access').mockResolvedValueOnce('refresh');
    mobileOtpRepo.find.mockResolvedValue([
      { codeHash: hashed, consumedAt: null, expiresAt: new Date(Date.now() + 60000), createdAt: new Date() },
    ]);
    mobileOtpRepo.save.mockResolvedValue({});

    const result = await service.mobileOtpAuth({ mobile: '+1234567890', otp, intent: 'signup' });

    expect(usersService.createMobileUser).toHaveBeenCalled();
    expect(result.accessToken).toBe('access');
  });

  it('fails mobile signin auth when user does not exist', async () => {
    usersService.findByMobile.mockResolvedValue(null);
    await expect(service.mobileOtpAuth({ mobile: '+1234567890', otp: '123456', intent: 'signin' })).rejects.toBeDefined();
  });

  it('refreshes tokens from valid refresh token', async () => {
    const user = userFactory({ refreshTokenHash: await bcrypt.hash('refresh-token', 10) });
    usersService.findById.mockResolvedValue(user as never);
    usersService.toPublicUser.mockReturnValue({ id: user.id.toHexString(), email: user.email } as never);
    jwtService.verifyAsync.mockResolvedValue({ sub: user.id.toHexString() } as never);
    jwtService.signAsync.mockResolvedValueOnce('new-access').mockResolvedValueOnce('new-refresh');

    const result = await service.refresh('refresh-token');

    expect(result.accessToken).toBe('new-access');
    expect(result.refreshToken).toBe('new-refresh');
  });

  it('changes password when current password is valid', async () => {
    const oldHash = await bcrypt.hash('Current!Pass123', 10);
    const user = userFactory({ passwordHash: oldHash });
    usersService.findById.mockResolvedValue(user as never);

    await service.changePassword(user.id.toHexString(), 'Current!Pass123', 'NewStrong!Pass123');

    expect(usersService.setPasswordHash).toHaveBeenCalledWith(user.id.toHexString(), expect.any(String));
  });
});
