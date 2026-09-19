import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 附加费类型字典：用户可自行维护，签约时选择类型并填写每期金额 */
@Entity('fee_types')
@Index('uq_fee_types_name', ['name'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class FeeType {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 展示名称，如「管理费」「宽带费」 */
  @Column()
  name: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
