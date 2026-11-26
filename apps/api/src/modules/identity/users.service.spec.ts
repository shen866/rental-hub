/* eslint-disable @typescript-eslint/unbound-method */
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit';
import { Role } from './entities/role.entity';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let repository: jest.Mocked<Repository<User>>;
  const ownerRole: Role = {
    id: 'role-owner',
    code: 'owner',
    name: '所有者',
    description: null,
    permissions: ['*'],
    system: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    repository = {
      create: jest.fn((data) => data) as never,
      save: jest.fn((data) => Promise.resolve({ id: 'u1', ...data })) as never,
      findOne: jest.fn(),
      findOneBy: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repository },
        { provide: AuditService, useValue: { record: jest.fn() } },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue(4) },
        },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('findByPhone', () => {
    it('按手机号查找用户（含 role 关系）', async () => {
      repository.findOne.mockResolvedValue({ id: 'u1' } as unknown as User);
      const user = await service.findByPhone('13800000000');
      expect(repository.findOne).toHaveBeenCalledWith({
        where: { phone: '13800000000' },
        relations: { role: true },
      });
      expect(user).toEqual({ id: 'u1' });
    });

    it('不存在时返回 null', async () => {
      repository.findOne.mockResolvedValue(null);
      await expect(service.findByPhone('13900000000')).resolves.toBeNull();
    });
  });

  describe('findById', () => {
    it('按 ID 查找用户（含 role 关系）', async () => {
      repository.findOne.mockResolvedValue({
        id: 'u1',
        role: ownerRole,
      } as unknown as User);
      const user = await service.findById('u1');
      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id: 'u1' },
        relations: { role: true },
      });
      expect(user?.role?.code).toBe('owner');
    });
  });

  describe('updatePassword', () => {
    it('更新密码散列并刷新密码修改时间', async () => {
      await service.updatePassword('u1', 'new-hash');
      expect(repository.update).toHaveBeenCalledWith('u1', {
        passwordHash: 'new-hash',
        passwordChangedAt: expect.any(Date),
      });
    });
  });
});
