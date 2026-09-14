import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 批次真实引用范围，包括指纹匹配后的复用；不依赖房间号猜测。 */
@Entity('import_links')
@Index('UQ_import_link_batch_record', ['batchId', 'recordId'], { unique: true })
export class ImportLink {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') batchId: string;
  @Column('uuid') recordId: string;
  @Column({ type: 'uuid', nullable: true }) leaseId: string | null;
}
