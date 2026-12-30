function invoiceCard(period, status, edit) {
  return `<div class="aptSummary invoiceSummary">
 <div class="flex summaryHead"><span class="symbol"><template data-icon="i22"></template></span>
<div class="grow"><h3>青禾里 · 1006 <span class="tag unsent">${status}</span></h3><small>王宁 · ${period}</small></div>${summaryTools('账单', 'invoiceInfo:0-1006', edit, '调整费用')}</div>
 <div style="margin-top:18px"><small>剩余应收</small><strong class="amountDue">¥2,950.00</strong></div>
 <div class="invoiceStats"><div><small>应收合计</small><b>¥2,950.00</b></div><div><small>已收款</small><b>¥0.00</b></div></div></div>
`
}

panels["invoice:0-1006"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>账单详情</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
${invoiceCard('12 月账单', '未发送', 'adjust:0-1006')}
<div class="aptActions">
<button type="button" data-do="pay:0-1006"><span class="symbol"><template data-icon="i106"></template></span><b>登记收款</b></button>
<button type="button" data-do="writeOff:0-1006"><span class="symbol"><template data-icon="i24"></template></span><b>核销尾款</b></button>
<button type="button" data-do="voidFee:0-1006"><span class="symbol"><template data-icon="i98"></template></span><b>作废费用</b></button>
<button type="button" data-do="records:0-1006"><span class="symbol"><template data-icon="i94"></template></span><b>变更记录</b></button></div>
<div class="between infoRow"><span class="muted">计费起始日</span><b>2026-12-01</b></div>
<div class="between infoRow"><span class="muted">原始费用</span><b>¥2,950.00</b></div>
<form id="entry" class="fields">
<div class="note">本地模拟发送给租客，不会发送真实消息。</div>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">确认发送账单</button></div></form></div>`

panels["pay:0-1006"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>登记收款</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
${invoiceCard('应收日 2026-12-01', '待收')}
<form id="entry" class="fields">
<label>本次收款<input name="amount" type="number" value="2950" required="" min="0.01" step="0.01" max="9999999"></label><label>收款方式<select name="channel" required=""><option value="银行转账">银行转账</option><option value="微信">微信</option><option value="支付宝">支付宝</option><option value="现金">现金</option></select></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">确认收款</button></div></form></div>`

panels["billFilter"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>账单筛选</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="clearFilter:billFilter" class="soft textAction"><span>重置</span></button></div>
<form id="entry" class="fields">
<div class="signPair"><label>起始日期<input name="from" type="date" value="2026-12-01" required=""></label><label>截止日期<input name="to" type="date" value="2026-12-19" required=""></label></div><label>账单范围<select name="kind" required=""><option value="全部">全部</option><option value="逾期">逾期</option><option value="已核销">已核销</option><option value="水电">水电</option><option value="保洁费">保洁费</option><option value="网络费">网络费</option><option value="门卡补办">门卡补办</option></select></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">应用筛选</button></div></form></div>`

panels["flowFilter"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>流水筛选</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="clearFilter:flowFilter" class="soft textAction"><span>重置</span></button></div>
<form id="entry" class="fields">
<div class="signPair"><label>起始日期<input name="from" type="date" value="2026-12-01" required=""></label><label>截止日期<input name="to" type="date" value="2026-12-19" required=""></label></div><label>收付方式<select name="channel" required=""><option value="全部">全部</option><option value="银行转账">银行转账</option><option value="微信">微信</option><option value="支付宝">支付宝</option><option value="现金">现金</option></select></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">应用筛选</button></div></form></div>`

panels["flowDetail:0"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>流水详情</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief fin"><h2>¥2,450.00</h2><small>1001 收款 · 转账</small></div>
<div class="between infoRow"><span class="muted">公寓</span><b>青禾里</b></div>
<div class="between infoRow"><span class="muted">发生日期</span><b>2026-12-19</b></div>
<button type="button" data-do="records:0-1001" class="list"><span class="grow"><b>关联办理记录</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["extraBonds"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>房东与钥匙押金</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<section class="card pad"><h3>付房东押金</h3>
<button type="button" data-do="ownerBond:0" class="list"><span class="grow"><b>青禾里</b></span><span class="tail">¥0.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="ownerBond:1" class="list"><span class="grow"><b>云庭</b></span><span class="tail">¥0.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="ownerBond:2" class="list"><span class="grow"><b>望江居</b></span><span class="tail">¥0.00</span><span class="arrow"><template data-icon="i19"></template></span></button></section>
<section class="card pad"><h3>持有钥匙押金</h3>
<div class="emptyState"><template data-icon="i54"></template>暂无记录</div></section></div>`

panels["bondLog"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>押金变动记录</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="emptyState"><template data-icon="i54"></template>暂无办理记录</div></div>`

panels["reportPast"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>历史月报</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="note">往期为原型示例数据，新建公寓不计入往期。</div>
<div class="brief fin"><h2>2026-11 · ¥171,740.00</h2><small>收入 ¥469,500.00 · 成本 ¥297,760.00</small></div>
<div class="brief fin"><h2>2026-10 · ¥169,880.00</h2><small>收入 ¥468,000.00 · 成本 ¥298,120.00</small></div>
<div class="brief fin"><h2>2026-09 · ¥168,020.00</h2><small>收入 ¥466,500.00 · 成本 ¥298,480.00</small></div></div>`

sampleProfile('invoiceInfo:0-1006', '账单明细', { 房间: '青禾里 · 1006', 租客: '王宁', 计费起始日: '2026-12-01', 原始费用: '¥2,950.00', 已收款: '¥0.00', 剩余应收: '¥2,950.00' })
sampleProfile('adjust:0-1006', '调整费用', { '调整后金额（元）': '2950.00', 调整原因: '' }, true)
