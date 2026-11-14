import {
  Button,
  Dialog,
  Form,
  Input,
  Picker,
  Popup,
  Selector,
  Switch,
  Toast,
} from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUsersControllerAddMember,
  useUsersControllerRemoveMember,
  useUsersControllerUpdateMember,
  useRolesControllerListRoles,
  useUsersControllerListUsers,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

const PAGE_SIZE = 20;

interface MemberForm {
  phone: string;
  username: string;
  password: string;
  roleId: string[];
}

/** 管理系统成员、角色分配和账号启停。 */
export default function StaffPanel() {
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState(1);
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const users = useUsersControllerListUsers({ page, pageSize: PAGE_SIZE });
  const roles = useRolesControllerListRoles({ pageSize: 1000 });
  const roleOptions = (roles.data?.data.items ?? []).map((role) => ({
    label: role.name,
    value: role.id,
  }));
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['/api/v1/staff/users'] });
  };
  const add = useUsersControllerAddMember({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '成员已添加' });
        setVisible(false);
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const update = useUsersControllerUpdateMember({
    mutation: {
      onSuccess: async () => {
        Toast.show('成员设置已更新');
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const remove = useUsersControllerRemoveMember({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '成员已移除' });
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const items = users.data?.data.items ?? [];
  const total = users.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <Section
        title="系统成员"
        extra={
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => setVisible(true)}
          >
            <AddOutline /> 添加
          </Button>
        }
      >
        <AsyncContent
          loading={users.isLoading}
          error={users.error}
          empty={!items.length}
          onRetry={() => void users.refetch()}
        >
          <div className="record-list">
            {items.map((member) => (
              <div className="record-row" key={member.id}>
                <div className="record-row-main">
                  <div>
                    <div className="record-row-title">{member.username}</div>
                    <div className="record-row-description">{member.phone}</div>
                  </div>
                  {member.id === currentUser?.id ? (
                    <span className="metric-label">当前用户</span>
                  ) : (
                    <Switch
                      checked={!member.disabledAt}
                      disabled={update.isPending}
                      onChange={(checked) =>
                        update.mutate({
                          id: member.id,
                          data: { disabled: !checked },
                        })
                      }
                    />
                  )}
                </div>
                {member.id !== currentUser?.id && (
                  <>
                    <Selector
                      className="mobile-selector"
                      options={roleOptions}
                      value={member.roleId ? [member.roleId] : []}
                      disabled={update.isPending}
                      onChange={(value) => {
                        if (value[0])
                          update.mutate({
                            id: member.id,
                            data: { roleId: value[0] },
                          });
                      }}
                    />
                    <Button
                      size="small"
                      color="danger"
                      fill="none"
                      loading={
                        remove.isPending && remove.variables?.id === member.id
                      }
                      disabled={remove.isPending}
                      onClick={async () => {
                        if (
                          await Dialog.confirm({
                            content: `确认移除成员“${member.username}”？此操作会删除该账号。`,
                          })
                        )
                          remove.mutate({ id: member.id });
                      }}
                    >
                      移除
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && (
          <div className="inline-actions pagination-actions">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span className="metric-label">
              第 {page} / {pageCount} 页 · 共 {total} 位成员
            </span>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
      </Section>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">添加系统成员</h2>
          <Form
            onFinish={(values: MemberForm) =>
              add.mutate({
                data: {
                  phone: values.phone,
                  username: values.username,
                  password: values.password,
                  roleId: values.roleId[0],
                },
              })
            }
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={add.isPending}
                disabled={add.isPending}
              >
                添加成员
              </Button>
            }
          >
            <Form.Item
              name="username"
              label="姓名"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="phone" label="手机号" rules={[{ required: true }]}>
              <Input inputMode="tel" />
            </Form.Item>
            <Form.Item
              name="password"
              label="初始密码"
              rules={[{ required: true }]}
            >
              <Input type="password" />
            </Form.Item>
            <Form.Item name="roleId" label="角色" rules={[{ required: true }]}>
              <Picker columns={[roleOptions]}>
                {(selected) => (
                  <Button block fill="outline" color="default">
                    {selected[0]?.label ?? '请选择角色'}
                  </Button>
                )}
              </Picker>
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </>
  );
}
