import { SessionScope } from '../../common/decorators/session-scope.decorator';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../identity/entities/user.entity';
import { RequireAny } from '../../common/decorators/require-any-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { ReminderItemDto } from './reminder.dto';
import { RemindersService } from './reminders.service';

@ApiTags('Reminders')
@SessionScope('business')
@Controller('staff/reminders')
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get()
  @RequireAny(
    PERMISSIONS.LEASE_VIEW,
    PERMISSIONS.BILL_VIEW,
    PERMISSIONS.MASTER_LEASE_VIEW,
    PERMISSIONS.ROOM_VIEW,
  )
  @ApiOkResponse({ type: [ReminderItemDto] })
  list(@CurrentUser() user: User) {
    return this.reminders.list(user.role?.permissions ?? []);
  }
}
