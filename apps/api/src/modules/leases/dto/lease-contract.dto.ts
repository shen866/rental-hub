import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { LeaseContractSide } from '../entities/lease-contract.entity';

/** 租约合同照片响应（不含文件内容，预览走专用端点） */
export class LeaseContractResponseDto {
  @ApiProperty({ description: '合同照片 ID' })
  id: string;

  @ApiProperty({ description: '所属租约 ID' })
  leaseId: string;

  @ApiProperty({ enum: LeaseContractSide, description: '合同归属侧' })
  side: LeaseContractSide;

  @ApiProperty({ description: '原始文件名' })
  originalName: string;

  @ApiProperty({ description: '图片 MIME 类型' })
  contentType: string;

  @ApiProperty({ description: '文件字节数' })
  size: number;

  @ApiPropertyOptional({ description: '上传时间' })
  createdAt?: Date;
}

/** 上传合同照片的归属侧（query 参数） */
export class UploadLeaseContractQueryDto {
  @ApiProperty({ enum: LeaseContractSide, description: '合同归属侧' })
  @IsEnum(LeaseContractSide, {
    message: '归属侧必须是 TENANT（租客侧）或 LANDLORD（房东侧）',
  })
  @IsNotEmpty()
  side: LeaseContractSide;
}
