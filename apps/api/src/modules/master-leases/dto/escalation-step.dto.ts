import { IsEnum, IsInt, IsNumber, Min } from 'class-validator';
import { EscalationType } from '../entities/master-lease.entity';

/** 递增档位：到达起始周期当期生效，多档按 startCycle 升序依次应用 */
export class EscalationStepDto {
  /** 起始周期（1 起计） */
  @IsInt()
  @Min(1)
  startCycle: number;

  /** RATE=按比例，AMOUNT=按金额（元/周期） */
  @IsEnum(EscalationType)
  type: EscalationType;

  /** RATE=比例（如 0.05），AMOUNT=金额（元） */
  @IsNumber()
  @Min(0)
  value: number;
}
