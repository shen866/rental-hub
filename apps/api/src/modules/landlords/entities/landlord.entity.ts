import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export const ACTIVE_LANDLORD_PHONE_INDEX = 'UQ_landlords_active_phone';

/** 房东档案 */
@Index(ACTIVE_LANDLORD_PHONE_INDEX, ['phone'], {
  unique: true,
  where: `"deletedAt" IS NULL AND phone IS NOT NULL`,
})
@Entity('landlords')
export class Landlord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 房东姓名/公司名 */
  @Column({ type: 'varchar', nullable: true })
  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', nullable: true })
  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  /** 证件号 */
  @Column({ type: 'varchar', nullable: true })
  idNumber?: string | null;

  /** 收款账户 */
  @Column({ type: 'varchar', nullable: true })
  bankAccount?: string | null;

  @Column({ type: 'varchar', nullable: true })
  bankName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
