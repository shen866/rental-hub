panels["tourRoom:0-303"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>看房信息</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief unit summaryHead"><div class="grow"><h2>青禾里 · 303</h2><small>一居室 · 30㎡ · 朝北</small></div>${summaryTools('房间', 'roomInfo:0-303', 'editroom:0-303')}</div>
<div class="between infoRow"><span class="muted">挂牌月租</span><b>¥2,300.00</b></div>
<div class="between infoRow"><span class="muted">房间状态</span><b>可出租</b></div>
<div class="aptActions">
<button type="button" data-do="visit:0-303" class=""><span class="symbol"><template data-icon="i21"></template></span><b>安排带看</b></button>
<button type="button" data-do="reserve:0-303" class=""><span class="symbol"><template data-icon="i25"></template></span><b>新增预订</b></button>
<button type="button" data-do="sign:0-303" class=""><span class="symbol"><template data-icon="i92"></template></span><b>直接签约</b></button></div>
<button type="button" data-do="visit:0-303:0" class="list"><span class="symbol"><template data-icon="i21"></template></span><span class="grow"><b>青禾里 · 303</b><small>吴晴 · 2026-12-19 15:00</small></span><span class="tail">带看</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["tourRoom:0-802"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>看房信息</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief unit summaryHead"><div class="grow"><h2>青禾里 · 802</h2><small>一居室 · 28㎡ · 朝西</small></div>${summaryTools('房间', 'roomInfo:0-802', 'editroom:0-802')}</div>
<div class="between infoRow"><span class="muted">挂牌月租</span><b>¥2,450.00</b></div>
<div class="between infoRow"><span class="muted">房间状态</span><b>12-22 到期</b></div>
<div class="note">实际腾房后才可预订和签约。</div>
<div class="aptActions">
<button type="button" data-do="visit:0-802" class=""><span class="symbol"><template data-icon="i21"></template></span><b>安排带看</b></button></div></div>`

panels["visit:0-303:0"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>带看详情</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="aptSummary leaseSummary prospectSummary">
 <div class="flex summaryHead"><span class="symbol"><template data-icon="i21"></template></span>
<div class="grow"><h3>吴晴 <span class="tag incoming">待带看</span></h3><small>青禾里 · 303</small></div>${summaryTools('带看', 'visitInfo:0-303:0', 'editVisit:0-303:0')}</div>
 <div class="between"><span>手机号</span><b>13900001000</b></div>
<div class="between"><span>带看时间</span><b>2026-12-19 15:00</b></div>
<div class="between"><span>带看地点</span><b>南湖路 18 号</b></div>
 <div class="between quote"><span>挂牌月租</span><b>¥2,300.00</b></div></div>
<div class="aptActions">
<button type="button" data-do="followVisit:0-303:0" class=""><span class="symbol"><template data-icon="i94"></template></span><b>带看跟进</b></button>
<button type="button" data-do="reserve:0-303:0" class=""><span class="symbol"><template data-icon="i25"></template></span><b>转为预订</b></button>
<button type="button" data-do="sign:0-303:0" class=""><span class="symbol"><template data-icon="i92"></template></span><b>直接签约</b></button>
<button type="button" data-do="room:0-303" class=""><span class="symbol"><template data-icon="i88"></template></span><b>房间详情</b></button>
<button type="button" data-do="cancelVisit:0-303:0" class=""><span class="symbol"><template data-icon="i49"></template></span><b>结束带看</b></button></div></div>`

panels["visit:0-303"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>安排带看</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields">
<div class="note">青禾里 · 303</div>
<div class="note">已约时段 · 12-19 15:00</div><label>意向租客<input name="name" type="text" value="" required=""></label><label>手机号<input name="phone" type="tel" value="" required="" pattern="1[0-9]{10}" maxlength="11" placeholder="11 位手机号" title="请输入 11 位手机号"></label>
<div class="scheduleField" role="group" aria-label="带看时间"><span>带看时间</span>
<div class="scheduleInputs"><input type="hidden" data-schedule="带看时间" name="time" value="2026-12-19T14:00" min="2026-12-19T00:00" required="">
<button type="button" data-schedule-part="date" aria-haspopup="dialog"><span>2026-12-19</span><template data-icon="i95"></template></button>
<button type="button" data-schedule-part="time" aria-haspopup="dialog"><span>14:00</span><template data-icon="i96"></template></button></div></div>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存安排</button></div></form></div>`

panels["editVisit:0-303:0"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>修改带看</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields">
<div class="note">青禾里 · 303</div><label>意向租客<input name="name" type="text" value="吴晴" required=""></label><label>手机号<input name="phone" type="tel" value="13900001000" required="" pattern="1[0-9]{10}" maxlength="11" placeholder="11 位手机号" title="请输入 11 位手机号"></label>
<div class="scheduleField" role="group" aria-label="带看时间"><span>带看时间</span>
<div class="scheduleInputs"><input type="hidden" data-schedule="带看时间" name="time" value="2026-12-19T15:00" min="2026-12-19T00:00" required="">
<button type="button" data-schedule-part="date" aria-haspopup="dialog"><span>2026-12-19</span><template data-icon="i95"></template></button>
<button type="button" data-schedule-part="time" aria-haspopup="dialog"><span>15:00</span><template data-icon="i96"></template></button></div></div>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存安排</button></div></form></div>`

panels["followVisit:0-303:0"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>带看跟进</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief prospect"><h2>吴晴</h2><small>青禾里 · 303</small></div>
<form id="entry" class="fields"><label>意向<select name="state" required=""><option value="有意向">有意向</option><option value="考虑中">考虑中</option><option value="无意向">无意向</option></select></label><label>反馈与后续安排（选填）<textarea name="note" maxlength="300" rows="2"></textarea></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存跟进</button></div></form></div>`

panels["booking:1-202"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>预订详情</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="aptSummary leaseSummary prospectSummary">
 <div class="flex summaryHead"><span class="symbol"><template data-icon="i25"></template></span>
<div class="grow"><h3>王宁 <span class="tag planned">已预订</span></h3><small>云庭 · 202</small></div>${summaryTools('预订', 'bookingInfo:1-202', 'editBooking:1-202')}</div>
 <div class="between"><span>手机号</span><b>13800002000</b></div>
<div class="between"><span>预计入住</span><b>2026-12-20</b></div>
<div class="between"><span>预订房型</span><b>一居室 · 28㎡ · 朝西</b></div>
<div class="between"><span>实收定金</span><b>¥0.00</b></div>
 <div class="between quote"><span>挂牌月租</span><b>¥2,200.00</b></div></div>
<div class="aptActions">
<button type="button" data-do="sign:1-202" class=""><span class="symbol"><template data-icon="i92"></template></span><b>办理签约</b></button>
<button type="button" data-do="room:1-202" class=""><span class="symbol"><template data-icon="i88"></template></span><b>房间详情</b></button>
<button type="button" data-do="cancelBook:1-202" class=""><span class="symbol"><template data-icon="i98"></template></span><b>取消预订</b></button>
<button type="button" data-do="lapse:1-202" class=""><span class="symbol"><template data-icon="i99"></template></span><b>到期处理</b></button>
<button type="button" data-do="records:1-202" class=""><span class="symbol"><template data-icon="i94"></template></span><b>办理记录</b></button></div></div>`

panels["editBooking:1-202"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>修改预订</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields">
<div class="taskPanel"><h3>云庭 · 202</h3>
<div class="reviewLine"><span>房型</span><b>一居室 · 28㎡ · 朝西</b></div>
<div class="reviewLine"><span>挂牌月租</span><b>¥2,200.00</b></div></div><label>联系人<input name="name" type="text" value="王宁" required=""></label><label>手机号<input name="phone" type="tel" value="13800002000" required="" pattern="1[0-9]{10}" maxlength="11" placeholder="11 位手机号" title="请输入 11 位手机号"></label><label>预计入住<input name="arrival" type="date" value="2026-12-20" required="" min="2026-12-19"></label>
<div class="between infoRow"><span class="muted">已收定金</span><b>¥0.00</b></div><label>预订备注（选填）<textarea name="note" maxlength="300" rows="2"></textarea></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存预订</button></div></form></div>`

panels["reserve:0-303"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>新增预订</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">预订信息</span><span class="">核对预订</span></div>
<div class="body">
<form id="entry" class="fields">
<div class="taskPanel"><h3>青禾里 · 303</h3>
<div class="reviewLine"><span>房型</span><b>一居室 · 30㎡ · 朝北</b></div>
<div class="reviewLine"><span>挂牌月租</span><b>¥2,300.00</b></div></div><label>联系人<input name="name" type="text" value="" required=""></label><label>手机号<input name="phone" type="tel" value="" required="" pattern="1[0-9]{10}" maxlength="11" placeholder="11 位手机号" title="请输入 11 位手机号"></label><label>预计入住<input name="arrival" type="date" value="2026-12-25" required="" min="2026-12-19"></label><label>应收定金（元）<input name="advance" type="number" value="0" required="" min="0" step="0.01" max="9999999"></label><label>预订备注（选填）<textarea name="note" maxlength="300" rows="2"></textarea></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">核对预订</button></div></form></div>`

panels["sign:0-303"] = `<form id="signForm" class="signFlow">
<div class="sheetHead between">
<button type="button" data-do="prevSign" class="round" aria-label="返回" title="返回"><template data-icon="i39"></template></button><h2>创建租约</h2>
<button type="button" data-do="exitSign" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
 <div class="signSteps"><span class="done">选择房间</span><span class="done" aria-current="step">租客与租期</span><span class="">租金与费用</span><span class="">核对签约</span></div>
 <div class="signBody ">
<div class="card signRoom between">
<div class="grow"><b>青禾里 · 303</b><small>一居室 · 30㎡ · 朝北</small></div></div>
<section class="card fields"><h3>租客信息</h3><label>租客姓名<input name="name" type="text" value="" required="" maxlength="32" autocomplete="off"></label><label>手机号<input name="phone" type="tel" value="" required="" pattern="1[0-9]{10}" maxlength="11" placeholder="11 位手机号" title="请输入 11 位手机号"></label></section>
<section class="card fields"><h3>租期</h3>
<div class="signPair"><label>起租日期<input name="start" type="date" value="2026-12-19" required="" min="2026-12-19"></label><label>租期（月）<input name="months" type="number" value="12" required="" min="1" step="1"></label></div><small id="endPreview">到期日 2027-12-18</small><label class="pick"><input type="checkbox" name="auto" value="1" checked="">到期转不定期</label></section></div>
<div class="signFoot">
<div id="signError" class="danger"></div>
<div class="between">
<div class="grow"><b>租期 12 个月</b><small>2027-12-18 到期</small></div>
<button type="submit" class="primary">下一步</button></div></div></form>`

sampleProfile('visitInfo:0-303:0', '带看详情', { 意向租客: '吴晴', 手机号: '13900001000', 房间: '青禾里 · 303', 带看时间: '2026-12-19 15:00', 地点: '南湖路 18 号' })
sampleProfile('bookingInfo:1-202', '预订详情', { 租客: '王宁', 手机号: '13800002000', 房间: '云庭 · 202', 预计入住: '2026-12-20', 实收定金: '¥0.00' })
