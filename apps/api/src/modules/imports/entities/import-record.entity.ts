import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
/** 来源记录稳定映射；不同文件和批次共用相同编号，防止重复写入。 */
@Entity('import_records')
// 名称与迁移 1788800000000 建立的索引保持一致，改名会导致迁移守卫误判 schema 漂移
@Index(
  'IDX_import_record_source',
  ['sourceName', 'apartmentId', 'kind', 'externalRef'],
  {
    unique: true,
    where: '"active" = true',
  },
)
export class ImportRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @Column() sourceName: string;
  @Column({ type: 'uuid', nullable: true }) sourceId: string | null;
  @Column({ default: true }) active: boolean;
  @Column() apartmentId: string;
  @Column() kind: string;
  @Column() externalRef: string;
  @Column() entityId: string;
  @Column() fingerprint: string;
  @Column() batchId: string;
}
