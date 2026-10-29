import { Button, SearchBar, Tabs, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import {
  useLandlordsControllerList,
  useLandlordsControllerRemove,
  useTenantsControllerList,
  useTenantsControllerRemove,
  type Landlord,
  type TenantListItemDto,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import Pager from '../../components/Pager';
import { ListState } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { useUrlParam } from '../../hooks/useUrlParam';
import { errorMessage } from '../../lib/format';
import ContactForm from './ContactForms';
import ContactEditForm from './ContactEditForm';
import ModuleLayout from './ModuleLayout';

type Contact = TenantListItemDto | Landlord;

/** 按当前类型从服务端检索联系人，并提供档案维护闭环。 */
export default function ContactsPage() {
  const can = usePermission();
  const [tab, setTab] = useState<'租客' | '房东'>(
    can(PERMISSIONS.leaseView) ? '租客' : '房东',
  );
  const [query, setQuery] = useUrlParam('keyword');
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const params = { page, pageSize, keyword: query || undefined };
  const tenants = useTenantsControllerList(params, {
    query: { enabled: tab === '租客' && can(PERMISSIONS.leaseView) },
  });
  const landlords = useLandlordsControllerList(params, {
    query: { enabled: tab === '房东' && can(PERMISSIONS.landlordView) },
  });
  const active = tab === '租客' ? tenants : landlords;
  const items = (active.data?.data.items ?? []) as Contact[];
  const refresh = () => void active.refetch();
  const tenantRemove = useTenantsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('租客已删除');
        setDeleting(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const landlordRemove = useLandlordsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('房东已删除');
        setDeleting(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <ModuleLayout title="租客与房东" eyebrow="CONTACTS">
      <Can
        permission={
          tab === '租客' ? PERMISSIONS.leaseManage : PERMISSIONS.landlordManage
        }
      >
        <Button block color="primary" onClick={() => setCreateOpen(true)}>
          <AddOutline /> 新建{tab}
        </Button>
      </Can>
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={(key) => {
          setTab(key as '租客' | '房东');
          setQuery('');
          resetPage();
        }}
      >
        <Tabs.Tab title="租客" key="租客" />
        <Tabs.Tab title="房东" key="房东" />
      </Tabs>
      <SearchBar
        className="soft-search-bar"
        placeholder={`搜索${tab}姓名或手机号`}
        value={query}
        onChange={(value) => {
          setQuery(value);
          resetPage();
        }}
        onSearch={() => void active.refetch()}
      />
      <ListState
        loading={active.isLoading}
        error={active.error}
        onRetry={() => void active.refetch()}
        empty={!items.length}
        emptyText="没有符合条件的档案"
      />
      <section className="contact-list">
        {items.map((item) => (
          <div className="contact-row" key={item.id}>
            <div className="avatar tiny">{item.name.slice(0, 1)}</div>
            <div>
              <strong>{item.name}</strong>
              <span>{item.phone}</span>
              <small>
                {'currentRooms' in item
                  ? item.currentRooms.map((room) => room.roomNo).join('、') ||
                    '未关联房间'
                  : item.bankName || '房东档案'}
              </small>
            </div>
            <Can
              permission={
                tab === '租客'
                  ? PERMISSIONS.leaseManage
                  : PERMISSIONS.landlordManage
              }
            >
              <Button size="mini" onClick={() => setEditing(item)}>
                编辑
              </Button>
              <Button
                size="mini"
                color="danger"
                fill="none"
                onClick={() => setDeleting(item)}
              >
                删除
              </Button>
            </Can>
          </div>
        ))}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={active.data?.data.total ?? 0}
        onChange={setPage}
      />
      <ContactForm
        key={tab}
        type={tab}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={refresh}
      />
      <ContactEditForm
        key={`${tab}-${editing?.id ?? ''}`}
        type={tab}
        contact={editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
      <ConfirmSheet
        open={!!deleting}
        title={`删除${tab}`}
        description="已关联租约或合同的档案不可删除。"
        loading={tenantRemove.isPending || landlordRemove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          if (tab === '租客') tenantRemove.mutate({ id: deleting.id });
          else landlordRemove.mutate({ id: deleting.id });
        }}
      />
    </ModuleLayout>
  );
}
