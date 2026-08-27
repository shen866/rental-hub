import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Role } from '../roles/entities/role.entity';
import { RolesService } from '../roles/roles.service';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let repository: jest.Mocked<Repository<User>>;
  let rolesService: {
    findByCode: jest.Mock;
    findById: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
  };
  let transactionManager: {
    count: jest.Mock;
    update: jest.Mock;
  };

  const ownerRole: Role = {
    id: 'role-owner',
    code: 'owner',
    name: '所有者',
    description: null,
    permissions: ['*'],
    system: true,
    isTemplate: false,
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

    rolesService = {
      findByCode: jest.fn(),
      findById: jest.fn(),
    };

    transactionManager = {
      count: jest.fn(),
      update: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn(
        (cb: (manager: typeof transactionManager) => Promise<unknown>) =>
          cb(transactionManager),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repository },
        { provide: RolesService, useValue: rolesService },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(4) } },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('createUser', () => {
    it('保存并返回新用户', async () => {
      const user = await service.createUser({
        phone: '13800000000',
        username: '张三',
        passwordHash: 'hash',
      });
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ phone: '13800000000' }),
      );
      expect(user.id).toBe('u1');
    });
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

  describe('promoteIfFirstUser', () => {
    it('场景一：系统中尚无 owner 用户时，将当前用户提升为 owner', async () => {
      rolesService.findByCode.mockResolvedValue(ownerRole);
      transactionManager.count.mockResolvedValue(0);
      transactionManager.update.mockResolvedValue(undefined);

      await service.promoteIfFirstUser('u1');

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(transactionManager.count).toHaveBeenCalledWith(User, {
        where: { roleId: ownerRole.id },
      });
      expect(transactionManager.update).toHaveBeenCalledWith(
        User,
        'u1',
        { roleId: ownerRole.id },
      );
    });

    it('场景二：系统中已存在 owner 用户时，不进行提升', async () => {
      rolesService.findByCode.mockResolvedValue(ownerRole);
      transactionManager.count.mockResolvedValue(1);

      await service.promoteIfFirstUser('u2');

      expect(transactionManager.update).not.toHaveBeenCalled();
    });

    it('场景三：权限切换——已存在 owner 时第二个用户保持普通成员', async () => {
      rolesService.findByCode.mockResolvedValue(ownerRole);
      transactionManager.count.mockResolvedValue(1);

      await service.promoteIfFirstUser('u2');

      // 验证：count 判定为 1 后直接返回，不调用 update
      expect(transactionManager.update).not.toHaveBeenCalled();
    });

    it('未找到 owner 预置角色时跳过提升且不报错', async () => {
      rolesService.findByCode.mockResolvedValue(null);

      await expect(service.promoteIfFirstUser('u1')).resolves.toBeUndefined();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });
});
