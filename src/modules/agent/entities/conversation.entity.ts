import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 会话：一次与某个 Agent 的连续对话 */
@Entity('conversations')
@Index(['organizationId'])
@Index(['agentId'])
export class Conversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  agentId: string;

  /** 会话标题，缺省时取首条用户消息的前 20 字 */
  @Column({ type: 'varchar', nullable: true })
  title?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
