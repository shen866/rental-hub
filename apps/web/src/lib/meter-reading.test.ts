import { computeUtilityUsagePreview } from './meter-reading';

describe('computeUtilityUsagePreview', () => {
  it('读数与单价齐全时按差值计算用量与金额', () => {
    expect(
      computeUtilityUsagePreview({
        previousWater: 100,
        currentWater: 110,
        previousPower: 200,
        currentPower: 250,
        waterUnitPrice: 4,
        powerUnitPrice: 1.5,
      }),
    ).toEqual({
      waterUsage: 10,
      powerUsage: 50,
      waterAmount: 40,
      powerAmount: 75,
    });
  });

  it('任一读数或单价缺失时对应表计返回 null', () => {
    expect(
      computeUtilityUsagePreview({
        previousWater: 100,
        waterUnitPrice: 4,
        powerUnitPrice: 1.5,
      }),
    ).toEqual({
      waterUsage: null,
      powerUsage: null,
      waterAmount: null,
      powerAmount: null,
    });
  });

  it('读数倒退时用量为负（金额交由展示层按 0 元标红提示）', () => {
    const preview = computeUtilityUsagePreview({
      previousWater: 110,
      currentWater: 100,
      waterUnitPrice: 4,
    });
    expect(preview.waterUsage).toBe(-10);
    expect(preview.waterAmount).toBe(-40);
    expect(preview.powerUsage).toBeNull();
  });
});
