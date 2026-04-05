import { Column, CreateDateColumn, Entity, Index, ObjectIdColumn, UpdateDateColumn } from 'typeorm';
import { ObjectId } from 'mongodb';

@Entity('two_factor_auth')
export class TwoFactorAuth {
  @ObjectIdColumn()
  id: ObjectId;

  @Column()
  secret: string;

  @Column()
  backupCodes: string[];

  @Column({ default: false })
  enabled: boolean;

  @Column({ nullable: true })
  enabledAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Index({ unique: true })
  @Column()
  userId: string;
}
