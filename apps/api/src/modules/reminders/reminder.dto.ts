export enum ReminderType {
  FIRST_PAYMENT = 'FIRST_PAYMENT',
  OVERDUE = 'OVERDUE',
  LEASE_EXPIRING = 'LEASE_EXPIRING',
  MASTER_EXPIRING = 'MASTER_EXPIRING',
  LONG_VACANCY = 'LONG_VACANCY',
  METER_READING = 'METER_READING',
  CHECKOUT_PENDING = 'CHECKOUT_PENDING',
}

export class ReminderItemDto {
  id: string;
  type: ReminderType;
  level: number;
  windowDays: number | null;
  title: string;
  description: string;
  path: string;
  dueDate: Date | null;
  metadata: Record<string, unknown>;
}
