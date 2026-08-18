import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';

/** 套餐：平台级订阅方案，可挂载到多个组织 */
@Entity('plans')
export class Plan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 套餐编码，全局唯一（如 free / standard / pro） */
  @Column({ unique: true })
  code: string;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  /** 额度限制（如 {"maxApartments":50,"maxMembers":5}），当前版本只做存储展示 */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  limits: Record<string, number>;

  /** 月价格（元） */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  price: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
