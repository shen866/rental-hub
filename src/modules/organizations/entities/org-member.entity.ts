import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Organization } from './organization.entity';
import { Role } from './role.entity';

/** 组织成员状态 */
export enum OrgMemberStatus {
  ACTIVE = 'ACTIVE',
  DISABLED = 'DISABLED',
}

/** 组织成员：用户在某组织中的身份，绑定一个角色 */
@Entity('org_members')
@Unique(['organizationId', 'userId'])
export class OrgMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  userId: string;

  @Column()
  roleId: string;

  @Column({
    type: 'enum',
    enum: OrgMemberStatus,
    default: OrgMemberStatus.ACTIVE,
  })
  status: OrgMemberStatus;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organizationId' })
  organization: Organization;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => Role)
  @JoinColumn({ name: 'roleId' })
  role: Role;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
