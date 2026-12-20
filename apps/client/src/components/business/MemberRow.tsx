import type { ReactNode } from 'react';
import { Card } from '../ui/Layout';
import { type TeamMemberDto } from '@rental-hub/api-client';
/** 展示对象摘要，操作由调用页面根据权限提供。 */
export function MemberRow({
  member,
  title,
  children,
}: {
  member: TeamMemberDto;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card stack>
      <h3>{title}</h3>
      <small>
        {member.isOwner ? '所有者' : member.roles.join('、')}
        {member.disabled && ' · 已停用'}
        {member.canManageMembers && ' · 可管理成员'}
      </small>
      {children}
    </Card>
  );
}
