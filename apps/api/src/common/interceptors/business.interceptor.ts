import {
  CallHandler,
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
export class BusinessInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const { business } = context
      .switchToHttp()
      .getRequest<{ business?: BusinessContext }>();
    if (!business) return next.handle();
    return from(
      businessContext.run(business, () => lastValueFrom(next.handle())),
    );
  }
}
