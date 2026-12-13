export type Catalog = {
  target: string;
  columns: { key: string; names: string[] }[];
}[];
export type Query = { target: string; label: string };
type Embed = (text: string) => Promise<Float32Array>;
const similarity = (a: Float32Array, b: Float32Array) =>
  a.reduce((sum, n, i) => sum + n * b[i], 0);

// 自动采用必须同时得到独立业务词义支持。其余字段的排序用于人工复核。
const meanings: Record<string, RegExp> = {
  address: /^(?:公寓|物业项目)(?:的|实际|登记)?(?:坐落地址|详细地址|所在地址)$/,
  'leases.rentAmount':
    /^(?:租客|承租人|租约|租赁合同)(?:约定|的)?(?:每月租金|月租金额|月租金)$/,
  'apartments.rentAmount':
    /^(?:整租(?:合同)?|拿房合同|房东合同)(?:的|约定)?(?:每月租金|月租金额|月租金)$/,
  'leases.startDate':
    /^(?:租客租约|租赁合同|承租合同)(?:的)?(?:起租日期|租期开始日)$/,
  'leases.endDate':
    /^(?:租客租约|租赁合同|承租合同)(?:的)?(?:租期结束日|租期届满日|到期日期)$/,
  waterBaseline: /^(?:上期|上次|期初)(?:的)?水表(?:抄表数|读数|表底数)$/,
  powerBaseline: /^(?:上期|上次|期初)(?:的)?电表(?:抄表数|读数|表底数)$/,
  waterUnitPrice: /^(?:租户|租客|承租人)(?:的)?(?:每吨水费|用水单价|水费单价)$/,
  powerUnitPrice: /^(?:租户|租客|承租人)(?:的)?(?:每度电费|用电单价|电费单价)$/,
  'openingBills.amount':
    /^(?:本张账单|该笔账单|本账单)(?:的)?(?:总金额|账面金额)$/,
  'openingBills.settledAmount':
    /^(?:本张账单|该笔账单|本账单)(?:的)?(?:已结清金额|已结算金额)$/,
  landlordPhone:
    /^(?:业主|房东|出租人|产权人)(?:本人|的|联系用|联系)?(?:手机号码?|移动电话号码?|联系电话|电话号码?)$/,
  tenantPhone:
    /^(?:承租人|租客|租户|房客)(?:本人|的|联系用|联系)?(?:手机号码?|移动电话号码?|联系电话|电话号码?)$/,
  apartmentName:
    /^(?:公寓|物业项目|公寓项目)(?:的|登记|正式)?(?:全称|名称|名字)$/,
  bedroomCount: /^(?:卧室|卧房|睡房)(?:的|总)?(?:数量|间数|个数)$/,
  bathroomCount: /^(?:卫生间|洗手间|卫浴间)(?:的|总)?(?:数量|间数|个数)$/,
  livingRoomCount: /^(?:客厅|起居室)(?:的|总)?(?:数量|间数|个数)$/,
  dueDate:
    /^(?:账单|账款|本单)(?:的)?(?:最晚付款日期|付款最后期限|缴费截止日期|付款截止日期)$/,
};
// 只归一同义成分，保留主体、收付方向、已付/应付、本期/上期、比例及否定词。
function semanticWording(label: string) {
  return label
    .normalize('NFKC')
    .trim()
    .replace(/产权人|屋主/g, '房东')
    .replace(/出租方/g, '出租人')
    .replace(/承租方/g, '承租人')
    .replace(/睡房|卧房/g, '卧室')
    .replace(/洗手间|卫浴间/g, '卫生间')
    .replace(/(?:联络用|联络|联系用)(?=手机|电话)/g, '联系')
    .replace(
      /(?:留下的|留存的|留的|本人的|本人)(?=(?:联系|联络)?(?:手机|电话|移动电话))/g,
      '',
    )
    .replace(
      /(?:联系)?(?:手机号码?|移动电话号码?|电话号码?|联系电话号码?|联系电话|电话)$/,
      '手机号',
    )
    .replace(
      /(?:共计几间|共有几间|共几间|总个数|的个数|总间数|总数量)$/,
      '数量',
    )
    .replace(
      /(?:上一期|上一次|上一回|上回|上次)(?:抄下来的|抄录的|抄的)/g,
      '上期',
    )
    .replace(/([水电]表)(?:数字|数)$/, '$1读数')
    .replace(/所在街道门牌|详细门牌地址/g, '详细地址')
    .replace(/约定的/g, '约定')
    .replace(/这张账单|该张账单|该账款|本期账单/g, '本账单')
    .replace(/最后缴款日|最迟缴款日|缴费截止日期/g, '付款截止日期');
}
const additionalMeanings: Record<string, RegExp> = {
  landlordPhone: /^(?:房东|业主|出租人)(?:的|联系)?手机号$/,
  tenantPhone: /^(?:租客|租户|房客|承租人)(?:的|联系)?手机号$/,
  depositPaidAmount:
    /^(?:已付(?:业主|房东)押金剩余金额|已(?:交|付)给(?:房东|业主)的押金余额|(?:房东|业主)(?:目前|当前)?持有的押金余额)$/,
  status: /^(?:房屋|房间|房源|此房)(?:目前|当前)?出租(?:现况|状态|状况)$/,
  dueDate:
    /^(?:本账单|账单|账款|本单)的?(?:缴费截止日期|最晚付款日期|付款截止日期)$/,
  'openingBills.amount': /^(?:本账单|该笔账单)的?(?:总价|账面总额|总金额)$/,
  'leases.startDate':
    /^(?:承租合同|租赁合同|合同)(?:约定)?(?:自哪日|从哪天|从哪一天)(?:起租|开始租)$/,
  'leases.endDate':
    /^(?:租期(?:到|至)(?:哪天|哪日|哪一天)(?:结束|届满)|(?:租赁合同|承租合同)(?:约定)?到期日期)$/,
};
// 匹配完整字段含义，限定主体、时间或单位；限定词以外的部分不得被忽略。
const ledgerMeanings: Record<string, RegExp> = {
  'apartments.startDate':
    /^(?:(?:拿房|整租|房东|业主)(?:合同|合约|协议)|跟(?:业主|房东)签的合同)(?:的)?(?:起始|生效|开始)(?:日期|日)$|^(?:拿房|整租)(?:协议|合约|合同)从哪天生效$/,
  'apartments.endDate':
    /^(?:(?:拿房|整租|业主出租)(?:合同|合约|协议)|与(?:业主|房东)合同)(?:的)?(?:截止日期|终止日|有效期至|哪天到期)$/,
  'apartments.takenOverOn':
    /^(?:(?:运营方|我方)?实际(?:接管|接手)(?:日期|日)|实际收到整栋房的日期|(?:业主|房东)实际交房给(?:我方|运营方)(?:的)?日期)$/,
  'apartments.rentStartDate':
    /^(?:(?:拿房合同|整租合同)(?:的)?(?:起计租金|开始计租)(?:之日|日期)|(?:房东|业主)从哪天开始收租|拿房免租结束后起收租的日期)$/,
  landlordName:
    /^(?:产权证登记的)?(?:业主|房主|房东)(?:本人的|本人|的)?(?:姓名|全名)$/,
  landlordPhone:
    /^(?:业主|房东|房主)(?:移动电话|手机联系号码|联系方式\(手机\))$/,
  apartmentName: /^(?:台账上的|所管)?公寓(?:项目)?(?:的)?(?:全名|名称|叫什么)$/,
  'apartments.depositAmount':
    /^(?:合同约定应交(?:房主|业主)的押金|拿房合同约定押金(?:额|金额)|应付(?:房东|业主)的履约押金)$/,
  'apartments.paymentDay':
    /^(?:每期几号付(?:业主|房东)租金|每月几号给(?:业主|房东)打租金)$/,
  bedroomCount:
    /^(?:(?:户型|这套房的|此房)卧室(?:数量|间数)|这套房有几间卧室)$/,
  bathroomCount:
    /^(?:(?:户型|这套房的|此房)卫生间(?:数量|间数)|厕所有几间|户型里一共有几卫)$/,
  livingRoomCount:
    /^(?:(?:户型|这套房的|此房)(?:起居室|客厅)(?:数量|间数)|户型里有几个厅)$/,
  'rooms.status': /^(?:房间|房源|该单元)(?:目前|当前)房态$/,
  vacantSince:
    /^(?:(?:本轮|本次)(?:空房起计日|开始闲置日期)|当前这次空置从哪天算|房间最近一次开始空置的日期)$/,
  handoverOn: /^(?:系统|房间)?自动(?:办理)?交接(?:的日期|哪一天|时间\(日期\))$/,
  tenantName: /^(?:签约|本合同)?(?:承租人|租户|租客)(?:的)?(?:姓名|全名)$/,
  tenantPhone: /^租赁合同上(?:租户|租客|承租人)本人手机$/,
  'leases.startDate': /^(?:本次|本期)租期自何日算起$/,
  'leases.endDate': /^(?:这一期|本期)租约何日届满$/,
  'leases.paymentDay':
    /^(?:(?:房客|租客)每月几号付租|租赁合同每期交款日|租金每月约定支付日)$/,
  'leases.depositAmount':
    /^(?:(?:合同约定的|承租合同)房租押金(?:金额)?|(?:房客|租户)应交的租房押金额|租赁保证金\(房租押金\))$/,
  keyDepositAmount: /^(?:合同当前钥匙押金额|租户钥匙押金\(当前\))$/,
  keyHolding:
    /^(?:(?:租户|租客)(?:手中钥匙把数|现持钥匙数量)|现由承租人持有几把钥匙)$/,
  waterBaseline: /^(?:(?:上次|上期)的水表底数|(?:入账用)?水表上期示数)$/,
  powerBaseline: /^(?:上期电表盘面示数|电表上次抄见数)$/,
  waterUnitPrice:
    /^(?:(?:房客|租户)每吨用水收费单价|每吨水收租户几元|租赁合同约定的每吨水价)$/,
  powerUnitPrice:
    /^(?:(?:房客|租户)(?:每千瓦时电价|电费按度单价)|每度电向房客计收多少元)$/,
  'openingBills.amount': /^(?:本单列账全额|该次开出的账款总额|票面账单金额)$/,
  'openingBills.settledAmount':
    /^(?:本账单实际已结清款额|本笔累计已结清多少元|已核销结清金额\(本单\))$/,
  'openingBills.dueDate':
    /^(?:(?:本账单|这张账单|这笔钱)(?:最迟|最晚)何日(?:付款|付清)|应付账款最晚哪天缴|该笔费用的最后付款期限|本单到期应缴日)$/,
  'openingBills.period':
    /^(?:(?:这一笔|本笔)费用所属账期|账款归属月份|此费用记在哪一个月|费用记账归属期)$/,
  sourceBillName:
    /^(?:合同载明的原始费用名|账款来源费项原名|对应原合同费用项目名称)$/,
};

