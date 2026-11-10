import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../identity/permissions.constants';
import { ReminderItemDto } from './reminder.dto';
import { RemindersService } from './reminders.service';

@ApiTags('Reminders')
@Controller('staff/reminders')
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.REMINDER_VIEW)
  @ApiOkResponse({ type: [ReminderItemDto] })
  list() {
    return this.reminders.list();
  }
}
