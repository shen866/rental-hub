import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 历史归还、遗失流水，保留旧记录及退租作废的对称恢复。 */
@Entity('key_movements')
@Index(['checkoutId'])
export class KeyMovement {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') issueId: string;
  @Column('int') returned: number;
  @Column('int') lost: number;
  @Column('uuid', { nullable: true }) checkoutId: string | null;
  @Column('uuid', { nullable: true }) billId: string | null;
  @Column('varchar', { nullable: true }) note: string | null;
  @CreateDateColumn() createdAt: Date;
}
