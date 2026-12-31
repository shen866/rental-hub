export type UsageExample = {
  title: string;
  code: string;
};

/** 每个组件的用法示例，对应组件页里实际渲染的交互示例。 */
export const usageExamples: Record<string, UsageExample> = {
  Button: {
    title: '按钮样式与状态',
    code: `function Example() {
  const success = useSuccess();

  function done() {
    success('已触发操作');
  }

  return (
    <Flex align="center" justify="space-between" gap="sm" wrap>
      <Button icon="Add" onClick={done}>新增房间</Button>
      <Button appearance="soft" onClick={done}>保存草稿</Button>
      <Button appearance="link" onClick={done}>查看详情</Button>
      <Button appearance="headIcon" icon="Left" label="返回" onClick={done} />
      <Button disabled>不可用</Button>
    </Flex>
  );
}`,
  },
  Icon: {
    title: '浏览可用图标',
    code: `function Example() {
  return (
    <div className="guide-icons">
      {Object.entries(iconLabels).map(([name, label]) => (
        <div key={name}>
          <Icon name={name} size={24} />
          <b>{label}</b>
          <small>{name}</small>
        </div>
      ))}
    </div>
  );
}`,
  },
  Badge: {
    title: '显示待办数量',
    code: `function Example() {
  const [pending, setPending] = useState(3);

  return (
    <Flex direction="column" align="center" gap="sm">
      <span style={{ position: 'relative', display: 'inline-flex', width: 48 }}>
        <Icon name="Bill" size={40} />
        <Badge
          count={pending}
          label={pending ? pending + ' 项待办' : undefined}
        />
      </span>
      <small>待处理账单：{pending} 项</small>
      <Button
        appearance="soft"
        disabled={!pending}
        onClick={() => setPending((count) => Math.max(0, count - 1))}
      >
        完成一项
      </Button>
    </Flex>
  );
}`,
  },
  Tag: {
    title: '区分不同状态',
    code: `function Example() {
  return (
    <Flex align="center" justify="space-between" gap="sm" wrap>
      <Tag tone="warning">空置</Tag>
      <Tag tone="success">在租</Tag>
      <Tag tone="error">维修</Tag>
      <Tag tone="error">逾期</Tag>
    </Flex>
  );
}`,
  },
  Grid: {
    title: '自动分列与固定列数',
    code: `function Example() {
  return (
    <Flex direction="column" gap="lg">
      <Grid columns={2}>
        <TextInput label="房间号" defaultValue="301" />
        <TextInput type="number" label="月租金" defaultValue={2400} />
      </Grid>
      <Grid>
        <Card>
          <Flex align="center" justify="space-between" gap="md">
            <b>301</b>
            <Tag tone="warning">空置</Tag>
          </Flex>
        </Card>
        <Card>
          <Flex align="center" justify="space-between" gap="md">
            <b>302</b>
            <Tag tone="success">在租</Tag>
          </Flex>
        </Card>
      </Grid>
    </Flex>
  );
}`,
  },
  Flex: {
    title: '调整排列方向、对齐和间距',
    code: `function Example() {
  const [direction, setDirection] = useState('row');
  const [justify, setJustify] = useState('space-between');
  const [align, setAlign] = useState('center');
  const [gap, setGap] = useState('md');
  const [wrap, setWrap] = useState(true);
  const vertical = direction === 'column';

  return (
    <Flex direction="column" gap="md">
      <Flex
        className="flex-sample"
        direction={direction}
        justify={justify}
        align={align}
        gap={gap}
        wrap={wrap}
      >
        {[34, 58, 44, 28, 50, 36, 40].map((size, index) => (
          <span
            key={index}
            style={{
              width: vertical ? size : 'min(76px, 25%)',
              height: vertical ? 44 : size,
              backgroundColor:
                index % 2 ? 'var(--p-blue-400)' : 'var(--p-blue-500)',
            }}
          >
            {index + 1}
          </span>
        ))}
      </Flex>
      <Flex align="center" justify="space-between" gap="sm" wrap>
        <Segments label="方向" value={direction} onChange={setDirection} items={[
          { value: 'row', label: '横向' },
          { value: 'column', label: '纵向' },
        ]} />
        <Toggle label="自动换行" checked={wrap} onChange={setWrap} />
      </Flex>
      <Flex direction="column" gap="xs">
        主轴分布
        <Segments label="主轴分布" value={justify} onChange={setJustify} items={[
          { value: 'flex-start', label: '起点' },
          { value: 'center', label: '居中' },
          { value: 'space-between', label: '两端' },
        ]} />
        交叉轴对齐
        <Segments label="交叉轴对齐" value={align} onChange={setAlign} items={[
          { value: 'flex-start', label: '起点' },
          { value: 'center', label: '居中' },
          { value: 'flex-end', label: '终点' },
        ]} />
        间距
        <Segments label="间距" value={gap} onChange={setGap} items={[
          { value: 'xs', label: '紧凑' },
          { value: 'md', label: '常规' },
          { value: 'xl', label: '宽松' },
        ]} />
      </Flex>
    </Flex>
  );
}`,
  },
  StickyToolbar: {
    title: '滚动房源列表时保留筛选工具',
    code: `function Example() {
  const [query, setQuery] = useState('');
  const success = useSuccess();
  const rows = Array.from({ length: 24 }, (_, i) => ({
    no: 301 + i,
    detail: i % 3 === 0 ? '一室一厅 · 42 ㎡' : '一室一厅 · 38 ㎡',
    status: i % 3 === 0 ? '空置' : '在租',
    tone: i % 3 === 0 ? 'warning' : 'success',
  }));

  return (
    <div className="tw:grid tw:gap-sm">
      <small>在框内上下滚动，搜索和筛选会一直留在顶部。</small>
      <div
        tabIndex={0}
        aria-label="可滚动的房源列表"
        className="tw:max-h-55 tw:overflow-y-auto tw:overscroll-contain tw:rounded-control tw:border tw:border-divider tw:bg-surface"
      >
        <StickyToolbar className="tw:flex tw:gap-sm tw:px-md">
          <SearchField
            aria-label="搜索租约"
            placeholder="搜索租客、公寓或房号"
            value={query}
            onChange={setQuery}
            className="tw:flex-1"
          />
          <Button appearance="link" onClick={() => success('已保存示例')}>
            筛选
          </Button>
        </StickyToolbar>
        <div className="tw:grid">
          {rows.map((row) => (
            <div
              key={row.no}
              className="tw:flex tw:items-center tw:justify-between tw:gap-md tw:px-md tw:py-md tw:divider-b"
            >
              <span className="tw:grid tw:gap-0.5">
                <b>青禾公寓 · {row.no}</b>
                <small>{row.detail}</small>
              </span>
              <Tag tone={row.tone}>{row.status}</Tag>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}`,
  },
  Steps: {
    title: '显示当前步骤',
    code: `function Example() {
  const [index, setIndex] = useState(0);
  const items = [
    { id: 'room', label: '选房' },
    { id: 'sign', label: '签约' },
    { id: 'review', label: '核对' },
  ];

  return (
    <Flex direction="column" gap="card-gap">
      <Steps items={items} current={index} />
      <Button
        appearance="soft"
        onClick={() => setIndex((index + 1) % items.length)}
      >
        {index === items.length - 1 ? '重新开始' : '下一步'}
      </Button>
    </Flex>
  );
}`,
  },
  Segments: {
    title: '切换房态和视图',
    code: `function Example() {
  const [status, setStatus] = useState('全部');
  const [view, setView] = useState('速览');

  return (
    <Flex direction="column" gap="card-gap">
      <Segments
        label="房态"
        value={status}
        onChange={setStatus}
        items={['全部', '在租', '空置'].map((value) => ({
          value,
          label: value,
        }))}
      />
      <Segments
        label="视图"
        value={view}
        onChange={setView}
        items={[
          { value: '速览', label: '速览', icon: 'Grid' },
          { value: '日历', label: '日历', icon: 'Calendar' },
          { value: '列表', label: '列表', icon: 'UnorderedList' },
        ]}
      />
      <Card stack>
        <small>测试筛选效果</small>
        <strong>
          当前显示：{status}
          {status === '全部' ? ' · 12 间' : status === '在租' ? ' · 8 间' : ' · 4 间'}
        </strong>
        <small>房源视图：{view}</small>
      </Card>
    </Flex>
  );
}`,
  },
  ListRow: {
    title: '从列表进入房间管理',
    code: `function Example() {
  const success = useSuccess();
  const [entered, setEntered] = useState('尚未进入');

  return (
    <Flex direction="column" gap="sm">
      <div className="tw:rounded-card tw:bg-surface tw:px-md tw:shadow-card">
        <ListRow
          icon="Home"
          title="房间管理"
          description="新增房间或调整挂牌价"
          tail="12 间"
          onClick={() => {
            setEntered('房间管理');
            success('已触发操作');
          }}
        />
        <ListRow
          icon="File"
          title="租约设置"
          description="管理续租与费用规则"
          onClick={() => {
            setEntered('租约设置');
            success('已触发操作');
          }}
        />
        <ListRow
          icon="Bill"
          title="收款设置"
          description="维护默认收付方式"
          onClick={() => {
            setEntered('收款设置');
            success('已触发操作');
          }}
        />
      </div>
      <small role="status">最近进入：{entered}</small>
    </Flex>
  );
}`,
  },
  StickyGroup: {
    title: '按楼层显示房间数',
    code: `function Example() {
  return (
    <div className="tw:h-26 tw:overflow-auto tw:bg-page">
      <StickyGroup title="青禾里 · 10F" count="4 间">
        <Flex gap="sm" wrap>
          {['1001', '1002', '1003', '1004'].map((no) => (
            <Tag key={no} tone="neutral">
              {no}
            </Tag>
          ))}
        </Flex>
      </StickyGroup>
      <StickyGroup title="青禾里 · 9F" count="2 间">
        <Flex gap="sm" wrap>
          {['901', '902'].map((no) => (
            <Tag key={no} tone="neutral">
              {no}
            </Tag>
          ))}
        </Flex>
      </StickyGroup>
    </div>
  );
}`,
  },
  Pager: {
    title: '翻页查看记录',
    code: `function Example() {
  const [page, setPage] = useState(1);

  return (
    <Flex direction="column" gap="md">
      <Card stack>
        <small>第 {page} 页</small>
        <strong>
          显示第 {(page - 1) * 20 + 1}–{Math.min(page * 20, 68)} 条，共 68 条
        </strong>
      </Card>
      <Pager page={page} total={68} onPageChange={setPage} />
    </Flex>
  );
}`,
  },
  ActionGrid: {
    title: '在详情页排列快捷操作',
    code: `function Example() {
  const success = useSuccess();
  const items = [
    { id: 'Home', icon: 'Home', label: '房源', onClick: () => success('已选择入口') },
    { id: 'Bill', icon: 'Bill', label: '账单', primary: true, count: 3, onClick: () => success('已选择入口') },
    { id: 'File', icon: 'File', label: '租约', disabled: true, onClick: () => success('已选择入口') },
    { id: 'Delete', icon: 'Trash', label: '删除房间', danger: true, onClick: () => success('已选择入口') },
  ];

  return (
    <Flex direction="column" gap="sm">
      <small>青禾公寓 · 301 的操作</small>
      <ActionGrid items={items} />
    </Flex>
  );
}`,
  },
  TextInput: {
    title: '输入房间号、租金和备注',
    code: `function Example() {
  const [roomNo, setRoomNo] = useState('');

  return (
    <Flex direction="column" gap="card-gap">
      <TextInput
        label="房间号"
        name="roomNo"
        placeholder="输入 301 查看错误提示"
        value={roomNo}
        onChange={(event) => setRoomNo(event.target.value)}
        error={roomNo === '301' ? '该房号已存在' : undefined}
      />
      <TextInput placeholder="输入租客姓名" aria-label="租客姓名" />
      <TextInput type="search" placeholder="搜索房间" aria-label="搜索房间" />
      <TextInput decimal label="月租金" defaultValue="2400.00" min={0} />
      <TextInput multiline label="备注" placeholder="补充维修说明" />
    </Flex>
  );
}`,
  },
  SecretInput: {
    title: '输入短信模板编码',
    code: `<SecretInput label="模板编码" name="secret" maxLength={512} required />`,
  },
  SearchField: {
    title: '按房间号搜索',
    code: `function Example() {
  const [query, setQuery] = useState('');
  const rooms = ['青禾公寓 · 301', '青禾公寓 · 302', '云庭公寓 · 401'];
  const matched = rooms.filter((room) => room.includes(query));

  return (
    <Flex direction="column" gap="sm">
      <Flex gap="sm" align="center">
        <SearchField
          aria-label="搜索房间"
          placeholder="搜索房间"
          value={query}
          onChange={setQuery}
          className="tw:flex-1"
        />
        <Button onClick={() => setQuery('')}>清空</Button>
      </Flex>
      <small role="status">匹配 {matched.length} 间房</small>
      <Flex gap="sm" wrap>
        {matched.length ? (
          matched.map((room) => (
            <Tag key={room} tone="neutral">
              {room}
            </Tag>
          ))
        ) : (
          <small>没有匹配的房源，点击「清空」可恢复。</small>
        )}
      </Flex>
    </Flex>
  );
}`,
  },
  Toggle: {
    title: '只看空置房间',
    code: `function Example() {
  const [vacantOnly, setVacantOnly] = useState(false);
  const rooms = [
    { no: '301', vacant: true },
    { no: '302', vacant: false },
    { no: '303', vacant: true },
    { no: '304', vacant: false },
  ];
  const visible = rooms.filter((room) => !vacantOnly || room.vacant);

  return (
    <Flex direction="column" gap="md">
      <Toggle
        label="仅看空置"
        checked={vacantOnly}
        onChange={setVacantOnly}
      />
      <small>{vacantOnly ? '仅显示空置房间' : '显示全部房间'}</small>
      <Flex gap="sm" wrap>
        {visible.map((room) => (
          <Tag key={room.no} tone={room.vacant ? 'warning' : 'success'}>
            {room.no} · {room.vacant ? '空置' : '在租'}
          </Tag>
        ))}
      </Flex>
    </Flex>
  );
}`,
  },
  Choice: {
    title: '选择收款方式',
    code: `function Example() {
  const [method, setMethod] = useState('微信');
  const options = ['银行转账', '微信', '现金'].map((value) => ({
    value,
    label: value,
  }));

  return (
    <Flex direction="column" gap="md">
      <Choice
        label="收款方式"
        options={options}
        value={method}
        onChange={setMethod}
      />
      <FormItem label="表单单选">
        <Choice
          label="收款渠道"
          name="method"
          defaultValue="现金"
          required
          options={options}
        />
      </FormItem>
      <Card stack>
        <small>当前选择</small>
        <strong>{method}</strong>
      </Card>
    </Flex>
  );
}`,
  },
  DateField: {
    title: '选择起租日期和时间',
    code: `function Example() {
  const [date, setDate] = useState('2026-05-12T14:30');

  return (
    <Flex direction="column" gap="md">
      <DateField
        label="起租日"
        today="2026-05-12"
        value={date}
        onChange={setDate}
        withTime
      />
      <DateField
        showLabel
        label="表单日期"
        defaultValue="2026-05-12"
        name="start"
        required
      />
      <Card stack>
        <small>当前日期与时间</small>
        <strong>{date || '未选择'}</strong>
      </Card>
    </Flex>
  );
}`,
  },
  RangeField: {
    title: '按月租金范围筛选',
    code: `function Example() {
  const [range, setRange] = useState(['1500', '3200']);
  const rooms = [
    { no: '301', rent: 1800 },
    { no: '302', rent: 2400 },
    { no: '303', rent: 3600 },
  ];
  const low = Number(range[0]) || 0;
  const high = Number(range[1]) || Infinity;
  const matched = rooms.filter((room) => room.rent >= low && room.rent <= high);

  return (
    <Flex direction="column" gap="sm">
      <RangeField
        label="月租金（元）"
        value={range}
        onChange={setRange}
      />
      <small role="status">符合租金范围的房源：{matched.length} 间</small>
      <Flex gap="sm" wrap>
        {matched.map((room) => (
          <Tag key={room.no} tone="neutral">
            {room.no} · ¥{room.rent}
          </Tag>
        ))}
      </Flex>
    </Flex>
  );
}`,
  },
  FormItem: {
    title: '为输入项添加说明和错误提示',
    code: `function Example() {
  const [method, setMethod] = useState('微信');
  const [roomNo, setRoomNo] = useState('');
  const [attempted, setAttempted] = useState(false);

  return (
    <Flex direction="column" gap="md">
      <FormItem label="收款方式" help="选择本次实际使用的收款渠道">
        <Choice
          label="收款方式"
          options={['银行转账', '微信', '现金'].map((value) => ({
            value,
            label: value,
          }))}
          value={method}
          onChange={setMethod}
        />
      </FormItem>
      <FormItem
        label="房间号"
        htmlFor="guide-form-room"
        help="不填写就点检查，可看到错误与输入的关联"
        error={attempted && !roomNo ? '请输入房间号' : undefined}
      >
        {(accessibility) => (
          <TextInput
            id="guide-form-room"
            aria-label="房间号"
            {...accessibility}
            value={roomNo}
            onChange={(event) => {
              setRoomNo(event.target.value);
              setAttempted(false);
            }}
          />
        )}
      </FormItem>
      <Button appearance="soft" onClick={() => setAttempted(true)}>
        检查房间号
      </Button>
    </Flex>
  );
}`,
  },
  FormStack: {
    title: '提交房间信息',
    code: `function Example() {
  const success = useSuccess();
  const [savedRoom, setSavedRoom] = useState('');

  return (
    <Flex direction="column" gap="sm">
      <FormStack
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('roomNo');
          setSavedRoom(typeof value === 'string' ? value : '');
          success('已保存示例');
        }}
      >
        <TextInput label="房间号" name="roomNo" defaultValue="301" />
        <Button type="submit">保存</Button>
      </FormStack>
      <small role="status">
        {savedRoom ? '已提交房间号：' + savedRoom : '等待提交表单'}
      </small>
    </Flex>
  );
}`,
  },
  FieldStack: {
    title: '提交期间禁用整组输入项',
    code: `function Example() {
  const [locked, setLocked] = useState(false);

  return (
    <Flex direction="column" gap="md">
      <FieldStack disabled={locked}>
        <FieldStack variant="compact">
          <legend>可见范围</legend>
          <TextInput type="checkbox" label="允许查看房源" defaultChecked />
          <TextInput type="checkbox" label="允许查看账单" />
        </FieldStack>
        <TextInput label="房间号" defaultValue="301" />
        <TextInput type="number" label="月租金" defaultValue={2400} />
      </FieldStack>
      <Toggle
        label="提交中（锁定整组）"
        checked={locked}
        onChange={setLocked}
      />
      <small>打开开关后，整组字段、复选框和输入都会一起禁用。</small>
    </Flex>
  );
}`,
  },
  Card: {
    title: '用卡片展示房间状态',
    code: `<Flex direction="column" gap="md">
  <Card>
    <Flex align="center" justify="space-between" gap="md">
      <b>301</b>
      <Tag tone="warning">空置</Tag>
    </Flex>
  </Card>
  <Card>
    <Flex align="center" justify="space-between" gap="md">
      <b>302</b>
      <Tag tone="success">在租</Tag>
    </Flex>
  </Card>
</Flex>`,
  },
  Disclosure: {
    title: '展开查看租约信息',
    code: `<Disclosure card summary="租约信息">
  <Info label="房间">青禾公寓 · 301</Info>
  <Info label="月租金">¥2,400.00</Info>
</Disclosure>`,
  },
  Info: {
    title: '展示房间和月租金',
    code: `<Card stack>
  <strong>租约概要</strong>
  <Info label="房间">青禾公寓 · 301</Info>
  <Info label="月租金">¥2,400.00</Info>
</Card>`,
  },
  Modal: {
    title: '选择楼层或确认操作',
    code: `function Example() {
  const [open, setOpen] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const success = useSuccess();

  function done() {
    setOpen(false);
    success('已确认');
  }

  return (
    <>
      <Flex gap="sm" wrap>
        <Button
          onClick={() => {
            setAlternate(false);
            setOpen(true);
          }}
        >
          选择楼层
        </Button>
        <Button
          appearance="soft"
          onClick={() => {
            setAlternate(true);
            setOpen(true);
          }}
        >
          确认操作
        </Button>
      </Flex>
      {open &&
        (alternate ? (
          <ConfirmationDialog
            label="确认操作"
            subject="将 301 标记为已核对？"
            action="确认核对"
            onConfirm={done}
            onClose={() => setOpen(false)}
          />
        ) : (
          <Modal
            label="选择楼层"
            onClose={() => setOpen(false)}
            footer={
              <Button appearance="soft" onClick={() => setOpen(false)}>
                取消
              </Button>
            }
          >
            <h2>选择楼层</h2>
            <ListRow title="二层" onClick={done} />
            <ListRow title="三层" onClick={done} />
          </Modal>
        ))}
    </>
  );
}`,
  },
  Drawer: {
    title: '编辑房间或筛选房源',
    code: `function Example() {
  const [open, setOpen] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [checked, setChecked] = useState(false);
  const [applied, setApplied] = useState(false);
  const success = useSuccess();

  function done() {
    setOpen(false);
    success('已确认');
  }

  return (
    <>
      <Flex gap="sm" wrap>
        <Button
          onClick={() => {
            setAlternate(false);
            setOpen(true);
          }}
        >
          编辑房间
        </Button>
        <Button
          appearance="soft"
          onClick={() => {
            setChecked(!checked);
            setAlternate(true);
            setOpen(true);
          }}
        >
          {applied ? '筛选房源 · 仅看空置' : '筛选房源'}
        </Button>
      </Flex>
      {open &&
        (alternate ? (
          <Drawer
            grouped
            cancelLabel="取消"
            title="房源筛选"
            onClose={() => setOpen(false)}
            footer={
              <>
                <Button appearance="soft" onClick={() => setChecked(false)}>
                  重置
                </Button>
                <Button
                  onClick={() => {
                    setApplied(checked);
                    done();
                  }}
                >
                  应用
                </Button>
              </>
            }
          >
            <Toggle label="仅看空置" checked={checked} onChange={setChecked} />
          </Drawer>
        ) : (
          <Drawer
            title="编辑房间"
            onClose={() => setOpen(false)}
            footer={
              <Button type="submit" form="room-form">
                保存
              </Button>
            }
          >
            <FormStack
              id="room-form"
              onSubmit={(event) => {
                event.preventDefault();
                done();
              }}
            >
              <TextInput
                name="roomNo"
                label="房间号"
                required
                defaultValue="301"
              />
            </FormStack>
          </Drawer>
        ))}
    </>
  );
}`,
  },
  FeedbackProvider: {
    title: '确认操作后显示成功提示',
    code: `function Example() {
  const ask = useConfirmation();
  const success = useSuccess();

  return (
    <Flex wrap gap="sm">
      <Button
        onClick={async () => {
          if (await ask('确认保存示例？')) success('已确认');
        }}
      >
        请求确认
      </Button>
      <Button appearance="soft" onClick={() => success('已确认')}>
        显示成功提示
      </Button>
    </Flex>
  );
}`,
  },
  Toast: {
    title: '显示操作结果',
    code: `function Example() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>打开示例</Button>
      {open && (
        <Toast
          message="保存成功"
          kind="success"
          onDismiss={() => setOpen(false)}
        />
      )}
    </>
  );
}`,
  },
  Note: {
    title: '说明租期填写规则',
    code: `<Flex direction="column" gap="sm">
  <TextInput label="月租金" defaultValue={2400} />
  <Note>起租日计入租期，结束日期可留空。</Note>
</Flex>`,
  },
  LoadingState: {
    title: '等待数据加载',
    code: `function Example() {
  const [loading, setLoading] = useState(true);

  return (
    <Flex direction="column" gap="sm">
      {loading ? (
        <LoadingState>正在加载账单…</LoadingState>
      ) : (
        <Card stack>
          <small>加载完成</small>
          <strong>共 12 条账单</strong>
        </Card>
      )}
      <Button appearance="soft" onClick={() => setLoading(!loading)}>
        {loading ? '完成加载' : '重新加载'}
      </Button>
    </Flex>
  );
}`,
  },
  Empty: {
    title: '列表中没有记录时的提示',
    code: `function Example() {
  const [hasFilter, setHasFilter] = useState(true);

  return (
    <Flex direction="column" gap="sm">
      {hasFilter ? (
        <Card>
          <Empty
            action={
              <Button appearance="link" onClick={() => setHasFilter(false)}>
                清除筛选
              </Button>
            }
          >
            暂无符合条件的房间
          </Empty>
        </Card>
      ) : (
        <Card stack>
          <small>已清除筛选</small>
          <strong>显示全部 12 间房</strong>
        </Card>
      )}
      {!hasFilter && (
        <Button appearance="soft" onClick={() => setHasFilter(true)}>
          重新应用筛选
        </Button>
      )}
    </Flex>
  );
}`,
  },
  ConfirmationDialog: {
    title: '提交前核对信息',
    code: `function Example() {
  const [open, setOpen] = useState(false);
  const success = useSuccess();

  return (
    <>
      <Button onClick={() => setOpen(true)}>确认核对</Button>
      {open && (
        <ConfirmationDialog
          label="确认核对"
          subject="将 301 标记为已核对？"
          action="确认核对"
          onConfirm={() => {
            setOpen(false);
            success('已确认');
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}`,
  },
  OperatingAction: {
    title: '确认后保存金额',
    code: `<OperatingAction
  id="demo"
  title="保存示例"
  confirm="确认保存这条示例？"
  run={() => Promise.resolve(true)}
>
  <Amount defaultValue={100} />
</OperatingAction>`,
  },
  OperationError: {
    title: '区分提交被拒绝和结果未知',
    code: `function Example() {
  const [errorKind, setErrorKind] = useState('unknown');

  return (
    <Flex direction="column" gap="sm">
      <Segments
        label="错误类型"
        value={errorKind}
        onChange={setErrorKind}
        items={[
          { value: 'rejected', label: '提交被拒绝' },
          { value: 'unknown', label: '结果未知' },
        ]}
      />
      <OperationError
        key={errorKind}
        error={
          errorKind === 'rejected'
            ? new ApiError(422, '房间已被其他租约占用', null)
            : new ApiError(503, '', null)
        }
        requireRefresh={errorKind === 'unknown'}
      />
      <small>
        {errorKind === 'rejected'
          ? '提交被拒绝时，页面会提示原因并保留已填内容。'
          : '如果无法确认是否保存成功，请先刷新核对，避免重复提交。'}
      </small>
    </Flex>
  );
}`,
  },
  Notice: {
    title: '加载失败后重试',
    code: `function Example() {
  const success = useSuccess();
  const [reloads, setReloads] = useState(0);

  return (
    <Flex direction="column" gap="sm">
      <Notice
        message="加载失败，请检查网络"
        retry={() => {
          setReloads((count) => count + 1);
          success('已重新加载示例');
        }}
      />
      <small role="status">已重新加载 {reloads} 次</small>
    </Flex>
  );
}`,
  },
  TaskDrawer: {
    title: '先筛选房源，再核对条件',
    code: `function Example() {
  const [open, setOpen] = useState(false);
  const [vacantOnly, setVacantOnly] = useState(false);
  const [step, setStep] = useState(0);

  return (
    <>
      <Button
        onClick={() => {
          setStep(0);
          setOpen(true);
        }}
      >
        打开分步办理
      </Button>
      {open && (
        <TaskDrawer
          title="筛选房源"
          progress={{
            steps: [
              { id: 'filter', label: '筛选' },
              { id: 'review', label: '核对' },
            ],
            current: step,
          }}
          onClose={() => setOpen(false)}
          footer={<Button onClick={() => setOpen(false)}>完成</Button>}
        >
          <Flex direction="column" gap="md">
            {step === 0 ? (
              <>
                <Toggle
                  label="仅看空置"
                  checked={vacantOnly}
                  onChange={setVacantOnly}
                />
                <small>第 1 步：筛选条件</small>
              </>
            ) : (
              <small>第 2 步：核对筛选出的 3 间房源</small>
            )}
            <Flex gap="sm" wrap>
              {step === 1 && (
                <Button appearance="soft" onClick={() => setStep(0)}>
                  上一步
                </Button>
              )}
              {step === 0 && (
                <Button onClick={() => setStep(1)}>下一步</Button>
              )}
            </Flex>
          </Flex>
        </TaskDrawer>
      )}
    </>
  );
}`,
  },
};

export function usageExample(name: string) {
  return usageExamples[name];
}
