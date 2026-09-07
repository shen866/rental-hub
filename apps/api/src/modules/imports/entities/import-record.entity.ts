import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
/** 来源记录稳定映射；不同文件和批次共用相同编号，防止重复写入。 */
@Entity('import_records')
@Index(['sourceName', 'apartmentId', 'kind', 'externalRef'], { unique: true })
export class ImportRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column() sourceName: string;
  @Column() apartmentId: string;
  @Column() kind: string;
  @Column() externalRef: string;
  @Column() entityId: string;
  @Column() fingerprint: string;
  @Column() batchId: string;
}
