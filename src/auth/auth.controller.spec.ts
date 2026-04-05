import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: jest.Mocked<AuthService>;

  beforeEach(async () => {
    authService = {
      register: jest.fn(),
      login: jest.fn(),
      requestMobileOtp: jest.fn(),
      mobileOtpAuth: jest.fn(),
      refresh: jest.fn(),
      requestPasswordReset: jest.fn(),
      validateResetToken: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
    } as unknown as jest.Mocked<AuthService>;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates mobile OTP request to service', async () => {
    authService.requestMobileOtp.mockResolvedValue({ message: 'OTP sent' } as never);

    await controller.requestMobileOtp({ mobile: '+1234567890', intent: 'signup' });

    expect(authService.requestMobileOtp).toHaveBeenCalledWith('+1234567890', 'signup');
  });

  it('delegates mobile OTP auth to service', async () => {
    authService.mobileOtpAuth.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' } as never);

    await controller.mobileOtpAuth({ mobile: '+1234567890', otp: '123456', intent: 'signin' });

    expect(authService.mobileOtpAuth).toHaveBeenCalledWith({
      mobile: '+1234567890',
      otp: '123456',
      intent: 'signin',
    });
  });
});
