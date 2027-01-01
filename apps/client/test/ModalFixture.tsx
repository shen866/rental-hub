import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button,
  FormStack,
  Choice,
  DateField,
  Modal,
  Drawer,
  DrawerFooter,
  FieldStack,
  FeedbackProvider,
  useConfirmation,
  useFeedback,
  useDrawerBusy,
  ConfirmationDialog,
  TextInput,
} from '@rental-hub/ui';
import { ApiError } from '@rental-hub/api-client';
import { MeterInput } from '../src/pages/meter-readings/MeterInput';
import { Action } from '../src/components/business/OperatingAction/Action';
import { Picker, Notice } from '../src/components/business';
import { RangeField } from '../src/pages/leases/RangeField';
import { RoomOptions } from '../src/pages/rooms/RoomOptions';
import '../src/global.css';

const rooms = ['东楼', '西楼'].map((apartment, index) => ({
  id: apartment,
  apartmentId: apartment,
  apartment,
  floor: String(index + 1),
  no: String(index + 101),
}));
function textValue(value: FormDataEntryValue | null) {
  if (typeof value !== 'string') throw new Error('预期表单字段为文本');
  return value;
}

/** 在父抽屉内测试嵌套焦点、表单校验和确认队列。 */
function ModalFixture() {
  const ask = useConfirmation();
  const notify = useFeedback();
  const [expanded, expand] = useState(false);
  const [review, setReview] = useState('');
  const [single, setSingle] = useState(false);
  const [locked, setLocked] = useState(false);
  const [busy, lock] = useState(false);
  const [open, show] = useState('');
  const [result, setResult] = useState('');
  const [items, setItems] = useState(rooms);
  const [range, setRange] = useState(['500', '100']);
  const [roomSelection, setRoomSelection] = useState(['301']);
  useDrawerBusy(busy);
  const close = () => show('');
  function queue() {
    notify('测试提示');
    void Promise.all([
      ask('清除已选记录？', {
        title: '删除记录',
        action: '删除',
        danger: true,
      }),
      ask('继续操作？'),
    ]).then((values) => setResult(values.join(',')));
  }
  return (
    <>
      <button onClick={() => lock(!busy)}>切换锁定</button>
      {(['compact', 'short', 'standard', 'large'] as const).map((size) => (
        <button key={size} onClick={() => show(size)}>
          {size}
        </button>
      ))}
      {(open === 'compact' ||
        open === 'short' ||
        open === 'standard' ||
        open === 'large') && (
        <Drawer
          size={open}
          title="高度测试"
          onClose={close}
          footer={<Button onClick={close}>保存并关闭</Button>}
        >
          <button onClick={() => expand(!expanded)}>切换内容</button>
          {expanded && <div style={{ height: 1600 }}>长内容</div>}
        </Drawer>
      )}
      <button onClick={queue}>连续确认</button>
      <button onClick={() => show('basic')}>基础弹窗</button>
      <button onClick={() => show('busy')}>提交中</button>
      {open === 'basic' && (
        <Modal label="示例" onClose={close}>
          <button onClick={close}>退出</button>
        </Modal>
      )}
      {open === 'busy' && (
        <ConfirmationDialog
          label="保存"
          busy
          subject="正在保存"
          action="保存"
          onConfirm={close}
          onClose={close}
        >
          <button onClick={close}>完成模拟</button>
        </ConfirmationDialog>
      )}
      <div id="scroll" style={{ overflow: 'auto', height: 130 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setResult(textValue(new FormData(e.currentTarget).get('floor')));
          }}
          style={{ paddingTop: 40, paddingBottom: 100 }}
        >
          <Choice
            name="floor"
            required
            label="楼层"
            options={[
              { value: '', label: '请选择' },
              { value: 'skip', label: '不可用', disabled: true },
              { value: 'A', label: '一层' },
            ]}
          />
          <button>提交表单</button>
        </form>
      </div>
      <DateField label="起租日期" today="2026-04-17" />
      <Action
        title="确认保存"
        confirm="保存本次输入？"
        onSubmit={(data) => setResult(textValue(data.get('memo')))}
      >
        <input name="memo" defaultValue="表单快照" />
      </Action>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setResult(textValue(new FormData(e.currentTarget).get('arrival')));
        }}
      >
        <DateField
          label="入住"
          required
          withTime
          name="arrival"
          today="2026-04-17"
          min="2026-04-17T09:30"
          max="2026-04-17T17:15"
        />
        <button>保存入住</button>
      </form>
      <button
        onClick={() => {
          notify('第一条');
          notify('第一条');
          notify('第二条', 'info');
          notify('错误提示', 'error');
        }}
      >
        连续提示
      </button>
      <Notice
        error={new ApiError(503, '', null)}
        busy
        retry={() => setResult('retry')}
      />
      <Notice error={new ApiError(422, '', null)} />
      <Notice error={new ApiError(400, '房间名称重复', null)} />
      <Notice error={new TypeError('Failed to fetch')} />
      <output>{result}</output>
      <button onClick={() => setItems(rooms.slice(1))}>刷新房源</button>
      <Picker items={items} selected={[]} onSelect={setResult} filterFloors />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setResult(textValue(new FormData(event.currentTarget).get('note')));
        }}
      >
        <TextInput name="note" label="选填备注" required />
        <button>保存备注</button>
      </form>
      <Choice
        label="房型"
        name="roomKind"
        defaultValue="kind-1"
        options={Array.from({ length: 12 }, (_, index) => ({
          value: 'kind-' + (index + 1),
          label: '房型 ' + (index + 1),
        }))}
      />
      <RangeField label="预算范围" value={range} onChange={setRange} />
      <TextInput type="checkbox" label="允许选择" />
      <fieldset disabled>
        <TextInput type="checkbox" label="禁止选择" />
      </fieldset>
      <FormStack
        step
        hidden={!!review}
        onSubmit={(e) => {
          e.preventDefault();
          setReview(textValue(new FormData(e.currentTarget).get('water')));
        }}
      >
        <Button type="button" onClick={() => setSingle(!single)}>
          切换抄表模式
        </Button>
        <MeterInput
          single={single}
          prefix="water"
          meter="water"
          previous={10}
          next={25}
          allow={false}
        />
        <Button onClick={() => setLocked(!locked)}>切换读数锁定</Button>
        <FieldStack disabled={locked}>
          <DrawerFooter>
            <Button type="submit">提交读数</Button>
          </DrawerFooter>
        </FieldStack>
      </FormStack>
      {review && (
        <DrawerFooter>
          <Button onClick={() => setReview('')}>返回修改 {review}</Button>
        </DrawerFooter>
      )}
      <RoomOptions
        rooms={[
          { id: '301', roomNo: '301' },
          { id: '302', roomNo: '302' },
        ]}
        selected={roomSelection}
        onPick={(id) =>
          setRoomSelection((selected) =>
            selected.includes(id)
              ? selected.filter((value) => value !== id)
              : [...selected, id],
          )
        }
      />
    </>
  );
}
function FixtureDrawer() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <Drawer
      title="测试"
      onClose={() => {
        document.body.dataset.closed = 'yes';
        setOpen(false);
      }}
    >
      <ModalFixture />
    </Drawer>
  );
}
createRoot(document.getElementById('root')!).render(
  <FeedbackProvider>
    <FixtureDrawer />
  </FeedbackProvider>,
);
