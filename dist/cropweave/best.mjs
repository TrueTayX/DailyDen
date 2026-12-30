import {score, validLayout} from './engine.mjs?v=573ffc36ef'

// Only complete farms compete. Keep the first layout in a tie.
export function rememberBest(run,coins) {
  if (!run.best || coins>run.best.coins) run.best={board:run.board.slice(),coins}
}

export function loadBest(plot,run) {
  if (run.result) return null
  if (validLayout(plot,run.best?.board)) {
    return {board:run.best.board,coins:score(plot,run.best.board)}
  }
  // Older saves have only single-cell moves. Walk backwards without changing the save.
  let best=null
  const board=run.board.slice()
  for (let i=run.history.length;i>=0;i--) {
    if (validLayout(plot,board)) {
      const coins=score(plot,board)
      if (!best || coins>=best.coins) best={board:board.slice(),coins}
    }
    const move=run.history[i-1]
    if (!Number.isInteger(move?.index)||!plot.open.includes(move.index)) break
    board[move.index]=move.before
  }
  return best
}

export function restoreBest(run,selected) {
  run.history.push({restore:run.board,selected})
  run.board=run.best.board.slice()
}

export function undoMove(run) {
  const move=run.history.pop()
  if (move.restore) run.board=move.restore
  else run.board[move.index]=move.before
  run.undos++
  return move
}
