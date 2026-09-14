import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('import_sources')
export class ImportSource {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ unique: true }) name: string;
}
