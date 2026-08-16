import { CallHandler, ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { TransformInterceptor } from './transform.interceptor';

describe('TransformInterceptor', () => {
  const interceptor = new TransformInterceptor();
  const context = {} as ExecutionContext;

  it('将返回值包装为 { data }', (done) => {
    const handler: CallHandler = { handle: () => of({ id: '1' }) };
    interceptor.intercept(context, handler).subscribe((result) => {
      expect(result).toEqual({ data: { id: '1' } });
      done();
    });
  });

  it('null 返回值同样包装', (done) => {
    const handler: CallHandler = { handle: () => of(null) };
    interceptor.intercept(context, handler).subscribe((result) => {
      expect(result).toEqual({ data: null });
      done();
    });
  });
});
