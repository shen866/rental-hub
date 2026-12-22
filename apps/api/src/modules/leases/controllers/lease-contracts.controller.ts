import { SessionScope } from '../../../common/decorators/session-scope.decorator';
import { LeaseContractSide } from '../entities/lease-contract.entity';
import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { User } from '../../identity/entities/user.entity';
import { ForbiddenException } from '@nestjs/common';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import {
  LeaseContractResponseDto,
  UploadLeaseContractQueryDto,
} from '../dto/lease-contract.dto';
import {
  MAX_CONTRACT_FILE_SIZE,
  LeaseContractsService,
} from '../services/lease-contracts.service';

/** 租约合同影像：租客侧 / 房东侧合同影像件的上传、预览与删除 */
@ApiTags('Leases')
@SessionScope('business')
@Controller('staff/leases/:leaseId/contracts')
export class LeaseContractsController {
  constructor(private readonly leaseContractsService: LeaseContractsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '租约合同影像列表（不含文件内容）' })
  @ApiOkResponse({ type: [LeaseContractResponseDto] })
  @ApiNotFoundResponse({ description: '租约不存在' })
  list(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @CurrentUser() user: User,
  ) {
    return this.leaseContractsService.list(
      leaseId,
      hasPermission(
        user.role?.permissions ?? [],
        PERMISSIONS.MASTER_LEASE_VIEW,
      ),
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({
    summary: '上传租约合同影像（租客侧/房东侧，jpg/png/webp/pdf，≤10MB）',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: '合同影像（jpg / png / webp / pdf，不超过 10MB）',
        },
      },
    },
  })
  @ApiOkResponse({ type: LeaseContractResponseDto })
  @ApiNotFoundResponse({ description: '租约不存在' })
  @ApiBadRequestResponse({
    description: '文件为空 / 类型不支持 / 大小超限 / 单侧数量超限',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_CONTRACT_FILE_SIZE } }),
  )
  upload(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Query() query: UploadLeaseContractQueryDto,
    @CurrentUser() user: User,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (
      query.side === LeaseContractSide.LANDLORD &&
      !hasPermission(
        user.role?.permissions ?? [],
        PERMISSIONS.MASTER_LEASE_MANAGE,
      )
    )
      throw new ForbiddenException('需要拿房合同管理权限');
    if (!file) throw new BadRequestException('请选择要上传的合同影像');
    return this.leaseContractsService.upload(leaseId, query.side, file);
  }

  @Get(':contractId/file')
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '预览/下载合同影像原图' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
  @ApiNotFoundResponse({ description: '合同影像不存在' })
  async getFile(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Param('contractId', ParseUUIDPipe) contractId: string,
    @CurrentUser() user: User,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.leaseContractsService.getFile(
      leaseId,
      contractId,
      hasPermission(
        user.role?.permissions ?? [],
        PERMISSIONS.MASTER_LEASE_VIEW,
      ),
    );
    if (file.contentType === 'application/pdf')
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', file.size);
    // inline = 浏览器直接预览；下载时浏览器按 originalName 建议文件名
    res.setHeader(
      'Content-Disposition',
      `${file.contentType === 'application/pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    );
    res.send(file.data);
  }

  @Delete(':contractId')
  @RequirePermissions(PERMISSIONS.CONTRACT_PHOTO_DELETE)
  @ApiOperation({ summary: '删除合同影像' })
  @ApiOkResponse({ description: '删除成功（无返回体）' })
  @ApiNotFoundResponse({ description: '合同影像不存在' })
  async remove(
    @Param('leaseId', ParseUUIDPipe) leaseId: string,
    @Param('contractId', ParseUUIDPipe) contractId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.leaseContractsService.remove(
      leaseId,
      contractId,
      hasPermission(
        user.role?.permissions ?? [],
        PERMISSIONS.MASTER_LEASE_MANAGE,
      ),
    );
  }
}
