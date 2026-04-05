import { Column, CreateDateColumn, Entity, Index, ObjectIdColumn, UpdateDateColumn } from 'typeorm';
import { ObjectId } from 'mongodb';
import { Exclude } from 'class-transformer';

@Entity('users')
export class User {
  @ObjectIdColumn()
  id: ObjectId;

  @Index({ unique: true, sparse: true })
  @Column({ nullable: true })
  email?: string | null;

  @Exclude()
  @Column({ nullable: true })
  passwordHash?: string | null;

  @Exclude()
  @Column({ nullable: true })
  refreshTokenHash?: string | null;

  @Column()
  name: string;

  @Column({ nullable: true })
  firstName?: string | null;

  @Column({ nullable: true })
  lastName?: string | null;

  @Column({ nullable: true })
  avatarUrl?: string | null;

  @Column({ nullable: true })
  dateOfBirth?: Date | null;

  @Column({ nullable: true })
  gender?: string | null;

  @Index({ unique: true, sparse: true })
  @Column({ nullable: true })
  mobile?: string | null;

  @Column({ nullable: true })
  timeZone?: string | null;

  @Column({ nullable: true })
  locale?: string | null;

  @Column({ default: true })
  isActive: boolean;

  @Column({ nullable: true })
  deactivatedAt?: Date | null;

  @Column({ default: false })
  isPremium: boolean;

  @Column({ default: false })
  isAdmin: boolean;

  @Column({ nullable: true })
  themePreference?: string | null;

  @Column({ nullable: true })
  layoutPreference?: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
