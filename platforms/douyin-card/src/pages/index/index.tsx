import { Camera, Canvas, Text, View } from '@tarojs/components'
import { useCustomNavLayout } from '@/hooks/use-custom-nav-layout'
import { useCardPlatform } from '../../engine/useCardPlatform'
import { bestiary, endlessWave } from '../../engine/shared'
import { BattleHud } from './BattleHud'
import { inset } from './inset'
import './guard.css'
import './index.css'

type Controls = ReturnType<typeof useCardPlatform>

// 首页与战斗共享画布，但首次点开始后才请求相机和体感权限。
function Home({ game, top }: { game: Controls; top: number }) {
  const { record, longest } = game.hud.profile
  return <View className="home-screen">
    <View className="home-bg-grid" /><View className="home-rift-glow" />
    {['cyan', 'pink', 'amber'].map(color => <View key={color} className={'home-jelly-orb orb-' + color} />)}
    <View className="home-rift-ring ring-a" /><View className="home-rift-ring ring-b" />
    {/* 背景铺满屏幕，正文从宿主导航下方开始，短屏只滚动正文。 */}
    <View className="guard-scroll" style={{ top: top + 'px' }}>
      {/* 宿主会重置外边距，使用独立弹性区分配余高，短屏保留最小间隔。 */}
      <View className="guard-stack">
        <View className="guard-space guard-before" />
        <View className="guard-heading">
          <View className="home-tag">AR 霓虹果冻灵体 · 3DoF 体感射击</View>
          <View className="home-title">守卫果冻</View>
          <View className="home-subtitle">JELLY GUARD</View>
          <View className="home-record">无尽挑战 · 最高分 {record}
            {longest > 0 && ' · 最长 ' + longest.toFixed(1) + ' 秒 · 第 ' + endlessWave(longest) + ' 波'}
          </View>
        </View>
        <View className="guard-space guard-between" />
        <View className="guard-menu">
          <View className="guard-buttons">
            <View className="btn-primary" style={{ minHeight: '56px' }} onClick={game.failed ? game.start : game.mounted ? game.restart : undefined}>
              {game.failed ? '画布加载失败 · 重试' : game.mounted ? '开始守护' : '正在准备防线…'}
            </View>
          </View>
          <View className="safety-notice" style={{ padding: '10px 12px' }}>
            <View>请在空旷处站立或坐着游玩，无需走动。</View>
            <View>转身时留意周围障碍物。</View>
          </View>
        </View>
        <View className="guard-space guard-after" />
      </View>
    </View>
  </View>
}

// 结算内容在卡片内部独立排列。短屏由外层卡片滚动，避免挤压统计行和触控区。
const resultLayout = {
  card: inset('20px', '4vw'),
  stack: { display: 'flex', flexDirection: 'column' as const, gap: '14px' },
  stat: inset('9px', '6px'),
  score: { ...inset('12px', '8px'), margin: 0 },
  button: { ...inset('0px', '12px'), minHeight: '48px', display: 'flex', alignItems: 'center', justifyContent: 'center' },
}

