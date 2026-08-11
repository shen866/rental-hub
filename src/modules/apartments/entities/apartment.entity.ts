import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Room } from './room.entity';

/** 公寓：组织下管理的一栋/一处物业 */
@Entity('apartments')
@Index(['organizationId'])
export class Apartment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  name: string;

  @Column()
  address: string;

  @Column({ type: 'varchar', nullable: true })
  landlordName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  landlordPhone?: string | null;

  /** 与房东的合同起止日期 */
  @Column({ type: 'date', nullable: true })
  contractStart?: Date | null;

  @Column({ type: 'date', nullable: true })
  contractEnd?: Date | null;

  @Column({ type: 'int', nullable: true })
  floors?: number | null;

  @OneToMany(() => Room, (room) => room.apartment)
  rooms: Room[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
