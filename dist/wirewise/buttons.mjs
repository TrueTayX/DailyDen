// The controls that analytics counts, by element ID. Lights are not counted.
export const CONTROLS = [
  'help-button', 'settings-button', 'sound-button', 'restart', 'highlights', 'hint', 'next', 'share', 'replay',
  'play-today', 'open-today', 'help-tutorial', 'settings-tutorial', 'tutorial-skip', 'tutorial-reset', 'tutorial-done',
  'contrast', 'assist', 'vibration', 'reset-tips', 'exit-replay', 'dismiss-tip',
]

export function buttonName(control) {
  if (CONTROLS.includes(control.id)) return control.id
  if (control.dataset.rule) return 'rule-' + control.dataset.rule
  if (control.matches('.demo')) return 'help-example'
  if (control.matches('form[method="dialog"] button')) return 'close-' + control.closest('dialog').id
  const link = control.getAttribute('href')
  if (link === '/') return 'home'
  if (link === '/cropweave/') return 'cropweave'
  if (!control.matches('.site-footer a')) return null
  return link?.startsWith('mailto:sponsor@') ? 'sponsor' : link?.startsWith('mailto:feedback@') ? 'contact'
    : link?.includes('privacy') ? 'privacy' : 'about'
}
