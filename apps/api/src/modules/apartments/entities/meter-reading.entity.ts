import { ApiHideProperty } from '@nestjs/swagger';
import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Meter, MeterType } from './meter.entity';
import { MeterTransitionDto } from '../dto/meter-transition.dto';
import { Lease } from '../../leases/entities/lease.entity';

// MeterType 统一定义在 Meter 实体（apartments 模块），此处再导出以兼容既有引用
export { MeterType };

/** 水电抄表读数：统一挂在表计（Meter）上，分表读数归属租约、总表读数归属拿房合同；按出账月份归属，每表每租约每月一条 */
@Entity('meter_readings')
@Index('IDX_meter_readings_lease_month', ['leaseId', 'month'])
@Index('uq_readings_lease_month', ['meterId', 'leaseId', 'month'], {
  unique: true,
  where: '"leaseId" IS NOT NULL AND "deletedAt" IS NULL',
})
@Index('uq_readings_master_month', ['meterId', 'masterLeaseId', 'month'], {
  unique: true,
  where: '"masterLeaseId" IS NOT NULL AND "deletedAt" IS NULL',
})
@Index('uq_readings_orphan_month', ['meterId', 'month'], {
  unique: true,
  where:
    '"leaseId" IS NULL AND "masterLeaseId" IS NULL AND "deletedAt" IS NULL',
})
export class MeterReading {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 仅标记由退房新建的终读，已有月读数不接管。 */
  @ApiHideProperty()
  @Column({ type: 'uuid', nullable: true, select: false })
  finalCheckoutId?: string | null;

  /** 读数所属表计（分表或总表） */
  @Column()
  meterId: string;

  /** 分表读数归属的租约（初始读数/总表读数可能为空） */
  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  /** 总表读数归属的拿房合同（分表读数为空） */
  @Column({ type: 'varchar', nullable: true })
  masterLeaseId?: string | null;

  /** 读数归属月份（当月 1 号 UTC 零点），出账按月匹配的唯一业务键 */
  @Column({ type: 'date' })
  month: Date;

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

  @VirtualColumn({
    type: 'jsonb',
    query: (reading) =>
      `SELECT to_jsonb(t)-'readingId'-'scopeId' FROM meter_transitions t WHERE t."readingId"=${reading}.id`,
  })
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

  /** 更正前的归属月份（审计：本次更正改掉的原月份） */
  @Column({ type: 'date', nullable: true })
  previousMonth?: Date | null;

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

  /** 最近一次修改时间（含更正、退租终读覆盖） */
  @UpdateDateColumn()
  updatedAt: Date;
}
