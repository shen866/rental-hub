import {
  Column,
  CreateDateColumn,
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

  @ManyToOne(() => Meter)
  @JoinColumn({ name: 'meterId' })
  meter: Meter;

  @ManyToOne(() => Lease, { nullable: true })
  @JoinColumn({ name: 'leaseId' })
  lease?: Lease | null;

  @CreateDateColumn()
  createdAt: Date;
}
