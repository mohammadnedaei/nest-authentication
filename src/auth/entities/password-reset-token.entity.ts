import { Column, CreateDateColumn, Entity, Index, ObjectIdColumn } from 'typeorm';
import { ObjectId } from 'mongodb';

@Entity('password_reset_tokens')
export class PasswordResetToken {
  @ObjectIdColumn()
  id: ObjectId;

  @Index({ unique: true })
  @Column()
  token: string;

  @Column()
  expiresAt: Date;

  @Column({ nullable: true })
  usedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @Column()
  userId: string;
}
