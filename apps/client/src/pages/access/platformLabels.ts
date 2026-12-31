const actions: Record<string, string> = {
  'system.initialize': '初始化系统',
  'system.role.save': '保存系统角色',
  'system.role.delete': '删除系统角色',
  'system.role.assign': '分配系统角色',
  'system.handover': '交接系统管理员',
  'user.create': '创建系统用户',
  'account.status': '变更账号状态',
  'apartment.access': '变更公寓访问状态',
  'apartment.catchup': '确认公寓补跑核对',
  'apartment.create': '新建公寓',
  'quota.defaults': '调整默认配额',
  'quota.user': '调整个人配额',
  'quota.apartment': '调整公寓配额',
  'phone.review': '审核手机申诉',
  'phone.appeal': '提交手机申诉',
  'sms.credential.view': '查看短信服务凭证',
  'sms.select': '切换短信通道或启用状态',
  'sms.configure': '设置短信服务',
  'sms.test.request': '申请测试短信',
  'import.model.update': '更新 AI 模型配置',
  'auth.register': '注册账号',
  'auth.login': '账号登录',
  'auth.sms.login': '短信登录',
  'auth.phone.bind': '绑定手机',
  'auth.password.change': '修改密码',
  'auth.password.recover': '找回密码',
};
export function actionLabel(action: string) {
  return Object.hasOwn(actions, action)
    ? actions[action]
    : action.includes(' /')
      ? '接口请求'
      : '其他平台操作';
}
export function quotaLabel(value: number) {
  return value === -1 ? '不限' : value === -2 ? '继承默认' : String(value);
}
/** 平台日志是只读摘要，保留原始内容供导出。单栋配额不含建寓数。 */
export function auditSummary(action: string, summary: string) {
  if (!action.startsWith('quota.')) return summary;
  if (action === 'quota.apartment')
    summary = summary.replace(
      /成员 (-?\d+)$/,
      (_, members: string) => '成员 ' + quotaLabel(Number(members)),
    );
  return summary.replace(
    /公寓 (-?\d+) 成员 (-?\d+) 房间 (-?\d+)/,
    (_, apartments: string, members: string, rooms: string) =>
      [
        ...(action === 'quota.apartment'
          ? []
          : ['公寓 ' + quotaLabel(Number(apartments))]),
        '成员 ' + quotaLabel(Number(members)),
        '房间 ' + quotaLabel(Number(rooms)),
      ].join(' · '),
  );
}
