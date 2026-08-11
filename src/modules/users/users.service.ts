import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';

/** 用户账号的读写服务，供认证与组织模块使用 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /** 创建用户账号 */
  async createUser(data: {
    phone: string;
    username: string;
    passwordHash: string;
  }): Promise<User> {
    return this.usersRepository.save(this.usersRepository.create(data));
  }

  /** 按手机号查找用户，不存在返回 null */
  async findByPhone(phone: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ phone });
  }

  /** 按 ID 查找用户，不存在返回 null */
  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ id });
  }

  /** 更新密码散列并刷新密码修改时间（使旧令牌失效） */
  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.usersRepository.update(id, {
      passwordHash,
      passwordChangedAt: new Date(),
    });
  }
}
