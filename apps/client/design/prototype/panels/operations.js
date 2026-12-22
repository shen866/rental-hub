panels["charge:0-1001"] = `<div class="sheetHead between">
<button type="button" data-do="chargePick" class="round" aria-label="上一步" title="上一步"><template data-icon="i39"></template></button><h2>临时收费</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done">选择租约</span><span class="done" aria-current="step">填写费用</span></div>
<div class="body">
<form id="entry" class="fields">
<button type="button" data-do="chargePick" class="card chargeTarget"><span class="symbol"><template data-icon="i82"></template></span><span class="grow"><b>林宁 · 青禾里 · 1001</b><small>2026-10-01 至 2027-02-09</small><small>当前待收 ¥0.00</small></span><span class="chargeChange">更换租约</span></button>
<div class="card pad chargeFields"><h3>费用类型</h3><input type="hidden" name="type" value="0">
<div class="chargeTypes">
<button type="button" data-fee="0" aria-pressed="true">保洁费</button>
<button type="button" data-fee="1" aria-pressed="false">网络费</button>
<button type="button" data-fee="2" aria-pressed="false">门卡补办</button>
<button type="button" data-fee="3" aria-pressed="false">自定义</button></div><label>收费项目<input name="name" type="text" value="保洁费" required="" maxlength="40" placeholder="输入收费项目"></label>
<div class="signPair"><label>单价（元）<input name="amount" type="number" value="80" required="" min="0.01" step="0.01" max="9999999"></label><label><span id="chargeUnit">数量（次）</span><input name="qty" type="number" value="1" required="" min="1" step="1"></label></div></div>
<div class="entryFoot">
<div class="between chargeFooter"><div>本次收费<small id="chargeBalance">加入后待收 ¥80.00</small></div><b id="chargeSum" aria-live="polite">¥80.00</b></div><small id="validation" class="danger" aria-live="polite"></small>
<button class="primary" type="submit">加入待收账单</button></div></form></div>`

