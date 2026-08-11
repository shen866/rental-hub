import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User, SystemRole } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let repository: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    update: jest.Mock;
  };

  beforeEach(async () => {
    repository = {
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'u1', ...data })),
      findOne: jest.fn(),
      findOneBy: jest.fn(),
      update: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repository },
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
      expect(user.systemRole).toBeUndefined();
    });
  });

  describe('findByPhone', () => {
    it('按手机号查找用户', async () => {
      repository.findOneBy.mockResolvedValue({ id: 'u1' });
      const user = await service.findByPhone('13800000000');
      expect(repository.findOneBy).toHaveBeenCalledWith({
        phone: '13800000000',
      });
      expect(user).toEqual({ id: 'u1' });
    });

    it('不存在时返回 null', async () => {
      repository.findOneBy.mockResolvedValue(null);
      await expect(service.findByPhone('13900000000')).resolves.toBeNull();
    });
  });

  describe('findById', () => {
    it('按 ID 查找用户', async () => {
      repository.findOneBy.mockResolvedValue({
        id: 'u1',
        systemRole: SystemRole.USER,
      });
      const user = await service.findById('u1');
      expect(user?.systemRole).toBe(SystemRole.USER);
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
