import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export const DEFAULT_METER_READING_REMINDER_DAYS = 7;

/** 系统全局状态 */
@Entity('system_state')
export class SystemState {
  @PrimaryColumn({ type: 'varchar', length: 50 })
  key: string;

  @Column({ type: 'boolean', default: false })
  initialized: boolean;

  @Column({ type: 'varchar', length: 100, nullable: true })
  organizationName?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  initializedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  initializedBy?: string | null;

  @Column({ type: 'int', default: 7 })
  billingLeadDays: number;

  @Column({ type: 'int', default: 7 })
  meterReadingReminderDays: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
