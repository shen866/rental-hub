import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Agent：组织下配置的一个 AI 助手定义 */
@Entity('agents')
@Index(['organizationId'])
export class Agent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  description?: string | null;

  /** 系统提示词，定义助手的人设与行为边界 */
  @Column({ type: 'text' })
  systemPrompt: string;

  /** 关联的 LLM 提供商 */
  @Column()
  providerId: string;

  /** 采样温度，0-2，默认 0.7 */
  @Column({ type: 'float', default: 0.7 })
  temperature: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
