import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { UtilityStatement } from '../entities/utility-statement.entity';
import { UtilityStatementsService } from '../services/utility-statements.service';

class StatementFileDto {
  @ApiProperty() filename: string;
  @ApiProperty() base64: string;
}

@ApiTags('Expenses')
@SessionScope('business')
@Controller('staff/utility-statements')
export class UtilityStatementsController {
  constructor(private readonly statements: UtilityStatementsService) {}

  @Get('contract/:id')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: [UtilityStatement] })
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.statements.list(id);
  }

  @Get(':id/file')
  @RequirePermissions(PERMISSIONS.EXPENSE_VIEW)
  @ApiOkResponse({ type: StatementFileDto })
  file(@Param('id', ParseUUIDPipe) id: string) {
    return this.statements.file(id);
  }
}
