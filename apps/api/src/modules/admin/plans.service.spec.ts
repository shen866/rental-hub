import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { Plan } from './entities/plan.entity';
import { PlansService } from './plans.service';

describe('PlansService', () => {
  let service: PlansService;
  let plansRepository: {
    upsert: jest.Mock;
    find: jest.Mock;
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let orgsRepository: { count: jest.Mock };

  beforeEach(async () => {
    plansRepository = {
      upsert: jest.fn(),
      find: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'p1', ...data })),
      update: jest.fn(),
      delete: jest.fn(),
    };
    orgsRepository = { count: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlansService,
        { provide: getRepositoryToken(Plan), useValue: plansRepository },
        {
          provide: getRepositoryToken(Organization),
          useValue: orgsRepository,
        },
      ],
    }).compile();
    service = module.get(PlansService);
  });

  describe('onApplicationBootstrap', () => {
    it('确保内置 free 套餐存在', async () => {
      await service.onApplicationBootstrap();
      expect(plansRepository.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'free', price: 0 }),
        { conflictPaths: ['code'], skipUpdateIfNoValuesChanged: true },
      );
    });
  });

  describe('deletePlan', () => {
    it('删除未被引用的套餐', async () => {
      plansRepository.findOneBy.mockResolvedValue({ id: 'p1' });
      orgsRepository.count.mockResolvedValue(0);
      await service.deletePlan('p1');
      expect(plansRepository.delete).toHaveBeenCalledWith('p1');
    });

    it('仍被组织引用的套餐拒绝删除', async () => {
      plansRepository.findOneBy.mockResolvedValue({ id: 'p1' });
      orgsRepository.count.mockResolvedValue(3);
      await expect(service.deletePlan('p1')).rejects.toThrow(
        BadRequestException,
      );
      expect(plansRepository.delete).not.toHaveBeenCalled();
    });

    it('套餐不存在时抛出 404', async () => {
      plansRepository.findOneBy.mockResolvedValue(null);
      await expect(service.deletePlan('p1')).rejects.toThrow(NotFoundException);
    });
  });
});
