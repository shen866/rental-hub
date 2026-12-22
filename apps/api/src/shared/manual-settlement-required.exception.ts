import { BadRequestException } from '@nestjs/common';

/** 需要现场确认的退租事项，结算接口返回 400。 */
export class ManualSettlementRequiredException extends BadRequestException {}
