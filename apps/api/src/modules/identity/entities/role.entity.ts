import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 角色：一组权限串的集合；独立部署模式下角色为全局配置 */
@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 角色编码，全局唯一（预置角色为 owner/administrator/operator） */
  @Column({ unique: true })
  code: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  description?: string | null;

  /** 权限串数组，'*' 表示全部权限 */
  @VirtualColumn({
    type: 'text',
    query: (role) =>
      `ARRAY(SELECT permission FROM role_permissions WHERE "roleId"=${role}.id ORDER BY position)`,
  })
  permissions: string[];

  /** 是否为系统预置角色（预置角色不可修改/删除） */
  @Column({ default: false })
  system: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
