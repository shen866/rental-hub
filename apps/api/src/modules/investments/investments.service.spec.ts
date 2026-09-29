import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CreateInvestmentScenarioDto } from './dto/create-investment-scenario.dto';
import { InvestmentScenario } from './entities/investment-scenario.entity';
import { InvestmentsService } from './investments.service';

function buildCreateDto(
  overrides: Partial<CreateInvestmentScenarioDto> = {},
): CreateInvestmentScenarioDto {
  return {
    name: '幸福公寓测算',
    holdingYears: 5,
    rentFreeMonths: 0,
    deposit: 100000,
    transferFee: 0,
    renovationCost: 300000,
    otherCost: 20000,
    roomCount: 20,
    unitRent: 2500,
    occupancy: 90,
    revenueGrowth: 2,
    revenueGrowthStep: 1,
    otherIncome: 0,
    landlordRent: 400000,
    landlordGrowth: 2,
    landlordGrowthStep: 1,
    monthlyOpCost: 8000,
    opCostRate: 5,
    loanAmount: 0,
    loanRate: 4.9,
    loanYears: 5,
    repayMethod: '等额本息',
    exitPrice: 0,
    exitCostRate: 0,
    depositRefundable: true,
    discountRate: 8,
    ...overrides,
  };
}

describe('InvestmentsService', () => {
  let service: InvestmentsService;
  let scenariosRepository: {
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };

  beforeEach(async () => {
    scenariosRepository = {
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 's1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvestmentsService,
        {
          provide: getRepositoryToken(InvestmentScenario),
          useValue: scenariosRepository,
        },
      ],
    }).compile();
    service = module.get(InvestmentsService);
  });

  describe('list', () => {
    it('不带 keyword 时全量分页并按更新时间倒序', async () => {
      scenariosRepository.findAndCount.mockResolvedValue([[{ id: 's1' }], 1]);
      const result = await service.list(undefined, 2, 10);
      expect(scenariosRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          order: { updatedAt: 'DESC' },
          skip: 10,
          take: 10,
        }),
      );
      expect(result).toEqual({ items: [{ id: 's1' }], total: 1 });
    });

    it('带 keyword 时按名称模糊搜索', async () => {
      scenariosRepository.findAndCount.mockResolvedValue([[], 0]);
      await service.list('幸福', 1, 20);
      expect(scenariosRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { name: expect.anything() },
          skip: 0,
          take: 20,
        }),
      );
    });
  });

  describe('create', () => {
    it('按入参创建并保存方案', async () => {
      const dto = buildCreateDto();
      const result = await service.create(dto);
      expect(scenariosRepository.create).toHaveBeenCalledWith(dto);
      expect(scenariosRepository.save).toHaveBeenCalledWith(dto);
      expect(result.id).toBe('s1');
      expect(result.name).toBe('幸福公寓测算');
    });
  });

  describe('getById', () => {
    it('方案存在时返回方案', async () => {
      scenariosRepository.findOne.mockResolvedValue({ id: 's1' });
      await expect(service.getById('s1')).resolves.toEqual({ id: 's1' });
    });

    it('方案不存在时抛 NotFoundException', async () => {
      scenariosRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('方案不存在时抛 NotFoundException 且不执行更新', async () => {
      scenariosRepository.findOne.mockResolvedValue(null);
      await expect(
        service.update('missing', { name: '新名称' }),
      ).rejects.toThrow(NotFoundException);
      expect(scenariosRepository.update).not.toHaveBeenCalled();
    });

    it('方案存在时执行更新', async () => {
      scenariosRepository.findOne.mockResolvedValue({ id: 's1' });
      await service.update('s1', { name: '新名称', occupancy: 95 });
      expect(scenariosRepository.update).toHaveBeenCalledWith('s1', {
        name: '新名称',
        occupancy: 95,
      });
    });
  });

  describe('remove', () => {
    it('方案存在时软删', async () => {
      scenariosRepository.findOne.mockResolvedValue({ id: 's1' });
      await service.remove('s1');
      expect(scenariosRepository.softDelete).toHaveBeenCalledWith('s1');
    });

    it('方案不存在时抛 NotFoundException', async () => {
      scenariosRepository.findOne.mockResolvedValue(null);
      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(scenariosRepository.softDelete).not.toHaveBeenCalled();
    });
  });
});
