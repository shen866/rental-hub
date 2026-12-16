import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { User } from '../identity/entities/user.entity';
import {
  CardQueryDto,
  CardSummaryDto,
  DashboardQueryDto,
  DashboardSummaryDto,
} from './dashboard.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@Authenticated()
@Controller('staff')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('auth/apartment-summaries')
  @SessionScope('account')
  @ApiOperation({ summary: '按本人各公寓的实际授权读取导航卡片' })
  @ApiOkResponse({ type: [CardSummaryDto] })
  cards(@CurrentUser() user: User, @Query() query: CardQueryDto) {
    return this.dashboard.cards(user, query.membershipIds);
  }

  @Get('dashboard/summary')
  @SessionScope('business')
  @ApiOperation({ summary: '当前公寓房态、合同和整单状态统计' })
  @ApiOkResponse({ type: DashboardSummaryDto })
  summary(@CurrentUser() user: User, @Query() query: DashboardQueryDto) {
    return this.dashboard.summary(
      user.role?.permissions ?? [],
      query.billingMonth,
    );
  }
}
