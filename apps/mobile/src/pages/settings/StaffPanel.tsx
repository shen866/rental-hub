import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import {
  Button,
  Dialog,
  Form,
  Picker,
  Popup,
  Switch,
  Toast,
} from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import FieldTrigger from '../../components/FieldTrigger';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUsersControllerAddMember,
  useUsersControllerRemoveMember,
  useUsersControllerUpdateMember,
  useRolesControllerListRoles,
  usersControllerListUsers,
  getUsersControllerListUsersQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';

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
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const users = useCardList(
    usersControllerListUsers,
    getUsersControllerListUsersQueryKey,
    { pageSize: PAGE_SIZE },
  );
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

  return (
    <>
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => setVisible(true)}
          >
            <AddOutline /> 添加
          </Button>
        </div>
        <AsyncContent
          loading={users.isLoading}
          error={users.isFetchNextPageError ? null : users.error}
          empty={!items.length}
          onRetry={() => void users.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {items.map((member) => (
              <EntityCard
                key={member.id}
                title={member.username}
                subtitle={member.phone}
                status={
                  member.id === currentUser?.id ? (
                    <span className={metricStyles.metricLabel}>当前用户</span>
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
                  )
                }
              >
                {member.id !== currentUser?.id && (
                  <>
                    <Selector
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
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && <CardListLoader query={users} />}
      </div>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>添加系统成员</h2>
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
            <Form.Item
              name="roleId"
              label="角色"
              trigger="onConfirm"
              rules={[{ required: true }]}
            >
              <Picker columns={[roleOptions]}>
                {(selected, actions) => (
                  <FieldTrigger placeholder="请选择角色" onClick={actions.open}>
                    {selected[0]?.label}
                  </FieldTrigger>
                )}
              </Picker>
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </>
  );
}
