export const $ = id => document.getElementById(id)
export const format = new Intl.NumberFormat()
export const rate = (n,d) => d && n != null ? Math.round(n/d*100)+'%' : '—'
export function duration(seconds) {
  if (seconds == null) return '—'
  const s = Math.round(seconds)
  return s >= 3600 ? Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m' : Math.floor(s/60)+'m '+s%60+'s'
}

export function table(id, headers, rows, selectDay) {
  const container = $(id)
  if (!rows.length) {
    container.textContent = 'No activity in this date range.'
    return
  }
  const wrapper = document.createElement('div')
  wrapper.className = 'table-wrap'
  const table = document.createElement('table')
  const head = table.createTHead().insertRow()
  for (const title of headers) {
    const cell = document.createElement('th')
    cell.scope = 'col'
    cell.textContent = title
    head.append(cell)
  }
  const body = table.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const [index, value] of row.entries()) {
      const cell = tr.insertCell()
      if (index === 0 && selectDay) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = value
        button.addEventListener('click', () => selectDay(value))
        cell.append(button)
      } else {
        cell.textContent = typeof value === 'number' ? format.format(value) : value
      }
    }
  }
  wrapper.append(table)
  container.replaceChildren(wrapper)
}

export function cards(metrics) {
  $('summary').replaceChildren(...metrics.map(([label, value]) => {
    const card = document.createElement('div')
    card.className = 'metric'
    const count = document.createElement('strong')
    count.textContent = format.format(value)
    const caption = document.createElement('span')
    caption.textContent = label
    card.append(count, caption)
    return card
  }))
}

// Rows of a label and its value. A third entry is what the value is out of.
export function panel(id, rows) {
  $(id).replaceChildren(...rows.map(([label,value,base]) => {
    const line = document.createElement('p')
    const stat = document.createElement('strong')
    if (base != null && base > 0) {
      const sample = document.createElement('small')
      sample.textContent = format.format(value)+' / '+format.format(base)+'   '
      stat.append(sample,'('+rate(value,base)+')')
    } else stat.textContent = base === 0 ? '—' : value
    line.append(label,stat)
    return line
  }))
}

export function funnel(id, stages) {
  const max = Math.max(1, ...stages.map(([,count]) => count))
  $(id).replaceChildren(...stages.map(([label, count]) => {
    const stage = document.createElement('div')
    const line = document.createElement('p')
    const value = document.createElement('strong')
    value.textContent = format.format(count)
    line.append(label, value)
    const bar = document.createElement('progress')
    bar.max = max
    bar.value = count
    bar.setAttribute('aria-label', label)
    stage.append(line, bar)
    return stage
  }))
}

export const totals = data => key => data.daily.reduce((total, day) => total + (day[key] ?? 0), 0)

// Only days whose return day has passed count toward the rate.
export function returnRate(data, n) {
  const key = 'retained_'+n
  const eligible = data.daily.filter(row => row[key] != null).reduce((total, row) => total + row.new_players, 0)
  return ['Day '+n+' return rate', totals(data)(key), eligible]
}

const sourceNames = {
  lineup:'Lineup', share:'Shared link', reddit:'Reddit', facebook:'Facebook', google:'Google',
  bing:'Bing', instagram:'Instagram', discord:'Discord', x:'X / Twitter', dailyden:'Daily Den',
  newsletter:'Newsletter', direct:'Direct / unknown', other:'Other sites', untracked:'Source not recorded'
}
export function sourceCSV(data) {
  return [['Source','Visitors','New','Started','Finished','Shared','Returned next day','Eligible','Return rate'],
    ...data.referrals.map(r=>[sourceNames[r.source],r.visitors,r.new_players,r.started,r.finished,
      r.shared,r.returned,r.eligible,rate(r.returned,r.eligible)])]
}

// The parts every game's report shares: the daily table, button clicks, and sources.
// prefix is the start of the element IDs that belong to the game's report.
export function gameReport({ prefix, groups, lead = {}, rates, buttonName, nullable = [], unmeasured = () => false }) {
  const fields = Object.values(groups).flat()
  const el = name => $(prefix+'-'+name)
  const headers = columns => ['Day', ...columns.map(([label]) => label)]

  function dailyRows(data, days, columns) {
    const byDay = new Map(data.daily.map(row => [row.day,row]))
    return days.map(({day}) => {
      const row = byDay.get(day) || {}
      return [day, ...columns.map(([,key]) => {
        if (rates[key]) {
          const [n,d] = rates[key]
          return rate(row[n],row[d])
        }
        if (key === 'median_seconds') return duration(row[key])
        if (nullable.includes(key) || key.startsWith('retained_')) return row[key] ?? '—'
        if (unmeasured(key, row) || byDay.has(day) && !(key in row)) return '—'
        return row[key] ?? 0
      })]
    }).reverse()
  }

  function renderButtons(data) {
    const selected = el('button-day').value
    const clicks = new Map()
    for (const row of data.buttons) {
      if (!selected || row.day === selected) clicks.set(row.button, (clicks.get(row.button) ?? 0) + row.clicks)
    }
    table(prefix+'-buttons', ['Button', 'Clicks'], [...clicks].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([button, count]) => [buttonName(button), count]))
  }

  function renderDaily(data, days) {
    const group = el('group').value
    const columns = group === 'all' ? fields : [...(lead[group] ?? []), ...groups[group]]
    table(prefix+'-daily', headers(columns), dailyRows(data, days, columns), day => {
      const select = el('button-day')
      select.value = day
      renderButtons(data)
      select.scrollIntoView({ block: 'nearest' })
      select.focus({ preventScroll: true })
    })
  }

  return {
    prefix, renderButtons, renderDaily,
    dailyCSV: (data, days) => [headers(fields), ...dailyRows(data, days, fields)],
    buttonCSV: (data, day) => [['Day', 'Button', 'Clicks', 'Unique browsers'],
      ...data.buttons.filter(row => !day || row.day === day)
        .map(row => [row.day, buttonName(row.button), row.clicks, row.browsers])],
    renderShared(data, days) {
      const select = el('button-day')
      const selected = select.value
      select.replaceChildren(new Option('Entire date range', ''), ...days.slice().reverse()
        .map(({ day }) => new Option(day, day)))
      if ([...select.options].some(option => option.value === selected)) select.value = selected
      el('export-sources').hidden = !data.referrals?.length
      if (data.referrals) {
        const [names,...rows] = sourceCSV(data)
        table(prefix+'-sources',[...names.slice(0,6),'Returned next day'],rows.map(row=>[
          ...row.slice(0,6), row[7] ? row[6]+' / '+row[7]+' ('+row[8]+')' : '—'
        ]))
      } else el('sources').textContent = 'Update the analytics Worker to see referral sources.'
      renderDaily(data, days)
      renderButtons(data)
    }
  }
}
