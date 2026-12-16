import { useState } from 'react';
import { Checkbox, Dialog, Input, List, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  type PlatformUserDto,
  type SystemRolesDto,
  usePlatformControllerAssign,
  usePlatformControllerHandover,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { maskPhone, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

/** 分配角色时预览权限来源。管理员交接必须单独进行并重新登录。 */
export default function SystemUserEditor({
  user,
  roles,
  can,
  self,
  handover,
  close,
}: {
  user: PlatformUserDto;
  roles?: SystemRolesDto;
  can: (key: string) => boolean;
  self: boolean;
  handover: boolean;
  close: () => void;
}) {
  const { signOut } = useAuth();
  const cache = useQueryClient();
  const [ids, setIds] = useState(user.roleIds);
  const [dirty, setDirty] = useState(false);
  const onError = (e: unknown) => Toast.show(getErrorMessage(e));
  const assign = usePlatformControllerAssign({
    mutation: {
      onError,
      onSuccess: async () => {
        await cache.invalidateQueries();
        close();
        Toast.show('系统角色已更新');
      },
    },
  });
  const transfer = usePlatformControllerHandover({
    mutation: {
      gcTime: 0,
      onError,
      onSuccess: () => {
        signOut();
        Toast.show('管理员已交接，请重新登录');
      },
    },
  });
  const busy = assign.isPending || transfer.isPending;
  const admin = user.grants.includes('admin');
  const editable =
    !admin &&
    !self &&
    roles &&
    can('assign') &&
    user.smsRegistered &&
    !user.disabled &&
    user.grants.every(can);
  const selected = roles?.roles.filter((r) => ids.includes(r.id)) ?? [];
  /** 核对变更影响后一次提交。 */
  async function submit({
    reason,
    password,
  }: {
    reason: string;
    password: string;
  }) {
    if (busy) return;
    const content = handover
      ? '你将失去系统管理员身份，双方必须重新登录。'
      : '生效角色 ' + (selected.map((r) => r.name).join('、') || '无系统角色');
    if (
      !(await Dialog.confirm({
        title: user.username + ' · ' + maskPhone(user.account),
        content,
      }))
    )
      return;
    if (handover) transfer.mutate({ id: user.id, data: { password, reason } });
    else assign.mutate({ id: user.id, data: { reason, roleIds: ids } });
  }
  return (
    <FullPageTaskLayout
      hasChanges={dirty}
      visible
      label={handover ? '交接系统管理员' : '用户详情'}
      onClose={busy ? undefined : close}
    >
      <List className="card-frame">
        <List.Item extra={user.smsRegistered ? '已验证' : '待绑定'}>
          {user.username} · {maskPhone(user.account)}
        </List.Item>
        <List.Item extra={user.joined + ' 套'}>加入公寓</List.Item>
        <List.Item
          extra={
            user.owned +
            ' / ' +
            (user.apartments < 0 ? '不限' : user.apartments)
          }
        >
          拥有公寓
        </List.Item>
        <List.Item
          extra={
            (user.members < 0 ? '不限' : user.members) +
            ' 人 · ' +
            (user.rooms < 0 ? '不限' : user.rooms) +
            ' 间'
          }
        >
          新建公寓额度
        </List.Item>
      </List>
      <Form
        onValuesChange={() => setDirty(true)}
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        footer={
          (handover || editable) && (
            <Form.Submit
              block
              color={handover ? 'danger' : 'primary'}
              disabled={busy}
              loading={busy}
            >
              {handover ? '确认交接' : '保存系统角色'}
            </Form.Submit>
          )
        }
      >
        {handover ? (
          <Form.Item
            name="password"
            label="当前管理员密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="current-password"
            />
          </Form.Item>
        ) : admin ? (
          <p className="py-4">系统管理员 · 全部系统功能，身份受保护</p>
        ) : (
          <div className="grid gap-3 py-4">
            <strong>系统角色</strong>
            {editable
              ? roles.roles.map((r) => (
                  <Checkbox
                    key={r.id}
                    checked={ids.includes(r.id)}
                    disabled={!r.permissions.every(can)}
                    onChange={(v) => {
                      setDirty(true);
                      setIds(
                        v ? [...ids, r.id] : ids.filter((i) => i !== r.id),
                      );
                    }}
                  >
                    {r.name}
                  </Checkbox>
                ))
              : user.roleNames.join('、') || '普通用户'}
            {roles && (
              <>
                <strong>实际权限及来源</strong>
                {roles.catalog.map((p) => {
                  const source = selected.filter((r) =>
                    r.permissions.includes(p.key),
                  );
                  return source.length ? (
                    <p key={p.key}>
                      {p.label} · {source.map((r) => r.name).join('、')}
                    </p>
                  ) : null;
                })}
              </>
            )}
          </div>
        )}
        {(handover || editable) && (
          <Form.Item
            name="reason"
            label="变更原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={300} />
          </Form.Item>
        )}
      </Form>
    </FullPageTaskLayout>
  );
}
