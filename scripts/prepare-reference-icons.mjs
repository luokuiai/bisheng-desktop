import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createHash } from 'node:crypto'
import ts from 'typescript'

const BEGIN = '/* BISHENG_REFERENCE_ICONS_BEGIN */'
const END = '/* BISHENG_REFERENCE_ICONS_END */'
const parse = text => ts.createSourceFile('runtime.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
const one = (items, label) => {
  if (items.length !== 1) throw new Error(`Reference icon build contract changed: ${label} (${items.length})`)
  return items[0]
}
const find = (node, predicate) => {
  const result = []
  const visit = child => { if (predicate(child)) result.push(child); ts.forEachChild(child, visit) }
  visit(node)
  return result
}

const findExported = (ast, name) => {
  const assignments = find(ast, node => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(node.left) && node.left.expression.getText(ast) === 'exports' &&
    node.left.name.getText(ast) === name && ts.isIdentifier(node.right))
  if (assignments.length === 1) return assignments[0].right.text
  const props = find(ast, node => ts.isPropertyAssignment(node) && node.name.getText(ast) === name && ts.isIdentifier(node.initializer))
  return one(props, `public ${name} export`).initializer.getText(ast)
}
const findFunction = (ast, name) => one(find(ast, node => ts.isFunctionDeclaration(node) && node.name?.text === name), `function ${name}`)

const unwrapComma = expr => {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression
  return ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.CommaToken ? expr.right : expr
}

/** Project canonical artwork into Harness's prebundled shared module at build time.
 * The public export locates the implementation; minified names are discovered.
 * Original builtin cases remain intact. Version/shape drift fails the build.
 */
const CANONICAL_SKILL_ARTWORK = `function SkillReferenceArtwork({ size = 16, className }) {
  return jsxs("svg", { width: size, height: size, className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
    children: [jsx("path", { d: "M19 17V5C19 4.46957 18.7893 3.96086 18.4142 3.58579C18.0391 3.21071 17.5304 3 17 3H4" }), jsx("path", { d: "M8 21H20C20.5304 21 21.0391 20.7893 21.4142 20.4142C21.7893 20.0391 22 19.5304 22 19V18C22 17.7348 21.8946 17.4804 21.7071 17.2929C21.5196 17.1054 21.2652 17 21 17H11C10.7348 17 10.4804 17.1054 10.2929 17.2929C10.1054 17.4804 10 17.7348 10 18V19C10 19.5304 9.78929 20.0391 9.41421 20.4142C9.03914 20.7893 8.53043 21 8 21ZM8 21C7.46957 21 6.96086 20.7893 6.58579 20.4142C6.21071 20.0391 6 19.5304 6 19V5C6 4.46957 5.78929 3.96086 5.41421 3.58579C5.03914 3.21071 4.53043 3 4 3C3.46957 3 2.96086 3.21071 2.58579 3.58579C2.21071 3.96086 2 4.46957 2 5V7C2 7.26522 2.10536 7.51957 2.29289 7.70711C2.48043 7.89464 2.73478 8 3 8H6" }), jsx("path", { d: "M16.1141 10.376C14.3469 7.97923 12.2072 5.85483 11.1976 6.52214C10.1881 7.19017 12.3711 11.9769 11.9884 12.7778C11.6057 13.5788 10.0094 12.3116 9.42425 11.0248" })]
  });
}`

const CANONICAL_HAMMER_ARTWORK = `function HammerReferenceArtwork({ size = 16, className }) {
  return jsxs("svg", { width: size, height: size, className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
    children: [jsx("path", { d: "M15.0002 12L6.62718 20.373C6.22935 20.7708 5.68979 20.9943 5.12718 20.9943C4.56457 20.9943 4.025 20.7708 3.62718 20.373C3.22936 19.9752 3.00586 19.4356 3.00586 18.873C3.00586 18.3104 3.22936 17.7708 3.62718 17.373L12.0002 9M18 15L22 11M21.5 11.5L19.586 9.58596C19.2109 9.21098 19.0001 8.70235 19 8.17196V6.99996L16.74 4.73996C15.6245 3.62515 14.115 2.99432 12.538 2.98396L9 2.95996L9.92 3.77996C10.5735 4.35935 11.0967 5.07066 11.4552 5.867C11.8137 6.66335 11.9994 7.52663 12 8.39996V9.99996L14 12H15.172C15.7024 12.0001 16.211 12.2109 16.586 12.586L18.5 14.5" })]
  });
}`

export function prepareReferenceIcons(bundle, primitives = '') {
  const begin = bundle.indexOf(BEGIN)
  if (begin >= 0) {
    const end = bundle.indexOf(END, begin)
    if (end < 0 || bundle.indexOf(BEGIN, begin + 1) >= 0) throw new Error('Invalid generated reference icon region')
    bundle = bundle.slice(0, begin) + bundle.slice(end + END.length)
  }
  const ast = parse(bundle)
  const regular = findFunction(ast, findExported(ast, 'ReferenceIconRegular'))
  const call = one(find(regular, ts.isCallExpression), 'regular JSX call')
  const jsxCall = unwrapComma(call.expression)
  if (!ts.isPropertyAccessExpression(jsxCall) || jsxCall.name.text !== 'jsx') throw new Error('Expected shared JSX runtime')
  const artwork = findFunction(ast, call.arguments[0].getText(ast))
  const binding = artwork.parameters[0].name
  if (!ts.isObjectBindingPattern(binding)) throw new Error('Expected reference artwork props')
  const prop = name => one(binding.elements.filter(item => (item.propertyName ?? item.name).getText(ast) === name), name).name.getText(ast)
  const branch = one(artwork.body.statements.filter(ts.isSwitchStatement), 'builtin reference switch')
  const domains = branch.caseBlock.clauses.map(item => item.expression?.text)
  if (domains.join(',') !== 'session,file,folder') throw new Error('Upstream reference domains changed; review compatibility')

  const source = primitives ? parse(primitives) : null
  const skillDecl = source ? find(source, node => ts.isFunctionDeclaration(node) && node.name?.text === 'SkillReferenceArtwork')[0]?.getText(source) : null
  const hammerDecl = source ? find(source, node => ts.isFunctionDeclaration(node) && node.name?.text === 'HammerReferenceArtwork')[0]?.getText(source) : null
  const declarations = [skillDecl ?? CANONICAL_SKILL_ARTWORK, hammerDecl ?? CANONICAL_HAMMER_ARTWORK]
  const canonical = source ? find(source, node => ts.isFunctionDeclaration(node) && node.name?.text === 'ReferenceIconArtwork')[0] : null
  const casesText = canonical
    ? one(canonical.body.statements.filter(ts.isSwitchStatement), 'canonical switch').caseBlock.clauses
      .filter(node => ['skill', 'tool'].includes(node.expression?.text))
      .map(node => node.getText(source)).join('\n')
    : 'case "skill": return jsx(SkillReferenceArtwork, { size, className });\n    case "tool": return jsx(HammerReferenceArtwork, { size, className });'
  // A lexical block prevents collisions with all upstream minified bindings.
  const generated = `${BEGIN}{
    const { jsx, jsxs } = ${jsxCall.expression.getText(ast)};
    ${declarations.join('\n')}
    const dshKind = ${prop('kind')}, dshSize = ${prop('size')}, dshClassName = ${prop('className')};
    switch (dshKind) { ${casesText.replaceAll('{ size, className }', '{ size: dshSize, className: dshClassName }')} }
  }${END}`
  const offset = artwork.body.getStart(ast) + 1
  return bundle.slice(0, offset) + generated + bundle.slice(offset)
}

function useDshMenuExit(open, enabled, listRef, { useState, useLayoutEffect }) {
  const [wasOpen, setWasOpen] = useState(false)
  const exiting = enabled && wasOpen && !open
  useLayoutEffect(() => {
    if (!enabled || open) {
      setWasOpen(enabled && open)
      return
    }
    if (!exiting) return
    const animations = listRef.current?.getAnimations?.().filter(animation => animation.playState === 'running')
    if (!animations?.length) {
      setWasOpen(false)
      return
    }
    let active = true
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) setWasOpen(false)
    })
    return () => { active = false }
  }, [enabled, open, exiting])
  return exiting
}

