import { BadRequestException } from '@nestjs/common';

/** 需要现场确认的退租事项；交互式结算返回 400，后台清退转入待人工结算。 */
export class ManualSettlementRequiredException extends BadRequestException {}
