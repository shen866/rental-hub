import {
  Body,
  Delete,
  Param,
  ParseIntPipe,
  Controller,
  Get,
  Put,
  Post,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse } from '@nestjs/swagger';
import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { User } from '../../identity/entities/user.entity';
import { ImportModelService } from '../services/import-model.service';
import {
  SaveImportModelDto,
  SaveAiServiceDto,
  SaveAiModelDto,
  AiImportPolicyDto,
  ImportModelListDto,
  ImportModelSwitchDto,
  ModelProbeDto,
  ModelCatalogDto,
  ModelCatalogRequestDto,
} from '../dto/import-model.dto';

@ApiTags('migration-imports')
@Controller('staff/imports/model')
@SessionScope('model')
@RequirePermissions('platform:modelEdit')
export class ImportModelController {
  constructor(private service: ImportModelService) {}
  @Get()
  @RequirePermissions('platform:model')
  @ApiOperation({ summary: '查看智能导入模型配置，不返回密钥' })
  @ApiOkResponse({ type: ImportModelListDto })
  get() {
    return this.service.read();
  }
  @Put('services')
  @ApiOkResponse({ type: ImportModelListDto })
  saveService(@Body() input: SaveAiServiceDto, @CurrentUser() user: User) {
    return this.service.saveService(input, user.id);
  }
  @Delete('services/:id')
  @ApiOkResponse({ type: ImportModelListDto })
  removeService(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    return this.service.removeService(id, user.id);
  }
  @Put('models')
  @ApiOkResponse({ type: ImportModelListDto })
  saveModel(@Body() input: SaveAiModelDto, @CurrentUser() user: User) {
    return this.service.saveModel(input, user.id);
  }
  @Put('assistant')
  @ApiOkResponse({ type: ImportModelListDto })
  assistant(@Body() input: AiImportPolicyDto, @CurrentUser() user: User) {
    return this.service.policy(input, user.id, 'assistant');
  }
  @Put('policy')
  @ApiOkResponse({ type: ImportModelListDto })
  policy(@Body() input: AiImportPolicyDto, @CurrentUser() user: User) {
    return this.service.policy(input, user.id);
  }
  @Post('models/probe')
  @RequirePermissions('platform:modelProbe')
  @HttpCode(200)
  @ApiOkResponse({ type: ModelProbeDto })
  probeModel(@Body() input: SaveAiModelDto) {
    return this.service.probeModel(input);
  }
  @Put()
  @ApiOperation({ summary: '保存智能导入模型配置' })
  @ApiOkResponse({ type: ImportModelListDto })
  save(@Body() input: SaveImportModelDto, @CurrentUser() user: User) {
    return this.service.save(input, user.id);
  }
  @Put('enabled')
  @ApiOperation({ summary: '切换智能导入模型总开关' })
  @ApiOkResponse({ type: ImportModelListDto })
  toggle(@Body() input: ImportModelSwitchDto, @CurrentUser() user: User) {
    return this.service.toggle(input.enabled, user.id);
  }
  @Put(':id/default')
  @ApiOperation({ summary: '设置智能导入默认模型' })
  @ApiOkResponse({ type: ImportModelListDto })
  select(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.service.select(id, user.id);
  }
  @Delete(':id')
  @ApiOperation({ summary: '删除智能导入模型及其密钥' })
  @ApiOkResponse({ type: ImportModelListDto })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.service.remove(id, user.id);
  }
  @Post('catalog')
  @RequirePermissions('platform:modelProbe')
  @HttpCode(200)
  @ApiOperation({ summary: '查询预设厂商的模型目录，不保存密钥' })
  @ApiOkResponse({ type: ModelCatalogDto })
  catalog(@Body() input: ModelCatalogRequestDto) {
    return this.service.catalog(input);
  }
  @Post('probe')
  @RequirePermissions('platform:modelProbe')
  @HttpCode(200)
  @ApiOperation({ summary: '使用固定文本测试模型接口' })
  @ApiOkResponse({ type: ModelProbeDto })
  probe(@Body() input: SaveImportModelDto) {
    return this.service.probe(input);
  }
}