export function prepareMenuPresence(bundle) {
  const ast = parse(bundle)
  const menu = findFunction(ast, findExported(ast, 'Menu'))
  const binding = menu.parameters[0].name
  if (!ts.isObjectBindingPattern(binding)) throw new Error('Expected shared Menu props')
  if (binding.elements.some(item => ['animatePresence', 'exiting'].includes((item.propertyName ?? item.name).getText(ast)))) return bundle
  const open = one(binding.elements.filter(item => (item.propertyName ?? item.name).getText(ast) === 'open'), 'Menu open prop').name.getText(ast)
  const layout = one(find(menu, node => ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'useLayoutEffect'), 'Menu positioning effect')
  const react = layout.expression.expression.getText(ast)
  const guard = layout.arguments[0].body.statements[0]
  const positioned = one(find(guard, node => ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken && node.operand.getText(ast) === open), 'Menu positioning guard').operand
  const dependency = one(layout.arguments[1].elements.filter(node => node.getText(ast) === open), 'Menu positioning dependency')
  const list = one(find(menu, node => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
    node.left.getText(ast) === open && ts.isCallExpression(node.right) && node.right.arguments.some(arg => ts.isObjectLiteralExpression(arg) &&
      arg.properties.some(prop => ts.isPropertyAssignment(prop) && prop.name.getText(ast) === 'role' && ts.isStringLiteral(prop.initializer) && prop.initializer.text === 'menu'))), 'Menu surface')
  const props = list.right.arguments[1]
  const ref = one(props.properties.filter(prop => ts.isPropertyAssignment(prop) && prop.name.getText(ast) === 'ref'), 'Menu list ref').initializer.getText(ast)
  const edits = [
    [menu.getStart(ast), menu.getStart(ast), `${useDshMenuExit.toString()}\n`],
    [binding.getStart(ast) + 1, binding.getStart(ast) + 1, 'animatePresence:dshAnimatePresence=false,'],
    [layout.getStart(ast), layout.getStart(ast), `const dshExiting=useDshMenuExit(${open},dshAnimatePresence,${ref},${react});const dshVisible=${open}||dshExiting;`],
    ...[positioned, dependency, list.left].map(node => [node.getStart(ast), node.end, 'dshVisible']),
    [props.getStart(ast) + 1, props.getStart(ast) + 1, '"data-exiting":dshExiting?"":void 0,inert:dshExiting?"":void 0,']
  ]
  return edits.sort(([start], [next]) => next - start).reduce((text, [start, end, replacement]) => text.slice(0, start) + replacement + text.slice(end), bundle)
}

