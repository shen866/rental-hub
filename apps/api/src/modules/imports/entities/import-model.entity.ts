import { Entity, PrimaryColumn, Column } from 'typeorm';
@Entity('import_plan_templates')
export class ImportTemplate {
  @PrimaryColumn('uuid') operator!: string;
  @PrimaryColumn('text') signature!: string;
  @Column('jsonb') headers!: Record<string, string>;
  @Column('jsonb') mapping!: { ref: string; key: string }[];
}
