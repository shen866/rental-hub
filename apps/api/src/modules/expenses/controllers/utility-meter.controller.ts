import { UtilityMeterService } from '../services/utility-meter.service';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { User } from '../../identity/entities/user.entity';
import { PERMISSIONS as P } from '../../identity/permissions.constants';
import { UtilityReadingDto } from '../../apartments';
import { Expense } from '../entities/expense.entity';
import { UtilityBillDto, UtilityMeterDto } from '../dto/utility-meter.dto';
@ApiTags('Expenses')
@SessionScope('business')
@Controller('staff/utility-meters')
export class UtilityMeterController {
  constructor(private readonly meters: UtilityMeterService) {}
  @Get('current')
  @RequirePermissions(P.EXPENSE_VIEW)
  @ApiOkResponse({ type: [String] })
  current() {
    return this.meters.current();
  }
  @Get(':id')
  @RequirePermissions(P.EXPENSE_VIEW)
  @ApiOkResponse({ type: UtilityMeterDto })
  overview(@Param('id', ParseUUIDPipe) id: string) {
    return this.meters.overview(id);
  }
  @Post(':id')
  @RequirePermissions(P.EXPENSE_VIEW, P.METER_RECORD)
  @ApiCreatedResponse({ type: Boolean })
  record(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UtilityReadingDto,
    @CurrentUser() user: User,
  ) {
    return this.meters.record(id, input, user);
  }
  /** 与读数更正共用合同锁，拒绝按旧快照制单。 */
  @Post(':id/confirm')
  @RequirePermissions(P.EXPENSE_VIEW, P.EXPENSE_MANAGE)
  @ApiCreatedResponse({ type: Expense })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UtilityBillDto,
    @CurrentUser() user: User,
  ) {
    return this.meters.confirm(id, input, user);
  }
}
