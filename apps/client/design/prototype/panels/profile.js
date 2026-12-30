panels["security"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>账号与安全</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief team"><h2>管理员</h2><small>138****0001</small></div>
<button type="button" data-do="phoneChange" class="list"><span class="grow"><b>绑定或更换手机</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="password" class="list"><span class="grow"><b>修改演示密码</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="login" class="list"><span class="grow"><b>切换登录账号</b><small>示例账号 13800000001 · 演示密码 123456</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="register" class="list"><span class="grow"><b>注册演示账号</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="logout" class="list"><span class="grow"><b>退出登录</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["previewRole"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>岗位视角</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="note">在当前预览中按岗位过滤入口。可从工作台恢复全部权限。</div>
<button type="button" data-do="asRole:all" class="list"><span class="grow"><b>全部权限</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<section class="card pad"><h3>青禾里</h3>
<button type="button" data-do="asRole:0:0" class="list"><span class="grow"><b>管理员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计、成员管理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:0:1" class="list"><span class="grow"><b>运营专员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:0:2" class="list"><span class="grow"><b>维修人员</b><small>工单处理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></section>
<section class="card pad"><h3>云庭</h3>
<button type="button" data-do="asRole:1:0" class="list"><span class="grow"><b>管理员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计、成员管理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:1:1" class="list"><span class="grow"><b>运营专员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:1:2" class="list"><span class="grow"><b>维修人员</b><small>工单处理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></section>
<section class="card pad"><h3>望江居</h3>
<button type="button" data-do="asRole:2:0" class="list"><span class="grow"><b>管理员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计、成员管理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:2:1" class="list"><span class="grow"><b>运营专员</b><small>房源管理、招租办理、租约办理、登记收款、工单处理、经营统计</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="asRole:2:2" class="list"><span class="grow"><b>维修人员</b><small>工单处理</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></section></div>`

panels["system"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>系统管理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief team"><h2>管理员</h2><small>系统管理员</small></div>
<button type="button" data-do="users" class="list"><span class="grow"><b>系统用户</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sysrole" class="list"><span class="grow"><b>系统角色</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="adminTransfer" class="list"><span class="grow"><b>管理员交接</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="platformApts" class="list"><span class="grow"><b>平台公寓</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="quota" class="list"><span class="grow"><b>公寓配额</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="sms" class="list"><span class="grow"><b>短信设置</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="model" class="list"><span class="grow"><b>AI 模型与导入设置</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="audit" class="list"><span class="grow"><b>系统审计</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["audit"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>系统审计</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="note">当前预览中的操作与业务变更</div>
<div class="emptyState"><template data-icon="i54"></template>暂无办理记录</div></div>`

panels["users"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>系统用户</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="userEdit:new" class="soft labeledAction"><template data-icon="i16"></template><span>新建用户</span></button></div>
<button type="button" data-do="userEdit:0" class="list"><span class="grow"><b>管理员</b><small>138****0001</small></span><span class="tail">系统管理员</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="userEdit:1" class="list"><span class="grow"><b>示例用户</b><small>138****0002</small></span><span class="tail">审计员</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["platformApts"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>平台公寓</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="master:0" class="list"><span class="grow"><b>青禾里</b><small>南湖路 18 号</small></span><span class="tail">200 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="master:1" class="list"><span class="grow"><b>云庭</b><small>玉兰街 22 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="master:2" class="list"><span class="grow"><b>望江居</b><small>滨江路 56 号</small></span><span class="tail">12 间</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["quota"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>公寓配额</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields"><label>拥有公寓上限<input name="quota" type="number" value="5" required="" min="3" max="100"></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存</button></div></form></div>`

panels["inspectInvite"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>核对邀请</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="adminPage">
<div class="aptSummary"><b>澄湾公寓</b><small>松林路 36 号</small></div>
<section class="card infoRows">
<div class="reviewLine"><span>邀请人</span><b>林悦</b></div>
<div class="reviewLine"><span>主岗位</span><b>管理员</b></div>
<div class="reviewLine"><span>有效期至</span><b>2026-12-26</b></div></section>
<section class="card fields"><h3>获授权限</h3>
<div class="adminTags"><span>房源管理</span><span>招租办理</span><span>租约办理</span><span>登记收款</span><span>工单处理</span><span>经营统计</span><span>成员管理</span></div></section>
<form id="entry" class="fields"><label>邀请凭证<input name="code" type="text" value="" required="" placeholder="粘贴邀请凭证"></label>
<button type="button" data-do="fillDemo" class="link textAction"><span>填入示例凭证</span></button><small>加入后出现在全部公寓，不改变当前组合。</small>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">接受邀请</button></div></form></div></div>`

panels["account"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>个人账号</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields"><label>显示名称<input name="name" type="text" value="管理员" required="" maxlength="12"></label>
<div class="note">本地演示账号 · 3 栋公寓</div>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存</button></div></form>
<button type="button" data-do="newapt" class="list"><span class="symbol"><template data-icon="i107"></template></span><span class="grow"><b>新建公寓</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div>`
