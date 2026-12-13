import { Entity, PrimaryGeneratedColumn, PrimaryColumn, Column } from 'typeorm';
import type { ModelOptionsDto } from '../dto/import-model.dto';
@Entity('import_model_settings')
export class ImportModel {
  @PrimaryGeneratedColumn('identity') id!: number;
  @Column({ name: 'is_default' }) isDefault!: boolean;
  @Column() enabled!: boolean;
  @Column('jsonb') options!: ModelOptionsDto;
  @Column('text', { nullable: true, select: false }) sealed!: string | null;
}
@Entity('import_plan_templates')
export class ImportTemplate {
  @PrimaryColumn('uuid') operator!: string;
  @PrimaryColumn('text') signature!: string;
  @Column('jsonb') headers!: Record<string, string>;
  @Column('jsonb') mapping!: { ref: string; key: string }[];
}
