panels["hub"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>全部功能</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="directory">
<section style="--module-color:var(--apt)"><h3>公寓管理</h3>
<div class="hub card">
<button type="button" data-do="archives" class="directoryItem"><template data-icon="i55"></template><span>公寓档案</span></button>
<button type="button" data-do="groups" class="directoryItem"><template data-icon="i56"></template><span>公寓组合</span></button>
<button type="button" data-do="masters" class="directoryItem"><template data-icon="i57"></template><span>拿房合同</span></button>
<button type="button" data-do="newapt" class="directoryItem"><template data-icon="i58"></template><span>新建公寓</span></button>
<button type="button" data-do="invite" class="directoryItem"><template data-icon="i59"></template><span>加入公寓</span></button>
<button type="button" data-do="teamSelect" class="directoryItem"><template data-icon="i60"></template><span>成员与岗位</span></button></div></section>
<section style="--module-color:var(--unit)"><h3>房源与工单</h3>
<div class="hub card">
<button type="button" data-do="mode:0" class="directoryItem"><template data-icon="i26"></template><span>房间速览</span></button>
<button type="button" data-do="mode:1" class="directoryItem"><template data-icon="i61"></template><span>房源日历</span></button>
<button type="button" data-do="manage" class="directoryItem"><template data-icon="i62"></template><span>房间管理</span></button>
<button type="button" data-do="unitSelect" class="directoryItem"><template data-icon="i63"></template><span>新增房间</span></button>
<button type="button" data-do="work" class="directoryItem"><template data-icon="i64"></template><span>工单处理</span></button>
<button type="button" data-do="migrate" class="directoryItem"><template data-icon="i65"></template><span>数据迁移</span></button></div></section>
<section style="--module-color:var(--prospect)"><h3>招租</h3>
<div class="hub card">
<button type="button" data-do="visit" class="directoryItem"><template data-icon="i66"></template><span>安排带看</span></button>
<button type="button" data-do="reserve" class="directoryItem"><template data-icon="i67"></template><span>新增预订</span></button>
<button type="button" data-do="directSign" class="directoryItem"><template data-icon="i13"></template><span>直接签约</span></button></div></section>
<section style="--module-color:var(--lease)"><h3>租约服务</h3>
<div class="hub card">
<button type="button" data-do="tab:4" class="directoryItem"><template data-icon="i5"></template><span>租约</span></button>
<button type="button" data-do="checkout" class="directoryItem"><template data-icon="i68"></template><span>退房结算</span></button>
<button type="button" data-do="deposits" class="directoryItem"><template data-icon="i69"></template><span>押金台账</span></button>
<button type="button" data-do="people" class="directoryItem"><template data-icon="i70"></template><span>租客与房东</span></button>
<button type="button" data-do="archive" class="directoryItem"><template data-icon="i71"></template><span>办理记录</span></button>
<button type="button" data-do="handoverLog" class="directoryItem"><template data-icon="i72"></template><span>交接结算单</span></button></div></section>
<section style="--module-color:var(--fin)"><h3>账单与抄表</h3>
<div class="hub card">
<button type="button" data-do="tab:1" class="directoryItem"><template data-icon="i2"></template><span>账单收款</span></button>
<button type="button" data-do="charge" class="directoryItem"><template data-icon="i73"></template><span>临时收费</span></button>
<button type="button" data-do="failures" class="directoryItem"><template data-icon="i74"></template><span>出账异常</span></button>
<button type="button" data-do="read" class="directoryItem"><template data-icon="i14"></template><span>水电抄表</span></button>
<button type="button" data-do="meterLog" class="directoryItem"><template data-icon="i75"></template><span>抄表记录</span></button>
<button type="button" data-do="feeTypes" class="directoryItem"><template data-icon="i76"></template><span>费用类型</span></button></div></section>
<section style="--module-color:var(--dashboard)"><h3>收支与经营</h3>
<div class="hub card">
<button type="button" data-do="flows" class="directoryItem"><template data-icon="i77"></template><span>收支流水</span></button>
<button type="button" data-do="ledger" class="directoryItem"><template data-icon="i78"></template><span>经营明细</span></button>
<button type="button" data-do="expenses" class="directoryItem"><template data-icon="i79"></template><span>支出管理</span></button>
<button type="button" data-do="expense" class="directoryItem"><template data-icon="i80"></template><span>登记支出</span></button></div></section></div></div>`

panels["scope"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>切换公寓组合</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="portfolioList">
<button type="button" data-do="choose:-1" class="card portfolioOption" aria-pressed="true"><span class="symbol"><template data-icon="i55"></template></span><span class="grow"><b>全部公寓</b><small>3 栋 · 224 间房</small><small class="portfolioNames">青禾里、云庭、望江居</small></span><span class="portfolioMark"><template data-icon="i81"></template>当前</span></button>
<div class="between"><b>我的组合 · 1</b>
<button type="button" data-do="groups" class="link textAction"><span>管理组合</span></button></div>
<button type="button" data-do="choose:0" class="card portfolioOption" aria-pressed="false"><span class="symbol"><template data-icon="i56"></template></span><span class="grow"><b>城南组</b><small>2 栋 · 212 间房</small><small class="portfolioNames">青禾里、云庭</small></span></button>
<button type="button" data-do="editgroup:new" class="soft wide labeledAction"><template data-icon="i16"></template><span>新建组合</span></button></div></div>`

panels["collect"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>登记收款</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择账单</span><span class="">登记收款</span></div>
<div class="body">
<button type="button" data-do="pay:0-1006" class="list"><span class="grow"><b>青禾里 · 1006</b><small>王宁</small></span><span class="tail">¥2,950.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:0-812" class="list"><span class="grow"><b>青禾里 · 812</b><small>陈悦</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:0-401" class="list"><span class="grow"><b>青禾里 · 401</b><small>林宁</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:0-201" class="list"><span class="grow"><b>青禾里 · 201</b><small>林宁</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:0-103" class="list"><span class="grow"><b>青禾里 · 103</b><small>杨晨</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:1-302" class="list"><span class="grow"><b>云庭 · 302</b><small>许悦</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="pay:2-301" class="list"><span class="grow"><b>望江居 · 301</b><small>赵晨</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["urgent"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>7 天内到期或待退房</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="service:0-1005" class="list"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>青禾里 · 1005 · 赵川</b><small>2026-10-01 至 2026-12-25</small></span><span class="tail">即将到期</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="service:0-802" class="list"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>青禾里 · 802 · 许悦</b><small>2026-10-01 至 2026-12-22</small></span><span class="tail">即将到期</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="service:0-201" class="list"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>青禾里 · 201 · 林宁</b><small>2026-10-01 至 2026-12-20</small></span><span class="tail">待退房</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="service:0-103" class="list"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>青禾里 · 103 · 杨晨</b><small>2026-10-01 至 2026-12-26</small></span><span class="tail">即将到期</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="service:1-302" class="list"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>云庭 · 302 · 许悦</b><small>2026-10-01 至 2026-12-24</small></span><span class="tail">即将到期</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["visits"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>带看安排</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="visit" class="soft wide labeledAction"><template data-icon="i16"></template><span>安排带看</span></button>
<button type="button" data-do="visit:0-1009:2" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 1009</b><small>顾朗 · 2026-12-19 18:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-908:8" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 908</b><small>郑思琪 · 2026-12-21 15:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-819:10" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 819</b><small>唐嘉 · 2026-12-22 16:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-713:5" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 713</b><small>梁文博 · 2026-12-20 14:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-602:9" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 602</b><small>余可 · 2026-12-22 11:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-515:4" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 515</b><small>沈安 · 2026-12-20 11:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-407:11" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 407</b><small>江明远 · 2026-12-23 13:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-303:0" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 303</b><small>吴晴 · 2026-12-19 15:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-318:6" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 318</b><small>许曼 · 2026-12-20 17:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-204:3" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 204</b><small>罗雨桐 · 2026-12-20 09:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:0-116:7" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 116</b><small>邵凡 · 2026-12-21 10:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visit:2-101:1" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>望江居 · 101</b><small>方嘉宁 · 2026-12-19 16:30</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["more"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>更多办理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="grid" style="grid-template-columns:1fr 1fr;margin:10px 0 22px;gap:10px">
<button type="button" data-do="work" class="soft textAction"><span>工单处理</span></button>
<button type="button" data-do="reserve" class="soft labeledAction"><template data-icon="i16"></template><span>新增预订</span></button>
<button type="button" data-do="charge" class="soft labeledAction"><template data-icon="i16"></template><span>临时收费</span></button>
<button type="button" data-do="expense" class="soft labeledAction"><template data-icon="i16"></template><span>登记支出</span></button></div><h3>待办事务</h3>
<button type="button" data-do="failures" class="list"><span class="symbol"><template data-icon="i18"></template></span><span class="grow"><b>出账异常</b><small>检查并重试</small></span><span class="tail">1 笔</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="read" class="list"><span class="symbol"><template data-icon="i20"></template></span><span class="grow"><b>水电抄表</b><small>待录入读数</small></span><span class="tail">5 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="visits" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>带看安排</b><small>待跟进</small></span><span class="tail">12 项</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="tab:1" class="list"><span class="symbol"><template data-icon="i22"></template></span><span class="grow"><b>账单收款</b><small>7 笔待收</small></span><span class="tail">¥17,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="work" class="list"><span class="symbol"><template data-icon="i23"></template></span><span class="grow"><b>工单处理</b><small>维修与跟进</small></span><span class="tail">4 项</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="checkout" class="list"><span class="symbol"><template data-icon="i24"></template></span><span class="grow"><b>退房结算</b><small>计划退房</small></span><span class="tail">1 项</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="book" class="list"><span class="symbol"><template data-icon="i25"></template></span><span class="grow"><b>意向签约</b><small>已预订待签约</small></span><span class="tail">12 笔</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["book"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>意向签约</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="sign:0-1020" class="list"><span class="grow"><b>青禾里 · 1020</b><small>陈川</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-901" class="list"><span class="grow"><b>青禾里 · 901</b><small>赵宁</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-916" class="list"><span class="grow"><b>青禾里 · 916</b><small>陈宁</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-806" class="list"><span class="grow"><b>青禾里 · 806</b><small>王宁</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-704" class="list"><span class="grow"><b>青禾里 · 704</b><small>李琪</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-617" class="list"><span class="grow"><b>青禾里 · 617</b><small>林悦</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-520" class="list"><span class="grow"><b>青禾里 · 520</b><small>李川</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-311" class="list"><span class="grow"><b>青禾里 · 311</b><small>杨宁</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-219" class="list"><span class="grow"><b>青禾里 · 219</b><small>周琪</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:0-102" class="list"><span class="grow"><b>青禾里 · 102</b><small>王悦</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:1-202" class="list"><span class="grow"><b>云庭 · 202</b><small>王宁</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sign:2-203" class="list"><span class="grow"><b>望江居 · 203</b><small>周琪</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`
