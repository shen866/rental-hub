import { ApiHideProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 用户账号 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 登录账号，全局唯一 */
  @Column({ unique: true })
  account: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  /** 仅经短信验证的登录手机号可用于验证码登录及找回密码。 */
  @Column({ default: false })
  smsRegistered: boolean;

  @Column()
  username: string;

  @Column({ select: false })
  passwordHash: string;

  /** 仅由公寓会话守卫填充，不从账号加载。 */
  role?: { name: string; permissions: string[] } | null;

  /** 停用或改密时递增，重新启用后旧会话仍然失效。 */
  @ApiHideProperty()
  @Column({ default: 0, select: false })
  sessionVersion: number;

  /** 每次登录独立轮换，避免影响绑定账号版本的验证码和申诉。 */
  @ApiHideProperty()
  @Column({ type: 'uuid', default: () => 'gen_random_uuid()', select: false })
  loginId: string;

  /** 密码最后修改时间，早于该时间签发的 JWT 一律失效 */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  /** 停用时间；非空时禁止登录并立即使既有 JWT 失效 */
  @Column({ type: 'timestamptz', nullable: true })
  disabledAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
