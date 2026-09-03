import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Request } from 'express';
import { SetupService } from '../../modules/setup/setup.service';

/** 不受初始化状态影响的基础设施端点前缀 */
const ALWAYS_ALLOWED_PREFIXES = ['/api/v1/setup', '/api/health'];

/** 未初始化时拦截业务请求 */
@Injectable()
export class SystemReadyGuard implements CanActivate {
  constructor(private readonly setupService: SetupService) {}

  /**
   * 放行初始化接口与健康检查，其余请求需系统已完成初始化。
   *
   * 健康检查必须放行：首次部署时系统尚未初始化，若探针被拦截返回 503，
   * 部署流水线会误判为发布失败并触发回滚。
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const isExempt = ALWAYS_ALLOWED_PREFIXES.some((prefix) =>
      request.path.startsWith(prefix),
    );
    if (isExempt) return true;
    if (await this.setupService.isInitialized()) return true;
    throw new ServiceUnavailableException('系统尚未初始化，请先完成初始化向导');
  }
}
