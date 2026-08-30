import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Request } from 'express';
import { SetupService } from '../../modules/setup/setup.service';

/** 未初始化时拦截业务请求 */
@Injectable()
export class SystemReadyGuard implements CanActivate {
  constructor(private readonly setupService: SetupService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.path.startsWith('/api/v1/setup')) return true;
    if (await this.setupService.isInitialized()) return true;
    throw new ServiceUnavailableException('系统尚未初始化，请先完成初始化向导');
  }
}
