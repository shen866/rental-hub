import {
  Button,
  Dialog,
  Form,
  Input,
  Popup,
  SearchBar,
  Switch,
  Toast,
} from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLandlordsControllerCreate,
  useLandlordsControllerList,
  useLandlordsControllerRemove,
  useLandlordsControllerUpdate,
  useTenantsControllerCreate,
  useTenantsControllerList,
  useTenantsControllerRemove,
  useTenantsControllerUpdate,
  type Landlord,
  type TenantListItemDto,
} from '@rental-hub/api-client';
import { usePageTitle } from '../components/AppHeader';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import { formatDate, getErrorMessage } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

type PersonFields = {
  name: string;
  phone: string;
  idNumber?: string;
  bankAccount?: string;
  bankName?: string;
  emergencyContact?: string;
  note?: string;
};

/** 房东和租客档案的移动端列表与维护入口。 */
export default function PeopleDirectoryPage({
  kind,
}: {
  kind: 'landlords' | 'tenants';
}) {
  const isLandlord = kind === 'landlords';
  const title = isLandlord ? '房东' : '租客';
  usePageTitle(title, '/');
  const { user } = useAuth();
  const canView = hasPermission(
    user,
    isLandlord ? 'landlord:view' : 'lease:view',
  );
  const canManage = hasPermission(
    user,
    isLandlord ? 'landlord:manage' : 'lease:manage',
  );
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [onlyPlaceholder, setOnlyPlaceholder] = useState(false);
  const [editing, setEditing] = useState<(Landlord | TenantListItemDto) | null>(
    null,
  );
  const [visible, setVisible] = useState(false);
  const landlords = useLandlordsControllerList(
    { keyword: keyword || undefined, page, pageSize: 20 },
    { query: { enabled: isLandlord && canView } },
  );
  const tenants = useTenantsControllerList(
    {
      keyword: keyword || undefined,
      page,
      pageSize: 20,
      isPlaceholder: onlyPlaceholder || undefined,
    },
    { query: { enabled: !isLandlord && canView } },
  );
  const invalidate = async () => {
    await queryClient.invalidateQueries();
    setVisible(false);
    setEditing(null);
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const createLandlord = useLandlordsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateLandlord = useLandlordsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeLandlord = useLandlordsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });
  const createTenant = useTenantsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateTenant = useTenantsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeTenant = useTenantsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });
  const result = isLandlord ? landlords.data?.data : tenants.data?.data;
  const items = (result?.items ?? []) as (Landlord | TenantListItemDto)[];
  const total = result?.total ?? 0;
  const loading = isLandlord ? landlords.isLoading : tenants.isLoading;
  const error = isLandlord ? landlords.error : tenants.error;
  const refetch = isLandlord ? landlords.refetch : tenants.refetch;

  if (!canView && !canManage) {
    return (
      <div className="page">
        <Section title={`${title}档案`}>
          <p className="empty-hint">当前账号没有查看{title}档案的权限。</p>
        </Section>
      </div>
    );
  }

  const save = async (fields: PersonFields) => {
    if (isLandlord) {
      const data = {
        name: fields.name,
        phone: fields.phone,
        idNumber: fields.idNumber,
        bankAccount: fields.bankAccount,
        bankName: fields.bankName,
        note: fields.note,
      };
      if (editing) {
        await updateLandlord.mutateAsync({ id: editing.id, data });
      } else {
        await createLandlord.mutateAsync({ data });
      }
      return;
    }
    const data = {
      name: fields.name,
      phone: fields.phone,
      idNumber: fields.idNumber,
      emergencyContact: fields.emergencyContact,
      note: fields.note,
    };
    if (editing) {
      await updateTenant.mutateAsync({ id: editing.id, data });
    } else {
      await createTenant.mutateAsync({ data });
    }
  };

  const remove = async (id: string) => {
    if (!(await Dialog.confirm({ content: `确认删除该${title}档案？` })))
      return;
    if (isLandlord) await removeLandlord.mutateAsync({ id });
    else await removeTenant.mutateAsync({ id });
  };

  const openEdit = (person: Landlord | TenantListItemDto) => {
    setEditing(person);
    setVisible(true);
  };

  return (
    <div className="page">
      <Section
        title={`${title}档案`}
        extra={<span className="metric-label">共 {total} 位</span>}
      >
        {canView && (
          <SearchBar
            placeholder={`搜索${title}姓名或手机号`}
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
          />
        )}
        {canView && !isLandlord && (
          <div className="inline-actions">
            <span>仅看待补录</span>
            <Switch
              checked={onlyPlaceholder}
              onChange={(checked) => {
                setOnlyPlaceholder(checked);
                setPage(1);
              }}
            />
          </div>
        )}
        {canManage && (
          <div className="inline-actions">
            <Button
              color="primary"
              onClick={() => {
                setEditing(null);
                setVisible(true);
              }}
            >
              新增{title}
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={loading}
            error={error}
            empty={!items.length}
            onRetry={() => void refetch()}
          >
            <div className="record-list">
              {items.map((person) => (
                <EntityCard
                  key={person.id}
                  title={person.name}
                  subtitle={`${person.phone}${!isLandlord && 'isPlaceholder' in person && person.isPlaceholder ? ' · 待补录' : ''}`}
                  ariaLabel={`查看${title} ${person.name}`}
                  opensDialog
                  onClick={() => openEdit(person)}
                >
                  <p className="record-row-description">
                    {isLandlord
                      ? `收款账户：${'bankName' in person ? person.bankName || person.bankAccount || '未填写' : '未填写'}`
                      : `当前房间：${'currentRooms' in person ? person.currentRooms.map((room) => `${room.apartmentName} ${room.roomNo}`).join('、') || '暂无在租房间' : '暂无在租房间'}`}
                  </p>
                  <p className="record-row-description">
                    建档时间：{formatDate(person.createdAt)}
                  </p>
                </EntityCard>
              ))}
            </div>
          </AsyncContent>
        )}
        {canView && (
          <div className="inline-actions pagination-actions">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span className="metric-label">
              第 {page} / {Math.max(1, Math.ceil(total / 20))} 页
            </span>
            <Button
              disabled={page * 20 >= total}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
      </Section>
      <PersonFormPopup
        kind={kind}
        canManage={canManage}
        person={editing}
        visible={visible}
        pending={
          createLandlord.isPending ||
          updateLandlord.isPending ||
          removeLandlord.isPending ||
          createTenant.isPending ||
          updateTenant.isPending ||
          removeTenant.isPending
        }
        onClose={() => setVisible(false)}
        onRemove={
          editing
            ? () => void remove(editing.id).catch(() => undefined)
            : undefined
        }
        onSubmit={save}
      />
    </div>
  );
}

function PersonFormPopup({
  kind,
  canManage,
  person,
  visible,
  pending,
  onClose,
  onRemove,
  onSubmit,
}: {
  kind: 'landlords' | 'tenants';
  canManage: boolean;
  person: (Landlord | TenantListItemDto) | null;
  visible: boolean;
  pending: boolean;
  onClose: () => void;
  onRemove?: () => void;
  onSubmit: (fields: PersonFields) => Promise<void>;
}) {
  const isLandlord = kind === 'landlords';
  const initialValues: PersonFields = {
    name: person?.name ?? '',
    phone: person?.phone ?? '',
    idNumber: person?.idNumber ?? '',
    note: person?.note ?? '',
    ...(isLandlord
      ? {
          bankAccount:
            person && 'bankAccount' in person ? (person.bankAccount ?? '') : '',
          bankName:
            person && 'bankName' in person ? (person.bankName ?? '') : '',
        }
      : {
          emergencyContact:
            person && 'emergencyContact' in person
              ? (person.emergencyContact ?? '')
              : '',
        }),
  };
  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">
          {person
            ? `编辑${isLandlord ? '房东' : '租客'}`
            : `新增${isLandlord ? '房东' : '租客'}`}
        </h2>
        <Form
          key={person?.id ?? 'new'}
          initialValues={initialValues}
          onFinish={(values: PersonFields) =>
            void onSubmit(values).catch(() => undefined)
          }
          footer={
            <div className="inline-actions">
              {canManage && onRemove && (
                <Button
                  color="danger"
                  fill="outline"
                  loading={pending}
                  disabled={pending}
                  onClick={onRemove}
                >
                  删除档案
                </Button>
              )}
              {canManage && (
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={pending}
                  disabled={pending}
                >
                  保存
                </Button>
              )}
            </div>
          }
        >
          <Form.Item
            name="name"
            label="姓名 / 公司名"
            rules={[{ required: canManage }]}
          >
            <Input readOnly={!canManage} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ required: canManage, pattern: /^1\d{10}$/ }]}
          >
            <Input type="tel" readOnly={!canManage} />
          </Form.Item>
          <Form.Item name="idNumber" label="身份证号">
            <Input readOnly={!canManage} />
          </Form.Item>
          {isLandlord ? (
            <>
              <Form.Item name="bankName" label="开户行">
                <Input readOnly={!canManage} />
              </Form.Item>
              <Form.Item name="bankAccount" label="收款账户">
                <Input readOnly={!canManage} />
              </Form.Item>
            </>
          ) : (
            <Form.Item name="emergencyContact" label="紧急联系人">
              <Input readOnly={!canManage} />
            </Form.Item>
          )}
          <Form.Item name="note" label="备注">
            <Input readOnly={!canManage} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
