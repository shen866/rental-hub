import { addMoney, mulMoney, roundMoney, subMoney } from './money.util';

describe('money.util', () => {
  describe('roundMoney', () => {
    it('保留两位小数并四舍五入', () => {
      expect(roundMoney(1.005)).toBe(1.01);
      expect(roundMoney(1.004)).toBe(1);
      expect(roundMoney(-1.005)).toBe(-1.01);
      expect(roundMoney(-1.004)).toBe(-1);
      expect(roundMoney(2)).toBe(2);
    });
  });

  describe('addMoney', () => {
    it('避免浮点加法误差', () => {
      expect(addMoney(0.1, 0.2)).toBe(0.3);
    });

    it('支持多笔求和与空入参', () => {
      expect(addMoney(1.11, 2.22, 3.33)).toBe(6.66);
      expect(addMoney()).toBe(0);
    });
  });

  describe('subMoney', () => {
    it('避免浮点减法误差', () => {
      expect(subMoney(0.3, 0.1)).toBe(0.2);
    });
  });

  describe('mulMoney', () => {
    it('单价乘用量后保留两位小数', () => {
      expect(mulMoney(1.234, 3)).toBe(3.7);
      expect(mulMoney(2.5, 0)).toBe(0);
    });
  });
});
