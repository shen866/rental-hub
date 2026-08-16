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

  /** 当前生效的拿房合同（由 masterLease.activate 写入、terminate 清空） */
  @Column({ type: 'varchar', nullable: true })
  currentMasterLeaseId?: string | null;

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
