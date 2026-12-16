import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxEvent } from './outbox-event.entity';

/** 运维侧 Outbox 恢复入口；写请求由全局审计拦截器留痕。 */
@ApiTags('Outbox')
@SessionScope('business')
@Controller('staff/outbox')
export class OutboxController {
  constructor(private readonly dispatcher: OutboxDispatcher) {}

  @Post(':id/replay')
  @RequirePermissions(PERMISSIONS.OUTBOX_REPLAY)
  @ApiOperation({ summary: '重放投递耗尽的领域事件' })
  @ApiOkResponse({ type: OutboxEvent })
  replay(@Param('id', ParseUUIDPipe) id: string): Promise<OutboxEvent> {
    return this.dispatcher.replayFailed(id);
  }
}
