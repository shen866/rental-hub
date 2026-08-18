import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 系统级角色：普通用户 / 运营人员 / 系统管理员 */
export enum SystemRole {
  USER = 'USER',
  OPERATOR = 'OPERATOR',
  ADMIN = 'ADMIN',
}

/** 平台用户账号 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 登录手机号，全局唯一 */
  @Column({ unique: true })
  phone: string;

  @Column()
  username: string;

  @Column()
  passwordHash: string;

  @Column({ type: 'enum', enum: SystemRole, default: SystemRole.USER })
  systemRole: SystemRole;

  /** 密码最后修改时间，早于该时间签发的 JWT 一律失效 */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
