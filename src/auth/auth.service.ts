import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomInt } from 'crypto';
import { MongoRepository } from 'typeorm';
import type { StringValue } from 'ms';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { UsersService } from '../users/users.service';
import { MobileSignupDto } from './dto/mobile-signup.dto';
import { MobileSigninDto } from './dto/mobile-signin.dto';
import { MobileOtpAuthDto } from './dto/mobile-otp-auth.dto';
import { MobileOtp } from './entities/mobile-otp.entity';
import { User } from './entities/user.entity';

type MobileOtpPurpose = 'signup' | 'signin';

@Injectable()
/**
 * Provides authentication workflows for email/password and mobile OTP flows,
 * token issuance/refresh, and password recovery operations.
 */
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    @InjectRepository(PasswordResetToken) private readonly passwordResetTokens: MongoRepository<PasswordResetToken>,
    @InjectRepository(MobileOtp) private readonly mobileOtps: MongoRepository<MobileOtp>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Creates a high-entropy token used for password reset flows.
   *
   * @returns Hex-encoded cryptographically random token.
   */
  private generateToken(): string {
    return randomBytes(32).toString('hex');
  }

  /**
   * Generates a 6-digit numeric OTP code.
   *
   * @returns Numeric string in the `100000..999999` range.
   */
  private generateOtp(): string {
    return randomInt(100000, 1000000).toString();
  }

  /**
   * Normalizes mobile numbers by trimming and stripping spaces.
   *
   * @param mobile Raw mobile value.
   * @returns Normalized mobile string.
   */
  private normalizeMobile(mobile: string): string {
    return mobile.trim().replace(/\s+/g, '');
  }

  /**
   * Checks whether an OTP is exactly six numeric digits.
   *
   * @param value OTP candidate.
   * @returns `true` when OTP format is valid.
   */
  private isNumericOtp(value: string): boolean {
    return /^\d{6}$/.test(value);
  }

  /**
   * Configured bcrypt rounds for password and refresh-token hashing.
   */
  private get passwordSaltRounds(): number {
    const value = Number(this.configService.get<string>('PASSWORD_HASH_ROUNDS') ?? '12');
    return Number.isFinite(value) && value >= 8 && value <= 16 ? value : 12;
  }

  /**
   * Configured bcrypt rounds for hashing OTP values at rest.
   */
  private get otpSaltRounds(): number {
    const value = Number(this.configService.get<string>('OTP_HASH_ROUNDS') ?? '10');
    return Number.isFinite(value) && value >= 6 && value <= 14 ? value : 10;
  }

  /**
   * Secret key used only for refresh token signing and validation.
   */
  private get refreshTokenSecret(): string {
    return this.configService.get<string>('JWT_REFRESH_SECRET') ?? this.configService.getOrThrow<string>('JWT_SECRET');
  }

  /**
   * Configured access token expiration string.
   */
  private get accessTokenExpiresIn(): StringValue {
    return (this.configService.get<string>('ACCESS_TOKEN_EXPIRES_IN') ?? '15m') as StringValue;
  }

  /**
   * Configured refresh token expiration string.
   */
  private get refreshTokenExpiresIn(): StringValue {
    return (this.configService.get<string>('REFRESH_TOKEN_EXPIRES_IN') ?? '7d') as StringValue;
  }

  /**
   * Issues access and refresh JWT tokens for a user.
   *
   * @param user Authenticated user document.
   * @returns Signed access and refresh token pair.
   */
  private async issueTokens(user: User) {
    const payload = { sub: user.id.toHexString(), email: user.email ?? null, mobile: user.mobile ?? null };
    const accessToken = await this.jwtService.signAsync(payload, { expiresIn: this.accessTokenExpiresIn });
    const refreshToken = await this.jwtService.signAsync(payload, {
      expiresIn: this.refreshTokenExpiresIn,
      secret: this.refreshTokenSecret,
    });
    return { accessToken, refreshToken };
  }

  /**
   * Hashes and stores a refresh token value for server-side validation.
   *
   * @param userId User id.
   * @param refreshToken Plain refresh token.
   */
  private async saveRefreshToken(userId: string, refreshToken: string) {
    const hash = await bcrypt.hash(refreshToken, this.passwordSaltRounds);
    await this.usersService.updateRefreshTokenHash(userId, hash);
  }

  /**
   * Marks all active OTPs for mobile/purpose as consumed.
   *
   * @param mobile Normalized mobile.
   * @param purpose OTP intent.
   */
  private async setUsedMobileOtps(mobile: string, purpose: MobileOtpPurpose) {
    const active = await this.mobileOtps.find({ where: { mobile, purpose, consumedAt: null as never } });
    if (!active.length) return;
    const now = new Date();
    active.forEach(item => {
      item.consumedAt = now;
    });
    await this.mobileOtps.save(active);
  }

  /**
   * Creates and persists a new OTP challenge for a mobile and intent.
   *
   * @param mobile Normalized mobile.
   * @param purpose OTP intent.
   * @returns Response payload with expiry and OTP in non-production mode.
   */
  private async createMobileOtp(mobile: string, purpose: MobileOtpPurpose) {
    await this.setUsedMobileOtps(mobile, purpose);
    const code = this.generateOtp();
    const codeHash = await bcrypt.hash(code, this.otpSaltRounds);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await this.mobileOtps.save(
      this.mobileOtps.create({
        mobile,
        purpose,
        codeHash,
        expiresAt,
      }),
    );
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      return { message: 'OTP sent', expiresAt };
    }
    return { message: 'OTP sent', otp: code, expiresAt };
  }

  /**
   * Validates and consumes the most recent active OTP for mobile/intent.
   *
   * @param mobile Normalized mobile.
   * @param purpose OTP intent.
   * @param otp Provided OTP code.
   * @returns OTP entity when valid, otherwise `null`.
   */
  private async consumeValidMobileOtp(mobile: string, purpose: MobileOtpPurpose, otp: string) {
    const now = new Date();
    const candidates = await this.mobileOtps.find({ where: { mobile, purpose, consumedAt: null as never } });
    const valid = candidates
      .filter(item => item.expiresAt > now)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!valid) return null;
    const otpMatches = await bcrypt.compare(otp, valid.codeHash);
    if (!otpMatches) return null;
    valid.consumedAt = now;
    await this.mobileOtps.save(valid);
    return valid;
  }

  /**
   * Creates a user account from email/password credentials and issues JWT tokens.
   *
   * @param dto Email registration payload.
   * @returns Public user shape with issued tokens.
   */
  async register(dto: RegisterDto) {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new UnauthorizedException({ message: 'Email already in use', code: 'EMAIL_TAKEN' });
    }
    const passwordHash = await bcrypt.hash(dto.password, this.passwordSaltRounds);
    const user = await this.usersService.createEmailUser({
      email: dto.email,
      passwordHash,
    });
    const tokens = await this.issueTokens(user);
    await this.saveRefreshToken(user.id.toHexString(), tokens.refreshToken);
    return {
      user: this.usersService.toPublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  /**
   * Authenticates an existing email/password account and rotates refresh token hash.
   *
   * @param dto Email login payload.
   * @returns Public user shape with issued tokens.
   */
  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException({ message: 'Invalid credentials', code: 'INVALID_CREDENTIALS' });
    }
    if (!user.passwordHash) {
      throw new UnauthorizedException({ message: 'Password sign-in is not enabled for this account', code: 'PASSWORD_NOT_SET' });
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({ message: 'Invalid credentials', code: 'INVALID_CREDENTIALS' });
    }
    const tokens = await this.issueTokens(user);
    await this.saveRefreshToken(user.id.toHexString(), tokens.refreshToken);
    return {
      user: this.usersService.toPublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  private async requestMobileSignupOtp(mobile: string) {
    const normalizedMobile = this.normalizeMobile(mobile);
    const existing = await this.usersService.findByMobile(normalizedMobile);
    if (existing) {
      throw new BadRequestException({ message: 'Mobile already in use', code: 'MOBILE_TAKEN' });
    }
    return this.createMobileOtp(normalizedMobile, 'signup');
  }

  private async requestMobileSigninOtp(mobile: string) {
    const normalizedMobile = this.normalizeMobile(mobile);
    const existing = await this.usersService.findByMobile(normalizedMobile);
    if (!existing) {
      throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    }
    return this.createMobileOtp(normalizedMobile, 'signin');
  }

  /**
   * Requests a mobile OTP for either signup or signin intent.
   *
   * @param mobile Raw mobile value.
   * @param intent Requested auth intent.
   * @returns OTP dispatch payload.
   */
  async requestMobileOtp(mobile: string, intent: MobileOtpPurpose) {
    if (intent === 'signup') {
      return this.requestMobileSignupOtp(mobile);
    }
    return this.requestMobileSigninOtp(mobile);
  }

  /**
   * Completes mobile OTP authentication for signup/signin intent.
   *
   * @param dto Mobile OTP auth payload.
   * @returns Public user shape with issued tokens.
   */
  async mobileOtpAuth(dto: MobileOtpAuthDto) {
    if (dto.intent === 'signup') {
      const signupDto: MobileSignupDto = { mobile: dto.mobile, otp: dto.otp };
      return this.mobileSignup(signupDto);
    }
    const signinDto: MobileSigninDto = { mobile: dto.mobile, otp: dto.otp };
    return this.mobileSignin(signinDto);
  }

  private async mobileSignup(dto: MobileSignupDto) {
    const mobile = this.normalizeMobile(dto.mobile);
    if (!this.isNumericOtp(dto.otp)) {
      throw new UnauthorizedException({ message: 'Invalid or expired OTP', code: 'INVALID_OTP' });
    }
    const existing = await this.usersService.findByMobile(mobile);
    if (existing) {
      throw new BadRequestException({ message: 'Mobile already in use', code: 'MOBILE_TAKEN' });
    }
    const otp = await this.consumeValidMobileOtp(mobile, 'signup', dto.otp);
    if (!otp) {
      throw new UnauthorizedException({ message: 'Invalid or expired OTP', code: 'INVALID_OTP' });
    }
    const user = await this.usersService.createMobileUser({ mobile });
    const tokens = await this.issueTokens(user);
    await this.saveRefreshToken(user.id.toHexString(), tokens.refreshToken);
    return {
      user: this.usersService.toPublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  private async mobileSignin(dto: MobileSigninDto) {
    const mobile = this.normalizeMobile(dto.mobile);
    if (!this.isNumericOtp(dto.otp)) {
      throw new UnauthorizedException({ message: 'Invalid or expired OTP', code: 'INVALID_OTP' });
    }
    const user = await this.usersService.findByMobile(mobile);
    if (!user) {
      throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    }
    const otp = await this.consumeValidMobileOtp(mobile, 'signin', dto.otp);
    if (!otp) {
      throw new UnauthorizedException({ message: 'Invalid or expired OTP', code: 'INVALID_OTP' });
    }
    const tokens = await this.issueTokens(user);
    await this.saveRefreshToken(user.id.toHexString(), tokens.refreshToken);
    return {
      user: this.usersService.toPublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  /**
   * Exchanges a valid refresh token for a new access/refresh token pair.
   *
   * @param refreshToken Plain refresh token.
   * @returns Public user shape with rotated token pair.
   */
  async refresh(refreshToken: string) {
    let payload: { sub: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, { secret: this.refreshTokenSecret });
    } catch {
      throw new UnauthorizedException({ message: 'Invalid or expired refresh token', code: 'INVALID_REFRESH' });
    }
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.refreshTokenHash) {
      throw new UnauthorizedException({ message: 'Invalid refresh token', code: 'INVALID_REFRESH' });
    }
    const valid = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!valid) {
      throw new UnauthorizedException({ message: 'Invalid refresh token', code: 'INVALID_REFRESH' });
    }
    const tokens = await this.issueTokens(user);
    await this.saveRefreshToken(user.id.toHexString(), tokens.refreshToken);
    return {
      user: this.usersService.toPublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  /**
   * Issues a one-time password reset token for an existing account.
   *
   * @param email User email.
   * @returns Generic success payload and reset token (non-production behavior for local testing).
   */
  async requestPasswordReset(email: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      return { message: 'If an account exists, a reset link has been sent' };
    }
    const userId = user.id.toHexString();
    const activeTokens = await this.passwordResetTokens.find({ where: { userId, usedAt: null as never } });
    if (activeTokens.length > 0) {
      const now = new Date();
      activeTokens.forEach(token => {
        token.usedAt = now;
      });
      await this.passwordResetTokens.save(activeTokens);
    }
    const token = this.generateToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await this.passwordResetTokens.save(this.passwordResetTokens.create({ token, userId, expiresAt }));
    return { message: 'If an account exists, a reset link has been sent', resetToken: token, expiresAt };
  }

  /**
   * Validates reset token state and returns the associated account summary.
   *
   * @param token Password reset token.
   * @returns Validation result and associated user snapshot.
   */
  async validateResetToken(token: string) {
    const resetToken = await this.passwordResetTokens.findOne({ where: { token } });
    if (!resetToken) {
      throw new NotFoundException({ message: 'Invalid reset token', code: 'INVALID_TOKEN' });
    }
    if (resetToken.usedAt) {
      throw new BadRequestException({ message: 'Token already used', code: 'TOKEN_USED' });
    }
    if (resetToken.expiresAt < new Date()) {
      throw new BadRequestException({ message: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    const user = await this.usersService.findById(resetToken.userId);
    if (!user) {
      throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    }
    return {
      valid: true,
      user: {
        id: user.id.toHexString(),
        email: user.email ?? null,
        mobile: user.mobile ?? null,
        name: user.name,
      },
    };
  }

  /**
   * Applies a new password using a valid reset token and invalidates session refresh hash.
   *
   * @param token Password reset token.
   * @param newPassword New password.
   * @returns Success message.
   */
  async resetPassword(token: string, newPassword: string) {
    const resetToken = await this.passwordResetTokens.findOne({ where: { token } });
    if (!resetToken) {
      throw new NotFoundException({ message: 'Invalid reset token', code: 'INVALID_TOKEN' });
    }
    if (resetToken.usedAt) {
      throw new BadRequestException({ message: 'Token already used', code: 'TOKEN_USED' });
    }
    if (resetToken.expiresAt < new Date()) {
      throw new BadRequestException({ message: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    const passwordHash = await bcrypt.hash(newPassword, this.passwordSaltRounds);
    await this.usersService.setPasswordAndClearRefresh(resetToken.userId, passwordHash);
    resetToken.usedAt = new Date();
    await this.passwordResetTokens.save(resetToken);
    return { message: 'Password reset successful' };
  }

  /**
   * Changes password for an authenticated user after verifying current password.
   *
   * @param userId Authenticated user id.
   * @param currentPassword Existing password.
   * @param newPassword New password.
   * @returns Success message.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    }
    if (!user.passwordHash) {
      throw new BadRequestException({ message: 'Password is not set for this account', code: 'PASSWORD_NOT_SET' });
    }
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException({ message: 'Current password is incorrect', code: 'INVALID_PASSWORD' });
    }
    const passwordHash = await bcrypt.hash(newPassword, this.passwordSaltRounds);
    await this.usersService.setPasswordHash(userId, passwordHash);
    return { message: 'Password changed successfully' };
  }
}
