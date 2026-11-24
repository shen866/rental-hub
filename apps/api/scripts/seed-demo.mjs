/**
 * 演示数据种子脚本（需 API 服务运行中，默认 http://localhost:3006）。
 * 用法：SEED_PHONE=<管理员手机号> SEED_PASSWORD=<密码> node scripts/seed-demo.mjs
 */

const API_BASE = process.env.API_BASE ?? 'http://localhost:3006';
const PHONE = process.env.SEED_PHONE;
const PASSWORD = process.env.SEED_PASSWORD;

if (!PHONE || !PASSWORD) {
  console.error('请提供 SEED_PHONE / SEED_PASSWORD（初始化向导创建的管理员账号）');
  process.exit(1);
}

let token = '';

async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}/api/v1/staff${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(
      `${method} ${path} -> ${res.status}: ${JSON.stringify(json)}`,
    );
  }
  return json.data ?? json;
}

// ---------- 日期工具（UTC，与后端 dayjs.utc 对齐） ----------
const todayIso = () => new Date().toISOString().slice(0, 10);

function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + n, d));
  return date.toISOString().slice(0, 10);
}

function addDays(iso, n) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

async function step(label, fn) {
  try {
    const result = await fn();
    console.log(`✓ ${label}`);
    return result;
  } catch (error) {
    console.error(`✗ ${label}\n  ${error.message}`);
    throw error;
  }
}

/** 非关键步骤：失败仅告警不中断 */
async function softStep(label, fn) {
  try {
    const result = await fn();
    console.log(`✓ ${label}`);
    return result;
  } catch (error) {
    console.warn(`⚠ ${label}（跳过）：${error.message}`);
    return null;
  }
}

