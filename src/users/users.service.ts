import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectId } from 'mongodb';
import { MongoRepository } from 'typeorm';
import { User } from '../auth/entities/user.entity';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
/**
 * Encapsulates user persistence operations, normalization, and profile shaping.
 */
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: MongoRepository<User>) {}

  /**
   * Normalizes emails for canonical unique checks.
   *
   * @param email Raw email.
   * @returns Lowercased and trimmed email.
   */
  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  /**
   * Normalizes mobile values for canonical unique checks.
   *
   * @param mobile Raw mobile.
   * @returns Trimmed mobile without whitespace.
   */
  private normalizeMobile(mobile: string): string {
    return mobile.trim().replace(/\s+/g, '');
  }

  private deriveDefaultNameFromEmail(email: string): string {
    const local = this.normalizeEmail(email).split('@')[0] || 'user';
    return local.slice(0, 64);
  }

  private deriveDefaultNameFromMobile(mobile: string): string {
    const normalized = this.normalizeMobile(mobile);
    const suffix = normalized.slice(-4) || 'user';
    return `user-${suffix}`;
  }

  /**
   * Parses a Mongo id string into ObjectId when possible.
   *
   * @param id User id string.
   * @returns ObjectId or `null` when invalid.
   */
  parseObjectId(id: string): ObjectId | null {
    if (!ObjectId.isValid(id)) return null;
    return new ObjectId(id);
  }

  /**
   * Finds a user by persisted Mongo ObjectId string.
   *
   * @param id User id.
   * @returns User document or `null`.
   */
  async findById(id: string): Promise<User | null> {
    const objectId = this.parseObjectId(id);
    if (!objectId) return null;
    return this.users.findOne({ where: { _id: objectId } as never });
  }

  /**
   * Finds user by email using normalized lookup.
   *
   * @param email User email.
   * @returns User document or `null`.
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.users.findOne({ where: { email: this.normalizeEmail(email) } });
  }

  /**
   * Finds user by mobile using normalized lookup.
   *
   * @param mobile User mobile.
   * @returns User document or `null`.
   */
  async findByMobile(mobile: string): Promise<User | null> {
    return this.users.findOne({ where: { mobile: this.normalizeMobile(mobile) } });
  }

  /**
   * Creates a new email-based account with a generated default display name.
   *
   * @param input Email + password hash.
   * @returns Persisted user document.
   */
  async createEmailUser(input: { email: string; passwordHash: string }): Promise<User> {
    const normalizedEmail = this.normalizeEmail(input.email);
    const user = this.users.create({
      email: normalizedEmail,
      name: this.deriveDefaultNameFromEmail(normalizedEmail),
      passwordHash: input.passwordHash,
      isActive: true,
      isPremium: false,
      isAdmin: false,
    });
    return this.users.save(user);
  }

  /**
   * Creates a new mobile-based account with a generated default display name.
   *
   * @param input Mobile number.
   * @returns Persisted user document.
   */
  async createMobileUser(input: { mobile: string }): Promise<User> {
    const normalizedMobile = this.normalizeMobile(input.mobile);
    const user = this.users.create({
      mobile: normalizedMobile,
      name: this.deriveDefaultNameFromMobile(normalizedMobile),
      passwordHash: null,
      isActive: true,
      isPremium: false,
      isAdmin: false,
    });
    return this.users.save(user);
  }

  /**
   * Updates stored refresh token hash for token rotation validation.
   *
   * @param userId User id.
   * @param refreshTokenHash Hashed refresh token.
   */
  async updateRefreshTokenHash(userId: string, refreshTokenHash: string | null): Promise<void> {
    const user = await this.findById(userId);
    if (!user) return;
    user.refreshTokenHash = refreshTokenHash;
    await this.users.save(user);
  }

  /**
   * Replaces password hash for the target user.
   *
   * @param userId User id.
   * @param passwordHash New password hash.
   */
  async setPasswordHash(userId: string, passwordHash: string): Promise<void> {
    const user = await this.findById(userId);
    if (!user) return;
    user.passwordHash = passwordHash;
    await this.users.save(user);
  }

  /**
   * Replaces password hash and invalidates stored refresh token hash.
   *
   * @param userId User id.
   * @param passwordHash New password hash.
   */
  async setPasswordAndClearRefresh(userId: string, passwordHash: string): Promise<void> {
    const user = await this.findById(userId);
    if (!user) return;
    user.passwordHash = passwordHash;
    user.refreshTokenHash = null;
    await this.users.save(user);
  }

  /**
   * Builds the public response projection used by auth/users endpoints.
   *
   * @param user User document.
   * @returns Public-safe user payload.
   */
  toPublicUser(user: User) {
    return {
      id: user.id.toHexString(),
      email: user.email ?? null,
      mobile: user.mobile ?? null,
      name: user.name,
      firstName: user.firstName ?? null,
      lastName: user.lastName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      isPremium: user.isPremium,
      isAdmin: user.isAdmin,
    };
  }

  /**
   * Applies partial profile updates with uniqueness checks for email/mobile.
   *
   * @param userId User id.
   * @param dto Partial profile payload.
   * @returns Updated public user payload.
   */
  async updateProfile(userId: string, dto: UpdateUserDto) {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException({ message: 'User not found', code: 'USER_NOT_FOUND' });
    }

    if (dto.email) {
      const existingByEmail = await this.findByEmail(dto.email);
      if (existingByEmail && existingByEmail.id.toHexString() !== user.id.toHexString()) {
        throw new BadRequestException({ message: 'Email already in use', code: 'EMAIL_TAKEN' });
      }
      user.email = this.normalizeEmail(dto.email);
    }

    if (dto.mobile) {
      const existingByMobile = await this.findByMobile(dto.mobile);
      if (existingByMobile && existingByMobile.id.toHexString() !== user.id.toHexString()) {
        throw new BadRequestException({ message: 'Mobile already in use', code: 'MOBILE_TAKEN' });
      }
      user.mobile = this.normalizeMobile(dto.mobile);
    }

    if (dto.name !== undefined) user.name = dto.name.trim();
    if (dto.firstName !== undefined) user.firstName = dto.firstName;
    if (dto.lastName !== undefined) user.lastName = dto.lastName;
    if (dto.avatarUrl !== undefined) user.avatarUrl = dto.avatarUrl;
    if (dto.gender !== undefined) user.gender = dto.gender;
    if (dto.timeZone !== undefined) user.timeZone = dto.timeZone;
    if (dto.locale !== undefined) user.locale = dto.locale;
    if (dto.dateOfBirth !== undefined) user.dateOfBirth = new Date(dto.dateOfBirth);

    const saved = await this.users.save(user);
    return this.toPublicUser(saved);
  }
}
