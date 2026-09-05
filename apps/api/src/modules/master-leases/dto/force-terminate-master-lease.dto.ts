import { ApiHideProperty } from '@nestjs/swagger';
import { IsEmpty } from 'class-validator';
import { TerminateMasterLeaseDto } from './terminate-master-lease.dto';

/** 强制清退请求；清退损失由人工另行补记，不在本接口入账。 */
export class ForceTerminateMasterLeaseDto extends TerminateMasterLeaseDto {
  /** 拒绝旧客户端提交损失，避免清退成功却未记录损失。 */
  @ApiHideProperty()
  @IsEmpty({ message: '清退损失请另行人工补记，本接口不支持损失入账' })
  evictionLoss?: never;

  @ApiHideProperty()
  @IsEmpty({ message: '清退损失说明请在人工补记时填写' })
  evictionLossNote?: never;
}