export function prepareModalClose(bundle) {
  const ast = parse(bundle)
  const modal = findFunction(ast, findExported(ast, 'Modal'))
  const binding = modal.parameters[0].name
  if (!ts.isObjectBindingPattern(binding)) throw new Error('Expected shared Modal props')
  const label = one(binding.elements.filter(item => (item.propertyName ?? item.name).getText(ast) === 'closeLabel'), 'Modal close label').name.getText(ast)
  const button = one(find(modal, node => ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) &&
    node.arguments[0].text === 'button' && node.arguments[1] && ts.isObjectLiteralExpression(node.arguments[1]) &&
    node.arguments[1].properties.some(prop => ts.isPropertyAssignment(prop) && ts.isStringLiteralLike(prop.name) &&
      prop.name.text === 'aria-label' && prop.initializer.getText(ast) === label)), 'Modal close button')
  const props = button.arguments[1]
  if (props.properties.some(prop => prop.name && ts.isStringLiteral(prop.name) && prop.name.text === 'data-dsh-modal-close')) return bundle
  const offset = props.getStart(ast) + 1
  return bundle.slice(0, offset) + '"data-dsh-modal-close":"",' + bundle.slice(offset)
}

export function prepareBootCopy(bundle) {
  const copy = [
    { pattern: /\.wordmark,"(?:HARNESS|LUOKUI-AI|TanTan-AI)"\)/g, replacement: '.wordmark,"TanTan-AI")', label: 'wordmark' },
    { pattern: /\.hint,"(?:Loading plugins…|正在加载插件…)"\)/g, replacement: '.hint,"正在加载插件…")', label: 'loading status' }
  ]
  for (const { pattern, replacement, label } of copy) {
    const matches = [...bundle.matchAll(pattern)]
    if (matches.length !== 1) throw new Error(`Review frontend boot copy projection: expected one ${label}, found ${matches.length}`)
    bundle = bundle.replace(pattern, replacement)
  }
  return bundle
}

export function installReferenceIcons(root) {
  const modules = path.join(root, 'node_modules/@deepseek-ai')
  for (const name of ['dsh-web-frontend', 'dsh-client-ui-primitives']) {
    const pkg = JSON.parse(readFileSync(path.join(modules, name, 'package.json'), 'utf8'))
    if (pkg.version !== '0.2.3-alpha.3') throw new Error(`Review reference icon projection for ${name}@${pkg.version}`)
  }
  const dist = path.join(modules, 'dsh-web-frontend/dist')
  const htmlPath = path.join(dist, 'index.html')
  const html = readFileSync(htmlPath, 'utf8')
  const entry = one([...html.matchAll(/<script\b[^>]*src="\.\/(assets\/[^"?]+\.js)(?:\?[^" ]*)?"/g)], 'frontend entry')[1]
  const target = path.join(dist, entry)
  const bootResult = prepareBootCopy(readFileSync(target, 'utf8'))
  writeFileSync(target, bootResult)
  const primitivesClientPath = path.join(modules, 'dsh-client-ui-primitives/lib/client.js')
  const primitives = readFileSync(path.join(modules, 'dsh-client-ui-primitives/lib/index.js'), 'utf8')
  const primitivesResult = prepareModalClose(prepareMenuPresence(prepareReferenceIcons(readFileSync(primitivesClientPath, 'utf8'), primitives)))
  writeFileSync(primitivesClientPath, primitivesResult)
  const revision = createHash('sha256').update(bootResult).digest('hex').slice(0, 16)
  writeFileSync(htmlPath, html.replace(/(<script\b[^>]*src="\.\/assets\/[^"?]+\.js)(?:\?[^" ]*)?"/, `$1?bisheng-reference-icons=${revision}"`))
  console.log('Prepared shared frontend reference icons from canonical primitives')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  installReferenceIcons(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
}
