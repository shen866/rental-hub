const root = new URL('.', document.currentScript.src)
if (location.search === '?start=empty') location.replace(new URL('empty.html', root))
const routes = {

  'tab:0': 'RentalHub.html', 'tab:1': 'bills.html', 'tab:2': 'recruit.html',
  'tab:3': 'rooms.html', 'tab:4': 'leases.html', backBills: 'bills.html',
  'mode:0': 'rooms.html', 'mode:1': 'calendar.html', 'mode:2': 'list.html',
  'recruitTab:0': 'recruit.html', 'recruitTab:1': 'visits.html', 'recruitTab:2': 'bookings.html',
  emptyRooms: 'vacant.html', profile: 'profile.html', flows: 'flows.html', ai: 'assistant.html',
  toggleDue: location.pathname.endsWith('/paid.html') ? 'bills.html' : 'paid.html'
}
const dock = document.querySelector('nav')
const sheet = document.querySelector('dialog')
dock.innerHTML = navigation
for (const button of dock.querySelectorAll('button')) {
  const current = button.dataset.do === 'tab:' + document.body.dataset.tab
  button.classList.toggle('active', current)
  if (current) button.setAttribute('aria-current', 'page')
  else button.removeAttribute('aria-current')
}
new ResizeObserver(() => {
  const height = matchMedia('(max-width:940px)').matches ? dock.offsetHeight : 0
  document.documentElement.style.setProperty('--dock-space', (height + 8) + 'px')
}).observe(dock)

function showIcons(container) {
  for (const slot of container.querySelectorAll('template[data-icon]')) {
    slot.outerHTML = icons[slot.dataset.icon]
  }
}
showIcons(document)
const timeline = document.querySelector('.timelineScroll')
if (timeline) timeline.scrollLeft = 2184

function showPanel(key) {
  sheet.innerHTML = panels[key]
  showIcons(sheet)
  sheet.setAttribute('aria-label', sheet.querySelector('h2').textContent)
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}

// 每类操作仅展示对应静态样例，表单不会提交。
document.addEventListener('submit', event => event.preventDefault())
document.addEventListener('click', event => {
  const button = event.target.closest('[data-do]')
  if (!button) return
  event.preventDefault()
  const action = button.dataset.do
  const [kind, id] = action.split(':')
  if (action === 'previous') return history.length > 1 ? history.back() : location.assign(routes['tab:0'])
  if (['back', 'close'].includes(action)) return sheet.close()
  if (routes[action]) return location.assign(new URL(routes[action], root))
  if (kind === 'overview') return location.assign(new URL('rooms.html#apt' + id, root))
  if (kind === 'calendar') return location.assign(new URL('calendar.html', root))
  if (action === 'sign') return showPanel('directSign')
  const key = panels[action] ? action : Object.keys(panels).find(k => k.startsWith(kind + ':'))
  if (key) showPanel(key)
})
