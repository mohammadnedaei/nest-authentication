import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ObjectId } from 'mongodb';
import { User } from '../auth/entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  const usersRepo = {
    findOne: jest.fn(),
    create: jest.fn((dto: unknown) => dto),
    save: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('creates email user with normalized email and derived name', async () => {
    usersRepo.save.mockImplementation(async (u: unknown) => ({ id: new ObjectId(), ...(u as object) }));

    const created = await service.createEmailUser({
      email: 'John@Example.COM ',
      passwordHash: 'hash',
    });

    expect(usersRepo.create).toHaveBeenCalledWith(expect.objectContaining({ email: 'john@example.com', name: 'john' }));
    expect(created.email).toBe('john@example.com');
  });

  it('creates mobile user with derived fallback name', async () => {
    usersRepo.save.mockImplementation(async (u: unknown) => ({ id: new ObjectId(), ...(u as object) }));

    const created = await service.createMobileUser({ mobile: '+1 222 333 4444' });

    expect(usersRepo.create).toHaveBeenCalledWith(expect.objectContaining({ mobile: '+12223334444', name: 'user-4444' }));
    expect(created.mobile).toBe('+12223334444');
  });

  it('returns null for invalid object id', async () => {
    const result = await service.findById('invalid-id');
    expect(result).toBeNull();
  });

  it('throws on duplicate email update', async () => {
    const userId = new ObjectId().toHexString();
    usersRepo.findOne
      .mockResolvedValueOnce({ id: new ObjectId(userId), name: 'user' })
      .mockResolvedValueOnce({ id: new ObjectId(), email: 'taken@example.com' });

    await expect(service.updateProfile(userId, { email: 'taken@example.com' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws when updating non-existing user', async () => {
    usersRepo.findOne.mockResolvedValue(null);
    await expect(service.updateProfile(new ObjectId().toHexString(), { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
