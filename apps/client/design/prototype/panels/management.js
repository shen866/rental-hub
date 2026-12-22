panels["checkout"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>退房结算</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择租约</span><span class="">交接结算</span><span class="">核对结算</span></div>
<div class="body">
<div class="taskPicker leasePicker">
<div class="signFilters">
 <input id="leaseLookup" type="search" placeholder="租客、公寓或房号" aria-label="搜索租客、公寓或房号" value="">
 <select id="leaseApt" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select>
 <div class="filterChips checkoutRange" role="group" aria-label="计划退房日期">
<button type="button" data-range="0" aria-pressed="true">全部</button>
<button type="button" data-range="1" aria-pressed="false">今天</button>
<button type="button" data-range="2" aria-pressed="false">明天</button>
<button type="button" data-range="3" aria-pressed="false">近7天</button></div><small class="leaseMatches" aria-live="polite">可选租约 · 1 份</small></div>
 <div class="signBody signFloors leaseRows">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>1 份</small></div>
<div class="signRooms withDate">
<button type="button" class="leaseOption" data-contract="0" aria-pressed="false"><b>201</b><small>林宁</small><small>退房 2026-12-20</small></button></div></section></div></div></div>`

panels["deposits"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>押金台账</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="note">持有押金 ¥477,850.00 · 不计入经营收入</div>
<button type="button" data-do="extraBonds" class="list"><span class="grow"><b>房东与钥匙押金</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bondLog" class="list"><span class="grow"><b>押金变动记录</b></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<div class="signPair"><input id="findDeposit" type="search" placeholder="租客或房号" aria-label="查找押金"><select id="depositState" aria-label="押金状态"><option>全部状态</option><option>持有中</option><option>未收取</option><option>已退还</option></select></div>
<div id="depositRows">
<button type="button" data-do="bond:0-1001" class="list"><span class="grow"><b>青禾里 · 1001 · 林宁</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1002" class="list"><span class="grow"><b>青禾里 · 1002 · 许悦</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1004" class="list"><span class="grow"><b>青禾里 · 1004 · 陈琪</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1005" class="list"><span class="grow"><b>青禾里 · 1005 · 赵川</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1006" class="list"><span class="grow"><b>青禾里 · 1006 · 王宁</b><small>持有中</small></span><span class="tail">¥2,950.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1007" class="list"><span class="grow"><b>青禾里 · 1007 · 杨悦</b><small>持有中</small></span><span class="tail">¥3,050.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1008" class="list"><span class="grow"><b>青禾里 · 1008 · 李晨</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1011" class="list"><span class="grow"><b>青禾里 · 1011 · 周宁</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1012" class="list"><span class="grow"><b>青禾里 · 1012 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1013" class="list"><span class="grow"><b>青禾里 · 1013 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,950.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1014" class="list"><span class="grow"><b>青禾里 · 1014 · 王琪</b><small>持有中</small></span><span class="tail">¥3,050.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1015" class="list"><span class="grow"><b>青禾里 · 1015 · 杨川</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1016" class="list"><span class="grow"><b>青禾里 · 1016 · 李宁</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1017" class="list"><span class="grow"><b>青禾里 · 1017 · 林悦</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1018" class="list"><span class="grow"><b>青禾里 · 1018 · 许晨</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-1019" class="list"><span class="grow"><b>青禾里 · 1019 · 周琪</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-902" class="list"><span class="grow"><b>青禾里 · 902 · 王悦</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-903" class="list"><span class="grow"><b>青禾里 · 903 · 杨晨</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-904" class="list"><span class="grow"><b>青禾里 · 904 · 李琪</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-905" class="list"><span class="grow"><b>青禾里 · 905 · 林川</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-906" class="list"><span class="grow"><b>青禾里 · 906 · 许宁</b><small>持有中</small></span><span class="tail">¥2,900.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-907" class="list"><span class="grow"><b>青禾里 · 907 · 周悦</b><small>持有中</small></span><span class="tail">¥3,000.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-909" class="list"><span class="grow"><b>青禾里 · 909 · 赵琪</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-910" class="list"><span class="grow"><b>青禾里 · 910 · 王川</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-911" class="list"><span class="grow"><b>青禾里 · 911 · 杨宁</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-912" class="list"><span class="grow"><b>青禾里 · 912 · 李悦</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-913" class="list"><span class="grow"><b>青禾里 · 913 · 林晨</b><small>持有中</small></span><span class="tail">¥2,900.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-914" class="list"><span class="grow"><b>青禾里 · 914 · 许琪</b><small>持有中</small></span><span class="tail">¥3,000.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-915" class="list"><span class="grow"><b>青禾里 · 915 · 周川</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-917" class="list"><span class="grow"><b>青禾里 · 917 · 赵悦</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-918" class="list"><span class="grow"><b>青禾里 · 918 · 王晨</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-919" class="list"><span class="grow"><b>青禾里 · 919 · 杨琪</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-920" class="list"><span class="grow"><b>青禾里 · 920 · 李川</b><small>持有中</small></span><span class="tail">¥2,900.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-801" class="list"><span class="grow"><b>青禾里 · 801 · 林宁</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-802" class="list"><span class="grow"><b>青禾里 · 802 · 许悦</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-803" class="list"><span class="grow"><b>青禾里 · 803 · 周晨</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-804" class="list"><span class="grow"><b>青禾里 · 804 · 陈琪</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-805" class="list"><span class="grow"><b>青禾里 · 805 · 赵川</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-807" class="list"><span class="grow"><b>青禾里 · 807 · 杨悦</b><small>持有中</small></span><span class="tail">¥2,950.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-808" class="list"><span class="grow"><b>青禾里 · 808 · 李晨</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-809" class="list"><span class="grow"><b>青禾里 · 809 · 林琪</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-810" class="list"><span class="grow"><b>青禾里 · 810 · 许川</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-811" class="list"><span class="grow"><b>青禾里 · 811 · 周宁</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-812" class="list"><span class="grow"><b>青禾里 · 812 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-813" class="list"><span class="grow"><b>青禾里 · 813 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-814" class="list"><span class="grow"><b>青禾里 · 814 · 王琪</b><small>持有中</small></span><span class="tail">¥2,950.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-815" class="list"><span class="grow"><b>青禾里 · 815 · 杨川</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-816" class="list"><span class="grow"><b>青禾里 · 816 · 李宁</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-817" class="list"><span class="grow"><b>青禾里 · 817 · 林悦</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-818" class="list"><span class="grow"><b>青禾里 · 818 · 许晨</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-820" class="list"><span class="grow"><b>青禾里 · 820 · 陈川</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-701" class="list"><span class="grow"><b>青禾里 · 701 · 赵宁</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-702" class="list"><span class="grow"><b>青禾里 · 702 · 王悦</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-703" class="list"><span class="grow"><b>青禾里 · 703 · 杨晨</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-705" class="list"><span class="grow"><b>青禾里 · 705 · 林川</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-706" class="list"><span class="grow"><b>青禾里 · 706 · 许宁</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-707" class="list"><span class="grow"><b>青禾里 · 707 · 周悦</b><small>持有中</small></span><span class="tail">¥2,900.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-708" class="list"><span class="grow"><b>青禾里 · 708 · 陈晨</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-709" class="list"><span class="grow"><b>青禾里 · 709 · 赵琪</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-710" class="list"><span class="grow"><b>青禾里 · 710 · 王川</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-711" class="list"><span class="grow"><b>青禾里 · 711 · 杨宁</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-712" class="list"><span class="grow"><b>青禾里 · 712 · 李悦</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-715" class="list"><span class="grow"><b>青禾里 · 715 · 周川</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-716" class="list"><span class="grow"><b>青禾里 · 716 · 陈宁</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-717" class="list"><span class="grow"><b>青禾里 · 717 · 赵悦</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-718" class="list"><span class="grow"><b>青禾里 · 718 · 王晨</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-719" class="list"><span class="grow"><b>青禾里 · 719 · 杨琪</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-720" class="list"><span class="grow"><b>青禾里 · 720 · 李川</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-601" class="list"><span class="grow"><b>青禾里 · 601 · 林宁</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-603" class="list"><span class="grow"><b>青禾里 · 603 · 周晨</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-604" class="list"><span class="grow"><b>青禾里 · 604 · 陈琪</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-605" class="list"><span class="grow"><b>青禾里 · 605 · 赵川</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-606" class="list"><span class="grow"><b>青禾里 · 606 · 王宁</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-607" class="list"><span class="grow"><b>青禾里 · 607 · 杨悦</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-608" class="list"><span class="grow"><b>青禾里 · 608 · 李晨</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-610" class="list"><span class="grow"><b>青禾里 · 610 · 许川</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-611" class="list"><span class="grow"><b>青禾里 · 611 · 周宁</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-612" class="list"><span class="grow"><b>青禾里 · 612 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-613" class="list"><span class="grow"><b>青禾里 · 613 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-614" class="list"><span class="grow"><b>青禾里 · 614 · 王琪</b><small>持有中</small></span><span class="tail">¥2,850.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-615" class="list"><span class="grow"><b>青禾里 · 615 · 杨川</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-616" class="list"><span class="grow"><b>青禾里 · 616 · 李宁</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-618" class="list"><span class="grow"><b>青禾里 · 618 · 许晨</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-619" class="list"><span class="grow"><b>青禾里 · 619 · 周琪</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-620" class="list"><span class="grow"><b>青禾里 · 620 · 陈川</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-501" class="list"><span class="grow"><b>青禾里 · 501 · 赵宁</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-502" class="list"><span class="grow"><b>青禾里 · 502 · 王悦</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-503" class="list"><span class="grow"><b>青禾里 · 503 · 杨晨</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-504" class="list"><span class="grow"><b>青禾里 · 504 · 李琪</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-506" class="list"><span class="grow"><b>青禾里 · 506 · 许宁</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-507" class="list"><span class="grow"><b>青禾里 · 507 · 周悦</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-508" class="list"><span class="grow"><b>青禾里 · 508 · 陈晨</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-509" class="list"><span class="grow"><b>青禾里 · 509 · 赵琪</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-510" class="list"><span class="grow"><b>青禾里 · 510 · 王川</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-511" class="list"><span class="grow"><b>青禾里 · 511 · 杨宁</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-512" class="list"><span class="grow"><b>青禾里 · 512 · 李悦</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-513" class="list"><span class="grow"><b>青禾里 · 513 · 林晨</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-514" class="list"><span class="grow"><b>青禾里 · 514 · 许琪</b><small>持有中</small></span><span class="tail">¥2,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-516" class="list"><span class="grow"><b>青禾里 · 516 · 陈宁</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-517" class="list"><span class="grow"><b>青禾里 · 517 · 赵悦</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-518" class="list"><span class="grow"><b>青禾里 · 518 · 王晨</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-519" class="list"><span class="grow"><b>青禾里 · 519 · 杨琪</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-401" class="list"><span class="grow"><b>青禾里 · 401 · 林宁</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-402" class="list"><span class="grow"><b>青禾里 · 402 · 许悦</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-403" class="list"><span class="grow"><b>青禾里 · 403 · 周晨</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-404" class="list"><span class="grow"><b>青禾里 · 404 · 陈琪</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-405" class="list"><span class="grow"><b>青禾里 · 405 · 赵川</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-406" class="list"><span class="grow"><b>青禾里 · 406 · 王宁</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-408" class="list"><span class="grow"><b>青禾里 · 408 · 李晨</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-409" class="list"><span class="grow"><b>青禾里 · 409 · 林琪</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-410" class="list"><span class="grow"><b>青禾里 · 410 · 许川</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-411" class="list"><span class="grow"><b>青禾里 · 411 · 周宁</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-412" class="list"><span class="grow"><b>青禾里 · 412 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-413" class="list"><span class="grow"><b>青禾里 · 413 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-414" class="list"><span class="grow"><b>青禾里 · 414 · 王琪</b><small>持有中</small></span><span class="tail">¥2,750.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-415" class="list"><span class="grow"><b>青禾里 · 415 · 杨川</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-416" class="list"><span class="grow"><b>青禾里 · 416 · 李宁</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-417" class="list"><span class="grow"><b>青禾里 · 417 · 林悦</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-418" class="list"><span class="grow"><b>青禾里 · 418 · 许晨</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-419" class="list"><span class="grow"><b>青禾里 · 419 · 周琪</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-420" class="list"><span class="grow"><b>青禾里 · 420 · 陈川</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-301" class="list"><span class="grow"><b>青禾里 · 301 · 赵宁</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-302" class="list"><span class="grow"><b>青禾里 · 302 · 王悦</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-304" class="list"><span class="grow"><b>青禾里 · 304 · 李琪</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-305" class="list"><span class="grow"><b>青禾里 · 305 · 林川</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-306" class="list"><span class="grow"><b>青禾里 · 306 · 许宁</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-307" class="list"><span class="grow"><b>青禾里 · 307 · 周悦</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-308" class="list"><span class="grow"><b>青禾里 · 308 · 陈晨</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-309" class="list"><span class="grow"><b>青禾里 · 309 · 赵琪</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-310" class="list"><span class="grow"><b>青禾里 · 310 · 王川</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-313" class="list"><span class="grow"><b>青禾里 · 313 · 林晨</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-314" class="list"><span class="grow"><b>青禾里 · 314 · 许琪</b><small>持有中</small></span><span class="tail">¥2,700.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-315" class="list"><span class="grow"><b>青禾里 · 315 · 周川</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-316" class="list"><span class="grow"><b>青禾里 · 316 · 陈宁</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-317" class="list"><span class="grow"><b>青禾里 · 317 · 赵悦</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-319" class="list"><span class="grow"><b>青禾里 · 319 · 杨琪</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-320" class="list"><span class="grow"><b>青禾里 · 320 · 李川</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-201" class="list"><span class="grow"><b>青禾里 · 201 · 林宁</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-202" class="list"><span class="grow"><b>青禾里 · 202 · 许悦</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-203" class="list"><span class="grow"><b>青禾里 · 203 · 周晨</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-205" class="list"><span class="grow"><b>青禾里 · 205 · 赵川</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-206" class="list"><span class="grow"><b>青禾里 · 206 · 王宁</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-207" class="list"><span class="grow"><b>青禾里 · 207 · 杨悦</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-208" class="list"><span class="grow"><b>青禾里 · 208 · 李晨</b><small>持有中</small></span><span class="tail">¥2,050.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-209" class="list"><span class="grow"><b>青禾里 · 209 · 林琪</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-210" class="list"><span class="grow"><b>青禾里 · 210 · 许川</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-211" class="list"><span class="grow"><b>青禾里 · 211 · 周宁</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-212" class="list"><span class="grow"><b>青禾里 · 212 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,450.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-213" class="list"><span class="grow"><b>青禾里 · 213 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-214" class="list"><span class="grow"><b>青禾里 · 214 · 王琪</b><small>持有中</small></span><span class="tail">¥2,650.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-215" class="list"><span class="grow"><b>青禾里 · 215 · 杨川</b><small>持有中</small></span><span class="tail">¥2,050.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-216" class="list"><span class="grow"><b>青禾里 · 216 · 李宁</b><small>持有中</small></span><span class="tail">¥2,150.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-217" class="list"><span class="grow"><b>青禾里 · 217 · 林悦</b><small>持有中</small></span><span class="tail">¥2,250.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-218" class="list"><span class="grow"><b>青禾里 · 218 · 许晨</b><small>持有中</small></span><span class="tail">¥2,350.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-220" class="list"><span class="grow"><b>青禾里 · 220 · 陈川</b><small>持有中</small></span><span class="tail">¥2,550.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-101" class="list"><span class="grow"><b>青禾里 · 101 · 赵宁</b><small>持有中</small></span><span class="tail">¥2,000.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-103" class="list"><span class="grow"><b>青禾里 · 103 · 杨晨</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-104" class="list"><span class="grow"><b>青禾里 · 104 · 李琪</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-105" class="list"><span class="grow"><b>青禾里 · 105 · 林川</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-106" class="list"><span class="grow"><b>青禾里 · 106 · 许宁</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-107" class="list"><span class="grow"><b>青禾里 · 107 · 周悦</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-109" class="list"><span class="grow"><b>青禾里 · 109 · 赵琪</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-110" class="list"><span class="grow"><b>青禾里 · 110 · 王川</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-111" class="list"><span class="grow"><b>青禾里 · 111 · 杨宁</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-112" class="list"><span class="grow"><b>青禾里 · 112 · 李悦</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-113" class="list"><span class="grow"><b>青禾里 · 113 · 林晨</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-114" class="list"><span class="grow"><b>青禾里 · 114 · 许琪</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-115" class="list"><span class="grow"><b>青禾里 · 115 · 周川</b><small>持有中</small></span><span class="tail">¥2,000.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-117" class="list"><span class="grow"><b>青禾里 · 117 · 赵悦</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-118" class="list"><span class="grow"><b>青禾里 · 118 · 王晨</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-119" class="list"><span class="grow"><b>青禾里 · 119 · 杨琪</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:0-120" class="list"><span class="grow"><b>青禾里 · 120 · 李川</b><small>持有中</small></span><span class="tail">¥2,500.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-301" class="list"><span class="grow"><b>云庭 · 301 · 林宁</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-302" class="list"><span class="grow"><b>云庭 · 302 · 许悦</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-303" class="list"><span class="grow"><b>云庭 · 303 · 周晨</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-201" class="list"><span class="grow"><b>云庭 · 201 · 赵川</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-203" class="list"><span class="grow"><b>云庭 · 203 · 杨悦</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-204" class="list"><span class="grow"><b>云庭 · 204 · 李晨</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-101" class="list"><span class="grow"><b>云庭 · 101 · 林琪</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-102" class="list"><span class="grow"><b>云庭 · 102 · 许川</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-103" class="list"><span class="grow"><b>云庭 · 103 · 周宁</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:1-104" class="list"><span class="grow"><b>云庭 · 104 · 陈悦</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-301" class="list"><span class="grow"><b>望江居 · 301 · 赵晨</b><small>持有中</small></span><span class="tail">¥2,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-302" class="list"><span class="grow"><b>望江居 · 302 · 王琪</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-303" class="list"><span class="grow"><b>望江居 · 303 · 杨川</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-304" class="list"><span class="grow"><b>望江居 · 304 · 李宁</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-201" class="list"><span class="grow"><b>望江居 · 201 · 林悦</b><small>持有中</small></span><span class="tail">¥2,100.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-202" class="list"><span class="grow"><b>望江居 · 202 · 许晨</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-204" class="list"><span class="grow"><b>望江居 · 204 · 陈川</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-102" class="list"><span class="grow"><b>望江居 · 102 · 王悦</b><small>持有中</small></span><span class="tail">¥2,200.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-103" class="list"><span class="grow"><b>望江居 · 103 · 杨晨</b><small>持有中</small></span><span class="tail">¥2,300.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="bond:2-104" class="list"><span class="grow"><b>望江居 · 104 · 李琪</b><small>持有中</small></span><span class="tail">¥2,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button></div></div>`

panels["people"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>租客与房东</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="contactControls"><input type="search" id="personSearch" placeholder="姓名、电话或房号"></div>
<div id="personRows">
<button type="button" data-do="person:0" class="list"><span class="grow"><b>林女士</b><small>房东 · 青禾里</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1" class="list"><span class="grow"><b>林女士</b><small>房东 · 云庭</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2" class="list"><span class="grow"><b>林女士</b><small>房东 · 望江居</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1001" class="list"><span class="grow"><b>林宁</b><small>租客 · 青禾里 · 1001</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1002" class="list"><span class="grow"><b>许悦</b><small>租客 · 青禾里 · 1002</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1004" class="list"><span class="grow"><b>陈琪</b><small>租客 · 青禾里 · 1004</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1005" class="list"><span class="grow"><b>赵川</b><small>租客 · 青禾里 · 1005</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1006" class="list"><span class="grow"><b>王宁</b><small>租客 · 青禾里 · 1006</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1007" class="list"><span class="grow"><b>杨悦</b><small>租客 · 青禾里 · 1007</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1008" class="list"><span class="grow"><b>李晨</b><small>租客 · 青禾里 · 1008</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1011" class="list"><span class="grow"><b>周宁</b><small>租客 · 青禾里 · 1011</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1012" class="list"><span class="grow"><b>陈悦</b><small>租客 · 青禾里 · 1012</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1013" class="list"><span class="grow"><b>赵晨</b><small>租客 · 青禾里 · 1013</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1014" class="list"><span class="grow"><b>王琪</b><small>租客 · 青禾里 · 1014</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1015" class="list"><span class="grow"><b>杨川</b><small>租客 · 青禾里 · 1015</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1016" class="list"><span class="grow"><b>李宁</b><small>租客 · 青禾里 · 1016</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1017" class="list"><span class="grow"><b>林悦</b><small>租客 · 青禾里 · 1017</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1018" class="list"><span class="grow"><b>许晨</b><small>租客 · 青禾里 · 1018</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-1019" class="list"><span class="grow"><b>周琪</b><small>租客 · 青禾里 · 1019</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-902" class="list"><span class="grow"><b>王悦</b><small>租客 · 青禾里 · 902</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-903" class="list"><span class="grow"><b>杨晨</b><small>租客 · 青禾里 · 903</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-904" class="list"><span class="grow"><b>李琪</b><small>租客 · 青禾里 · 904</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-905" class="list"><span class="grow"><b>林川</b><small>租客 · 青禾里 · 905</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-906" class="list"><span class="grow"><b>许宁</b><small>租客 · 青禾里 · 906</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-907" class="list"><span class="grow"><b>周悦</b><small>租客 · 青禾里 · 907</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-909" class="list"><span class="grow"><b>赵琪</b><small>租客 · 青禾里 · 909</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-910" class="list"><span class="grow"><b>王川</b><small>租客 · 青禾里 · 910</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-911" class="list"><span class="grow"><b>杨宁</b><small>租客 · 青禾里 · 911</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-912" class="list"><span class="grow"><b>李悦</b><small>租客 · 青禾里 · 912</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-913" class="list"><span class="grow"><b>林晨</b><small>租客 · 青禾里 · 913</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-914" class="list"><span class="grow"><b>许琪</b><small>租客 · 青禾里 · 914</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-915" class="list"><span class="grow"><b>周川</b><small>租客 · 青禾里 · 915</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-917" class="list"><span class="grow"><b>赵悦</b><small>租客 · 青禾里 · 917</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-918" class="list"><span class="grow"><b>王晨</b><small>租客 · 青禾里 · 918</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-919" class="list"><span class="grow"><b>杨琪</b><small>租客 · 青禾里 · 919</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-920" class="list"><span class="grow"><b>李川</b><small>租客 · 青禾里 · 920</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-801" class="list"><span class="grow"><b>林宁</b><small>租客 · 青禾里 · 801</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-802" class="list"><span class="grow"><b>许悦</b><small>租客 · 青禾里 · 802</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-803" class="list"><span class="grow"><b>周晨</b><small>租客 · 青禾里 · 803</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-804" class="list"><span class="grow"><b>陈琪</b><small>租客 · 青禾里 · 804</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-805" class="list"><span class="grow"><b>赵川</b><small>租客 · 青禾里 · 805</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-807" class="list"><span class="grow"><b>杨悦</b><small>租客 · 青禾里 · 807</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-808" class="list"><span class="grow"><b>李晨</b><small>租客 · 青禾里 · 808</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-809" class="list"><span class="grow"><b>林琪</b><small>租客 · 青禾里 · 809</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-810" class="list"><span class="grow"><b>许川</b><small>租客 · 青禾里 · 810</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-811" class="list"><span class="grow"><b>周宁</b><small>租客 · 青禾里 · 811</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-812" class="list"><span class="grow"><b>陈悦</b><small>租客 · 青禾里 · 812</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-813" class="list"><span class="grow"><b>赵晨</b><small>租客 · 青禾里 · 813</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-814" class="list"><span class="grow"><b>王琪</b><small>租客 · 青禾里 · 814</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-815" class="list"><span class="grow"><b>杨川</b><small>租客 · 青禾里 · 815</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-816" class="list"><span class="grow"><b>李宁</b><small>租客 · 青禾里 · 816</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-817" class="list"><span class="grow"><b>林悦</b><small>租客 · 青禾里 · 817</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-818" class="list"><span class="grow"><b>许晨</b><small>租客 · 青禾里 · 818</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-820" class="list"><span class="grow"><b>陈川</b><small>租客 · 青禾里 · 820</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-701" class="list"><span class="grow"><b>赵宁</b><small>租客 · 青禾里 · 701</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-702" class="list"><span class="grow"><b>王悦</b><small>租客 · 青禾里 · 702</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-703" class="list"><span class="grow"><b>杨晨</b><small>租客 · 青禾里 · 703</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-705" class="list"><span class="grow"><b>林川</b><small>租客 · 青禾里 · 705</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-706" class="list"><span class="grow"><b>许宁</b><small>租客 · 青禾里 · 706</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-707" class="list"><span class="grow"><b>周悦</b><small>租客 · 青禾里 · 707</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-708" class="list"><span class="grow"><b>陈晨</b><small>租客 · 青禾里 · 708</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-709" class="list"><span class="grow"><b>赵琪</b><small>租客 · 青禾里 · 709</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-710" class="list"><span class="grow"><b>王川</b><small>租客 · 青禾里 · 710</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-711" class="list"><span class="grow"><b>杨宁</b><small>租客 · 青禾里 · 711</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-712" class="list"><span class="grow"><b>李悦</b><small>租客 · 青禾里 · 712</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-715" class="list"><span class="grow"><b>周川</b><small>租客 · 青禾里 · 715</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-716" class="list"><span class="grow"><b>陈宁</b><small>租客 · 青禾里 · 716</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-717" class="list"><span class="grow"><b>赵悦</b><small>租客 · 青禾里 · 717</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-718" class="list"><span class="grow"><b>王晨</b><small>租客 · 青禾里 · 718</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-719" class="list"><span class="grow"><b>杨琪</b><small>租客 · 青禾里 · 719</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-720" class="list"><span class="grow"><b>李川</b><small>租客 · 青禾里 · 720</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-601" class="list"><span class="grow"><b>林宁</b><small>租客 · 青禾里 · 601</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-603" class="list"><span class="grow"><b>周晨</b><small>租客 · 青禾里 · 603</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-604" class="list"><span class="grow"><b>陈琪</b><small>租客 · 青禾里 · 604</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-605" class="list"><span class="grow"><b>赵川</b><small>租客 · 青禾里 · 605</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-606" class="list"><span class="grow"><b>王宁</b><small>租客 · 青禾里 · 606</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-607" class="list"><span class="grow"><b>杨悦</b><small>租客 · 青禾里 · 607</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-608" class="list"><span class="grow"><b>李晨</b><small>租客 · 青禾里 · 608</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-610" class="list"><span class="grow"><b>许川</b><small>租客 · 青禾里 · 610</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-611" class="list"><span class="grow"><b>周宁</b><small>租客 · 青禾里 · 611</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-612" class="list"><span class="grow"><b>陈悦</b><small>租客 · 青禾里 · 612</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-613" class="list"><span class="grow"><b>赵晨</b><small>租客 · 青禾里 · 613</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-614" class="list"><span class="grow"><b>王琪</b><small>租客 · 青禾里 · 614</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-615" class="list"><span class="grow"><b>杨川</b><small>租客 · 青禾里 · 615</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-616" class="list"><span class="grow"><b>李宁</b><small>租客 · 青禾里 · 616</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-618" class="list"><span class="grow"><b>许晨</b><small>租客 · 青禾里 · 618</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-619" class="list"><span class="grow"><b>周琪</b><small>租客 · 青禾里 · 619</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-620" class="list"><span class="grow"><b>陈川</b><small>租客 · 青禾里 · 620</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-501" class="list"><span class="grow"><b>赵宁</b><small>租客 · 青禾里 · 501</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-502" class="list"><span class="grow"><b>王悦</b><small>租客 · 青禾里 · 502</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-503" class="list"><span class="grow"><b>杨晨</b><small>租客 · 青禾里 · 503</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-504" class="list"><span class="grow"><b>李琪</b><small>租客 · 青禾里 · 504</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-506" class="list"><span class="grow"><b>许宁</b><small>租客 · 青禾里 · 506</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-507" class="list"><span class="grow"><b>周悦</b><small>租客 · 青禾里 · 507</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-508" class="list"><span class="grow"><b>陈晨</b><small>租客 · 青禾里 · 508</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-509" class="list"><span class="grow"><b>赵琪</b><small>租客 · 青禾里 · 509</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-510" class="list"><span class="grow"><b>王川</b><small>租客 · 青禾里 · 510</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-511" class="list"><span class="grow"><b>杨宁</b><small>租客 · 青禾里 · 511</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-512" class="list"><span class="grow"><b>李悦</b><small>租客 · 青禾里 · 512</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-513" class="list"><span class="grow"><b>林晨</b><small>租客 · 青禾里 · 513</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-514" class="list"><span class="grow"><b>许琪</b><small>租客 · 青禾里 · 514</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-516" class="list"><span class="grow"><b>陈宁</b><small>租客 · 青禾里 · 516</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-517" class="list"><span class="grow"><b>赵悦</b><small>租客 · 青禾里 · 517</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-518" class="list"><span class="grow"><b>王晨</b><small>租客 · 青禾里 · 518</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-519" class="list"><span class="grow"><b>杨琪</b><small>租客 · 青禾里 · 519</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-401" class="list"><span class="grow"><b>林宁</b><small>租客 · 青禾里 · 401</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-402" class="list"><span class="grow"><b>许悦</b><small>租客 · 青禾里 · 402</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-403" class="list"><span class="grow"><b>周晨</b><small>租客 · 青禾里 · 403</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-404" class="list"><span class="grow"><b>陈琪</b><small>租客 · 青禾里 · 404</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-405" class="list"><span class="grow"><b>赵川</b><small>租客 · 青禾里 · 405</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-406" class="list"><span class="grow"><b>王宁</b><small>租客 · 青禾里 · 406</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-408" class="list"><span class="grow"><b>李晨</b><small>租客 · 青禾里 · 408</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-409" class="list"><span class="grow"><b>林琪</b><small>租客 · 青禾里 · 409</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-410" class="list"><span class="grow"><b>许川</b><small>租客 · 青禾里 · 410</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-411" class="list"><span class="grow"><b>周宁</b><small>租客 · 青禾里 · 411</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-412" class="list"><span class="grow"><b>陈悦</b><small>租客 · 青禾里 · 412</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-413" class="list"><span class="grow"><b>赵晨</b><small>租客 · 青禾里 · 413</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-414" class="list"><span class="grow"><b>王琪</b><small>租客 · 青禾里 · 414</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-415" class="list"><span class="grow"><b>杨川</b><small>租客 · 青禾里 · 415</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-416" class="list"><span class="grow"><b>李宁</b><small>租客 · 青禾里 · 416</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-417" class="list"><span class="grow"><b>林悦</b><small>租客 · 青禾里 · 417</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-418" class="list"><span class="grow"><b>许晨</b><small>租客 · 青禾里 · 418</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-419" class="list"><span class="grow"><b>周琪</b><small>租客 · 青禾里 · 419</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-420" class="list"><span class="grow"><b>陈川</b><small>租客 · 青禾里 · 420</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-301" class="list"><span class="grow"><b>赵宁</b><small>租客 · 青禾里 · 301</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-302" class="list"><span class="grow"><b>王悦</b><small>租客 · 青禾里 · 302</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-304" class="list"><span class="grow"><b>李琪</b><small>租客 · 青禾里 · 304</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-305" class="list"><span class="grow"><b>林川</b><small>租客 · 青禾里 · 305</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-306" class="list"><span class="grow"><b>许宁</b><small>租客 · 青禾里 · 306</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-307" class="list"><span class="grow"><b>周悦</b><small>租客 · 青禾里 · 307</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-308" class="list"><span class="grow"><b>陈晨</b><small>租客 · 青禾里 · 308</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-309" class="list"><span class="grow"><b>赵琪</b><small>租客 · 青禾里 · 309</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-310" class="list"><span class="grow"><b>王川</b><small>租客 · 青禾里 · 310</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-313" class="list"><span class="grow"><b>林晨</b><small>租客 · 青禾里 · 313</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-314" class="list"><span class="grow"><b>许琪</b><small>租客 · 青禾里 · 314</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-315" class="list"><span class="grow"><b>周川</b><small>租客 · 青禾里 · 315</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-316" class="list"><span class="grow"><b>陈宁</b><small>租客 · 青禾里 · 316</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-317" class="list"><span class="grow"><b>赵悦</b><small>租客 · 青禾里 · 317</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-319" class="list"><span class="grow"><b>杨琪</b><small>租客 · 青禾里 · 319</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-320" class="list"><span class="grow"><b>李川</b><small>租客 · 青禾里 · 320</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-201" class="list"><span class="grow"><b>林宁</b><small>租客 · 青禾里 · 201</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-202" class="list"><span class="grow"><b>许悦</b><small>租客 · 青禾里 · 202</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-203" class="list"><span class="grow"><b>周晨</b><small>租客 · 青禾里 · 203</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-205" class="list"><span class="grow"><b>赵川</b><small>租客 · 青禾里 · 205</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-206" class="list"><span class="grow"><b>王宁</b><small>租客 · 青禾里 · 206</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-207" class="list"><span class="grow"><b>杨悦</b><small>租客 · 青禾里 · 207</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-208" class="list"><span class="grow"><b>李晨</b><small>租客 · 青禾里 · 208</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-209" class="list"><span class="grow"><b>林琪</b><small>租客 · 青禾里 · 209</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-210" class="list"><span class="grow"><b>许川</b><small>租客 · 青禾里 · 210</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-211" class="list"><span class="grow"><b>周宁</b><small>租客 · 青禾里 · 211</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-212" class="list"><span class="grow"><b>陈悦</b><small>租客 · 青禾里 · 212</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-213" class="list"><span class="grow"><b>赵晨</b><small>租客 · 青禾里 · 213</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-214" class="list"><span class="grow"><b>王琪</b><small>租客 · 青禾里 · 214</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-215" class="list"><span class="grow"><b>杨川</b><small>租客 · 青禾里 · 215</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-216" class="list"><span class="grow"><b>李宁</b><small>租客 · 青禾里 · 216</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-217" class="list"><span class="grow"><b>林悦</b><small>租客 · 青禾里 · 217</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-218" class="list"><span class="grow"><b>许晨</b><small>租客 · 青禾里 · 218</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-220" class="list"><span class="grow"><b>陈川</b><small>租客 · 青禾里 · 220</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-101" class="list"><span class="grow"><b>赵宁</b><small>租客 · 青禾里 · 101</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-103" class="list"><span class="grow"><b>杨晨</b><small>租客 · 青禾里 · 103</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-104" class="list"><span class="grow"><b>李琪</b><small>租客 · 青禾里 · 104</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-105" class="list"><span class="grow"><b>林川</b><small>租客 · 青禾里 · 105</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-106" class="list"><span class="grow"><b>许宁</b><small>租客 · 青禾里 · 106</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-107" class="list"><span class="grow"><b>周悦</b><small>租客 · 青禾里 · 107</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-109" class="list"><span class="grow"><b>赵琪</b><small>租客 · 青禾里 · 109</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-110" class="list"><span class="grow"><b>王川</b><small>租客 · 青禾里 · 110</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-111" class="list"><span class="grow"><b>杨宁</b><small>租客 · 青禾里 · 111</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-112" class="list"><span class="grow"><b>李悦</b><small>租客 · 青禾里 · 112</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-113" class="list"><span class="grow"><b>林晨</b><small>租客 · 青禾里 · 113</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-114" class="list"><span class="grow"><b>许琪</b><small>租客 · 青禾里 · 114</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-115" class="list"><span class="grow"><b>周川</b><small>租客 · 青禾里 · 115</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-117" class="list"><span class="grow"><b>赵悦</b><small>租客 · 青禾里 · 117</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-118" class="list"><span class="grow"><b>王晨</b><small>租客 · 青禾里 · 118</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-119" class="list"><span class="grow"><b>杨琪</b><small>租客 · 青禾里 · 119</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:0-120" class="list"><span class="grow"><b>李川</b><small>租客 · 青禾里 · 120</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-301" class="list"><span class="grow"><b>林宁</b><small>租客 · 云庭 · 301</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-302" class="list"><span class="grow"><b>许悦</b><small>租客 · 云庭 · 302</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-303" class="list"><span class="grow"><b>周晨</b><small>租客 · 云庭 · 303</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-201" class="list"><span class="grow"><b>赵川</b><small>租客 · 云庭 · 201</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-203" class="list"><span class="grow"><b>杨悦</b><small>租客 · 云庭 · 203</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-204" class="list"><span class="grow"><b>李晨</b><small>租客 · 云庭 · 204</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-101" class="list"><span class="grow"><b>林琪</b><small>租客 · 云庭 · 101</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-102" class="list"><span class="grow"><b>许川</b><small>租客 · 云庭 · 102</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-103" class="list"><span class="grow"><b>周宁</b><small>租客 · 云庭 · 103</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:1-104" class="list"><span class="grow"><b>陈悦</b><small>租客 · 云庭 · 104</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-301" class="list"><span class="grow"><b>赵晨</b><small>租客 · 望江居 · 301</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-302" class="list"><span class="grow"><b>王琪</b><small>租客 · 望江居 · 302</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-303" class="list"><span class="grow"><b>杨川</b><small>租客 · 望江居 · 303</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-304" class="list"><span class="grow"><b>李宁</b><small>租客 · 望江居 · 304</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-201" class="list"><span class="grow"><b>林悦</b><small>租客 · 望江居 · 201</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-202" class="list"><span class="grow"><b>许晨</b><small>租客 · 望江居 · 202</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-204" class="list"><span class="grow"><b>陈川</b><small>租客 · 望江居 · 204</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-102" class="list"><span class="grow"><b>王悦</b><small>租客 · 望江居 · 102</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-103" class="list"><span class="grow"><b>杨晨</b><small>租客 · 望江居 · 103</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="person:2-104" class="list"><span class="grow"><b>李琪</b><small>租客 · 望江居 · 104</small></span><span class="tail"></span><span class="arrow"><template data-icon="i19"></template></span></button></div></div>`

panels["archive"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>办理记录</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="emptyState"><template data-icon="i54"></template>暂无办理记录</div></div>`

panels["handoverLog"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>交接结算单</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="emptyState"><template data-icon="i54"></template>暂无记录</div></div>`

panels["charge"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>临时收费</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择租约</span><span class="">填写费用</span></div>
<div class="body">
<div class="taskPicker leasePicker">
<div class="signFilters">
 <input id="leaseLookup" type="search" placeholder="租客、公寓或房号" aria-label="搜索租客、公寓或房号" value="">
 <select id="leaseApt" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select>
 <small class="leaseMatches" aria-live="polite">可选租约 · 192 份</small></div>
 <div class="signBody signFloors leaseRows">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 10 层</b><small>16 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="103" aria-pressed="false"><b>1001</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="113" aria-pressed="false"><b>1002</b><small>许悦</small></button>
<button type="button" class="leaseOption" data-contract="127" aria-pressed="false"><b>1004</b><small>陈琪</small></button>
<button type="button" class="leaseOption" data-contract="3" aria-pressed="false"><b>1005</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="139" aria-pressed="false"><b>1006</b><small>王宁</small></button>
<button type="button" class="leaseOption" data-contract="148" aria-pressed="false"><b>1007</b><small>杨悦</small></button>
<button type="button" class="leaseOption" data-contract="158" aria-pressed="false"><b>1008</b><small>李晨</small></button>
<button type="button" class="leaseOption" data-contract="184" aria-pressed="false"><b>1011</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="6" aria-pressed="false"><b>1012</b><small>陈悦</small></button>
<button type="button" class="leaseOption" data-contract="13" aria-pressed="false"><b>1013</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="17" aria-pressed="false"><b>1014</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="26" aria-pressed="false"><b>1015</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="36" aria-pressed="false"><b>1016</b><small>李宁</small></button>
<button type="button" class="leaseOption" data-contract="45" aria-pressed="false"><b>1017</b><small>林悦</small></button>
<button type="button" class="leaseOption" data-contract="56" aria-pressed="false"><b>1018</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="65" aria-pressed="false"><b>1019</b><small>周琪</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 9 层</b><small>17 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="46" aria-pressed="false"><b>902</b><small>王悦</small></button>
<button type="button" class="leaseOption" data-contract="57" aria-pressed="false"><b>903</b><small>杨晨</small></button>
<button type="button" class="leaseOption" data-contract="66" aria-pressed="false"><b>904</b><small>李琪</small></button>
<button type="button" class="leaseOption" data-contract="73" aria-pressed="false"><b>905</b><small>林川</small></button>
<button type="button" class="leaseOption" data-contract="79" aria-pressed="false"><b>906</b><small>许宁</small></button>
<button type="button" class="leaseOption" data-contract="86" aria-pressed="false"><b>907</b><small>周悦</small></button>
<button type="button" class="leaseOption" data-contract="104" aria-pressed="false"><b>909</b><small>赵琪</small></button>
<button type="button" class="leaseOption" data-contract="114" aria-pressed="false"><b>910</b><small>王川</small></button>
<button type="button" class="leaseOption" data-contract="122" aria-pressed="false"><b>911</b><small>杨宁</small></button>
<button type="button" class="leaseOption" data-contract="128" aria-pressed="false"><b>912</b><small>李悦</small></button>
<button type="button" class="leaseOption" data-contract="135" aria-pressed="false"><b>913</b><small>林晨</small></button>
<button type="button" class="leaseOption" data-contract="140" aria-pressed="false"><b>914</b><small>许琪</small></button>
<button type="button" class="leaseOption" data-contract="149" aria-pressed="false"><b>915</b><small>周川</small></button>
<button type="button" class="leaseOption" data-contract="166" aria-pressed="false"><b>917</b><small>赵悦</small></button>
<button type="button" class="leaseOption" data-contract="175" aria-pressed="false"><b>918</b><small>王晨</small></button>
<button type="button" class="leaseOption" data-contract="185" aria-pressed="false"><b>919</b><small>杨琪</small></button>
<button type="button" class="leaseOption" data-contract="7" aria-pressed="false"><b>920</b><small>李川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 8 层</b><small>18 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="159" aria-pressed="false"><b>801</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="1" aria-pressed="false"><b>802</b><small>许悦</small></button>
<button type="button" class="leaseOption" data-contract="176" aria-pressed="false"><b>803</b><small>周晨</small></button>
<button type="button" class="leaseOption" data-contract="186" aria-pressed="false"><b>804</b><small>陈琪</small></button>
<button type="button" class="leaseOption" data-contract="8" aria-pressed="false"><b>805</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="18" aria-pressed="false"><b>807</b><small>杨悦</small></button>
<button type="button" class="leaseOption" data-contract="27" aria-pressed="false"><b>808</b><small>李晨</small></button>
<button type="button" class="leaseOption" data-contract="37" aria-pressed="false"><b>809</b><small>林琪</small></button>
<button type="button" class="leaseOption" data-contract="47" aria-pressed="false"><b>810</b><small>许川</small></button>
<button type="button" class="leaseOption" data-contract="58" aria-pressed="false"><b>811</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="67" aria-pressed="false"><b>812</b><small>陈悦</small></button>
<button type="button" class="leaseOption" data-contract="74" aria-pressed="false"><b>813</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="80" aria-pressed="false"><b>814</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="87" aria-pressed="false"><b>815</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="95" aria-pressed="false"><b>816</b><small>李宁</small></button>
<button type="button" class="leaseOption" data-contract="105" aria-pressed="false"><b>817</b><small>林悦</small></button>
<button type="button" class="leaseOption" data-contract="115" aria-pressed="false"><b>818</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="129" aria-pressed="false"><b>820</b><small>陈川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 7 层</b><small>17 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="96" aria-pressed="false"><b>701</b><small>赵宁</small></button>
<button type="button" class="leaseOption" data-contract="106" aria-pressed="false"><b>702</b><small>王悦</small></button>
<button type="button" class="leaseOption" data-contract="116" aria-pressed="false"><b>703</b><small>杨晨</small></button>
<button type="button" class="leaseOption" data-contract="130" aria-pressed="false"><b>705</b><small>林川</small></button>
<button type="button" class="leaseOption" data-contract="136" aria-pressed="false"><b>706</b><small>许宁</small></button>
<button type="button" class="leaseOption" data-contract="141" aria-pressed="false"><b>707</b><small>周悦</small></button>
<button type="button" class="leaseOption" data-contract="150" aria-pressed="false"><b>708</b><small>陈晨</small></button>
<button type="button" class="leaseOption" data-contract="160" aria-pressed="false"><b>709</b><small>赵琪</small></button>
<button type="button" class="leaseOption" data-contract="167" aria-pressed="false"><b>710</b><small>王川</small></button>
<button type="button" class="leaseOption" data-contract="177" aria-pressed="false"><b>711</b><small>杨宁</small></button>
<button type="button" class="leaseOption" data-contract="187" aria-pressed="false"><b>712</b><small>李悦</small></button>
<button type="button" class="leaseOption" data-contract="19" aria-pressed="false"><b>715</b><small>周川</small></button>
<button type="button" class="leaseOption" data-contract="28" aria-pressed="false"><b>716</b><small>陈宁</small></button>
<button type="button" class="leaseOption" data-contract="38" aria-pressed="false"><b>717</b><small>赵悦</small></button>
<button type="button" class="leaseOption" data-contract="48" aria-pressed="false"><b>718</b><small>王晨</small></button>
<button type="button" class="leaseOption" data-contract="59" aria-pressed="false"><b>719</b><small>杨琪</small></button>
<button type="button" class="leaseOption" data-contract="68" aria-pressed="false"><b>720</b><small>李川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 6 层</b><small>17 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="29" aria-pressed="false"><b>601</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="49" aria-pressed="false"><b>603</b><small>周晨</small></button>
<button type="button" class="leaseOption" data-contract="60" aria-pressed="false"><b>604</b><small>陈琪</small></button>
<button type="button" class="leaseOption" data-contract="69" aria-pressed="false"><b>605</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="75" aria-pressed="false"><b>606</b><small>王宁</small></button>
<button type="button" class="leaseOption" data-contract="81" aria-pressed="false"><b>607</b><small>杨悦</small></button>
<button type="button" class="leaseOption" data-contract="88" aria-pressed="false"><b>608</b><small>李晨</small></button>
<button type="button" class="leaseOption" data-contract="107" aria-pressed="false"><b>610</b><small>许川</small></button>
<button type="button" class="leaseOption" data-contract="117" aria-pressed="false"><b>611</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="123" aria-pressed="false"><b>612</b><small>陈悦</small></button>
<button type="button" class="leaseOption" data-contract="131" aria-pressed="false"><b>613</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="137" aria-pressed="false"><b>614</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="142" aria-pressed="false"><b>615</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="151" aria-pressed="false"><b>616</b><small>李宁</small></button>
<button type="button" class="leaseOption" data-contract="168" aria-pressed="false"><b>618</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="178" aria-pressed="false"><b>619</b><small>周琪</small></button>
<button type="button" class="leaseOption" data-contract="188" aria-pressed="false"><b>620</b><small>陈川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 5 层</b><small>17 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="152" aria-pressed="false"><b>501</b><small>赵宁</small></button>
<button type="button" class="leaseOption" data-contract="161" aria-pressed="false"><b>502</b><small>王悦</small></button>
<button type="button" class="leaseOption" data-contract="169" aria-pressed="false"><b>503</b><small>杨晨</small></button>
<button type="button" class="leaseOption" data-contract="179" aria-pressed="false"><b>504</b><small>李琪</small></button>
<button type="button" class="leaseOption" data-contract="9" aria-pressed="false"><b>506</b><small>许宁</small></button>
<button type="button" class="leaseOption" data-contract="14" aria-pressed="false"><b>507</b><small>周悦</small></button>
<button type="button" class="leaseOption" data-contract="20" aria-pressed="false"><b>508</b><small>陈晨</small></button>
<button type="button" class="leaseOption" data-contract="30" aria-pressed="false"><b>509</b><small>赵琪</small></button>
<button type="button" class="leaseOption" data-contract="39" aria-pressed="false"><b>510</b><small>王川</small></button>
<button type="button" class="leaseOption" data-contract="50" aria-pressed="false"><b>511</b><small>杨宁</small></button>
<button type="button" class="leaseOption" data-contract="61" aria-pressed="false"><b>512</b><small>李悦</small></button>
<button type="button" class="leaseOption" data-contract="70" aria-pressed="false"><b>513</b><small>林晨</small></button>
<button type="button" class="leaseOption" data-contract="76" aria-pressed="false"><b>514</b><small>许琪</small></button>
<button type="button" class="leaseOption" data-contract="89" aria-pressed="false"><b>516</b><small>陈宁</small></button>
<button type="button" class="leaseOption" data-contract="97" aria-pressed="false"><b>517</b><small>赵悦</small></button>
<button type="button" class="leaseOption" data-contract="108" aria-pressed="false"><b>518</b><small>王晨</small></button>
<button type="button" class="leaseOption" data-contract="118" aria-pressed="false"><b>519</b><small>杨琪</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 4 层</b><small>19 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="90" aria-pressed="false"><b>401</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="98" aria-pressed="false"><b>402</b><small>许悦</small></button>
<button type="button" class="leaseOption" data-contract="109" aria-pressed="false"><b>403</b><small>周晨</small></button>
<button type="button" class="leaseOption" data-contract="119" aria-pressed="false"><b>404</b><small>陈琪</small></button>
<button type="button" class="leaseOption" data-contract="124" aria-pressed="false"><b>405</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="132" aria-pressed="false"><b>406</b><small>王宁</small></button>
<button type="button" class="leaseOption" data-contract="143" aria-pressed="false"><b>408</b><small>李晨</small></button>
<button type="button" class="leaseOption" data-contract="153" aria-pressed="false"><b>409</b><small>林琪</small></button>
<button type="button" class="leaseOption" data-contract="162" aria-pressed="false"><b>410</b><small>许川</small></button>
<button type="button" class="leaseOption" data-contract="170" aria-pressed="false"><b>411</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="180" aria-pressed="false"><b>412</b><small>陈悦</small></button>
<button type="button" class="leaseOption" data-contract="189" aria-pressed="false"><b>413</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="10" aria-pressed="false"><b>414</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="15" aria-pressed="false"><b>415</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="21" aria-pressed="false"><b>416</b><small>李宁</small></button>
<button type="button" class="leaseOption" data-contract="31" aria-pressed="false"><b>417</b><small>林悦</small></button>
<button type="button" class="leaseOption" data-contract="40" aria-pressed="false"><b>418</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="51" aria-pressed="false"><b>419</b><small>周琪</small></button>
<button type="button" class="leaseOption" data-contract="62" aria-pressed="false"><b>420</b><small>陈川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>16 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="22" aria-pressed="false"><b>301</b><small>赵宁</small></button>
<button type="button" class="leaseOption" data-contract="32" aria-pressed="false"><b>302</b><small>王悦</small></button>
<button type="button" class="leaseOption" data-contract="52" aria-pressed="false"><b>304</b><small>李琪</small></button>
<button type="button" class="leaseOption" data-contract="63" aria-pressed="false"><b>305</b><small>林川</small></button>
<button type="button" class="leaseOption" data-contract="71" aria-pressed="false"><b>306</b><small>许宁</small></button>
<button type="button" class="leaseOption" data-contract="77" aria-pressed="false"><b>307</b><small>周悦</small></button>
<button type="button" class="leaseOption" data-contract="82" aria-pressed="false"><b>308</b><small>陈晨</small></button>
<button type="button" class="leaseOption" data-contract="91" aria-pressed="false"><b>309</b><small>赵琪</small></button>
<button type="button" class="leaseOption" data-contract="99" aria-pressed="false"><b>310</b><small>王川</small></button>
<button type="button" class="leaseOption" data-contract="125" aria-pressed="false"><b>313</b><small>林晨</small></button>
<button type="button" class="leaseOption" data-contract="133" aria-pressed="false"><b>314</b><small>许琪</small></button>
<button type="button" class="leaseOption" data-contract="138" aria-pressed="false"><b>315</b><small>周川</small></button>
<button type="button" class="leaseOption" data-contract="144" aria-pressed="false"><b>316</b><small>陈宁</small></button>
<button type="button" class="leaseOption" data-contract="154" aria-pressed="false"><b>317</b><small>赵悦</small></button>
<button type="button" class="leaseOption" data-contract="171" aria-pressed="false"><b>319</b><small>杨琪</small></button>
<button type="button" class="leaseOption" data-contract="181" aria-pressed="false"><b>320</b><small>李川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>18 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="0" aria-pressed="false"><b>201</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="155" aria-pressed="false"><b>202</b><small>许悦</small></button>
<button type="button" class="leaseOption" data-contract="163" aria-pressed="false"><b>203</b><small>周晨</small></button>
<button type="button" class="leaseOption" data-contract="182" aria-pressed="false"><b>205</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="190" aria-pressed="false"><b>206</b><small>王宁</small></button>
<button type="button" class="leaseOption" data-contract="11" aria-pressed="false"><b>207</b><small>杨悦</small></button>
<button type="button" class="leaseOption" data-contract="16" aria-pressed="false"><b>208</b><small>李晨</small></button>
<button type="button" class="leaseOption" data-contract="23" aria-pressed="false"><b>209</b><small>林琪</small></button>
<button type="button" class="leaseOption" data-contract="33" aria-pressed="false"><b>210</b><small>许川</small></button>
<button type="button" class="leaseOption" data-contract="41" aria-pressed="false"><b>211</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="53" aria-pressed="false"><b>212</b><small>陈悦</small></button>
<button type="button" class="leaseOption" data-contract="64" aria-pressed="false"><b>213</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="72" aria-pressed="false"><b>214</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="78" aria-pressed="false"><b>215</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="83" aria-pressed="false"><b>216</b><small>李宁</small></button>
<button type="button" class="leaseOption" data-contract="92" aria-pressed="false"><b>217</b><small>林悦</small></button>
<button type="button" class="leaseOption" data-contract="100" aria-pressed="false"><b>218</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="120" aria-pressed="false"><b>220</b><small>陈川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>17 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="84" aria-pressed="false"><b>101</b><small>赵宁</small></button>
<button type="button" class="leaseOption" data-contract="4" aria-pressed="false"><b>103</b><small>杨晨</small></button>
<button type="button" class="leaseOption" data-contract="110" aria-pressed="false"><b>104</b><small>李琪</small></button>
<button type="button" class="leaseOption" data-contract="121" aria-pressed="false"><b>105</b><small>林川</small></button>
<button type="button" class="leaseOption" data-contract="126" aria-pressed="false"><b>106</b><small>许宁</small></button>
<button type="button" class="leaseOption" data-contract="134" aria-pressed="false"><b>107</b><small>周悦</small></button>
<button type="button" class="leaseOption" data-contract="145" aria-pressed="false"><b>109</b><small>赵琪</small></button>
<button type="button" class="leaseOption" data-contract="156" aria-pressed="false"><b>110</b><small>王川</small></button>
<button type="button" class="leaseOption" data-contract="164" aria-pressed="false"><b>111</b><small>杨宁</small></button>
<button type="button" class="leaseOption" data-contract="172" aria-pressed="false"><b>112</b><small>李悦</small></button>
<button type="button" class="leaseOption" data-contract="183" aria-pressed="false"><b>113</b><small>林晨</small></button>
<button type="button" class="leaseOption" data-contract="191" aria-pressed="false"><b>114</b><small>许琪</small></button>
<button type="button" class="leaseOption" data-contract="12" aria-pressed="false"><b>115</b><small>周川</small></button>
<button type="button" class="leaseOption" data-contract="24" aria-pressed="false"><b>117</b><small>赵悦</small></button>
<button type="button" class="leaseOption" data-contract="34" aria-pressed="false"><b>118</b><small>王晨</small></button>
<button type="button" class="leaseOption" data-contract="42" aria-pressed="false"><b>119</b><small>杨琪</small></button>
<button type="button" class="leaseOption" data-contract="54" aria-pressed="false"><b>120</b><small>李川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 3 层</b><small>3 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="25" aria-pressed="false"><b>301</b><small>林宁</small></button>
<button type="button" class="leaseOption" data-contract="2" aria-pressed="false"><b>302</b><small>许悦</small></button>
<button type="button" class="leaseOption" data-contract="43" aria-pressed="false"><b>303</b><small>周晨</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 2 层</b><small>3 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="146" aria-pressed="false"><b>201</b><small>赵川</small></button>
<button type="button" class="leaseOption" data-contract="165" aria-pressed="false"><b>203</b><small>杨悦</small></button>
<button type="button" class="leaseOption" data-contract="173" aria-pressed="false"><b>204</b><small>李晨</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 1 层</b><small>4 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="85" aria-pressed="false"><b>101</b><small>林琪</small></button>
<button type="button" class="leaseOption" data-contract="93" aria-pressed="false"><b>102</b><small>许川</small></button>
<button type="button" class="leaseOption" data-contract="101" aria-pressed="false"><b>103</b><small>周宁</small></button>
<button type="button" class="leaseOption" data-contract="111" aria-pressed="false"><b>104</b><small>陈悦</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 3 层</b><small>4 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="5" aria-pressed="false"><b>301</b><small>赵晨</small></button>
<button type="button" class="leaseOption" data-contract="35" aria-pressed="false"><b>302</b><small>王琪</small></button>
<button type="button" class="leaseOption" data-contract="44" aria-pressed="false"><b>303</b><small>杨川</small></button>
<button type="button" class="leaseOption" data-contract="55" aria-pressed="false"><b>304</b><small>李宁</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 2 层</b><small>3 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="147" aria-pressed="false"><b>201</b><small>林悦</small></button>
<button type="button" class="leaseOption" data-contract="157" aria-pressed="false"><b>202</b><small>许晨</small></button>
<button type="button" class="leaseOption" data-contract="174" aria-pressed="false"><b>204</b><small>陈川</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 1 层</b><small>3 份</small></div>
<div class="signRooms">
<button type="button" class="leaseOption" data-contract="94" aria-pressed="false"><b>102</b><small>王悦</small></button>
<button type="button" class="leaseOption" data-contract="102" aria-pressed="false"><b>103</b><small>杨晨</small></button>
<button type="button" class="leaseOption" data-contract="112" aria-pressed="false"><b>104</b><small>李琪</small></button></div></section></div></div></div>`

panels["failures"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>出账异常</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<button type="button" data-do="retry:0-906" class="list"><span class="grow"><b>青禾里 · 906</b><small>月租出账中断 · 待重试</small></span><span class="tail">¥2,900.00</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["read"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>水电抄表</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">录入读数</span></div>
<div class="body">
<div class="taskPicker">
<div class="opsBar">
<button type="button" data-do="batchRead" class="soft textAction"><span>批量抄表</span></button>
<button type="button" data-do="meterLog" class="soft textAction"><span>历史与纠正</span></button></div>
<div class="signFilters quickRoomFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value=""><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meter:0-301" class="" aria-pressed="false"><b>301</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meter:0-201" class="" aria-pressed="false"><b>201</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meter:0-103" class="" aria-pressed="false"><b>103</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 3 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meter:1-302" class="" aria-pressed="false"><b>302</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 2 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meter:1-203" class="" aria-pressed="false"><b>203</b></button></div></section></div></div></div>`

panels["meterLog"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>抄表记录</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="batchRead" class="soft textAction"><span>批量抄表</span></button></div>
<div class="emptyState"><template data-icon="i54"></template>暂无记录</div>
<div class="emptyState"><template data-icon="i54"></template>暂无办理记录</div></div>`

panels["feeTypes"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>费用类型</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="feeEdit:new" class="soft labeledAction"><template data-icon="i16"></template><span>新建费用</span></button></div>
<button type="button" data-do="feeEdit:0" class="list"><span class="grow"><b>保洁费</b><small>¥80.00 / 次</small></span><span class="tail">启用中</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="feeEdit:1" class="list"><span class="grow"><b>网络费</b><small>¥50.00 / 月</small></span><span class="tail">启用中</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="feeEdit:2" class="list"><span class="grow"><b>门卡补办</b><small>¥20.00 / 张</small></span><span class="tail">启用中</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["ledger"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>月度经营分析</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="brief fin"><h2>¥179,800.00</h2><small>2026-12 · 全部公寓 · 经营毛利</small></div>
<div class="between infoRow"><span class="muted">经营收入</span><b><span class="settled">¥485,700.00</span></b></div>
<div class="between infoRow"><span class="muted">经营成本</span><b><span class="flowOut">¥305,900.00</span></b></div>
<div class="between infoRow"><span class="muted">实际净流入 · 已登记流水</span><b>¥9,750.00</b></div>
<div class="opsBar">
<button type="button" data-do="expenses" class="soft textAction"><span>成本与支出</span></button>
<button type="button" data-do="flows" class="soft textAction"><span>现金流水</span></button>
<button type="button" data-do="reportPast" class="soft textAction"><span>历史月报</span></button></div><h3>分公寓对账</h3>
<button type="button" data-do="reconcile:0" class="list"><span class="grow"><b>青禾里</b><small>收入 ¥438,600.00 · 成本 ¥276,000.00</small></span><span class="tail">¥162,600.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="reconcile:1" class="list"><span class="grow"><b>云庭</b><small>收入 ¥23,600.00 · 成本 ¥14,800.00</small></span><span class="tail">¥8,800.00</span><span class="arrow"><template data-icon="i19"></template></span></button>
<button type="button" data-do="reconcile:2" class="list"><span class="grow"><b>望江居</b><small>收入 ¥23,500.00 · 成本 ¥15,100.00</small></span><span class="tail">¥8,400.00</span><span class="arrow"><template data-icon="i19"></template></span></button></div>`

panels["expenses"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>支出管理</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="opsBar">
<button type="button" data-do="expense" class="soft labeledAction"><template data-icon="i16"></template><span>登记支出</span></button></div>
<div class="emptyState"><template data-icon="i54"></template>暂无记录</div></div>`

panels["expense"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>登记支出</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<form id="entry" class="fields"><label>公寓<select name="id" required=""><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select></label><label>支出项目<input name="name" type="text" value="维修材料" required=""></label><label>金额<input name="amount" type="number" value="160" required="" min="0.01" step="0.01" max="9999999"></label><label>付款状态<select name="state" required=""><option value="已付款">已付款</option><option value="待付款">待付款</option></select></label><label>收款方式<select name="channel" required=""><option value="银行转账">银行转账</option><option value="微信">微信</option><option value="支付宝">支付宝</option><option value="现金">现金</option></select></label><label>付款凭证（选填）<input name="file" type="file" accept="image/*,application/pdf"></label>
<div class="entryFoot"><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">保存支出</button></div></form></div>`
