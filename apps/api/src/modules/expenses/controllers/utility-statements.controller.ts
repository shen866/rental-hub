import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiProperty,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { User } from '../../identity/entities/user.entity';
import { PERMISSIONS } from '../../identity/permissions.constants';
import { UtilityStatementDto } from '../dto/utility-statement.dto';
import { Expense } from '../entities/expense.entity';
import { UtilityStatement } from '../entities/utility-statement.entity';
import { UtilityStatementsService } from '../services/utility-statements.service';

class StatementFileDto {
  @ApiProperty() filename: string;
  @ApiProperty() base64: string;
}

@ApiTags('Expenses')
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

  @Post('contract/:id')
  @RequirePermissions(PERMISSIONS.EXPENSE_MANAGE)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: Expense })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  record(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() input: UtilityStatementDto,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ) {
    return this.statements.record(id, input, file, user.id);
  }
}
