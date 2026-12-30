import {score} from './engine.mjs?v=573ffc36ef'
import {lesson,patch,practiceBoard} from './guidance.mjs?v=573ffc36ef'
import {sprite} from './config.mjs?v=573ffc36ef'

export function setupTutorial(store,track) {
  const get=id=>document.getElementById(id)
  const dialog=get('tutorial')
  const hand=get('tour-hand'), board=get('tour-board')
  let step,selected,firstTour

  function image(id) {
    const img=document.createElement('img')
    img.alt=''
    img.src=sprite[id]
    return img
  }
  function draw(moveFocus=true) {
    const action=lesson[step]
    if (firstTour && !action) {
      firstTour=false
      track('tour_complete')
    }
    const layout=practiceBoard(step)
    const details=score(patch,layout,true)
    const tile=action && patch.config.tiles[patch.byId[action.tile]]
    const ready=selected||action?.remove
    get('tour-step').textContent=action?'Practice · '+(step+1)+' of '+lesson.length:'Practice complete'
    get('tour-score').textContent=details.coins+' coins'
    get('tour-text').textContent=action?.tip??'Water, protection and pollination each count once per crop. Combine all three for a bigger harvest!'
    get('tour-task').textContent=!action?'Check today’s rule, place every tile and rearrange until you’re happy. Finish to save your score.':
      action.remove?'Pick up the highlighted Well.':ready?'Place the '+tile.name+' on the marked square.':'Choose the '+tile.name+' below.'
    board.replaceChildren()
    hand.replaceChildren()
    for (const [i,type] of layout.entries()) {
      const cell=document.createElement('button')
      const target=ready&&i===action?.at
      cell.type='button'
      cell.className='cell'+(type>=0?' occupied':'')
      cell.disabled=!target
      const label=type>=0?patch.config.tiles[type].name:'empty'
      cell.setAttribute('aria-label',(target?(action.remove?'Pick up ':'Place ')+tile.name:label)+', row '+(Math.floor(i/3)+1)+', column '+(i%3+1))
      if (type>=0) cell.append(image(patch.config.tiles[type].id))
      if (i===4 && type>=0) {
        const value=document.createElement('span')
        value.className='tile-value'
        value.textContent=details.tiles[i].total
        cell.append(value)
      }
      if (target) {
        if (!action.remove) cell.textContent='+'
        cell.onclick=()=>{step++;selected=false;draw()}
      }
      board.append(cell)
    }
    hand.hidden=!action
    get('tour-total').hidden=Boolean(action)
    for (const [id,count] of Object.entries(patch.puzzle.hand)) {
      const type=patch.byId[id]
      const button=document.createElement('button')
      button.type='button'
      button.className='tile'
      button.disabled=!action||id!==action.tile||action.remove
      button.setAttribute('aria-pressed',String(selected&&!button.disabled))
      const name=document.createElement('small'),quantity=document.createElement('span')
      name.textContent=patch.config.tiles[type].name
      quantity.className='count'
      quantity.textContent=count-layout.filter(t=>t===type).length
      button.append(image(id),name,quantity)
      button.onclick=()=>{selected=!selected;draw()}
      hand.append(button)
    }
    get('tour-back').disabled=step===0
    get('tour-next').hidden=Boolean(action)
    get('tour-skip').hidden=!action
    if (moveFocus) (action?(ready?board:hand).querySelector('button:enabled'):get('tour-next')).focus()
  }
  dialog.addEventListener('close',()=>store.write('tour',true))
  get('tour-back').onclick=()=>{step--;selected=false;draw()}
  get('tour-next').onclick=()=>dialog.close()
  return (initial=false)=>{
    firstTour=initial
    if (initial) track('tour_start')
    step=0
    selected=false
    draw(false)
    dialog.showModal()
    hand.querySelector('button:enabled').focus()
  }
}
