import { Button, SearchBar, Tabs } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useLandlordsControllerList } from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import ContactForm from './ContactForms';
import ModuleLayout from './ModuleLayout';

/** 展示并检索真实租客、房东档案，提供对应的新建入口。 */
export default function ContactsPage() {
  const [tab, setTab] = useState<'租客' | '房东'>('租客');
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const { tenants, tenantsError, refresh } = useRentalData();
  const landlordsQuery = useLandlordsControllerList({ pageSize: 100 });
  const landlords = landlordsQuery.data?.data.items ?? [];
  const contacts =
    tab === '租客'
      ? tenants.map((item) => ({
          id: item.id,
          name: item.name,
          phone: item.phone,
          note:
            item.currentRooms.map((room) => room.roomNo).join('、') ||
            '未关联房间',
        }))
      : landlords.map((item) => ({
          id: item.id,
          name: item.name,
          phone: item.phone,
          note: item.bankName || '房东档案',
        }));
  const filteredContacts = contacts.filter((item) =>
    `${item.name}${item.phone}`.includes(query),
  );

  return (
    <ModuleLayout title="租客与房东" eyebrow="CONTACTS">
      <Button block color="primary" onClick={() => setCreateOpen(true)}>
        <AddOutline /> 新建{tab}
      </Button>
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={(key) => setTab(key as '租客' | '房东')}
      >
        <Tabs.Tab title="租客" key="租客" />
        <Tabs.Tab title="房东" key="房东" />
      </Tabs>
      <SearchBar
        className="soft-search-bar"
        placeholder={`搜索${tab}姓名或手机号`}
        value={query}
        onChange={setQuery}
      />
      <ListState
        loading={tab === '房东' && landlordsQuery.isLoading}
        error={tab === '房东' ? landlordsQuery.error : tenantsError}
        onRetry={() =>
          void (tab === '房东' ? landlordsQuery.refetch() : refresh())
        }
        empty={!filteredContacts.length}
      />
      <section className="contact-list">
        {filteredContacts.map((item) => (
          <div className="contact-row" key={item.id}>
            <div className="avatar tiny">{item.name.slice(0, 1)}</div>
            <div>
              <strong>{item.name}</strong>
              <span>{item.phone}</span>
              <small>{item.note}</small>
            </div>
          </div>
        ))}
      </section>
      <ContactForm
        key={tab}
        type={tab}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
    </ModuleLayout>
  );
}
