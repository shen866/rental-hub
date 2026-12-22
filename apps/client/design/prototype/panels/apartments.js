panels["archives"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>公寓管理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="adminPage">
<div class="aptSummary"><b>我的公寓</b><small>拥有 3 栋 · 加入 0 栋</small></div>
<div class="signPair">
<button type="button" data-do="newapt" class="primary labeledAction"><template data-icon="i16"></template><span>新建公寓</span></button>
<button type="button" data-do="invite" class="soft textAction"><span>加入公寓</span></button></div>
<div class="between sectionTitle"><h3>全部公寓</h3>
<button type="button" data-do="groups" class="link textAction"><span>管理组合</span></button></div>
<section class="card pad"><h3>公寓档案</h3>
<button type="button" data-do="apt:0" class="list"><span class="symbol"><template data-icon="i43"></template></span><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">所有者</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="apt:1" class="list"><span class="symbol"><template data-icon="i43"></template></span><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">所有者</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="apt:2" class="list"><span class="symbol"><template data-icon="i43"></template></span><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">所有者</span><span class="arrow"><template data-icon="i19"></template></span></button></section></div></div>`

panels["groups"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>管理公寓组合</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="choose:-1" class="list"><span class="symbol"><template data-icon="i48"></template></span><span class="grow"><b>全部公寓</b><small>3 栋 · 224 间</small></span><span class="tail"><template data-icon="i49"></template></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="editgroup:0" class="list"><span class="symbol"><template data-icon="i48"></template></span><span class="grow"><b>城南组</b><small>青禾里、云庭</small></span><span class="tail">编辑</span><span class="arrow"><template data-icon="i19"></template></span></button>
<div class="stack" style="margin-top:16px">
<button type="button" data-do="editgroup:new" class="primary wide labeledAction"><template data-icon="i16"></template><span>新建组合</span></button><small>组合只改变查看范围，同一栋公寓可加入多个组合。</small></div></div>`

panels["masters"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>拿房合同</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="masterDue" class="soft textAction"><span>到期看板</span></button></div>
<button type="button" data-do="master:0" class="list"><span class="grow"><b>青禾里</b><small>到期 2028-10-01</small></span><span class="tail">详情</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="master:1" class="list"><span class="grow"><b>云庭</b><small>到期 2029-01-31</small></span><span class="tail">详情</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="master:2" class="list"><span class="grow"><b>望江居</b><small>到期 2028-06-30</small></span><span class="tail">详情</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["newapt"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>新建公寓</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="adminPage">
<div class="signSteps"><span class="done">公寓信息</span><span class="">房间初始化</span></div>
<form id="entry" class="fields">
<section class="card fields"><h3>基本信息</h3><label>公寓名称<input name="name" type="text" value="" required="" maxlength="16" placeholder="例如：青禾里"></label><label>详细地址<input name="address" type="text" value="" required="" maxlength="60" placeholder="街道、门牌号"></label></section>
<section class="card fields"><h3>默认水电单价</h3>
<div class="signPair"><label>水费（元 / 吨）<input name="water" type="number" value="4.5" required="" min="0.01" step="0.01" max="9999999"></label><label>电费（元 / 度）<input name="power" type="number" value="0.85" required="" min="0.01" step="0.01" max="9999999"></label></div><small>新签租约自动带入，可单独调整。</small></section>
<section class="card fields"><h3>加入组合（可多选）</h3><label class="pick"><input type="checkbox" name="groups" value="0">城南组</label><small>不选组合时，仍可从全部公寓查看。</small></section>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">下一步 · 初始化房间</button></div></form></div></div>`

panels["invite"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>加入公寓</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择邀请</span><span class="">核对邀请</span></div>
<div class="body">
<div class="adminPage">
<div class="aptSummary"><b>我的邀请</b><small>使用受邀账号核对公寓和岗位</small></div>
<section class="card pad"><h3>待接受 · 1</h3>
<button type="button" data-do="inspectInvite" class="list"><span class="symbol"><template data-icon="i44"></template></span><span class="grow"><b>澄湾公寓</b><small>林悦邀请你加入 · 管理员</small></span><span class="tail">查看</span><span class="arrow"><template data-icon="i19"></template></span></button></section>
<div class="note">本地演示使用示例邀请，不会发送短信或连接真实账号。</div></div></div>`

panels["teamSelect"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>成员与岗位</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="adminPage">
<section class="card pad"><h3>选择公寓</h3>
<button type="button" data-do="staff:0" class="list"><span class="symbol"><template data-icon="i50"></template></span><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">200 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="staff:1" class="list"><span class="symbol"><template data-icon="i50"></template></span><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="staff:2" class="list"><span class="symbol"><template data-icon="i50"></template></span><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button></section></div></div>`

panels["manage"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>房间管理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="adminPage">
<section class="card pad"><h3>选择公寓</h3>
<button type="button" data-do="manageApt:0" class="list"><span class="symbol"><template data-icon="i51"></template></span><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">200 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="manageApt:1" class="list"><span class="symbol"><template data-icon="i51"></template></span><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="manageApt:2" class="list"><span class="symbol"><template data-icon="i51"></template></span><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button></section></div></div>`

panels["unitSelect"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>新增房间</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择公寓</span><span class="">设置房间</span></div>
<div class="body">
<div class="adminPage">
<section class="card pad"><h3>选择公寓</h3>
<button type="button" data-do="addroom:0" class="list"><span class="symbol"><template data-icon="i52"></template></span><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">200 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="addroom:1" class="list"><span class="symbol"><template data-icon="i52"></template></span><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="addroom:2" class="list"><span class="symbol"><template data-icon="i52"></template></span><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button></section></div></div>`

panels["work"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>工单处理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="newwork" class="soft labeledAction"><template data-icon="i16"></template><span>创建工单</span></button>
<button type="button" data-do="workLog" class="soft textAction"><span>工单历史</span></button></div>
<button type="button" data-do="work:0-1010" class="list"><span class="grow"><b>青禾里 · 1010</b><small>维修待处理 · 待指派</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="work:0-505" class="list"><span class="grow"><b>青禾里 · 505</b><small>维修待处理 · 待指派</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="work:0-108" class="list"><span class="grow"><b>青禾里 · 108</b><small>维修待处理 · 待指派</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="work:1-304" class="list"><span class="grow"><b>云庭 · 304</b><small>维修待处理 · 待指派</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["migrate"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>数据迁移</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择公寓</span><span class="">导入台账</span><span class="">匹配字段</span><span class="">核对数据</span></div>
<div class="body">
<div class="adminPage">
<section class="card pad"><h3>选择公寓</h3>
<button type="button" data-do="import:0" class="list"><span class="symbol"><template data-icon="i53"></template></span><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">200 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="import:1" class="list"><span class="symbol"><template data-icon="i53"></template></span><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="import:2" class="list"><span class="symbol"><template data-icon="i53"></template></span><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button></section></div></div>`
