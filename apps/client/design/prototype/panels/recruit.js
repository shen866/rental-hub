panels["visit"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>安排带看</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">带看信息</span></div>
<div class="body">
<div class="taskPicker">
<div class="signFilters quickRoomFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value=""><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select>
<button type="button" class="intentTrigger" aria-haspopup="dialog"><template data-icon="i31"></template><span>筛选</span></button></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><h3>青禾里</h3><small>15 间</small></div>
<div class="card pad walkGrid">
<div class="walkFloor"><small>10F</small><div>
<button type="button" data-do="visit:0-1003" class="free"><b>1003</b><span>¥2,650</span></button>
<button type="button" data-do="visit:0-1009" class="free"><b>1009</b><span>¥2,550</span></button></div></div>
<div class="walkFloor"><small>9F</small><div>
<button type="button" data-do="visit:0-908" class="free"><b>908</b><span>¥2,400</span></button></div></div>
<div class="walkFloor"><small>8F</small><div>
<button type="button" data-do="visit:0-819" class="free"><b>819</b><span>¥2,750</span></button></div></div>
<div class="walkFloor"><small>7F</small><div>
<button type="button" data-do="visit:0-713" class="free"><b>713</b><span>¥2,800</span></button>
<button type="button" data-do="visit:0-714" class="free"><b>714</b><span>¥2,900</span></button></div></div>
<div class="walkFloor"><small>6F</small><div>
<button type="button" data-do="visit:0-602" class="free"><b>602</b><span>¥2,350</span></button>
<button type="button" data-do="visit:0-609" class="free"><b>609</b><span>¥2,350</span></button></div></div>
<div class="walkFloor"><small>5F</small><div>
<button type="button" data-do="visit:0-515" class="free"><b>515</b><span>¥2,200</span></button></div></div>
<div class="walkFloor"><small>4F</small><div>
<button type="button" data-do="visit:0-407" class="free"><b>407</b><span>¥2,750</span></button></div></div>
<div class="walkFloor"><small>3F</small><div>
<button type="button" data-do="visit:0-303" class="free"><b>303</b><span>¥2,300</span></button>
<button type="button" data-do="visit:0-312" class="free"><b>312</b><span>¥2,500</span></button>
<button type="button" data-do="visit:0-318" class="free"><b>318</b><span>¥2,400</span></button></div></div>
<div class="walkFloor"><small>2F</small><div>
<button type="button" data-do="visit:0-204" class="free"><b>204</b><span>¥2,350</span></button></div></div>
<div class="walkFloor"><small>1F</small><div>
<button type="button" data-do="visit:0-116" class="free"><b>116</b><span>¥2,100</span></button></div></div></div></section>
<section class="stickyGroup">
<div class="between groupBar"><h3>望江居</h3><small>1 间</small></div>
<div class="card pad walkGrid">
<div class="walkFloor"><small>1F</small><div>
<button type="button" data-do="visit:2-101" class="free"><b>101</b><span>¥2,100</span></button></div></div></div></section></div></div></div>`

panels["reserve"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>新增预订</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">预订信息</span><span class="">核对预订</span></div>
<div class="body">
<div class="taskPicker">
<div class="signFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value="">
<div class="signPair"><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select><select id="chooseLevel" aria-label="筛选楼层"><option value="">全部楼层</option><option value="10">10 层</option><option value="9">9 层</option><option value="8">8 层</option><option value="7">7 层</option><option value="6">6 层</option><option value="5">5 层</option><option value="4">4 层</option><option value="3">3 层</option><option value="2">2 层</option><option value="1">1 层</option></select></div></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 10 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-1003" class="" aria-pressed="false"><b>1003</b><small>¥2,650</small></button>
<button type="button" data-do="reserve:0-1009" class="" aria-pressed="false"><b>1009</b><small>¥2,550</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 9 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-908" class="" aria-pressed="false"><b>908</b><small>¥2,400</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 8 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-819" class="" aria-pressed="false"><b>819</b><small>¥2,750</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 7 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-713" class="" aria-pressed="false"><b>713</b><small>¥2,800</small></button>
<button type="button" data-do="reserve:0-714" class="" aria-pressed="false"><b>714</b><small>¥2,900</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 6 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-602" class="" aria-pressed="false"><b>602</b><small>¥2,350</small></button>
<button type="button" data-do="reserve:0-609" class="" aria-pressed="false"><b>609</b><small>¥2,350</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 5 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-515" class="" aria-pressed="false"><b>515</b><small>¥2,200</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 4 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-407" class="" aria-pressed="false"><b>407</b><small>¥2,750</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>3 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-303" class="" aria-pressed="false"><b>303</b><small>¥2,300</small></button>
<button type="button" data-do="reserve:0-312" class="" aria-pressed="false"><b>312</b><small>¥2,500</small></button>
<button type="button" data-do="reserve:0-318" class="" aria-pressed="false"><b>318</b><small>¥2,400</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-204" class="" aria-pressed="false"><b>204</b><small>¥2,350</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:0-116" class="" aria-pressed="false"><b>116</b><small>¥2,100</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 1 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="reserve:2-101" class="" aria-pressed="false"><b>101</b><small>¥2,100</small></button></div></section></div></div></div>`

panels["directSign"] = `<form id="signForm" class="signFlow">
<div class="sheetHead between">
<button type="button" data-do="prevSign" class="round" aria-label="返回" title="返回"><template data-icon="i39"></template></button><h2>创建租约</h2>
<button type="button" data-do="exitSign" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
 <div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">租客与租期</span><span class="">租金与费用</span><span class="">核对签约</span></div>
 <div class="signFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value="">
<div class="signPair"><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select><select id="chooseLevel" aria-label="筛选楼层"><option value="">全部楼层</option><option value="10">10 层</option><option value="9">9 层</option><option value="8">8 层</option><option value="7">7 层</option><option value="6">6 层</option><option value="5">5 层</option><option value="4">4 层</option><option value="3">3 层</option><option value="2">2 层</option><option value="1">1 层</option></select></div></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 10 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-1003" class="" aria-pressed="false"><b>1003</b><small>¥2,650</small></button>
<button type="button" data-do="pickUnit:0-1009" class="" aria-pressed="false"><b>1009</b><small>¥2,550</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 9 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-908" class="" aria-pressed="false"><b>908</b><small>¥2,400</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 8 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-819" class="" aria-pressed="false"><b>819</b><small>¥2,750</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 7 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-713" class="" aria-pressed="false"><b>713</b><small>¥2,800</small></button>
<button type="button" data-do="pickUnit:0-714" class="" aria-pressed="false"><b>714</b><small>¥2,900</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 6 层</b><small>2 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-602" class="" aria-pressed="false"><b>602</b><small>¥2,350</small></button>
<button type="button" data-do="pickUnit:0-609" class="" aria-pressed="false"><b>609</b><small>¥2,350</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 5 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-515" class="" aria-pressed="false"><b>515</b><small>¥2,200</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 4 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-407" class="" aria-pressed="false"><b>407</b><small>¥2,750</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>3 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-303" class="" aria-pressed="false"><b>303</b><small>¥2,300</small></button>
<button type="button" data-do="pickUnit:0-312" class="" aria-pressed="false"><b>312</b><small>¥2,500</small></button>
<button type="button" data-do="pickUnit:0-318" class="" aria-pressed="false"><b>318</b><small>¥2,400</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-204" class="" aria-pressed="false"><b>204</b><small>¥2,350</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:0-116" class="" aria-pressed="false"><b>116</b><small>¥2,100</small></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 1 层</b><small>1 间</small></div>
<div class="signRooms">
<button type="button" data-do="pickUnit:2-101" class="" aria-pressed="false"><b>101</b><small>¥2,100</small></button></div></section></div>
<div class="signFoot">
<div id="signError" class="danger"></div><small>仅显示可签约房间，点选后填写租客信息。</small></div></form>`
