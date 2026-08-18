import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** LLM 提供商：组织下配置的一组模型服务接入信息（OpenAI 兼容协议） */
@Entity('providers')
export class Provider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  /** OpenAI 兼容接口地址，如 https://api.openai.com/v1 */
  @Column()
  baseUrl: string;

  @Column()
  apiKey: string;

  /** 默认模型名，如 gpt-4o-mini */
  @Column()
  model: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
