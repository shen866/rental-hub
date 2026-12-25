import {
  BeforeApplicationShutdown,
  CallHandler,
  ServiceUnavailableException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom } from 'rxjs';
import {
  businessContext,
  type BusinessContext,
} from '../../shared/database/business-context';

@Injectable()
export class BusinessInterceptor
  implements NestInterceptor, BeforeApplicationShutdown
{
  private closing = false;
  private readonly active = new Set<Promise<unknown>>();

  /** 客户端断开不代表控制器或审计已结束。关闭连接池前等待已接收的处理链落定。 */
  async beforeApplicationShutdown() {
    this.closing = true;
    await Promise.allSettled(this.active);
  }

  intercept(context: ExecutionContext, next: CallHandler) {
    if (this.closing) throw new ServiceUnavailableException('服务正在关闭');
    const { business } = context
      .switchToHttp()
      .getRequest<{ business?: BusinessContext }>();
    const handle = () => lastValueFrom(next.handle());
    const task = business ? businessContext.run(business, handle) : handle();
    this.active.add(task);
    return from(task.finally(() => this.active.delete(task)));
  }
}
