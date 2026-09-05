import { ValidationPipe } from '@nestjs/common';
import { MasterLeasesController } from '../master-leases.controller';
import { ForceTerminateMasterLeaseDto } from './force-terminate-master-lease.dto';
import { TerminateMasterLeaseDto } from './terminate-master-lease.dto';

const pipe = new ValidationPipe({ whitelist: true, transform: true });
const transform = (body: Record<string, unknown>) =>
  pipe.transform(body, {
    type: 'body',
    metatype: ForceTerminateMasterLeaseDto,
  });

/** 验证实际路由 DTO 与旧客户端损失字段的拒绝行为。 */
describe('ForceTerminateMasterLeaseDto', () => {
  it('uses the documented DTO for runtime body validation', () => {
    const parameterTypes = Reflect.getMetadata(
      'design:paramtypes',
      MasterLeasesController.prototype,
      'forceTerminate',
    ) as unknown[];
    expect(parameterTypes[2]).toBe(ForceTerminateMasterLeaseDto);
  });

  it('preserves supported termination fields', async () => {
    const body = { inspectionNote: '验收', damageDeduction: 120 };
    await expect(transform(body)).resolves.toEqual(body);
  });

  it.each([
    { evictionLoss: 1200 },
    { evictionLoss: 0 },
    { evictionLossNote: '空置损失' },
  ])('rejects unsupported loss input %j before termination', async (body) => {
    await expect(transform(body)).rejects.toThrow('Bad Request Exception');
  });
});

/** 普通退房和强制清退都必须拒绝零金额与负金额。 */
describe.each([TerminateMasterLeaseDto, ForceTerminateMasterLeaseDto])(
  '%p payment validation',
  (metatype) => {
    it.each([0, -1])('rejects payment amount %s', async (paymentAmount) => {
      await expect(
        pipe.transform({ paymentAmount }, { type: 'body', metatype }),
      ).rejects.toMatchObject({
        response: { message: expect.arrayContaining(['付款金额必须大于 0']) },
      });
    });

    it.each([undefined, 0.01, 100])(
      'accepts optional or positive amount %s',
      async (paymentAmount) => {
        await expect(
          pipe.transform({ paymentAmount }, { type: 'body', metatype }),
        ).resolves.toEqual({ paymentAmount });
      },
    );
  },
);
