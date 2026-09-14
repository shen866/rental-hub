import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MeterTransitionDto } from '../dto/meter-transition.dto';
import { Lease } from '../../leases/entities/lease.entity';

// MeterType 统一定义在 Meter 实体（apartments 模块），此处再导出以兼容既有引用
export { MeterType };

/** 水电抄表读数：统一挂在表计（Meter）上，分表读数归属租约、总表读数归属拿房合同 */
@Entity('meter_readings')
@Index(['leaseId', 'readingDate'])
export class MeterReading {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 读数所属表计（分表或总表） */
  @Column()
  meterId: string;

  /** 分表读数归属的租约（初始读数/总表读数可能为空） */
  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  /** 总表读数归属的拿房合同（分表读数为空） */
  @Column({ type: 'varchar', nullable: true })
  masterLeaseId?: string | null;

  /** 抄表日期（UTC 零点） */
  @Column({ type: 'date' })
  readingDate: Date;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  value: number;

  /** 换表/回零累计衔接量（原始读数加此值用于计费） */
  @Column('decimal', {
    precision: 16,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  usageOffset: number;

  @Column({ type: 'jsonb', nullable: true })
  transition?: MeterTransitionDto | null;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  /** 最近一次更正时间（未更正为 null） */
  @Column({ type: 'timestamptz', nullable: true })
  correctedAt?: Date | null;

  /** 最近一次更正的操作人 */
  @Column({ type: 'uuid', nullable: true })
  correctedById?: string | null;

  /** 最近一次更正原因（必填，随读数留痕） */
  @Column({ type: 'varchar', nullable: true })
  correctionNote?: string | null;

  /** 更正前的表盘读数（审计：本次更正改掉的原值） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  previousValue?: number | null;

  /** 更正前的抄表日期（审计：本次更正改掉的原日期） */
  @Column({ type: 'date', nullable: true })
  previousReadingDate?: Date | null;

  @ManyToOne(() => Meter)
  @JoinColumn({ name: 'meterId' })
  meter: Meter;

  @ManyToOne(() => Lease, { nullable: true })
  @JoinColumn({ name: 'leaseId' })
  lease?: Lease | null;

  @DeleteDateColumn()
  deletedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
