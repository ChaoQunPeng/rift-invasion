// 兴趣卡沙箱只上传子工程。按白名单同步战斗源码，不复制 Web 入口、状态库或设备实现。
import { readFileSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'

const source = path => readFileSync(new URL('../src/' + path + '.ts', import.meta.url), 'utf8')
const target = new URL('../platforms/douyin-card/src/engine/shared.ts', import.meta.url)
// 注册表是道具清单的唯一来源，只收录 items 目录下直接导入的定义。
const pickupModules = ts.createSourceFile('registry.ts', source('engine/pickups/registry'), ts.ScriptTarget.Latest)
  .statements.filter(ts.isImportDeclaration)
  .map(node => node.moduleSpecifier.text)
  .filter(dep => /^\.\/items\/\w+$/.test(dep))
  .map(dep => posix.join('pickups', dep))
const modules = ['Waves', 'BugArmor', 'JellyVisuals', 'Enemy', 'Lord',
  'EnemyManager', 'Rift', 'ParticleSystem', 'pickups/PickupTypes', ...pickupModules,
  'pickups/registry', 'pickups/PickupManager', 'pickups/PickupRenderer', 'WeaponSystem', 'RadarSystem']
const types = new Set()

// 只在兴趣卡产物中接入独立刷怪规则。源模块结构变化时中止同步，避免悄悄恢复 H5 规则。
function adaptCardSpawns(sourceText) {
  const changes = [
    // 兴趣卡无尽模式开局已回正，首帧在准星前生成眼怪，沿用正常刷怪间隔。
    [/this\.spawnTimer = 0\.5;/, 'this.spawnTimer = 0;'],
    [/this\.wave\?\.id === 'intro' && this\.spawnedTotal === 0/, 'this.spawnedTotal === 0'],
    // 首只眼怪停留 1.5 秒，不影响后续随机刷怪。
    [/, 0, eyeSkin\);/, ', this.spawnedTotal === 0 ? 1.5 : 0, eyeSkin);'],
    [/经典模式按局内秒数推进，生存模式沿用原刷怪曲线。/, '兴趣卡按无尽波次控制刷怪，怪物成长仍使用 elapsedProgress。'],
    [/classicTime: number \| null\): EnemyUpdateEvents/, 'classicTime: number | null, cardWave: number): EnemyUpdateEvents'],
    [/\/\/ 各画质沿用[^\n]+\n +const targetMax = [^;]+;/, 'const { interval, limit: targetMax } = cardSpawnStage(cardWave);'],
    [/\/\/ Spawn interval tightens[\s\S]*?this\.spawnTimer = wave[^;]+;/, '// 成功生成后再随机浮动 ±15%，满场时不累积补刷次数。\n        this.spawnTimer = interval * (0.85 + Math.random() * 0.3);'],
    [/\/\/ Horizontal azimuth:[\s\S]*?const horiz =/, 'const azimuth = cardAzimuth();\n    const elevation = cardElevation();\n    const horiz ='],
  ]
  for (const [pattern, replacement] of changes) {
    if (!pattern.test(sourceText)) throw Error('请核对兴趣卡刷怪适配位置 ' + pattern)
    sourceText = sourceText.replace(pattern, replacement)
  }
  return sourceText
}

// 只替换类型位置的 THREE，运行时构造器全部来自注入的画布实例。
function scoped(name) {
  const text = source('engine/' + name)
  const file = ts.createSourceFile(name + '.ts', text, ts.ScriptTarget.Latest, true)
  const edits = []
  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const dep = node.moduleSpecifier.text
      // 嵌套目录使用相对路径，解析后仍须命中共享源码白名单。
      const resolved = posix.join(posix.dirname(name), dep)
      if (!['three', './Progression', '../types/game', '../state/GameState'].includes(dep) &&
          !(dep.startsWith('.') && modules.includes(resolved)))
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
  if (name === 'EnemyManager') body = adaptCardSpawns(body)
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
import { cardAzimuth, cardElevation, cardSpawnStage } from './CardSpawn'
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
  return { EnemyManager, PickupRenderer, WeaponSystem, ParticleSystem, RadarSystem, emptyLevels, disposeBugArmor }
}
`)

// 推广页独立打包，只同步造型模块，避免引入战斗引擎和第二份手写模型。
const visuals = scoped('JellyVisuals')
const visualTypes = aliases.filter(alias => visuals.includes('CardTypes.' + alias.trim().split(' ')[1]))
writeFileSync(new URL('../platforms/douyin-card/opencard/src/engine/jelly.ts', import.meta.url),
  `// 由 scripts/sync-card-engine.mjs 同步，修改源文件 src/engine/JellyVisuals.ts。
import type { ScopedThreejs } from '@open-dy/threejs'
declare namespace CardTypes {
${visualTypes.join('\n')}
}

/** 几何体、着色器只在本张推广卡画布内共享。 */
export function createJellyGallery(THREE: ScopedThreejs) {
${visuals}
  return { buildJellyFamily, disposeSharedJellyAssets }
}
`)

// 保留 H5 的设计像素，避免 Taro 再次缩放。排除桌面调试面板和浏览器挂载层。
const css = readFileSync(new URL('../src/styles/game.css', import.meta.url), 'utf8')
// 兴趣卡已有独立的阵亡过场，只同步共用的战斗与拾取样式。
const sections = css.replace(/\/\* 阵亡时仅处理摄像头[\s\S]*?(?=\/\* 拾取提示)/, '').split(/(?=\/\* ==================== )/)
const mobile = sections.slice(1).filter(part => !/^\/\* =+ (Debug Panel|3-Layer)/.test(part))
const theme = css.slice(0, css.indexOf('}') + 1).replace(':root', '.guard')
const styles = [theme, ...mobile].join('\n').replace(/(\d)px/g, '$1PX')
// Taro 使用 View 渲染按钮和波前，按状态类映射 H5 原生按钮与标签选择器。
const cardStyles = styles
  .replaceAll('.pulse-button:enabled', '.pulse-button.ready')
  .replaceAll('.pulse-button:disabled', '.pulse-button.charging')
  .replaceAll('.pulse-button strong', '.pulse-button .pulse-label')
  .replaceAll('.pulse-button.charging strong', '.pulse-button.charging .pulse-label')
  .replaceAll('.pulse-wave i', '.pulse-wave .pulse-ring')
writeFileSync(new URL('../platforms/douyin-card/src/pages/index/guard.css', import.meta.url),
  '/* 由 sync-card-engine.mjs 同步 H5 主题与战斗界面。 */\n' + cardStyles)