panels["read:0-301"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>水电抄表</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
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

panels["batchRead"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>批量抄表</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">录入读数</span><span class="">核对出账</span></div>
<div class="body">
<div class="taskPicker">
<div class="signFilters quickRoomFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value=""><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meterToggle:0-301" class="" aria-pressed="false"><b>301</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meterToggle:0-201" class="" aria-pressed="false"><b>201</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meterToggle:0-103" class="" aria-pressed="false"><b>103</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 3 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meterToggle:1-302" class="" aria-pressed="false"><b>302</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 2 层</b><small>1 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="meterToggle:1-203" class="" aria-pressed="false"><b>203</b></button></div></section></div>
<div class="signFoot between"><b id="batchCount">已选 0 间</b>
<button type="button" data-do="batchInputs" class="primary textAction" id="batchNext" disabled=""><span>下一步</span></button></div></div></div>`

panels["workLog"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>工单历史</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="body">
<div class="emptyState"><template data-icon="i54"></template>暂无办理记录</div></div>`

panels["newwork"] = `<div class="sheetHead between"><span style="width:40px"></span><h2>创建工单</h2>
<button type="button" data-do="close" class="round" aria-label="关闭" title="关闭"><template data-icon="i47"></template></button></div>
<div class="signSteps"><span class="done" aria-current="step">选择房间</span><span class="">工单信息</span></div>
<div class="body">
<div class="taskPicker">
<div class="signFilters quickRoomFilters"><input id="findUnit" type="search" placeholder="公寓或房号" aria-label="搜索公寓或房号" value=""><select id="chooseBuilding" aria-label="筛选公寓"><option value="">全部公寓</option><option value="0">青禾里</option><option value="1">云庭</option><option value="2">望江居</option></select></div>
<div class="signBody signFloors">
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 10 层</b><small>19 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-1001" class="" aria-pressed="false"><b>1001</b></button>
<button type="button" data-do="newwork:0-1002" class="" aria-pressed="false"><b>1002</b></button>
<button type="button" data-do="newwork:0-1003" class="" aria-pressed="false"><b>1003</b></button>
<button type="button" data-do="newwork:0-1004" class="" aria-pressed="false"><b>1004</b></button>
<button type="button" data-do="newwork:0-1005" class="" aria-pressed="false"><b>1005</b></button>
<button type="button" data-do="newwork:0-1006" class="" aria-pressed="false"><b>1006</b></button>
<button type="button" data-do="newwork:0-1007" class="" aria-pressed="false"><b>1007</b></button>
<button type="button" data-do="newwork:0-1008" class="" aria-pressed="false"><b>1008</b></button>
<button type="button" data-do="newwork:0-1009" class="" aria-pressed="false"><b>1009</b></button>
<button type="button" data-do="newwork:0-1011" class="" aria-pressed="false"><b>1011</b></button>
<button type="button" data-do="newwork:0-1012" class="" aria-pressed="false"><b>1012</b></button>
<button type="button" data-do="newwork:0-1013" class="" aria-pressed="false"><b>1013</b></button>
<button type="button" data-do="newwork:0-1014" class="" aria-pressed="false"><b>1014</b></button>
<button type="button" data-do="newwork:0-1015" class="" aria-pressed="false"><b>1015</b></button>
<button type="button" data-do="newwork:0-1016" class="" aria-pressed="false"><b>1016</b></button>
<button type="button" data-do="newwork:0-1017" class="" aria-pressed="false"><b>1017</b></button>
<button type="button" data-do="newwork:0-1018" class="" aria-pressed="false"><b>1018</b></button>
<button type="button" data-do="newwork:0-1019" class="" aria-pressed="false"><b>1019</b></button>
<button type="button" data-do="newwork:0-1020" class="" aria-pressed="false"><b>1020</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 9 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-901" class="" aria-pressed="false"><b>901</b></button>
<button type="button" data-do="newwork:0-902" class="" aria-pressed="false"><b>902</b></button>
<button type="button" data-do="newwork:0-903" class="" aria-pressed="false"><b>903</b></button>
<button type="button" data-do="newwork:0-904" class="" aria-pressed="false"><b>904</b></button>
<button type="button" data-do="newwork:0-905" class="" aria-pressed="false"><b>905</b></button>
<button type="button" data-do="newwork:0-906" class="" aria-pressed="false"><b>906</b></button>
<button type="button" data-do="newwork:0-907" class="" aria-pressed="false"><b>907</b></button>
<button type="button" data-do="newwork:0-908" class="" aria-pressed="false"><b>908</b></button>
<button type="button" data-do="newwork:0-909" class="" aria-pressed="false"><b>909</b></button>
<button type="button" data-do="newwork:0-910" class="" aria-pressed="false"><b>910</b></button>
<button type="button" data-do="newwork:0-911" class="" aria-pressed="false"><b>911</b></button>
<button type="button" data-do="newwork:0-912" class="" aria-pressed="false"><b>912</b></button>
<button type="button" data-do="newwork:0-913" class="" aria-pressed="false"><b>913</b></button>
<button type="button" data-do="newwork:0-914" class="" aria-pressed="false"><b>914</b></button>
<button type="button" data-do="newwork:0-915" class="" aria-pressed="false"><b>915</b></button>
<button type="button" data-do="newwork:0-916" class="" aria-pressed="false"><b>916</b></button>
<button type="button" data-do="newwork:0-917" class="" aria-pressed="false"><b>917</b></button>
<button type="button" data-do="newwork:0-918" class="" aria-pressed="false"><b>918</b></button>
<button type="button" data-do="newwork:0-919" class="" aria-pressed="false"><b>919</b></button>
<button type="button" data-do="newwork:0-920" class="" aria-pressed="false"><b>920</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 8 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-801" class="" aria-pressed="false"><b>801</b></button>
<button type="button" data-do="newwork:0-802" class="" aria-pressed="false"><b>802</b></button>
<button type="button" data-do="newwork:0-803" class="" aria-pressed="false"><b>803</b></button>
<button type="button" data-do="newwork:0-804" class="" aria-pressed="false"><b>804</b></button>
<button type="button" data-do="newwork:0-805" class="" aria-pressed="false"><b>805</b></button>
<button type="button" data-do="newwork:0-806" class="" aria-pressed="false"><b>806</b></button>
<button type="button" data-do="newwork:0-807" class="" aria-pressed="false"><b>807</b></button>
<button type="button" data-do="newwork:0-808" class="" aria-pressed="false"><b>808</b></button>
<button type="button" data-do="newwork:0-809" class="" aria-pressed="false"><b>809</b></button>
<button type="button" data-do="newwork:0-810" class="" aria-pressed="false"><b>810</b></button>
<button type="button" data-do="newwork:0-811" class="" aria-pressed="false"><b>811</b></button>
<button type="button" data-do="newwork:0-812" class="" aria-pressed="false"><b>812</b></button>
<button type="button" data-do="newwork:0-813" class="" aria-pressed="false"><b>813</b></button>
<button type="button" data-do="newwork:0-814" class="" aria-pressed="false"><b>814</b></button>
<button type="button" data-do="newwork:0-815" class="" aria-pressed="false"><b>815</b></button>
<button type="button" data-do="newwork:0-816" class="" aria-pressed="false"><b>816</b></button>
<button type="button" data-do="newwork:0-817" class="" aria-pressed="false"><b>817</b></button>
<button type="button" data-do="newwork:0-818" class="" aria-pressed="false"><b>818</b></button>
<button type="button" data-do="newwork:0-819" class="" aria-pressed="false"><b>819</b></button>
<button type="button" data-do="newwork:0-820" class="" aria-pressed="false"><b>820</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 7 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-701" class="" aria-pressed="false"><b>701</b></button>
<button type="button" data-do="newwork:0-702" class="" aria-pressed="false"><b>702</b></button>
<button type="button" data-do="newwork:0-703" class="" aria-pressed="false"><b>703</b></button>
<button type="button" data-do="newwork:0-704" class="" aria-pressed="false"><b>704</b></button>
<button type="button" data-do="newwork:0-705" class="" aria-pressed="false"><b>705</b></button>
<button type="button" data-do="newwork:0-706" class="" aria-pressed="false"><b>706</b></button>
<button type="button" data-do="newwork:0-707" class="" aria-pressed="false"><b>707</b></button>
<button type="button" data-do="newwork:0-708" class="" aria-pressed="false"><b>708</b></button>
<button type="button" data-do="newwork:0-709" class="" aria-pressed="false"><b>709</b></button>
<button type="button" data-do="newwork:0-710" class="" aria-pressed="false"><b>710</b></button>
<button type="button" data-do="newwork:0-711" class="" aria-pressed="false"><b>711</b></button>
<button type="button" data-do="newwork:0-712" class="" aria-pressed="false"><b>712</b></button>
<button type="button" data-do="newwork:0-713" class="" aria-pressed="false"><b>713</b></button>
<button type="button" data-do="newwork:0-714" class="" aria-pressed="false"><b>714</b></button>
<button type="button" data-do="newwork:0-715" class="" aria-pressed="false"><b>715</b></button>
<button type="button" data-do="newwork:0-716" class="" aria-pressed="false"><b>716</b></button>
<button type="button" data-do="newwork:0-717" class="" aria-pressed="false"><b>717</b></button>
<button type="button" data-do="newwork:0-718" class="" aria-pressed="false"><b>718</b></button>
<button type="button" data-do="newwork:0-719" class="" aria-pressed="false"><b>719</b></button>
<button type="button" data-do="newwork:0-720" class="" aria-pressed="false"><b>720</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 6 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-601" class="" aria-pressed="false"><b>601</b></button>
<button type="button" data-do="newwork:0-602" class="" aria-pressed="false"><b>602</b></button>
<button type="button" data-do="newwork:0-603" class="" aria-pressed="false"><b>603</b></button>
<button type="button" data-do="newwork:0-604" class="" aria-pressed="false"><b>604</b></button>
<button type="button" data-do="newwork:0-605" class="" aria-pressed="false"><b>605</b></button>
<button type="button" data-do="newwork:0-606" class="" aria-pressed="false"><b>606</b></button>
<button type="button" data-do="newwork:0-607" class="" aria-pressed="false"><b>607</b></button>
<button type="button" data-do="newwork:0-608" class="" aria-pressed="false"><b>608</b></button>
<button type="button" data-do="newwork:0-609" class="" aria-pressed="false"><b>609</b></button>
<button type="button" data-do="newwork:0-610" class="" aria-pressed="false"><b>610</b></button>
<button type="button" data-do="newwork:0-611" class="" aria-pressed="false"><b>611</b></button>
<button type="button" data-do="newwork:0-612" class="" aria-pressed="false"><b>612</b></button>
<button type="button" data-do="newwork:0-613" class="" aria-pressed="false"><b>613</b></button>
<button type="button" data-do="newwork:0-614" class="" aria-pressed="false"><b>614</b></button>
<button type="button" data-do="newwork:0-615" class="" aria-pressed="false"><b>615</b></button>
<button type="button" data-do="newwork:0-616" class="" aria-pressed="false"><b>616</b></button>
<button type="button" data-do="newwork:0-617" class="" aria-pressed="false"><b>617</b></button>
<button type="button" data-do="newwork:0-618" class="" aria-pressed="false"><b>618</b></button>
<button type="button" data-do="newwork:0-619" class="" aria-pressed="false"><b>619</b></button>
<button type="button" data-do="newwork:0-620" class="" aria-pressed="false"><b>620</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 5 层</b><small>19 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-501" class="" aria-pressed="false"><b>501</b></button>
<button type="button" data-do="newwork:0-502" class="" aria-pressed="false"><b>502</b></button>
<button type="button" data-do="newwork:0-503" class="" aria-pressed="false"><b>503</b></button>
<button type="button" data-do="newwork:0-504" class="" aria-pressed="false"><b>504</b></button>
<button type="button" data-do="newwork:0-506" class="" aria-pressed="false"><b>506</b></button>
<button type="button" data-do="newwork:0-507" class="" aria-pressed="false"><b>507</b></button>
<button type="button" data-do="newwork:0-508" class="" aria-pressed="false"><b>508</b></button>
<button type="button" data-do="newwork:0-509" class="" aria-pressed="false"><b>509</b></button>
<button type="button" data-do="newwork:0-510" class="" aria-pressed="false"><b>510</b></button>
<button type="button" data-do="newwork:0-511" class="" aria-pressed="false"><b>511</b></button>
<button type="button" data-do="newwork:0-512" class="" aria-pressed="false"><b>512</b></button>
<button type="button" data-do="newwork:0-513" class="" aria-pressed="false"><b>513</b></button>
<button type="button" data-do="newwork:0-514" class="" aria-pressed="false"><b>514</b></button>
<button type="button" data-do="newwork:0-515" class="" aria-pressed="false"><b>515</b></button>
<button type="button" data-do="newwork:0-516" class="" aria-pressed="false"><b>516</b></button>
<button type="button" data-do="newwork:0-517" class="" aria-pressed="false"><b>517</b></button>
<button type="button" data-do="newwork:0-518" class="" aria-pressed="false"><b>518</b></button>
<button type="button" data-do="newwork:0-519" class="" aria-pressed="false"><b>519</b></button>
<button type="button" data-do="newwork:0-520" class="" aria-pressed="false"><b>520</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 4 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-401" class="" aria-pressed="false"><b>401</b></button>
<button type="button" data-do="newwork:0-402" class="" aria-pressed="false"><b>402</b></button>
<button type="button" data-do="newwork:0-403" class="" aria-pressed="false"><b>403</b></button>
<button type="button" data-do="newwork:0-404" class="" aria-pressed="false"><b>404</b></button>
<button type="button" data-do="newwork:0-405" class="" aria-pressed="false"><b>405</b></button>
<button type="button" data-do="newwork:0-406" class="" aria-pressed="false"><b>406</b></button>
<button type="button" data-do="newwork:0-407" class="" aria-pressed="false"><b>407</b></button>
<button type="button" data-do="newwork:0-408" class="" aria-pressed="false"><b>408</b></button>
<button type="button" data-do="newwork:0-409" class="" aria-pressed="false"><b>409</b></button>
<button type="button" data-do="newwork:0-410" class="" aria-pressed="false"><b>410</b></button>
<button type="button" data-do="newwork:0-411" class="" aria-pressed="false"><b>411</b></button>
<button type="button" data-do="newwork:0-412" class="" aria-pressed="false"><b>412</b></button>
<button type="button" data-do="newwork:0-413" class="" aria-pressed="false"><b>413</b></button>
<button type="button" data-do="newwork:0-414" class="" aria-pressed="false"><b>414</b></button>
<button type="button" data-do="newwork:0-415" class="" aria-pressed="false"><b>415</b></button>
<button type="button" data-do="newwork:0-416" class="" aria-pressed="false"><b>416</b></button>
<button type="button" data-do="newwork:0-417" class="" aria-pressed="false"><b>417</b></button>
<button type="button" data-do="newwork:0-418" class="" aria-pressed="false"><b>418</b></button>
<button type="button" data-do="newwork:0-419" class="" aria-pressed="false"><b>419</b></button>
<button type="button" data-do="newwork:0-420" class="" aria-pressed="false"><b>420</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 3 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-301" class="" aria-pressed="false"><b>301</b></button>
<button type="button" data-do="newwork:0-302" class="" aria-pressed="false"><b>302</b></button>
<button type="button" data-do="newwork:0-303" class="" aria-pressed="false"><b>303</b></button>
<button type="button" data-do="newwork:0-304" class="" aria-pressed="false"><b>304</b></button>
<button type="button" data-do="newwork:0-305" class="" aria-pressed="false"><b>305</b></button>
<button type="button" data-do="newwork:0-306" class="" aria-pressed="false"><b>306</b></button>
<button type="button" data-do="newwork:0-307" class="" aria-pressed="false"><b>307</b></button>
<button type="button" data-do="newwork:0-308" class="" aria-pressed="false"><b>308</b></button>
<button type="button" data-do="newwork:0-309" class="" aria-pressed="false"><b>309</b></button>
<button type="button" data-do="newwork:0-310" class="" aria-pressed="false"><b>310</b></button>
<button type="button" data-do="newwork:0-311" class="" aria-pressed="false"><b>311</b></button>
<button type="button" data-do="newwork:0-312" class="" aria-pressed="false"><b>312</b></button>
<button type="button" data-do="newwork:0-313" class="" aria-pressed="false"><b>313</b></button>
<button type="button" data-do="newwork:0-314" class="" aria-pressed="false"><b>314</b></button>
<button type="button" data-do="newwork:0-315" class="" aria-pressed="false"><b>315</b></button>
<button type="button" data-do="newwork:0-316" class="" aria-pressed="false"><b>316</b></button>
<button type="button" data-do="newwork:0-317" class="" aria-pressed="false"><b>317</b></button>
<button type="button" data-do="newwork:0-318" class="" aria-pressed="false"><b>318</b></button>
<button type="button" data-do="newwork:0-319" class="" aria-pressed="false"><b>319</b></button>
<button type="button" data-do="newwork:0-320" class="" aria-pressed="false"><b>320</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 2 层</b><small>20 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-201" class="" aria-pressed="false"><b>201</b></button>
<button type="button" data-do="newwork:0-202" class="" aria-pressed="false"><b>202</b></button>
<button type="button" data-do="newwork:0-203" class="" aria-pressed="false"><b>203</b></button>
<button type="button" data-do="newwork:0-204" class="" aria-pressed="false"><b>204</b></button>
<button type="button" data-do="newwork:0-205" class="" aria-pressed="false"><b>205</b></button>
<button type="button" data-do="newwork:0-206" class="" aria-pressed="false"><b>206</b></button>
<button type="button" data-do="newwork:0-207" class="" aria-pressed="false"><b>207</b></button>
<button type="button" data-do="newwork:0-208" class="" aria-pressed="false"><b>208</b></button>
<button type="button" data-do="newwork:0-209" class="" aria-pressed="false"><b>209</b></button>
<button type="button" data-do="newwork:0-210" class="" aria-pressed="false"><b>210</b></button>
<button type="button" data-do="newwork:0-211" class="" aria-pressed="false"><b>211</b></button>
<button type="button" data-do="newwork:0-212" class="" aria-pressed="false"><b>212</b></button>
<button type="button" data-do="newwork:0-213" class="" aria-pressed="false"><b>213</b></button>
<button type="button" data-do="newwork:0-214" class="" aria-pressed="false"><b>214</b></button>
<button type="button" data-do="newwork:0-215" class="" aria-pressed="false"><b>215</b></button>
<button type="button" data-do="newwork:0-216" class="" aria-pressed="false"><b>216</b></button>
<button type="button" data-do="newwork:0-217" class="" aria-pressed="false"><b>217</b></button>
<button type="button" data-do="newwork:0-218" class="" aria-pressed="false"><b>218</b></button>
<button type="button" data-do="newwork:0-219" class="" aria-pressed="false"><b>219</b></button>
<button type="button" data-do="newwork:0-220" class="" aria-pressed="false"><b>220</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>青禾里 · 1 层</b><small>19 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:0-101" class="" aria-pressed="false"><b>101</b></button>
<button type="button" data-do="newwork:0-102" class="" aria-pressed="false"><b>102</b></button>
<button type="button" data-do="newwork:0-103" class="" aria-pressed="false"><b>103</b></button>
<button type="button" data-do="newwork:0-104" class="" aria-pressed="false"><b>104</b></button>
<button type="button" data-do="newwork:0-105" class="" aria-pressed="false"><b>105</b></button>
<button type="button" data-do="newwork:0-106" class="" aria-pressed="false"><b>106</b></button>
<button type="button" data-do="newwork:0-107" class="" aria-pressed="false"><b>107</b></button>
<button type="button" data-do="newwork:0-109" class="" aria-pressed="false"><b>109</b></button>
<button type="button" data-do="newwork:0-110" class="" aria-pressed="false"><b>110</b></button>
<button type="button" data-do="newwork:0-111" class="" aria-pressed="false"><b>111</b></button>
<button type="button" data-do="newwork:0-112" class="" aria-pressed="false"><b>112</b></button>
<button type="button" data-do="newwork:0-113" class="" aria-pressed="false"><b>113</b></button>
<button type="button" data-do="newwork:0-114" class="" aria-pressed="false"><b>114</b></button>
<button type="button" data-do="newwork:0-115" class="" aria-pressed="false"><b>115</b></button>
<button type="button" data-do="newwork:0-116" class="" aria-pressed="false"><b>116</b></button>
<button type="button" data-do="newwork:0-117" class="" aria-pressed="false"><b>117</b></button>
<button type="button" data-do="newwork:0-118" class="" aria-pressed="false"><b>118</b></button>
<button type="button" data-do="newwork:0-119" class="" aria-pressed="false"><b>119</b></button>
<button type="button" data-do="newwork:0-120" class="" aria-pressed="false"><b>120</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 3 层</b><small>3 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:1-301" class="" aria-pressed="false"><b>301</b></button>
<button type="button" data-do="newwork:1-302" class="" aria-pressed="false"><b>302</b></button>
<button type="button" data-do="newwork:1-303" class="" aria-pressed="false"><b>303</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 2 层</b><small>4 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:1-201" class="" aria-pressed="false"><b>201</b></button>
<button type="button" data-do="newwork:1-202" class="" aria-pressed="false"><b>202</b></button>
<button type="button" data-do="newwork:1-203" class="" aria-pressed="false"><b>203</b></button>
<button type="button" data-do="newwork:1-204" class="" aria-pressed="false"><b>204</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>云庭 · 1 层</b><small>4 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:1-101" class="" aria-pressed="false"><b>101</b></button>
<button type="button" data-do="newwork:1-102" class="" aria-pressed="false"><b>102</b></button>
<button type="button" data-do="newwork:1-103" class="" aria-pressed="false"><b>103</b></button>
<button type="button" data-do="newwork:1-104" class="" aria-pressed="false"><b>104</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 3 层</b><small>4 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:2-301" class="" aria-pressed="false"><b>301</b></button>
<button type="button" data-do="newwork:2-302" class="" aria-pressed="false"><b>302</b></button>
<button type="button" data-do="newwork:2-303" class="" aria-pressed="false"><b>303</b></button>
<button type="button" data-do="newwork:2-304" class="" aria-pressed="false"><b>304</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 2 层</b><small>4 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:2-201" class="" aria-pressed="false"><b>201</b></button>
<button type="button" data-do="newwork:2-202" class="" aria-pressed="false"><b>202</b></button>
<button type="button" data-do="newwork:2-203" class="" aria-pressed="false"><b>203</b></button>
<button type="button" data-do="newwork:2-204" class="" aria-pressed="false"><b>204</b></button></div></section>
<section class="stickyGroup">
<div class="between groupBar"><b>望江居 · 1 层</b><small>4 间</small></div>
<div class="signRooms numberOnly">
<button type="button" data-do="newwork:2-101" class="" aria-pressed="false"><b>101</b></button>
<button type="button" data-do="newwork:2-102" class="" aria-pressed="false"><b>102</b></button>
<button type="button" data-do="newwork:2-103" class="" aria-pressed="false"><b>103</b></button>
<button type="button" data-do="newwork:2-104" class="" aria-pressed="false"><b>104</b></button></div></section></div></div></div>`
