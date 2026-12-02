import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 预订保留登记时的房间名称，历史记录可缺少房间和入住时间。 */
@Entity('bookings')
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  contactName: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'uuid', nullable: true })
  roomId: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'text', nullable: true })
  roomLabel: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  @Column({ type: 'date', nullable: true })
  checkInDate: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