// 为几个常被混淆的日期补充事件描述，与正式列名一起参与向量检索。
const apartmentDateDescriptions: Record<string, string[]> = {
  startDate: [
    '整租拿房合同开始生效的日期',
    '与业主签订的协议有效期开始日',
    '拿房合同生效日期',
  ],
  endDate: [
    '整租拿房合同终止到期日',
    '与业主签订的协议有效期结束日',
    '业主出租合同到期日',
  ],
  takenOverOn: ['运营方实际接收房东交付房屋的日期', '实际收到房屋并接管的日期'],
  rentStartDate: ['拿房合同开始计收租金之日', '业主开始收取租金的日期'],
};
const monthlyFeeNames: Record<string, string> = {
  管理费: 'monthlyManagementFee',
  卫生费: 'monthlySanitationFee',
  卫生清洁费: 'monthlySanitationFee',
  网费: 'monthlyNetworkFee',
  网络费: 'monthlyNetworkFee',
  宽带费: 'monthlyNetworkFee',
};

/** 明确的收费周期和费用名须同时出现，实际已收、减免及调整金额不能作为月费。 */
function monthlyFeeMeaning(text: string) {
  const fee =
    /^(?:(?:合同内|租客|租户)?(?:每月|月度)(?:向房客收的)?(管理费|卫生费|卫生清洁费|网费|网络费|宽带费)(?:金额|标准)?|(?:合同|合约)?(管理费|卫生费|网费|网络费|宽带费)(?:\((?:每月|按月)\)|每月约定金额))$/.exec(
      text,
    );
  return fee && monthlyFeeNames[fee[1] ?? fee[2]];
}
function fitsMeaning(target: string, key: string, text: string) {
  const id = target + '.' + key;
  return !!(
    (meanings[id] ?? meanings[key])?.test(text) ||
    (additionalMeanings[id] ?? additionalMeanings[key])?.test(text) ||
    (ledgerMeanings[id] ?? ledgerMeanings[key])?.test(text) ||
    (target === 'leases' &&
      key.startsWith('monthly') &&
      monthlyFeeMeaning(text) === key)
  );
}
const corroboratedMinimum = 0.76,
  corroboratedMargin = 0.025;
