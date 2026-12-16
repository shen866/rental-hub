import { useState } from 'react';
import { Button, Card, Tag } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import type { PlatformUserDto, SystemRolesDto } from '@rental-hub/api-client';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import { maskPhone } from '../../lib/format';
import { usage } from './quota-display';
import { userStatus, statusLabels, statusColors } from './system-user-status';
import SystemUserEditor from './SystemUserEditor';
import SystemUserPermissions from './SystemUserPermissions';

type Props = {
  user: PlatformUserDto;
  roles?: SystemRolesDto;
  self: boolean;
  can: (key: string) => boolean;
  close: () => void;
};

/** 角色整体替换要求目标账号可用，且原角色都在经办人的授权范围内。 */
function readOnlyReason({ user, roles, self, can }: Props) {
  if (user.grants.includes('admin'))
    return '系统管理员拥有全部系统功能，身份仅可交接。';
  if (self) return '不能修改自己的系统角色。';
  if (!roles || !can('assign')) return '你没有分配系统角色的权限。';
  if (user.disabled) return '账号已停用，恢复后可编辑系统角色。';
  if (!user.smsRegistered) return '完成手机号验证后可编辑系统角色。';
  if (!user.activated) return '账号激活后可编辑系统角色。';
  if (!user.grants.every(can))
    return '该用户的权限超出你的授权范围，仅可查看。';
  if (!roles.roles.some((role) => role.permissions.every(can)))
    return '暂无可分配的系统角色。';
}

/** 只读详情跟随用户查询更新，角色编辑使用独立的临时任务。 */
export default function SystemUserDetail(props: Props) {
  const { user, roles, can, close } = props;
  const [editing, setEditing] = useState(false);
  const admin = user.grants.includes('admin');
  const status = userStatus(user);
  const assigned =
    roles?.roles.filter((role) => user.roleIds.includes(role.id)) ?? [];
  const reason = readOnlyReason(props);
  return (
    <>
      <RecordDetailOverlay
        visible
        label="用户详情"
        onClose={close}
        action={
          !reason && (
            <Button block color="primary" onClick={() => setEditing(true)}>
              编辑系统角色
            </Button>
          )
        }
      >
        <div className="page-sections">
          <Card className="card-frame">
            <div className="flex items-start gap-3">
              <span className="record-icon">
                <UserOutline aria-hidden="true" />
              </span>
              <div className="record-identity [overflow-wrap:anywhere]">
                <h2 className="m-0 text-ui-title">{user.username}</h2>
                <p className="tabular-nums">
                  {maskPhone(user.account)}
                  {user.smsRegistered && ' · 已验证'}
                </p>
              </div>
              <Tag className="status-tag shrink-0" color={statusColors[status]}>
                {statusLabels[status]}
              </Tag>
            </div>
            <div className="mt-4 grid grid-cols-3 border-0 border-t border-solid border-line pt-3 text-center tabular-nums [overflow-wrap:anywhere]">
              <div>
                <span className="metric-label">拥有公寓</span>
                <strong>{usage(user.owned, user.apartments)}</strong>
              </div>
              <div className="border-0 border-x border-solid border-line">
                <span className="metric-label">加入公寓</span>
                <strong>{user.joined.toLocaleString('zh-CN')} 套</strong>
              </div>
              <div>
                <span className="metric-label">系统权限</span>
                <strong>{admin ? '全部' : user.grants.length + ' 项'}</strong>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-1 border-0 border-t border-solid border-line pt-3 text-ui-meta text-muted">
              <span>新建公寓额度</span>
              <span className="tabular-nums">
                成员{' '}
                {user.members < 0
                  ? '不限'
                  : user.members.toLocaleString('zh-CN') + ' 人'}{' '}
                · 房间{' '}
                {user.rooms < 0
                  ? '不限'
                  : user.rooms.toLocaleString('zh-CN') + ' 间'}
              </span>
            </div>
          </Card>
          <section>
            <h3 className="m-0 mb-2 text-ui-section">系统角色</h3>
            <div className="continuous-list card-frame bg-surface [overflow-wrap:anywhere]">
              {admin || !user.roleIds.length ? (
                <div className="continuous-list-padded">
                  {admin ? '系统管理员' : '普通用户'}
                </div>
              ) : (
                user.roleIds.map((id, index) => {
                  const role = assigned.find((item) => item.id === id);
                  return (
                    <div
                      key={id}
                      className="continuous-list-row continuous-list-padded"
                    >
                      <strong className="record-title">
                        {user.roleNames[index]}
                      </strong>
                      {role?.description && (
                        <p className="mt-1 mb-0 text-ui-meta text-muted">
                          {role.description}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
          {!admin && roles && assigned.length > 0 && (
            <section>
              <h3 className="m-0 mb-2 text-ui-section">实际权限及来源</h3>
              <SystemUserPermissions catalog={roles.catalog} roles={assigned} />
            </section>
          )}
          {reason && <p className="supporting-text m-0">{reason}</p>}
        </div>
      </RecordDetailOverlay>
      {editing && roles && !reason && (
        <SystemUserEditor
          user={user}
          roles={roles}
          can={can}
          close={() => setEditing(false)}
        />
      )}
    </>
  );
}
