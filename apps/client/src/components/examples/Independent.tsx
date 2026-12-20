import { useState } from 'react';
import {
  AttachmentField,
  HistoryList,
  StickySection,
  FrozenGrid,
  FilterBar,
  SearchBar,
} from '../ui';
import {
  AssistantPanel,
  ImportReview,
  LeaseTerms,
  FeeEditor,
  PermissionEditor,
  HandoverChecklist,
  RoomNumberGrid,
  CashRow,
  ReceivableSummary,
  VisitSchedule,
} from '../business';

/** 每个示例独立持有草稿，不访问业务服务。 */
export function Independent({ name }: { name: string }) {
  const [selected, choose] = useState<string[]>([]);
  const [value, set] = useState('');
  const [message, notify] = useState('');
  const [fees, edit] = useState([{ id: '1', name: '物业费', amount: '80' }]);
  const [files, attach] = useState<{ id: string; name: string }[]>([]);
  const [messages, append] = useState<
    { id: string; author: '助手' | '用户'; text: string; review?: string }[]
  >([
    { id: '1', author: '助手', text: '有一笔待核对账单。', review: '查看账单' },
  ]);
  const checks = { selected, onChange: choose };
  function sample() {
    switch (name) {
      case '搜索筛选':
        return (
          <FilterBar
            count={selected.length}
            onOpen={() => choose(['空置'])}
            onClear={() => choose([])}
          >
            <SearchBar
              aria-label="查找房间"
              placeholder="查找房间"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
            {selected.join('、')}
          </FilterBar>
        );
      case '滚动容器':
        return (
          <StickySection heading="房间状态">
            <FrozenGrid
              maxHeight="156px"
              label="房号"
              columns={Array.from({ length: 10 }, (_, i) => i + 1 + ' 日')}
              rows={Array.from({ length: 8 }, (_, i) => ({
                id: String(i),
                label: 201 + i,
                cells: Array.from({ length: 10 }, (_, j) =>
                  j < i ? '空置' : '在租',
                ),
              }))}
            />
          </StickySection>
        );
      case '附件与记录':
        return (
          <>
            <AttachmentField
              files={files}
              onAdd={(items) =>
                attach([
                  ...files,
                  ...items.map((f) => ({
                    id: crypto.randomUUID(),
                    name: f.name,
                  })),
                ])
              }
              onRemove={(id) => attach(files.filter((f) => f.id !== id))}
            />
            <HistoryList
              items={[{ id: '1', at: '2026-12-19', content: ' · 签约完成' }]}
            />
          </>
        );
      case '楼层与房号生成':
        return (
          <RoomNumberGrid
            floor={3}
            numbers={['301', '302', '303', '304']}
            existing={['301']}
            {...checks}
          />
        );
      case '带看与预订':
        return (
          <VisitSchedule value={value} today="2026-12-20" onChange={set} />
        );
      case '合同条款':
        return (
          <>
            <LeaseTerms
              value={{
                start: '2026-12-20',
                cycle: '月付',
                rent: 2800,
                deposit: 2800,
                first: 5600,
              }}
            />
            <FeeEditor items={fees} onChange={edit} />
          </>
        );
      case '抄表与交接':
        return (
          <HandoverChecklist
            items={[
              { id: '1', label: '验房完成' },
              { id: '2', label: '钥匙已收回' },
            ]}
            outstanding="水电费待结算"
            {...checks}
          />
        );
      case '资金记录':
        return (
          <>
            <ReceivableSummary
              due={2800}
              paid={2000}
              balance={800}
              deposit={2800}
            />
            <CashRow
              source="青禾里 · 301"
              direction="收款"
              amount={2000}
              reference="凭据 A001"
            />
          </>
        );
      case '成员与岗位':
        return (
          <PermissionEditor
            scope="青禾里"
            items={[
              { id: '1', label: '房间管理' },
              { id: '2', label: '收款', disabled: true },
            ]}
            {...checks}
          />
        );
      case '迁入校验':
        return (
          <ImportReview
            columns={[{ source: '房间', target: '房号' }]}
            validated={!!value}
            issues={[
              { id: '1', row: 3, message: '房号重复', resolved: !!value },
            ]}
            onFix={() => set('302')}
            onSubmit={() => notify('示例批次已确认')}
          />
        );
      case '智能体会话':
        return (
          <AssistantPanel
            scope="青禾里"
            messages={messages}
            draft={value}
            onDraft={set}
            onSend={(text) => {
              append([
                ...messages,
                { id: crypto.randomUUID(), author: '用户', text },
              ]);
              set('');
            }}
            onReview={() => notify('示例 · 前往账单核对')}
            onBack={() => notify('示例 · 返回工作台')}
          />
        );
      default:
        return null;
    }
  }
  return (
    <>
      {sample()}
      {message && <small role="status">{message}</small>}
    </>
  );
}
