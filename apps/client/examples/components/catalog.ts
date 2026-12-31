export const entries = [
  {
    name: 'RangeField',
    title: '数值范围',
    when: '填写最低值和最高值，限定数值范围。',
  },
  {
    name: 'OperatingAction',
    title: '业务操作表单',
    when: '提交期间防止重复写入。成功后刷新数据，失败时保留已填内容。',
  },
  {
    name: 'OperationError',
    title: '提交失败提示',
    when: '提交被拒绝时说明原因。如果无法确定是否成功，提示用户刷新核对。',
  },
  {
    name: 'Notice',
    title: '加载失败提示',
    when: '说明数据为什么无法加载，例如网络异常或权限变化。可以提供重新加载按钮。',
  },
  {
    name: 'TaskDrawer',
    title: '分步操作抽屉',
    when: '在抽屉顶部显示当前步骤，适合必须依次完成的多阶段任务。',
  },
] as const;
export type Entry = (typeof entries)[number];
export function findEntry(hash: string) {
  return entries.find(
    (entry) => entry.name === (hash === 'Action' ? 'OperatingAction' : hash),
  );
}
