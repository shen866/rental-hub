const navigation = `<b class="brand"><template data-icon="i0"></template>RentalHub</b>
<button type="button" data-do="tab:0" class="active" aria-current="page"><template data-icon="i1"></template>工作台</button>
<button type="button" data-do="tab:1" class=""><template data-icon="i2"></template>账单</button>
<button type="button" data-do="tab:2" class=""><template data-icon="i3"></template>招租</button>
<button type="button" data-do="tab:3" class=""><template data-icon="i4"></template>房源</button>
<button type="button" data-do="tab:4" class=""><template data-icon="i5"></template>租约</button>`
const panels = {}

/** 首卡操作只引用静态样例，查看在前，编辑在后。 */
function summaryTools(name, view, edit, editLabel = '编辑' + name) {
  const eye = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'
  const pencil = '<path d="m4 16-1 5 5-1L20 8a2.83 2.83 0 0 0-4-4L4 16Zm10-10 4 4"/>'
  const button = (action, label, icon) => `
    <button type="button" data-do="${action}" aria-label="${label}" title="${label}">
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${icon}</svg>
    </button>`
  return `<div class="summaryTools">${button(view, '查看' + name, eye)}${edit ? button(edit, editLabel, pencil) : ''}</div>`
}

/** 为没有独立表单的对象展示只读资料或可试填、不会保存的字段。 */
function sampleProfile(key, title, fields, editable = false) {
  const rows = Object.entries(fields).map(([label, value]) => editable
    ? `<label>${label}<input value="${value}"></label>`
    : `<div class="between infoRow"><span class="muted">${label}</span><b>${value}</b></div>`
  ).join('')
  panels[key] = `<div class="sheetHead between"><span style="width:40px"></span><h2>${title}</h2>
    <button type="button" data-do="close" class="round" aria-label="关闭"><template data-icon="i47"></template></button></div>
    <div class="body">${editable ? '<section class="card fields">' + rows + '<small>原型预览，修改不会保存</small></section>' : rows}</div>`
}
