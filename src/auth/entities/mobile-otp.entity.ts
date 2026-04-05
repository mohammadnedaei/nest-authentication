import { Column, CreateDateColumn, Entity, ObjectIdColumn } from 'typeorm';
import { ObjectId } from 'mongodb';

@Entity('mobile_otps')
export class MobileOtp {
  @ObjectIdColumn()
  id: ObjectId;

  @Column()
  mobile: string;

  @Column()
  purpose: 'signup' | 'signin';

  @Column()
  codeHash: string;

  @Column()
  expiresAt: Date;

  @Column({ nullable: true })
  consumedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
