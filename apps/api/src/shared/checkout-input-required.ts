import { BadRequestException } from '@nestjs/common';

/** 退租仍需经办人确认实物或现金，后台清退可转入人工结算。 */
export class CheckoutInputRequired extends BadRequestException {}