// 独占弹层由战局阶段决定，关闭图鉴回到打开前的页面。
function Panel({ game }: { game: Controls }) {
  const h = game.hud
  const seen = h.profile.discovered
  const species = Object.keys(bestiary) as (keyof typeof bestiary)[]
  if (h.phase === 'archive') return <View className="modal-card bestiary-card">
    <View className="modal-tag">FIELD ARCHIVE</View><View className="modal-title">怪物图鉴</View>
    <View className="bestiary-summary">图鉴 {seen.length} / {species.length} · 成就 {Number(!!seen.length) + Number(seen.includes('lord'))} / 2</View>
    <View className="bestiary-section">
      <View className="bestiary-row">{seen.length ? '✓' : '○'} 首次击杀 · 金色枪身</View>
      <View className="bestiary-row">{seen.includes('lord') ? '✓' : '○'} 击败次元大眼领主 · 紫色枪身</View>
      <View className="bestiary-note">下局自动装备最高级涂装</View>
    </View>
    <View className="bestiary-section">{species.map(key =>
      <View key={key} className={'bestiary-row ' + (seen.includes(key) ? 'unlocked' : 'locked')}>
        {seen.includes(key) ? bestiary[key] : '？ 尚未击杀'}
      </View>)}</View>
    <View className="btn-primary" onClick={game.archive}>返回</View>
  </View>
  const paused = h.phase === 'paused'
  return <View className={'modal-card ' + (paused ? 'pause-card' : 'result-card defeat')}
    style={paused ? undefined : resultLayout.card}>
    <View style={paused ? undefined : resultLayout.stack}>
      <View>
        <View className="modal-tag" style={paused ? undefined : { marginBottom: '6px' }}>
          {paused ? 'TACTICAL PAUSE' : 'CRITICAL FAILURE // BREACH'}
        </View>
        <View className="modal-title" style={paused ? undefined : { margin: 0 }}>
          {paused ? '战斗已暂停' : '抵达第 ' + h.wave + ' 波'}
        </View>
      </View>
      {paused ? <View className="shooting-options">
        <View className="option" onClick={() => game.toggle('aimAssist')}>辅助瞄准<Text>{h.aimAssist ? '已开启' : '关闭'}</Text></View>
        <View className="option" onClick={() => game.toggle('autoFire')}>自动射击<Text>{h.autoFire ? '已开启' : '关闭'}</Text></View>
        <View className="option" onClick={game.toggleSound}>战斗音效<Text>{game.soundOn ? '已开启' : '关闭'}</Text></View>
        <View className="option" onClick={() => game.toggleVideo()}>实景相机<Text>{game.video}</Text></View>
        {game.cameraOn && <View className="option" onClick={game.switchMode}>画面模式<Text>{game.pixels ? '切回原生' : '切换合成'}</Text></View>}
        <View className="option" onClick={game.toggleMotion}>体感瞄准<Text>{game.wantMotion ? '已开启' : '关闭'}</Text></View>
      </View> : <>
        <View className="result-grid" style={{ margin: 0 }}>{[
          ['生存时间', h.seconds.toFixed(1) + 's'], ['击杀数量', h.kills], ['射击次数', h.shots],
          ['命中率', h.accuracy + '%'], ['最高连杀', h.bestCombo], ['暴击次数', h.crits],
        ].map(([label, value]) => <View key={label} className="result-stat" style={resultLayout.stat}>
          <Text className="result-label">{label}</Text><Text className="result-val">{value}</Text>
        </View>)}</View>
        <View className="result-score-box" style={resultLayout.score}>
          <View className="result-label">最终战术得分 · 评级 {h.rating.grade}</View>
          <View className="result-score">{h.score}</View>
          <View className="result-label">模式最高分 {h.profile.record} · 命中 {h.hits} 枪</View>
          <View className="rating-goals">{h.rating.goals.map(g =>
            <Text className={g.met ? 'met' : ''} key={g.label}>{g.met ? '✓ ' : '○ '}{g.label}</Text>)}</View>
        </View>
      </>}
      <View className="modal-actions">
        {paused && <View className="btn-primary" onClick={game.play}>继续战斗</View>}
        {paused && <View className="btn-secondary" onClick={() => { game.reset(); game.play() }}>校准并继续</View>}
        <View className={paused ? 'btn-secondary' : 'btn-primary'} style={paused ? undefined : resultLayout.button} onClick={game.restart}>再来一局</View>
        <View className="btn-ghost" style={paused ? undefined : resultLayout.button} onClick={game.home}>返回首页</View>
      </View>
    </View>
  </View>
}

// 实景与透明 WebGL 画布铺满屏幕，交互区避开抖音导航胶囊。
export default function Index() {
  const game = useCardPlatform()
  const { hud, cameraOn, pixels, beginAim, drag, closeVideo } = game
  const { paddingTop } = useCustomNavLayout()
  return <View className="guard">
      {cameraOn && <Camera
        className={pixels ? 'absolute left-0 top-0 w-1 h-1' : 'absolute inset-0 w-full h-full'}
        devicePosition="back" flash="off" frameSize="medium"
        onStop={() => closeVideo('相机中断 · 可重开')}
        onError={event => {
          console.error('后置相机不可用', event.detail)
          closeVideo('相机不可用 · 可重试')
        }}
      />}
      <Canvas id="wisp" type="webgl" className="absolute inset-0 z-10 w-full h-full"
        onTouchStart={e => beginAim(e.changedTouches[0])}
        onTouchMove={e => drag(e.touches)}
      />
    {hud.phase === 'home' ? <Home game={game} top={paddingTop} /> :
      hud.phase === 'playing' ? <BattleHud game={game} top={paddingTop} /> :
        <View className="modal-backdrop" style={hud.phase === 'result'
          ? { ...inset('calc(12px + env(safe-area-inset-bottom))', '4vw'), paddingTop: paddingTop + 12 + 'px' }
          : { paddingTop: paddingTop + 'px' }}><Panel game={game} /></View>}
  </View>
}
