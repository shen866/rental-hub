import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 权限配置原值与管理员明确选择的新值，不推断旧权限的替代关系。 */
@Entity('role_permission_history')
export class RolePermissionHistory {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') roleId: string;
  @Column({ type: 'uuid', nullable: true }) operatorId: string | null;
  @Column('text', { array: true }) before: string[];
  @Column('text', { array: true }) after: string[];
  @Column() reason: string;
  @CreateDateColumn() createdAt: Date;
}
