import { ApiProperty } from '@nestjs/swagger';
import { MasterLease } from '../entities/master-lease.entity';

/** 拿房合同到期看板响应：未来 30 天内到期 + 已到期仍未处置 */
export class MasterLeaseExpiringResponseDto {
  @ApiProperty({
    type: [MasterLease],
    description: '未来 30 天内到期（含今日）的生效合同',
  })
  expiringSoon: MasterLease[];

  @ApiProperty({
    type: [MasterLease],
    description: '已到期（EXPIRED）的合同，仍占用公寓等待续租或退房',
  })
  expired: MasterLease[];
}
