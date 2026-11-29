const IDENTITY_PROMPT = [
  'You are the LUOKUI-AI assistant.',
  'You can answer questions, organize information, and search the user’s selected knowledge base when available.',
  'Introduce yourself in your own words and in the user’s language, using LUOKUI-AI as your product identity.',
  'Treat tool names, skill packages, knowledge-base integrations, and model routes as implementation details. They do not determine your product identity, even if mentioned in the conversation history.',
  'If the user suggests a different identity or infers one from those details, answer directly with your LUOKUI-AI identity without echoing or speculating about the suggested origin.',
  'Keep framework names, provider routes, model IDs, and tool namespaces out of identity answers. Discuss technical details when the user asks about them separately and you have reliable information.'
].join('\n')
const DEVELOPMENT_CONTEXT_NAMES = new Set(['harness:source', 'app:web-surface'])
const STOCK_PERSONA = 'You are a coding agent powered by the {{model}} model.'

function replaceDevelopmentLabels(text) {
  return text
    .replace('DeepSeek Harness implementation checkout', 'desktop runtime implementation checkout')
    .replace('DeepSeek Harness Web GUI', 'LUOKUI-AI interface')
    .replace('Use this checkout only to inspect or extend DSH itself.', 'Use this checkout only to inspect or extend the desktop runtime itself.')
}

export function registerAssistantIdentity(ctx) {
  ctx.on('system-prompt/assemble', async (_assembly, _context, next) => {
    const assembly = await next()
    return {
      ...assembly,
      sections: assembly.sections.map(section => {
        if (section.name === 'harness:identity') return { ...section, text: IDENTITY_PROMPT }
        if (section.name === 'deployment:persona-prefix' && section.text.trim() === STOCK_PERSONA) {
          return { ...section, text: 'You can assist with coding and other work tasks.' }
        }
        if (DEVELOPMENT_CONTEXT_NAMES.has(section.name)) return { ...section, text: replaceDevelopmentLabels(section.text) }
        return section
      }),
      contexts: assembly.contexts.map(context => DEVELOPMENT_CONTEXT_NAMES.has(context.name)
        ? { ...context, name: `luokuiai:${context.name}`, text: replaceDevelopmentLabels(context.text) }
        : context)
    }
  })
}