async function main() {
  const today = todayIso();

  // ---------- 登录 ----------
  const login = await step('登录', () =>
    api('/auth/login', 'POST', { phone: PHONE, password: PASSWORD }),
  );
  token = login.accessToken;

  // ---------- 房东 ----------
  const landlordWang = await step('创建房东：王建国', () =>
    api('/landlords', 'POST', {
      name: '王建国',
      phone: '13911110001',
      idNumber: '330106196901120317',
      bankName: '中国工商银行杭州文一支行',
      bankAccount: '6222021201005678901',
      note: '阳光花园业主',
    }),
  );
  const landlordLi = await step('创建房东：李秀兰', () =>
    api('/landlords', 'POST', {
      name: '李秀兰',
      phone: '13911110002',
      idNumber: '330105197503220628',
      bankName: '中国建设银行杭州拱墅支行',
      bankAccount: '6217001210034567892',
      note: '康桥丽景/青枫雅苑业主',
    }),
  );

  // ---------- 公寓与房间 ----------
  const mkRooms = (prefix, count, bedroomCount, area, floor, rent) =>
    Array.from({ length: count }, (_, i) => ({
      roomNo: `${prefix}${String(i + 1).padStart(2, '0')}`,
      bedroomCount,
      area,
      floor,
      targetRent: rent,
      furnishings: ['床', '衣柜', '书桌', '空调', '热水器', '洗衣机'],
    }));

  const aptSunshine = await step('创建公寓：阳光花园公寓', () =>
    api('/apartments', 'POST', {
      name: '阳光花园公寓',
      address: '杭州市西湖区文一西路 100 号',
      floors: 6,
    }),
  );
  const roomsSunshine = await step('阳光花园批量建房（8 间）', () =>
    api(`/apartments/${aptSunshine.id}/rooms/batch`, 'POST', {
      rooms: [
        ...mkRooms('1', 4, 1, 35, 1, 3800),
        ...mkRooms('2', 4, 2, 55, 2, 5200),
      ],
    }),
  );

  const aptKangqiao = await step('创建公寓：康桥丽景公寓', () =>
    api('/apartments', 'POST', {
      name: '康桥丽景公寓',
      address: '杭州市拱墅区康桥路 58 号',
      floors: 5,
    }),
  );
  const roomsKangqiao = await step('康桥丽景批量建房（5 间）', () =>
    api(`/apartments/${aptKangqiao.id}/rooms/batch`, 'POST', {
      rooms: mkRooms('1', 5, 1, 30, 1, 2900),
    }),
  );

  const aptQingfeng = await step('创建公寓：青枫雅苑', () =>
    api('/apartments', 'POST', {
      name: '青枫雅苑',
      address: '杭州市余杭区青枫街 9 号',
      floors: 3,
    }),
  );
  await step('青枫雅苑批量建房（3 间）', () =>
    api(`/apartments/${aptQingfeng.id}/rooms/batch`, 'POST', {
      rooms: mkRooms('1', 3, 1, 32, 1, 2600),
    }),
  );

  const room = (rooms, roomNo) => {
    const found = rooms.find((r) => r.roomNo === roomNo);
    if (!found) throw new Error(`房间 ${roomNo} 未找到`);
    return found;
  };

  // ---------- 拿房合同 ----------
  const mlStart = addMonths(today, -5);
  const masterLeaseSunshine = await step('签约拿房合同：阳光花园（抄表结算+免租期）', () =>
    api('/master-leases', 'POST', {
      apartmentId: aptSunshine.id,
      landlordId: landlordWang.id,
      startDate: mlStart,
      endDate: addMonths(mlStart, 60),
      rentCycle: 'MONTHLY',
      rentAmount: 60000,
      depositAmount: 120000,
      utilityBillingMode: 'METERED',
      waterUnitPrice: 4.2,
      powerUnitPrice: 1.0,
      freeRentDays: 30,
      rentStartDate: addDays(mlStart, 30),
      isDelivered: true,
      status: 'ACTIVE',
    }),
  );
  const masterLeaseKangqiao = await step('签约拿房合同：康桥丽景（房东直缴）', () =>
    api('/master-leases', 'POST', {
      apartmentId: aptKangqiao.id,
      landlordId: landlordLi.id,
      startDate: mlStart,
      endDate: addMonths(mlStart, 60),
      rentCycle: 'MONTHLY',
      rentAmount: 40000,
      depositAmount: 80000,
      utilityBillingMode: 'LANDLORD_BILL',
      isDelivered: true,
      status: 'ACTIVE',
    }),
  );
  await softStep('签约拿房合同：青枫雅苑（草稿）', () =>
    api('/master-leases', 'POST', {
      apartmentId: aptQingfeng.id,
      landlordId: landlordLi.id,
      startDate: addMonths(today, 1),
      endDate: addMonths(addMonths(today, 1), 60),
      rentCycle: 'MONTHLY',
      rentAmount: 28000,
      depositAmount: 56000,
      utilityBillingMode: 'METERED',
      waterUnitPrice: 4.0,
      powerUnitPrice: 1.0,
      status: 'DRAFT',
    }),
  );

  // ---------- 租客 ----------
  const tenantDefs = [
    ['陈晓雨', '13822220001'],
    ['张伟', '13822220002'],
    ['刘洋', '13822220003'],
    ['赵敏', '13822220004'],
    ['孙浩', '13822220005'],
    ['周婷', '13822220006'],
  ];
  const tenants = {};
  for (const [name, phone] of tenantDefs) {
    tenants[name] = await step(`创建租客：${name}`, () =>
      api('/tenants', 'POST', { name, phone, idNumber: `3301${phone}` }),
    );
  }

  // ---------- 租约 ----------
  const signLease = (label, body) => step(label, () => api('/leases', 'POST', body));

  // 场景 1：逾期重灾区（押金 + 4 期房租全部未付）
  const leaseChen = await signLease('签约（陈晓雨/阳光花园 201，4 个月前起租）', {
    roomId: room(roomsSunshine, '201').id,
    tenantId: tenants['陈晓雨'].id,
    startDate: addMonths(today, -4),
    endDate: addMonths(addMonths(today, -4), 12),
    rentCycle: 'MONTHLY',
    rentAmount: 3800,
    roomDepositAmount: 7600,
    keyDepositAmount: 200,
    waterUnitPrice: 4.2,
    powerUnitPrice: 1.0,
    initialWaterReading: 120,
    initialPowerReading: 3400,
    status: 'ACTIVE',
  });
  await step('为陈晓雨补生成历史账单（逾期场景）', () =>
    api('/bills/generate', 'POST', { leaseId: leaseChen.id }),
  );

  // 场景 2：正常租客（历史账单全部付清）
  const leaseZhang = await signLease('签约（张伟/阳光花园 202，2 个月前起租）', {
    roomId: room(roomsSunshine, '202').id,
    tenantId: tenants['张伟'].id,
    startDate: addMonths(today, -2),
    endDate: addMonths(addMonths(today, -2), 12),
    rentCycle: 'MONTHLY',
    rentAmount: 3800,
    roomDepositAmount: 7600,
    keyDepositAmount: 200,
    waterUnitPrice: 4.2,
    powerUnitPrice: 1.0,
    initialWaterReading: 150,
    initialPowerReading: 3600,
    status: 'ACTIVE',
  });
  await step('为张伟生成账单', () =>
    api('/bills/generate', 'POST', { leaseId: leaseZhang.id }),
  );
  await softStep('张伟补录水电读数并全额缴清（微信）', async () => {
    const bills = (await api('/bills?pageSize=1000')).items;
    const mine = bills.filter((b) => b.lease?.id === leaseZhang.id);
    // 按出账日期从旧到新为待抄表账单补读数（PENDING -> UNPAID）
    let prevWater = 150;
    let prevPower = 3600;
    const pending = mine
      .filter((b) => b.status === 'PENDING')
      .sort((a, b) => String(a.billingDate).localeCompare(String(b.billingDate)));
    for (const bill of pending) {
      const currentWater = prevWater + 15;
      const currentPower = prevPower + 180;
      await api(`/bills/${bill.id}/utility-reading`, 'POST', {
        previousWater: prevWater,
        currentWater,
        previousPower: prevPower,
        currentPower,
      });
      prevWater = currentWater;
      prevPower = currentPower;
    }
    // 租约级收款仅分摊 UNPAID 账单（押金 + 已出账租金）
    const total = mine
      .filter((b) => b.status === 'UNPAID')
      .reduce(
        (sum, b) => sum + Number(b.totalAmount) - Number(b.paidAmount ?? 0),
        0,
      );
    if (total > 0) {
      await api(`/leases/${leaseZhang.id}/payments`, 'POST', {
        amount: Math.round(total * 100) / 100,
        method: 'WECHAT',
        note: '演示数据：一次性缴清押金与房租',
      });
    }
  });

  // 场景 3：季付 + 部分收款 → 部分逾期；当前期账单录入水电读数
  const leaseLiuStart = addMonths(today, -4);
  const leaseLiu = await signLease('签约（刘洋/阳光花园 101，季付）', {
    roomId: room(roomsSunshine, '101').id,
    tenantId: tenants['刘洋'].id,
    startDate: leaseLiuStart,
    endDate: addMonths(leaseLiuStart, 12),
    rentCycle: 'QUARTERLY',
    rentAmount: 10800,
    roomDepositAmount: 21600,
    keyDepositAmount: 200,
    waterUnitPrice: 4.2,
    powerUnitPrice: 1.0,
    initialWaterReading: 100,
    initialPowerReading: 2800,
    status: 'ACTIVE',
  });
  await step('为刘洋生成账单', () =>
    api('/bills/generate', 'POST', { leaseId: leaseLiu.id }),
  );
  await softStep('刘洋首期部分收款 5000（银行转账）', async () => {
    const bills = (await api('/bills?pageSize=1000')).items;
    const first = bills.find(
      (b) => b.lease?.id === leaseLiu.id && b.dueDate?.slice(0, 10) === leaseLiuStart,
    );
    await api(`/bills/${first.id}/payments`, 'POST', {
      amount: 5000,
      method: 'BANK_TRANSFER',
      note: '演示数据：首期部分收款',
    });
  });
  await softStep('刘洋当前期账单录入水电读数', async () => {
    // 统一口径下缺读数不出单：先录季度止读读数，再重试出账补出当期账单
    await api('/meter-readings', 'POST', {
      roomId: room(roomsSunshine, '101').id,
      month: addMonths(today, -1).slice(0, 7),
      waterValue: 128,
      powerValue: 3560,
      note: '演示数据：季度止读',
    });
    await api('/bills/generate', 'POST', { leaseId: leaseLiu.id });
  });

  // 场景 4：上月起租、当期已付清 + 抄表读数记录
  const leaseZhaoStart = addMonths(today, -1);
  const leaseZhao = await signLease('签约（赵敏/康桥丽景 103）', {
    roomId: room(roomsKangqiao, '103').id,
    tenantId: tenants['赵敏'].id,
    startDate: leaseZhaoStart,
    endDate: addMonths(leaseZhaoStart, 12),
    rentCycle: 'MONTHLY',
    rentAmount: 2900,
    roomDepositAmount: 5800,
    keyDepositAmount: 100,
    waterUnitPrice: 4.0,
    powerUnitPrice: 1.0,
    initialWaterReading: 60,
    initialPowerReading: 1500,
    status: 'ACTIVE',
  });
  await step('为赵敏生成账单', () =>
    api('/bills/generate', 'POST', { leaseId: leaseZhao.id }),
  );
  await softStep('赵敏补录水电读数并全额缴清（现金）', async () => {
    const bills = (await api('/bills?pageSize=1000')).items;
    const mine = bills.filter((b) => b.lease?.id === leaseZhao.id);
    let prevWater = 60;
    let prevPower = 1500;
    const pending = mine
      .filter((b) => b.status === 'PENDING')
      .sort((a, b) => String(a.billingDate).localeCompare(String(b.billingDate)));
    for (const bill of pending) {
      const currentWater = prevWater + 12;
      const currentPower = prevPower + 160;
      await api(`/bills/${bill.id}/utility-reading`, 'POST', {
        previousWater: prevWater,
        currentWater,
        previousPower: prevPower,
        currentPower,
      });
      prevWater = currentWater;
      prevPower = currentPower;
    }
    const total = mine
      .filter((b) => b.status === 'UNPAID')
      .reduce(
        (sum, b) => sum + Number(b.totalAmount) - Number(b.paidAmount ?? 0),
        0,
      );
    if (total > 0) {
      await api(`/leases/${leaseZhao.id}/payments`, 'POST', {
        amount: Math.round(total * 100) / 100,
        method: 'CASH',
        note: '演示数据：押金+首期房租缴清',
      });
    }
  });
  await softStep('赵敏房间抄表（分表读数）', () =>
    api('/meter-readings', 'POST', {
      roomId: room(roomsKangqiao, '103').id,
      month: addDays(today, -3).slice(0, 7),
      waterValue: 71.5,
      powerValue: 1732,
      note: '例行抄表',
    }),
  );

  // 场景 5：草稿租约（不出账不占房）
  await signLease('签约草稿（孙浩/康桥丽景 101）', {
    roomId: room(roomsKangqiao, '101').id,
    tenantId: tenants['孙浩'].id,
    startDate: addMonths(today, 1),
    endDate: addMonths(addMonths(today, 1), 12),
    rentCycle: 'MONTHLY',
    rentAmount: 2900,
    roomDepositAmount: 5800,
    keyDepositAmount: 100,
    waterUnitPrice: 4.0,
    powerUnitPrice: 1.0,
    status: 'DRAFT',
  });

  // 场景 6：老租约 → 退租结算（生成验收单 + 结算单）
  const leaseZhouStart = addMonths(today, -6);
  const leaseZhou = await signLease('签约（周婷/阳光花园 203，6 个月前起租）', {
    roomId: room(roomsSunshine, '203').id,
    tenantId: tenants['周婷'].id,
    startDate: leaseZhouStart,
    endDate: addMonths(leaseZhouStart, 12),
    rentCycle: 'MONTHLY',
    rentAmount: 3800,
    roomDepositAmount: 7600,
    keyDepositAmount: 200,
    waterUnitPrice: 4.2,
    powerUnitPrice: 1.0,
    initialWaterReading: 95,
    initialPowerReading: 2600,
    status: 'ACTIVE',
  });
  await step('为周婷生成历史账单', () =>
    api('/bills/generate', 'POST', { leaseId: leaseZhou.id }),
  );
  const checkoutPlan = `/leases/${leaseZhou.id}/checkout-plan`;
  await step('登记周婷退租意向', () =>
    api(checkoutPlan, 'POST', {
      terminateDate: today,
      terminationReason: 'MUTUAL',
    }),
  );
  await step('周婷退租（含损坏扣款与终表读数）', () =>
    api(`${checkoutPlan}/settle`, 'POST', {
      inspectionNote: '租期满 6 个月提前退租，墙面轻微污损扣 300 元清理费',
      damageDeduction: 300,
      finalWaterReading: 135,
      finalPowerReading: 3100,
      refundMethod: 'WECHAT',
    }),
  );

  // ---------- 支出侧 ----------
  await softStep('阳光花园总表抄表（每月边界读数）', async () => {
    // 逐月递增读数，保证应付生成时水电可实算（month 为归属月份 YYYY-MM）
    const readings = [
      [addMonths(today, -5), 3000, 45000, '起租底数'],
      [addMonths(today, -4), 3120, 46775, '例行总表抄表'],
      [addMonths(today, -3), 3240, 48550, '例行总表抄表'],
      [addMonths(today, -2), 3360, 50325, '例行总表抄表'],
      [addMonths(today, -1), 3480, 52100, '例行总表抄表'],
      [today, 3600, 53875, '例行总表抄表'],
    ];
    for (const [readingDate, waterValue, powerValue, note] of readings) {
      await api(
        `/master-leases/${masterLeaseSunshine.id}/meter-readings`,
        'POST',
        {
          month: readingDate.slice(0, 7),
          waterValue,
          powerValue,
          note,
        },
      );
    }
  });
  await step('生成拿房应付（租金与水电分开成账）', () =>
    api('/expenses/generate', 'POST', {}),
  );

  const leaseExpenses = (masterLeaseIdSoFar, billKind, status) =>
    api('/expenses?pageSize=1000').then(({ items }) =>
      items
        .filter(
          (e) =>
            e.masterLease?.id === masterLeaseIdSoFar &&
            e.billKind === billKind &&
            e.status === status,
        )
        .sort((a, b) =>
          String(a.billingDate).localeCompare(String(b.billingDate)),
        ),
    );

  await softStep('康桥丽景录入房东水电账单', async () => {
    // 房东直缴：向 PENDING 的水电账单录入房东实报金额（租金账单不受影响）
    const target = (
      await leaseExpenses(masterLeaseKangqiao.id, 'UTILITY', 'PENDING')
    )[0];
    await api(`/expenses/${target.id}/utility-bill`, 'POST', {
      waterAmount: 860,
      powerAmount: 2160,
      note: '演示数据：7-8 月房东水电账单',
    });
  });
  await softStep('支付阳光花园最新一期房租（银行转账）', async () => {
    const rent = (await leaseExpenses(masterLeaseSunshine.id, 'RENT', 'UNPAID')).at(
      -1,
    );
    await api(`/expenses/${rent.id}/pay`, 'POST', {
      amount: Number(rent.totalAmount),
      method: 'BANK_TRANSFER',
      note: '演示数据：付当月房租',
    });
  });
  await softStep('支付阳光花园最新一期水电（银行转账）', async () => {
    const utility = (
      await leaseExpenses(masterLeaseSunshine.id, 'UTILITY', 'UNPAID')
    )
      .filter((e) => Number(e.totalAmount) > 0)
      .at(-1);
    await api(`/expenses/${utility.id}/pay`, 'POST', {
      amount: Number(utility.totalAmount),
      method: 'BANK_TRANSFER',
      note: '演示数据：付当月水电（与房租分开缴纳）',
    });
  });
  await softStep('支付康桥丽景一期房租（银行转账）', async () => {
    const target = (
      await leaseExpenses(masterLeaseKangqiao.id, 'RENT', 'UNPAID')
    )[0];
    await api(`/expenses/${target.id}/pay`, 'POST', {
      amount: Number(target.totalAmount),
      method: 'BANK_TRANSFER',
      note: '演示数据：付当月房租',
    });
  });

  // ---------- 汇总 ----------
  const summary = await step('读取逾期汇总', () => api('/bills/overdue-summary'));
  const checkouts = (await api('/checkouts?pageSize=1000')).items;
  console.log('\n========== 演示数据汇总 ==========');
  console.log(`逾期账单：${summary.totalCount} 张，逾期金额：¥${summary.totalAmount}`);
  console.log(`退房验收单：${checkouts.length} 份`);
  console.log('完成。');
}

main().catch((error) => {
  console.error('\n种子脚本失败，已中止：', error.message);
  process.exit(1);
});
