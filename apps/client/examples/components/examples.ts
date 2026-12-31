import type { Entry } from './catalog';
export const examples: Record<Entry['name'], { title: string; code: string }> =
  {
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
