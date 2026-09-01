import { findCoverageGaps } from './history-context.validator';

describe('findCoverageGaps（读数覆盖纯函数）', () => {
  it('起止边界各有不同读数则覆盖完整', () => {
    const gaps = findCoverageGaps(
      '2024-02-01',
      '2024-02-29',
      ['2024-01-31', '2024-02-29'],
      ['2024-01-31', '2024-02-29'],
    );
    expect(gaps).toHaveLength(0);
  });

  it('周期起点缺读数应报缺口', () => {
    const gaps = findCoverageGaps(
      '2024-02-01',
      '2024-02-29',
      ['2024-02-15'], // 起点之前无水表读数
      ['2024-01-31', '2024-02-29'],
    );
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain('水表');
  });

  it('起止对齐到同一条读数视为不齐', () => {
    const gaps = findCoverageGaps(
      '2024-02-01',
      '2024-02-29',
      ['2024-01-15'], // 起止边界都只有这一条
      ['2024-01-31', '2024-02-29'],
    );
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain('水表');
  });

  it('水电分别校验，可只缺一类', () => {
    const gaps = findCoverageGaps(
      '2024-02-01',
      '2024-02-29',
      ['2024-01-31', '2024-02-29'],
      [],
    );
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toContain('电表');
  });

  it('边界向后对齐取最近读数', () => {
    const gaps = findCoverageGaps(
      '2024-02-01',
      '2024-02-29',
      ['2024-01-20', '2024-02-10'], // 起点取 01-20，止点取 02-10
      ['2024-01-20', '2024-02-10'],
    );
    expect(gaps).toHaveLength(0);
  });
});
