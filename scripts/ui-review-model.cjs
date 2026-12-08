const http = require('node:http')
const fs = require('node:fs/promises')
const { join } = require('node:path')

// Deterministic loopback-only model used by the native migration acceptance.
// It presents an existing temporary Markdown file, then returns closing prose.
async function createReviewModel(profile, { fileCount = 1 } = {}) {
  const documents = join(profile, 'documents')
  const workspace = join(documents, 'luokuiai-eai/default-workspace')
  await fs.mkdir(workspace, { recursive: true })
  const file = join(workspace, 'migration-deliverable.md')
  await fs.writeFile(file, '# Migration deliverable\n\nLocal review fixture.\n')
  const files = [{ path: file, description: 'Migration review document' }]
  for (let index = 1; index < fileCount; index++) {
    const path = join(workspace, `migration-deliverable-${index + 1}.md`)
    await fs.writeFile(path, `# Migration deliverable ${index + 1}\n`)
    files.push({ path, description: `Migration review document ${index + 1}` })
  }
  let requests = 0
  const server = http.createServer(async (request, response) => {
    try {
      let text = ''
      for await (const chunk of request) text += chunk
      const body = JSON.parse(text)
      requests++
      const presented = body.messages?.some(message => message.role === 'tool')
      const tool = body.tools?.find(row => row.function?.name === 'present')
      const toolCalls = !presented && tool ? [{ index: 0, id: 'migration-present', type: 'function', function: {
        name: tool.function.name, arguments: JSON.stringify({ files }),
      } }] : undefined
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      const emit = (delta, finish_reason) => response.write(`data: ${JSON.stringify({ id: `migration-${requests}`, object: 'chat.completion.chunk', created: 1, model: 'review', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
      emit({ role: 'assistant' }, null)
      emit(toolCalls ? { tool_calls: toolCalls } : { content: `Review complete. Open \`${file.replaceAll('\\', '/')}\` for the deliverable.` }, null)
      emit({}, toolCalls ? 'tool_calls' : 'stop')
      response.end('data: [DONE]\n\n')
    } catch (error) {
      response.writeHead(500)
      response.end(String(error))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  process.env.DSH_UI_REVIEW_KEY = 'local-review-fixture'
  const providers = { 'migration-review': { displayName: 'Migration review', api: 'openai-completions',
    apiKeyEnv: 'DSH_UI_REVIEW_KEY', baseURL: `http://127.0.0.1:${server.address().port}/v1`, models: [{ id: 'review', name: 'Review fixture' }] } }
  const web = join(profile, 'harness/profiles/web')
  await fs.mkdir(web, { recursive: true })
  await fs.writeFile(join(web, 'cordis.patch.yml'), `- id: workspace-controller\n  config:\n    documentsDirectory: ${JSON.stringify(documents)}\n- id: llm-pi-ai\n  config:\n    providers: ${JSON.stringify(providers)}\n`)
  return { file, get requests() { return requests }, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }) }
}

async function submitReview(page) {
  const work = page.locator('#dsh-panel-work')
  const trigger = work.getByRole('button', { name: /请选择模型|选择模型，当前/ }).first()
  await trigger.click()
  const picker = page.getByRole('dialog', { name: '模型选择', exact: true })
  await picker.waitFor()
  await picker.getByRole('tab', { name: 'Migration review', exact: true }).click()
  await picker.getByRole('radio', { name: 'Migration review Review fixture', exact: true }).click()
  await picker.waitFor({ state: 'hidden' })
  const editor = work.locator('[contenteditable="true"]').first()
  await editor.fill('Create the local migration review result.')
  await editor.press('Enter')
  await work.getByText('Review complete.', { exact: false }).first().waitFor({ timeout: 90000 })
  return work
}

module.exports = { createReviewModel, submitReview }
