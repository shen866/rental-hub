import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export const STATE_KEY = 'default';
export const DEFAULT_METER_READING_REMINDER_DAYS = 7;
export const DEFAULT_SKIP_WORK_ORDER_ACCEPTANCE = false;

/** 系统全局状态 */
@Entity('system_state')
export class SystemState {
  @Column({ default: false }) apartmentMode: boolean;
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

  @Column({ type: 'boolean', default: false, nullable: true })
  skipWorkOrderAcceptance?: boolean | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