/** 由当前正式四表构建向量索引。重复列名和重复查询共享向量，查询结果仅在所属台账内比较。 */
export function createCatalogMatcher(catalog: Catalog, embed: Embed) {
  const vectors = new Map<string, Float32Array>();
  const results = new Map<string, Awaited<ReturnType<typeof rank>>>();
  async function vector(text: string) {
    const cached = vectors.get(text);
    if (cached) return cached;
    const v = await embed(text);
    if (vectors.size >= 2048) vectors.clear();
    vectors.set(text, v);
    return v;
  }
  /** 最高别名余弦相似度决定候选排序，领先幅度、角色和计量口径共同决定自动权限。 */
  async function rank({ target, label }: Query) {
    const table = catalog.find((t) => t.target === target);
    if (!table || !label.trim() || label.length > 80) return;
    const v = await vector(label);
    const wording = semanticWording(label);
    const apartmentDate =
      target === 'apartments' &&
      /日期|哪天|何日|起始日|开始日|生效日|终止日|有效期至|之日/.test(wording);
    const normalized = apartmentDate
      ? wording
          .replace(/合约|协议/g, '合同')
          .replace(/从哪天生效$/, '生效日')
          .replace(/哪天到期$|有效期至$/, '到期日')
      : wording;
    const canonical = await vector(normalized);
    const scores = [];
    for (const col of table.columns) {
      let score = -1;
      const descriptions = apartmentDate
        ? apartmentDateDescriptions[col.key]
        : undefined;
      for (const name of descriptions
        ? [...col.names, ...descriptions]
        : col.names) {
        const reference = await vector(name);
        score = Math.max(
          score,
          similarity(v, reference),
          similarity(canonical, reference),
        );
      }
      scores.push({ key: col.key, score });
    }
    scores.sort((a, b) => b.score - a.score);
    const [top, second] = scores;
    if (!top) return;
    const margin = top.score - (second?.score ?? 0);
    const supported = table.columns.filter(
      (c) =>
        fitsMeaning(target, c.key, label) ||
        fitsMeaning(target, c.key, normalized),
    );
    // 两种证据一致时允许较小分差；首选错误或含多个业务含义仍需人工选列。
    const clear = supported.length === 1 && supported[0].key === top.key;
    return {
      ...top,
      target,
      margin,
      approved:
        clear &&
        top.score >= corroboratedMinimum &&
        margin >= corroboratedMargin,
    };
  }
  return async (query: Query) => {
    const id = JSON.stringify(query);
    if (results.has(id)) return results.get(id);
    const result = await rank(query);
    if (results.size >= 2048) results.clear();
    results.set(id, result);
    return result;
  };
}
