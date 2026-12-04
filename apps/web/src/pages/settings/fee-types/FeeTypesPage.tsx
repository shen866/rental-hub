import { Navigate } from 'react-router-dom';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  Input,
  List,
  SearchBar,
  Space,
  Toast,
} from 'antd-mobile';
import {
  feeTypesControllerCreate,
  feeTypesControllerRemove,
  feeTypesControllerRename,
  getFeeTypesControllerListQueryKey,
  useFeeTypesControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { getErrorMessage } from '../../../lib/format';
import layoutStyles from '../../../styles/layout.module.css';
import cardStyles from '../../../styles/card.module.css';
import fieldStyles from '../../../styles/fields.module.css';

/** 维护签约可选类型，旧合同与已出账费用保留签约时的名称。 */
export default function FeeTypesPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user, 'settings:manage');
  const client = useQueryClient();
  const [editingId, setEditingId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [name, setName] = useState('');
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
    onSuccess: async () => {
      setEditingId(undefined);
      setName('');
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
  if (!canManage) return <Navigate to="/more" replace />;
  return (
    <DetailPageLayout title="合同内附加费类型" back="/more">
      <SearchBar
        value={keyword}
        onChange={setKeyword}
        placeholder="搜索附加费类型"
        className={fieldStyles.fieldSearch}
      />
      <Card className={cardStyles.card}>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
        >
          <List className={layoutStyles.rowList}>
            {search && !types.length && (
              <List.Item>没有匹配的附加费类型</List.Item>
            )}
            {types.map((type) => (
              <List.Item
                key={type.id}
                extra={
                  <Space>
                    <Button
                      size="small"
                      disabled={mutation.isPending}
                      onClick={() => {
                        setEditingId(type.id);
                        setName(type.name);
                      }}
                    >
                      改名
                    </Button>
                    <Button
                      size="small"
                      disabled={mutation.isPending}
                      color="danger"
                      fill="outline"
                      onClick={() => mutation.mutate({ removeId: type.id })}
                    >
                      移除
                    </Button>
                  </Space>
                }
              >
                {type.name}
              </List.Item>
            ))}
            <List.Item
              extra={
                <Space>
                  <Button
                    size="small"
                    color="primary"
                    disabled={!name.trim() || mutation.isPending}
                    onClick={() =>
                      mutation.mutate({ id: editingId, name: name.trim() })
                    }
                  >
                    {editingId ? '保存' : '添加'}
                  </Button>
                  {editingId && (
                    <Button
                      size="small"
                      disabled={mutation.isPending}
                      onClick={() => {
                        setEditingId(undefined);
                        setName('');
                      }}
                    >
                      取消
                    </Button>
                  )}
                </Space>
              }
            >
              <Input
                className={fieldStyles.fieldInput}
                aria-label="附加费类型名称"
                placeholder={editingId ? '输入新名称' : '输入类型名称'}
                value={name}
                maxLength={50}
                disabled={mutation.isPending}
                onChange={setName}
              />
            </List.Item>
          </List>
        </AsyncContent>
      </Card>
    </DetailPageLayout>
  );
}
