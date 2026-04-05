import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { MongoRepository } from 'typeorm';
import { TwoFactorAuth } from './entities/two-factor-auth.entity';
import { UsersService } from '../users/users.service';

@Injectable()
/**
 * Manages TOTP-based two-factor enrollment, verification, and backup-code lifecycle.
 */
export class TwoFactorService {
  constructor(
    private readonly usersService: UsersService,
    @InjectRepository(TwoFactorAuth) private readonly twoFactorAuths: MongoRepository<TwoFactorAuth>,
  ) {}

  /**
   * Looks up 2FA settings for a user id.
   *
   * @param userId User id.
   * @returns 2FA document or `null`.
   */
  private async findTwoFactorByUserId(userId: string): Promise<TwoFactorAuth | null> {
    return this.twoFactorAuths.findOne({ where: { userId } });
  }

  /**
   * Prepares a 2FA enrollment secret and backup codes for the given user.
   *
   * @param userId User id.
   * @returns Secret, OTPAuth URL, QR URL, and plain backup codes.
   */
  async setupTwoFactor(userId: string) {
    const user = await this.usersService.findById(userId);
    const existing = await this.findTwoFactorByUserId(userId);

    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (existing?.enabled) {
      throw new BadRequestException('Two-factor authentication is already enabled');
    }

    const secret = this.generateSecret();
    const backupCodes = this.generateBackupCodes(10);
    const hashedBackupCodes = backupCodes.map(code => this.hashCode(code));

    if (existing) {
      existing.secret = secret;
      existing.backupCodes = hashedBackupCodes;
      existing.enabled = false;
      existing.enabledAt = null;
      await this.twoFactorAuths.save(existing);
    } else {
      await this.twoFactorAuths.save(
        this.twoFactorAuths.create({
          userId,
          secret,
          backupCodes: hashedBackupCodes,
          enabled: false,
        }),
      );
    }

    const identifier = user.email ?? user.mobile ?? user.id.toHexString();
    const otpauthUrl = this.generateOtpauthUrl(identifier, secret, 'Arcane');

    return {
      secret,
      otpauthUrl,
      qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(otpauthUrl)}`,
      backupCodes,
    };
  }

  /**
   * Enables 2FA after validating the first TOTP verification code.
   *
   * @param userId User id.
   * @param code Current TOTP code.
   * @returns Success response.
   */
  async verifyAndEnable(userId: string, code: string) {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    if (!twoFactor) {
      throw new BadRequestException('Two-factor authentication not set up');
    }

    if (twoFactor.enabled) {
      throw new BadRequestException('Two-factor authentication is already enabled');
    }

    const isValid = this.verifyTotp(twoFactor.secret, code);
    if (!isValid) {
      throw new BadRequestException('Invalid verification code');
    }

    twoFactor.enabled = true;
    twoFactor.enabledAt = new Date();
    await this.twoFactorAuths.save(twoFactor);

    return { success: true, message: 'Two-factor authentication enabled' };
  }

  /**
   * Verifies either TOTP or one-time backup code for an enabled user.
   *
   * @param userId User id.
   * @param code TOTP or backup code.
   * @returns `true` if code is valid.
   */
  async verify(userId: string, code: string): Promise<boolean> {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    if (!twoFactor || !twoFactor.enabled) {
      return true;
    }

    if (this.verifyTotp(twoFactor.secret, code)) {
      return true;
    }

    const hashedCode = this.hashCode(code);
    if (twoFactor.backupCodes.includes(hashedCode)) {
      twoFactor.backupCodes = twoFactor.backupCodes.filter(c => c !== hashedCode);
      await this.twoFactorAuths.save(twoFactor);
      return true;
    }

    return false;
  }

  /**
   * Disables 2FA after successful code verification.
   *
   * @param userId User id.
   * @param code TOTP or backup code.
   * @returns Success response.
   */
  async disable(userId: string, code: string) {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    if (!twoFactor || !twoFactor.enabled) {
      throw new BadRequestException('Two-factor authentication is not enabled');
    }

    const isValid = await this.verify(userId, code);
    if (!isValid) {
      throw new UnauthorizedException('Invalid verification code');
    }

    await this.twoFactorAuths.delete({ userId } as never);

    return { success: true, message: 'Two-factor authentication disabled' };
  }

  /**
   * Rotates backup codes for an enabled 2FA account.
   *
   * @param userId User id.
   * @param code Valid TOTP code.
   * @returns Newly generated backup codes.
   */
  async regenerateBackupCodes(userId: string, code: string) {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    if (!twoFactor || !twoFactor.enabled) {
      throw new BadRequestException('Two-factor authentication is not enabled');
    }

    const isValid = this.verifyTotp(twoFactor.secret, code);
    if (!isValid) {
      throw new UnauthorizedException('Invalid verification code');
    }

    const backupCodes = this.generateBackupCodes(10);
    const hashedBackupCodes = backupCodes.map(c => this.hashCode(c));

    twoFactor.backupCodes = hashedBackupCodes;
    await this.twoFactorAuths.save(twoFactor);

    return { backupCodes };
  }

  /**
   * Returns current 2FA status for the user.
   *
   * @param userId User id.
   * @returns Status payload.
   */
  async getStatus(userId: string) {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    return {
      enabled: twoFactor?.enabled || false,
      enabledAt: twoFactor?.enabledAt || null,
      backupCodesRemaining: twoFactor?.backupCodes.length || 0,
    };
  }

  /**
   * Indicates whether the user currently has 2FA enabled.
   *
   * @param userId User id.
   * @returns `true` when 2FA is enabled.
   */
  async isRequired(userId: string): Promise<boolean> {
    const twoFactor = await this.findTwoFactorByUserId(userId);

    return twoFactor?.enabled || false;
  }

  /**
   * Generates a base32-encoded 20-byte secret.
   */
  private generateSecret(): string {
    const buffer = crypto.randomBytes(20);
    return this.base32Encode(buffer);
  }

  /**
   * Generates human-friendly backup codes.
   *
   * @param count Number of codes.
   * @returns Backup code array.
   */
  private generateBackupCodes(count: number): string[] {
    const codes: string[] = [];
    for (let i = 0; i < count; i++) {
      const code = crypto.randomBytes(4).toString('hex').toUpperCase();
      codes.push(`${code.slice(0, 4)}-${code.slice(4)}`);
    }
    return codes;
  }

  /**
   * Hashes backup code with SHA-256 for storage.
   *
   * @param code Backup code.
   * @returns Hex hash.
   */
  private hashCode(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
  }

  /**
   * Builds a standards-compliant OTPAuth URL for authenticator apps.
   *
   * @param email User identifier.
   * @param secret Base32 secret.
   * @param issuer Issuer label.
   * @returns OTPAuth URL.
   */
  private generateOtpauthUrl(email: string, secret: string, issuer: string): string {
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  }

  /**
   * Verifies TOTP with a small clock-skew window.
   *
   * @param secret Base32 secret.
   * @param code User-provided TOTP.
   * @returns `true` when code is valid.
   */
  private verifyTotp(secret: string, code: string): boolean {
    const currentTime = Math.floor(Date.now() / 1000);
    const timeSteps = [currentTime, currentTime - 30, currentTime + 30];

    for (const timeStep of timeSteps) {
      const generatedCode = this.generateTotp(secret, Math.floor(timeStep / 30));
      if (generatedCode === code) {
        return true;
      }
    }

    return false;
  }

  /**
   * Generates a 6-digit TOTP value for a specific counter.
   *
   * @param secret Base32 secret.
   * @param counter TOTP counter step.
   * @returns 6-digit TOTP.
   */
  private generateTotp(secret: string, counter: number): string {
    const decodedSecret = this.base32Decode(secret);
    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64BE(BigInt(counter));

    const hmac = crypto.createHmac('sha1', decodedSecret);
    hmac.update(buffer);
    const hash = hmac.digest();

    const offset = hash[hash.length - 1] & 0x0f;
    const code =
      ((hash[offset] & 0x7f) << 24) |
      ((hash[offset + 1] & 0xff) << 16) |
      ((hash[offset + 2] & 0xff) << 8) |
      (hash[offset + 3] & 0xff);

    return (code % 1000000).toString().padStart(6, '0');
  }

  /**
   * Encodes raw bytes as RFC 4648 Base32.
   *
   * @param buffer Raw bytes.
   * @returns Base32 string.
   */
  private base32Encode(buffer: Buffer): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let result = '';
    let bits = 0;
    let value = 0;

    for (const byte of buffer) {
      value = (value << 8) | byte;
      bits += 8;

      while (bits >= 5) {
        result += alphabet[(value >>> (bits - 5)) & 0x1f];
        bits -= 5;
      }
    }

    if (bits > 0) {
      result += alphabet[(value << (5 - bits)) & 0x1f];
    }

    return result;
  }

  /**
   * Decodes Base32 string to raw bytes.
   *
   * @param encoded Base32 secret.
   * @returns Decoded bytes.
   */
  private base32Decode(encoded: string): Buffer {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleanedInput = encoded.toUpperCase().replace(/[^A-Z2-7]/g, '');

    let bits = 0;
    let value = 0;
    const output: number[] = [];

    for (const char of cleanedInput) {
      const index = alphabet.indexOf(char);
      if (index === -1) continue;

      value = (value << 5) | index;
      bits += 5;

      if (bits >= 8) {
        output.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }

    return Buffer.from(output);
  }
}
