// 只从固定词表构造模型输入。即使识别失败，也没有自由文本透传路径。
const topics = [
  [
    /^(?:待收(?:账款|金额|笔数|款|房租)?|没收|房租没收|未收房租|应收账款|待收多少钱)$/,
    '待收账款',
  ],
  [
    /^(?:空房(?:数量|怎么样|情况)?|空置房|空房间|空置房间|空置|空着的|房还没租出去|房没租出去|房空着)$/,
    '空房',
  ],
  [
    /^(?:今日待办|待办|(?:今天|今日)(?:待办|到期或退房)(?:的租约)?)$/,
    '今日待办',
  ],
  [
    /^(?:经营简报|经营概览|经营情况|经营状况|今天怎么样|整体怎么样|整体情况|简报)$/,
    '经营简报',
  ],
] as const;

export function modelIntent(question: string, apartmentName?: string) {
  const scoped = apartmentName ? question.replace(apartmentName, '') : question;
  const subject = scoped
    .replace(/全部公寓|所有公寓|整个组合|全部楼栋/g, '')
    .replace(/[\s？?。！!]/g, '')
    .replace(
      /^(?:那|其中)?(?:请问|请)?(?:帮我|给我)?(?:查一下|查询|查看|查|看看|看下|看)?(?:的)?/,
      '',
    );
  if (
    !subject &&
    scoped === question &&
    !/全部公寓|所有公寓|整个组合|全部楼栋/.test(question)
  )
    return undefined;
  if (
    !subject ||
    /^(?:现在|再查一次|重新查询|再查一下|刷新|有多少|还有多少|多少|还有几间|有几间|是多少|还有多少间)?呢?$/.test(
      subject,
    )
  )
    return '继续上次查询';
  const intents = subject
    .split(/和|以及|还有(?=空房|待收|今日)|[、，,]/)
    .map((part) => {
      const topic = part
        .replace(
          /^(?:现在|当前|今天(?=空房|待收)|今日(?=空房|待收))?(?:还有多少间|有多少间|还有多少|有多少|还有几间|有几间)?/,
          '',
        )
        .replace(
          /(?:还有多少间|有多少间|有多少|多少间|有几间|是多少|多少|有多少钱)?[呢吗]?$/,
          '',
        );
      return topics.find(([pattern]) => pattern.test(topic))?.[1];
    });
  if (intents.length <= 3 && intents.every(Boolean)) return intents.join('、');
  return undefined;
}

const guides = [
  [/收支|流水|现金流/, '收支流水'],
  [/月报|经营|利润/, '经营月报'],
  [/维修|工单/, '维修工单'],
  [/应付|支出|付款/, '应付与支出'],
  [/收款|账单|收费|房租|待收|欠租|欠款/, '账单'],
  [/租约|退房|换房|续租/, '租约'],
  [/招租|带看|预订|签约/, '招租'],
] as const;

export function safeTitle(value: string) {
  return /^(?:今日|今天|本周|本月|日常|每日|每周|每月|当前)?(?:空房|房态|待收|待收账款|账单|租约|待办|经营|经营简报|经营月报|维修工单|招租|收支流水|应付与支出)(?:跟进|查询|统计|记录|汇总|情况|核对)?$/.test(
    value,
  );
}

export function historyQuestion(question: string, sources: string[]) {
  // 完整匹配有限的常用短句，其余只保留主题。业务导航仍按当前权限决定。
  if (
    safeTitle(question) ||
    /^(?:查空房|查看待收账款|看工单|再查一次|现在呢|重新查询)$/.test(question)
  )
    return question;
  const intent = modelIntent(question);
  if (intent) return intent;
  if (sources.length) return sources.join('、');
  const guide = guides.find(([pattern]) => pattern.test(question));
  return guide ? '查看' + guide[1] : '已隐藏提问内容';
}
