import { BadRequestException } from '@nestjs/common';
import { Meter } from '../../apartments/entities/meter.entity';
import { saveMeterReading } from './save-meter-reading';

type ReadingStub = {
  value: number;
  month: Date;
  usageOffset?: number;
  transition?: unknown;
};

const month = (value: string) => new Date(`${value}-01T00:00:00Z`);

/** 构造只覆盖 findOne 序列（existing → previous → next）的 manager 桩 */
const makeManager = (stubs: {
  existing?: ReadingStub | null;
  previous?: ReadingStub | null;
  next?: ReadingStub | null;
}) => {
  const readingsRepo = {
    findOne: jest
      .fn()
      .mockResolvedValueOnce(stubs.existing ?? null)
      .mockResolvedValueOnce(stubs.previous ?? null)
      .mockResolvedValueOnce(stubs.next ?? null),
    create: jest.fn((data) => data),
    save: jest.fn((data) => Promise.resolve(data)),
  };
  const meterRepo = {
    findOneOrFail: jest.fn().mockResolvedValue({ id: 'm1', initialValue: 0 }),
  };
  return {
    getRepository: jest.fn((entity: unknown) =>
      entity === Meter ? meterRepo : readingsRepo,
    ),
  };
};

describe('saveMeterReading 读数边界校验', () => {
  it('本期大于下期已登记读数时提示下期边界与月份', async () => {
    const manager = makeManager({
      previous: { value: 100, month: month('2025-01'), usageOffset: 0 },
      next: { value: 120, month: month('2025-03'), transition: null },
    });
    await expect(
      saveMeterReading(manager as never, {
        meterId: 'm1',
        month: month('2025-02'),
        value: 130,
      }),
    ).rejects.toThrow(
      new BadRequestException(
        '本期读数 130 大于下期已登记读数 120（2025-03）；请先更正下期读数，或按不大于下期的实际值录入',
      ),
    );
  });

  it('本期小于上期读数时提示上期读数与月份', async () => {
    const manager = makeManager({
      previous: { value: 200, month: month('2025-01'), usageOffset: 0 },
      next: null,
    });
    await expect(
      saveMeterReading(manager as never, {
        meterId: 'm1',
        month: month('2025-02'),
        value: 150,
      }),
    ).rejects.toThrow(
      new BadRequestException(
        '本期读数 150 小于上期读数 200（2025-01），请先登记换表或回零',
      ),
    );
  });

  it('读数介于上下期之间时正常保存', async () => {
    const manager = makeManager({
      previous: { value: 100, month: month('2025-01'), usageOffset: 0 },
      next: { value: 120, month: month('2025-03'), transition: null },
    });
    await expect(
      saveMeterReading(manager as never, {
        meterId: 'm1',
        month: month('2025-02'),
        value: 110,
      }),
    ).resolves.toEqual(expect.objectContaining({ meterId: 'm1', value: 110 }));
  });
});
