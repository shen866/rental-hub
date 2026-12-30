import { BadRequestException } from '@nestjs/common';
import { BillCategory } from '../../bills/entities/receivable.types';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement } from '../entities/settlement.entity';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import {
  assertEarlyTerminationReason,
  isEarlyTermination,
  terminationLiabilityEndDate,
} from '../../leases';
import {
  buildLiabilityItems,
  buildTerminationResult,
  resolvePenaltyAmounts,
  settlementNetAmountOf,
} from './checkout-settlement';
import {
  buildLease,
  emptyRentResult,
  utc,
} from '../testing/checkout-test-harness';

describe('checkout-settlement（退租结算纯计算）', () => {
  describe('原约日期与续约责任', () => {
    it.each([
      [utc('2025-03-31'), null, utc('2025-06-30'), utc('2025-06-30')],
      [null, utc('2025-06-30'), utc('2025-06-30'), utc('2025-06-30')],
      [utc('2025-12-31'), null, utc('2025-06-30'), utc('2025-12-31')],
      [null, null, null, null],
    ])(
      '责任期限保留原约与后续固定期承诺',
      (endDate, originalEndDate, signedEndDate, expected) => {
        expect(
          terminationLiabilityEndDate({
            endDate,
            originalEndDate,
            signedEndDate,
          }),
        ).toEqual(expected);
      },
    );

    it.each([
      ['2025-06-29', true, 3000],
      ['2025-06-30', false, 0],
      ['2025-07-01', false, 0],
    ] as const)(
      '经营方在 %s 解约按原约期限计算额外赔偿',
      (date, expectedEarly, amount) => {
        const lease = {
          endDate: null,
          originalEndDate: utc('2025-06-30'),
          signedEndDate: utc('2025-06-30'),
        };
        const isEarly = isEarlyTermination(
          terminationLiabilityEndDate(lease),
          utc(date),
        );
        expect(isEarly).toBe(expectedEarly);
        expect(
          resolvePenaltyAmounts({
            depositAmount: 3000,
            isEarly,
            terminationReason: TerminationReason.LANDLORD,
          }),
        ).toEqual({
          tenantPenaltyAmount: 0,
          landlordCompensationAmount: amount,
        });
      },
    );
  });

  describe('isEarlyTermination', () => {
    it.each([
      [utc('2025-06-30'), utc('2025-03-15'), true],
      [utc('2025-06-30'), utc('2025-06-30'), false],
      [utc('2025-06-30'), utc('2025-07-01'), false],
      [null, utc('2025-07-01'), false],
    ])('结束日 %s、退租日 %s → %s', (endDate, terminateDate, expected) => {
      expect(isEarlyTermination(endDate, terminateDate)).toBe(expected);
    });
  });

  describe('assertEarlyTerminationReason', () => {
    it('提前退租缺少发起方式时拒绝', () => {
      expect(() => assertEarlyTerminationReason(true, null)).toThrow(
        BadRequestException,
      );
      expect(() => assertEarlyTerminationReason(true, null)).toThrow(
        '提前退租请选择退租发起方式',
      );
    });

    it('非提前退租或已选择发起方式时通过', () => {
      expect(() =>
        assertEarlyTerminationReason(true, TerminationReason.MUTUAL),
      ).not.toThrow();
      expect(() => assertEarlyTerminationReason(false, null)).not.toThrow();
    });
  });

  describe('resolvePenaltyAmounts', () => {
    it.each([
      [TerminationReason.TENANT, true, 3000, 0],
      [TerminationReason.LANDLORD, true, 0, 3000],
      [TerminationReason.MUTUAL, true, 0, 0],
      [TerminationReason.TENANT, false, 0, 0],
      [TerminationReason.LANDLORD, false, 0, 0],
    ])(
      '%s，提前退租=%s → 违约金 %s / 赔偿 %s',
      (
        terminationReason,
        isEarly,
        tenantPenaltyAmount,
        landlordCompensationAmount,
      ) => {
        expect(
          resolvePenaltyAmounts({
            depositAmount: 3000,
            isEarly,
            terminationReason,
          }),
        ).toEqual({ tenantPenaltyAmount, landlordCompensationAmount });
      },
    );
  });

  describe('settlementNetAmountOf', () => {
    it('空条目为零，缺省金额按零累加', () => {
      expect(settlementNetAmountOf([])).toBe(0);
      expect(
        settlementNetAmountOf([{ amount: 100 }, {}, { amount: -1300 }]),
      ).toBe(-1200);
    });
  });

  describe('buildLiabilityItems', () => {
    it('无定损/违约/赔偿时不产生条目', () => {
      expect(
        buildLiabilityItems({
          terminateDate: utc('2025-03-15'),
          damageDeduction: 0,
          tenantPenaltyAmount: 0,
          landlordCompensationAmount: 0,
        }),
      ).toEqual([]);
    });

    it('定损与违约金记正项、房东赔偿记负项，并保留账期依据', () => {
      expect(
        buildLiabilityItems({
          terminateDate: utc('2025-03-15'),
          damageDeduction: 100,
          tenantPenaltyAmount: 3000,
          landlordCompensationAmount: 500,
        }),
      ).toEqual([
        {
          category: BillCategory.OTHER,
          name: '损坏扣款（验收定损）',
          amount: 100,
          periodStart: utc('2025-03-15'),
          periodEnd: utc('2025-03-15'),
        },
        {
          category: BillCategory.OTHER,
          name: '提前退租违约金（租客单方，房租押金等额）',
          amount: 3000,
          periodStart: utc('2025-03-15'),
          periodEnd: utc('2025-03-15'),
        },
        {
          category: BillCategory.OTHER,
          name: '提前退租赔偿（房东单方，房租押金等额）',
          amount: -500,
          periodStart: utc('2025-03-15'),
          periodEnd: utc('2025-03-15'),
        },
      ]);
    });
  });

  describe('buildTerminationResult', () => {
    it('汇总租金结算口径、押金退付与退租后应收', () => {
      const result = buildTerminationResult({
        context: {
          lease: buildLease(),
          terminateDate: utc('2025-03-15'),
          isEarly: true,
          checkout: { id: 'c1' } as Checkout,
        },
        dto: {
          terminationReason: TerminationReason.MUTUAL,
          damageDeduction: 100,
        },
        amounts: { tenantPenaltyAmount: 0, landlordCompensationAmount: 0 },
        collected: {
          mergedBills: [],
          rentResult: emptyRentResult({
            rentSettlementMode: RentSettlementMode.DAILY,
            dailyRent: 100,
            dailyRentStartDate: utc('2025-03-01'),
            dailyRentDays: 15,
            rentAdjustmentAmount: -500,
            utilityAmount: 100,
          }),
          depositResult: { items: [], refundedAmount: 1000 },
          settlementBillIds: ['b1'],
          settlementNetAmount: 300,
          unpaidPeriodicAmount: 1200,
        },
        settlement: { id: 's1' } as Settlement,
      });

      expect(result).toEqual({
        leaseId: 'l1',
        checkoutId: 'c1',
        settlementId: 's1',
        settlementBillIds: ['b1'],
        settlementNetAmount: 300,
        isEarly: true,
        terminationReason: TerminationReason.MUTUAL,
        tenantPenaltyAmount: 0,
        landlordCompensationAmount: 0,
        rentSettlementMode: RentSettlementMode.DAILY,
        dailyRent: 100,
        dailyRentStartDate: utc('2025-03-01'),
        dailyRentDays: 15,
        rentAdjustmentAmount: -500,
        utilityAmount: 100,
        damageAmount: 100,
        depositReturnedAmount: 1000,
        unpaidPeriodicAmount: 1200,
        outstandingAmount: 1500,
      });
    });

    it('结算净额为负时不增加退租后应收', () => {
      const result = buildTerminationResult({
        context: {
          lease: buildLease(),
          terminateDate: utc('2025-03-15'),
          isEarly: false,
          checkout: { id: 'c1' } as Checkout,
        },
        dto: { terminationReason: null },
        amounts: { tenantPenaltyAmount: 0, landlordCompensationAmount: 0 },
        collected: {
          mergedBills: [],
          rentResult: emptyRentResult(),
          depositResult: { items: [], refundedAmount: 1000 },
          settlementBillIds: [],
          settlementNetAmount: -1000,
          unpaidPeriodicAmount: 0,
        },
        settlement: { id: 's1' } as Settlement,
      });

      expect(result.settlementBillIds).toEqual([]);
      expect(result.outstandingAmount).toBe(0);
    });
  });
});
