import usePageState from '../../../hooks/usePageState';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import { BusinessRedirect } from '../../../lib/businessRoutes';
import { useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  Input,
  SearchBar,
  Toast,
  SwipeAction,
} from 'antd-mobile';
import {
  feeTypesControllerCreate,
  feeTypesControllerRemove,
  feeTypesControllerRename,
  getFeeTypesControllerListQueryKey,
  useFeeTypesControllerList,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { getErrorMessage } from '../../../lib/format';

/** 维护签约可选类型，旧合同与已出账费用保留签约时的名称。 */
export default function FeeTypesPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user, 'settings:manage');
  const client = useQueryClient();
  const [editingId, setEditingId] = useState<string>();
  const [keyword, setKeyword] = usePageState('keyword', '');
  const input = useRef<ComponentRef<typeof Input>>(null);
  const [form] = Form.useForm<{ name: string }>();
  const query = useFeeTypesControllerList({ query: { enabled: canManage } });
  const mutation = useMutation({
    mutationFn: async (
      action: { removeId: string } | { name: string; id?: string },
    ) => {
      if ('removeId' in action)
        return feeTypesControllerRemove(action.removeId);
      if (action.id)
        return feeTypesControllerRename(action.id, { name: action.name });
      return feeTypesControllerCreate({ name: action.name });
    },
    onSuccess: async (_, action) => {
      if ('name' in action) setKeyword('');
      setEditingId(undefined);
      form.resetFields();
      await client.invalidateQueries({
        queryKey: getFeeTypesControllerListQueryKey(),
      });
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const search = keyword.trim().toLowerCase();
  const types = (query.data?.data ?? []).filter((type) =>
    type.name.toLowerCase().includes(search),
  );
  async function handleRemove(type: { id: string; name: string }) {
    if (mutation.isPending) return;
    if (
      await confirmDeletion(
        `移除附加费类型「${type.name}」？`,
        '移除后，新合同无法选择此类型。既有合同和账单保留签约时的名称。',
        '移除类型',
      )
    )
      mutation.mutate({ removeId: type.id });
  }

  if (!canManage) return <BusinessRedirect to="/more" replace />;
  return (
    <DetailPageLayout inShell title="合同内附加费类型" back="/more">
      <div className="page-sections max-w-200 mx-auto w-full min-w-0">
        <p className="supporting-text">
          在签约时选择附加费类型。改名或移除不会修改已签合同和已出账单。
        </p>
        <SearchBar
          value={keyword}
          onChange={setKeyword}
          placeholder="搜索附加费类型"
          className="field-search"
        />
        <Card className="card-frame">
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            onRetry={() => void query.refetch()}
          >
            <Form
              form={form}
              inlineFooter
              className="card-full-width"
              onFinish={({ name }: { name: string }) => {
                if (name.trim() && !mutation.isPending)
                  mutation.mutate({ id: editingId, name: name.trim() });
              }}
              footer={
                <div className="flex justify-end gap-2">
                  {editingId && (
                    <Button
                      size="middle"
                      disabled={mutation.isPending}
                      onClick={() => {
                        setEditingId(undefined);
                        form.resetFields();
                      }}
                    >
                      取消
                    </Button>
                  )}
                  <Form.Submit
                    size="middle"
                    color="primary"
                    loading={mutation.isPending}
                    disabled={mutation.isPending}
                  >
                    {editingId ? '保存' : '添加'}
                  </Form.Submit>
                </div>
              }
            >
              <Form.Item
                name="name"
                label="附加费类型名称"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: '请输入附加费类型名称',
                  },
                ]}
              >
                <Input
                  ref={input}
                  className="field-input"
                  aria-label="附加费类型名称"
                  placeholder={editingId ? '输入新名称' : '输入类型名称'}
                  maxLength={50}
                  disabled={mutation.isPending}
                />
              </Form.Item>
            </Form>
            <AsyncContent
              loading={false}
              empty={!types.length}
              emptyDescription={
                search ? '没有匹配的附加费类型' : '暂无附加费类型'
              }
              emptyHint={search ? undefined : '在上方输入名称即可添加'}
              onClear={search ? () => setKeyword('') : undefined}
            >
              <div className="continuous-list card-full-width">
                {types.map((type) => (
                  <SwipeAction
                    key={type.id + String(mutation.isPending)}
                    className="continuous-list-row"
                    aria-label={`附加费类型 ${type.name} 的操作`}
                    rightActions={
                      mutation.isPending
                        ? []
                        : [
                            {
                              key: 'rename',
                              text: '改名',
                              color: 'primary',
                              onClick: () => {
                                setEditingId(type.id);
                                form.setFieldsValue({ name: type.name });
                                input.current?.focus();
                              },
                            },
                            {
                              key: 'remove',
                              text: '移除',
                              color: 'danger',
                              onClick: () => void handleRemove(type),
                            },
                          ]
                    }
                  >
                    <div className="continuous-list-padded min-h-14 flex items-center break-all select-none">
                      {type.name}
                    </div>
                  </SwipeAction>
                ))}
              </div>
            </AsyncContent>
          </AsyncContent>
        </Card>
      </div>
    </DetailPageLayout>
  );
}
