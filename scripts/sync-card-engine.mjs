// 兴趣卡沙箱只上传子工程。按白名单同步战斗源码，不复制 Web 入口、状态库或设备实现。
import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'

const source = path => readFileSync(new URL('../src/' + path + '.ts', import.meta.url), 'utf8')
const target = new URL('../platforms/douyin-card/src/engine/shared.ts', import.meta.url)
const modules = ['Waves', 'BugArmor', 'JellyVisuals', 'Enemy', 'Lord',
  'EnemyManager', 'Rift', 'ParticleSystem', 'WeaponSystem', 'RadarSystem']
const types = new Set()

// 只替换类型位置的 THREE，运行时构造器全部来自注入的画布实例。
function scoped(name) {
  const text = source('engine/' + name)
  const file = ts.createSourceFile(name + '.ts', text, ts.ScriptTarget.Latest, true)
  const edits = []
  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const dep = node.moduleSpecifier.text
      if (!['three', './Progression', '../types/game', '../state/GameState', ...modules.map(m => './' + m)].includes(dep))
        throw Error('请先核对新增平台依赖 ' + dep)
      edits.push([node.getStart(), node.end, ''])
    }
    if (ts.isTypeReferenceNode(node) && node.typeName.getText().startsWith('THREE.')) {
      types.add(node.typeName.right.text)
      edits.push([node.getStart(), node.getStart() + 5, 'CardTypes'])
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  let body = text
  for (const [start, end, value] of edits.reverse()) body = body.slice(0, start) + value + body.slice(end)
  return '// ' + name + '.ts\n' + body.trim().replace(/^export /gm, '').replace(/^(.+)$/gm, '  $1')
}

// 只抽取无尽模式需要的纯配置，不引入包含浏览器存储的 GameState。
const state = ts.createSourceFile('GameState.ts', source('state/GameState'), ts.ScriptTarget.Latest, true)
const rules = state.statements.filter(s => /^export (const (MAX_HEALTH|MAGAZINE_SIZE|bestiary) |function endlessWave\()/.test(s.getText()))
const body = modules.map(scoped).join('\n\n')
const aliases = [...types].sort().map(name => {
  if (name === 'Mesh') return "  type Mesh<G = InstanceType<ScopedThreejs['BufferGeometry']>, M = Material | Material[]> = InstanceType<ScopedThreejs['Mesh']> & { geometry: G; material: M }"
  if (name === 'Intersection') return "  type Intersection = ReturnType<InstanceType<ScopedThreejs['Raycaster']>['intersectObjects']>[number]"
  return '  type ' + name + " = InstanceType<ScopedThreejs['" + name + "']>"
})
writeFileSync(target, `// 由 scripts/sync-card-engine.mjs 从 H5 源码同步，修改原模块后重新同步。
import type { ScopedThreejs } from '@open-dy/threejs'
declare namespace CardTypes {
${aliases.join('\n')}
}
${source('types/game')}
// 局内强化、连杀及评级与 H5 共用同一份纯规则。
${source('engine/Progression')}
${rules.map(s => s.getText()).join('\n')}

// 共享几何体、材质、向量只属于当前画布，页面销毁后不跨实例复用。
export function createCombat(THREE: ScopedThreejs) {
${body}
  return { EnemyManager, WeaponSystem, ParticleSystem, RadarSystem, emptyLevels, disposeBugArmor }
}
`)

// 保留 H5 的设计像素，避免 Taro 再次缩放。排除桌面调试面板和浏览器挂载层。
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8')
const sections = css.split(/(?=\/\* ==================== )/)
const mobile = sections.slice(1).filter(part => !/^\/\* =+ (Debug Panel|3-Layer)/.test(part))
const theme = css.slice(0, css.indexOf('}') + 1).replace(':root', '.guard')
const styles = [theme, ...mobile].join('\n').replace(/(\d)px/g, '$1PX')
writeFileSync(new URL('../platforms/douyin-card/src/pages/index/guard.css', import.meta.url),
  '/* 由 sync-card-engine.mjs 同步 H5 主题与战斗界面。 */\n' + styles)
