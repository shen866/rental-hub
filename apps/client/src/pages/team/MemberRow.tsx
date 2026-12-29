import { type TeamMemberDto } from '@rental-hub/api-client';
import { type ReactNode } from 'react';
import { betweenClasses } from '../../components/ui/styles';
import { Card, Tag } from '../../components/ui';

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
      <div className={betweenClasses}>
        <h3 className="tw:min-w-0 tw:wrap-anywhere">{title}</h3>
        {member.disabled && <Tag tone="neutral">已停用</Tag>}
      </div>
      <small className="tw:wrap-anywhere">
        {member.isOwner ? '所有者' : member.roles.join('、')}

        {member.canManageMembers && ' · 可管理成员'}
      </small>
      {children}
    </Card>
  );
}
