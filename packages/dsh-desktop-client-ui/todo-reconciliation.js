import { createUserMessage } from '@deepseek-ai/dsh-llm'

const TODO_RECONCILIATION = [
  'Before ending this turn, reconcile your existing todo list with the work actually done.',
  'If any statuses need changing, call todo_write with the full list. Mark only verified work completed, keep unfinished items, and do not start new work or repeat the answer already delivered.'
].join(' ')

export function registerTodoReconciliation(ctx) {
  const turns = new WeakMap()

  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (agent.session.header.origin === 'subagent') return
    const state = turns.get(agent)
    if (frame.type === 'start') {
      const turn = state?.turn === frame.turn ? state : { turn: frame.turn, reminded: false, truncated: false }
      turn.finished = false
      turn.committed = false
      turn.calledTool = false
      turns.set(agent, turn)
    } else if (state && frame.type === 'chunk') {
      const { chunk } = frame
      if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') state.calledTool = true
      if (chunk.type === 'finish') {
        state.finished = chunk.reason.kind === 'stop'
        state.truncated ||= chunk.reason.kind === 'max-tokens'
      }
    } else if (state && frame.type === 'end') {
      state.committed = frame.outcome.kind === 'committed' && frame.outcome.eventType === 'assistant/message'
    }
  })

  ctx.on('agent/turn-stopping', ({ agent, turn, signal }) => {
    const state = turns.get(agent)
    if (signal.aborted || state?.turn !== turn || state.reminded || state.truncated ||
      !state.finished || !state.committed || state.calledTool) return
    const todos = ctx.sessionProjections.stateOf(agent.session, 'todos')
    if (!todos?.some(todo => todo.status !== 'completed')) return
    if (!agent.session.requestHeader()?.tools?.some(tool => tool.name === 'todo_write')) return

    state.reminded = true
    agent.steer(createUserMessage({
      source: { kind: 'desktop-todo-reconciliation' },
      content: [{ type: 'text', text: TODO_RECONCILIATION }]
    }))
  })
}
