import { Entity, PrimaryGeneratedColumn, PrimaryColumn, Column } from 'typeorm';
import type { ModelOptionsDto } from '../dto/import-model.dto';
export type Connection = Pick<
  ModelOptionsDto,
  'url' | 'format' | 'requestTemplate' | 'responsePath' | 'keyHeader'
>;
export type ModelSpec = Pick<
  ModelOptionsDto,
  'model' | 'name' | 'contextWindow' | 'maxOutputTokens'
>;
@Entity('ai_services')
export class AiServiceProfile {
  @PrimaryGeneratedColumn('identity') id!: number;
  @Column() name!: string;
  @Column('jsonb') connection!: Connection;
  @Column('text', { nullable: true, select: false }) sealed!: string | null;
  /** 旧的模板地址密文以首个模型展开后的地址绑定。 */
  @Column({ name: 'binding_model' }) bindingModel!: string;
}
@Entity('import_model_settings')
export class AiModel {
  @PrimaryGeneratedColumn('identity') id!: number;
  @Column({ name: 'service_id' }) serviceId!: number;
  @Column({ name: 'is_default' }) isDefault!: boolean;
  @Column('jsonb') options!: ModelSpec;
}
abstract class FeaturePolicy {
  @PrimaryColumn() id!: number;
  @Column() enabled!: boolean;
  @Column('int', { name: 'model_id', nullable: true }) modelId!: number | null;
  @Column({ name: 'timeout_seconds' }) timeoutSeconds!: number;
  @Column({ name: 'max_calls' }) maxCalls!: number;
}
@Entity('ai_import_policy')
export class ImportPolicy extends FeaturePolicy {}
@Entity('ai_assistant_policy')
export class AssistantPolicy extends FeaturePolicy {}
