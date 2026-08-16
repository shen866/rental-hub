import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 房东档案 */
@Entity('landlords')
@Index(['organizationId'])
export class Landlord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  /** 房东姓名/公司名 */
  @Column()
  name: string;

  @Column()
  phone: string;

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
