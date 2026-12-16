import usePageState from '../../../hooks/usePageState';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import { BusinessRedirect } from '../../../lib/businessRoutes';
import { useState } from 'react';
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
import CompactTaskOverlay from '../../../components/CompactTaskOverlay';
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
  const [editor, setEditor] = useState<{ id?: string; name: string }>();
  const [keyword, setKeyword] = usePageState('keyword', '');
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
      setEditor(undefined);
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
        <div className="list-toolbar">
          <SearchBar
            value={keyword}
            onChange={setKeyword}
            placeholder="搜索附加费类型"
            className="list-search"
          />
          <Button
            color="primary"
            size="small"
            disabled={mutation.isPending || !query.isSuccess}
            onClick={() => setEditor({ name: '' })}
          >
            新增类型
          </Button>
        </div>
        <CompactTaskOverlay
          visible={!!editor}
          label={editor?.id ? '修改附加费类型' : '新增附加费类型'}
          onClose={mutation.isPending ? undefined : () => setEditor(undefined)}
        >
          {editor && (
            <Form
              initialValues={{ name: editor.name }}
              onFinish={({ name }: { name: string }) => {
                if (name.trim() && !mutation.isPending)
                  mutation.mutate({ id: editor.id, name: name.trim() });
              }}
              footer={
                <Form.Submit
                  block
                  color="primary"
                  loading={mutation.isPending}
                  disabled={mutation.isPending}
                >
                  {editor.id ? '保存' : '添加'}
                </Form.Submit>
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
                  data-initial-focus="true"
                  className="field-input"
                  aria-label="附加费类型名称"
                  placeholder={editor.id ? '输入新名称' : '输入类型名称'}
                  maxLength={50}
                  disabled={mutation.isPending}
                />
              </Form.Item>
            </Form>
          )}
        </CompactTaskOverlay>
        <Card className="card-frame">
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            onRetry={() => void query.refetch()}
          >
            <AsyncContent
              loading={false}
              empty={!types.length}
              emptyDescription={
                search ? '没有匹配的附加费类型' : '暂无附加费类型'
              }
              emptyHint={search ? undefined : '点击「新增类型」添加附加费'}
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
                                setEditor(type);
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
                      <span className="flex-1">{type.name}</span>
                      <Button
                        className="hidden lg:block"
                        fill="none"
                        color="primary"
                        size="small"
                        disabled={mutation.isPending}
                        onClick={() => setEditor(type)}
                      >
                        编辑
                      </Button>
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
