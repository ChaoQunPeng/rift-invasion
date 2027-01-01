import { Text, View } from '@tarojs/components'
import { MAX_HEALTH, PULSE_COST } from '../../engine/shared'
import type { useCardPlatform } from '../../engine/useCardPlatform'

import { inset } from './inset'

type Controls = ReturnType<typeof useCardPlatform>

const panel = inset('8px', '2.5vw')
const timer = inset('7px', '3vw')
const weapon = inset('9px', '2vw')

// 生存时间按整秒显示，保留结算用的原始小数。
function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, '0')).join(':')
}

// 使用同一套 HUD 主题，所有触控只发送命令，不在组件中执行战斗判定。
export function BattleHud({ game, top }: { game: Controls; top: number }) {
  const h = game.hud
  const lowAmmo = !h.reload && h.ammo <= h.maxAmmo * 0.2
  const reload = Math.round(h.progress * 100) + '%'
  const ready = h.charge === PULSE_COST
  return <View className={h.phase === 'dying' ? 'hud-root last-hit' : 'hud-root'}>
    <View className={'damage-vignette' + (h.hurt || h.phase === 'dying' ? ' active' : '')} />
    {h.pulse > 0 && <View key={'pulse' + h.pulse} className="pulse-wave">
      {/* 每次释放重新挂载三道波前，按主题样式依次扩散。 */}
      <View className="pulse-ring" /><View className="pulse-ring" /><View className="pulse-ring" />
    </View>}
    {!!h.notice && <View className="pickup-notice">{h.notice}</View>}
    <View className="hud-top" style={{ top: top + 12 + 'px' }}>
      {/* 连杀信息展开时，雷达随生命面板向下移动。 */}
      <View className="hud-top-left">
        <View style={panel} className={'hud-panel health-panel' + (h.health <= 30 ? ' danger' : '')}>
          <View className="hud-label">生命 HP {h.barriers > 0 && <Text className="shield-ready">盾 ×{h.barriers}</Text>}</View>
          <View className="health-value" style={{ marginBottom: '5px' }}>{Math.ceil(h.health)}</View>
          <View className="bar-track"><View className="bar-fill health-fill" style={{ width: h.health * 100 / MAX_HEALTH + '%' }} /></View>
          {h.attack > 0 && <View className="card-power">攻击 +{h.attack}%</View>}
          {h.pellets > 1 && <View className="card-spread">{h.pellets} 发齐射</View>}
          {h.combo > 0 && <View className="combo-meter" style={{ marginTop: '5px' }}>{h.combo} 连杀 · ×{h.multiplier}
            <View className="meter" style={{ width: h.comboRatio * 100 + '%' }} /></View>}
        </View>
        <View className="radar-box">
          <View className="radar-fov-cone" /><View className="radar-ring r1" /><View className="radar-ring r2" />
          <View className="radar-cross-h" /><View className="radar-cross-v" /><View className="radar-player" />
          {h.blips.map(b => <View key={b.id} className={'radar-blip type-' + b.type + (b.urgent ? ' urgent' : '')}
            style={{ left: 50 + b.x * 46 + '%', top: 50 + b.y * 46 + '%' }} />)}
        </View>
      </View>
      <View className="hud-timer" style={timer}>
        <View className="timer-label">第 {h.wave} 波</View>
        <View className="timer-value">{clock(h.seconds)}</View>
      </View>
      <View className="hud-top-right">
        <View className="hud-panel score-panel" style={panel}>
          <View className="stat-pair"><Text className="hud-label">击杀</Text><Text className="stat-num cyan">{h.kills}</Text></View>
          <View className="stat-pair"><Text className="hud-label">得分</Text><Text className="stat-num">{h.score}</Text></View>
        </View>
        <View className="hud-quick-actions">
          <View className="icon-btn" onClick={game.reset}>回正</View>
          <View className="icon-btn" onClick={game.pause}>暂停</View>
        </View>
      </View>
    </View>
    {!game.motionOn && <View className="drag-tip" style={{ top: top + 120 + 'px' }}>滑动屏幕瞄准</View>}
    <View className="edge-indicators-layer">
      {h.indicators.map(item => <View key={item.id} className={'edge-indicator' + (item.urgent ? ' urgent' : '')}
        style={{ left: item.left + '%', top: 'clamp(min(37%, ' + (top + 108) + 'px), ' + item.top + '%, calc(100% - min(36%, 140px + var(--safe-bottom))))',
          opacity: 0.3 + item.intensity * 0.7,
          transform: 'translate(-50%,-50%) rotate(' + item.angle + 'rad) scale(' + (0.85 + item.intensity * 0.4) + ')' }}><View className="edge-arrow" /></View>)}
    </View>
    <View className="damage-numbers-layer">
      {h.damage.map(d => <View key={d.id} className={'damage-number ' + d.kind}
        style={{ left: 'calc(' + d.x + '% + ' + (d.id % 2 ? 52 : -52) + 'px)', top: 'calc(' + d.y + '% - 30px)' }}>{d.text}</View>)}
    </View>
    <View className={'crosshair' + (h.reload ? ' reloading' : '')}>
      <View className="crosshair-ring" />
      {['top', 'bottom', 'left', 'right'].map(dir => <View key={dir} className={'crosshair-line ' + dir} />)}
      <View className="crosshair-dot" />
      {!!h.marker && <View key={h.sequence} className={'hit-marker ' + h.marker}>
        {[1, 2, 3, 4].map(n => <View key={n} className={'hm-bar b' + n} />)}
      </View>}
      {h.marker === 'kill' && <View key={'kill' + h.sequence} className="kill-shockwave" />}
      {h.reload && <View className="crosshair-reload-label">换弹 {reload}</View>}
    </View>
    <View className="hud-bottom">
      {/* 卡端用渐变圆环呈现真实充能进度，满能量才允许释放。 */}
      <View className={'pulse-button ' + (ready ? 'ready' : 'charging')} onClick={ready ? game.pulse : undefined}>
        <View className="pulse-meter" style={{ background: 'conic-gradient(currentColor ' + (360 * h.charge / PULSE_COST) + 'deg, rgba(115,220,255,.22) 0deg)' }}>
          <View className="pulse-core">
            <View key={h.charge} className={'pulse-bolt' + (h.charge ? ' pulse-gain' : '')} />
          </View>
        </View>
        <View>
          <View>{ready ? '脉冲就绪' : '脉冲充能'}</View>
          <View className="pulse-label">{ready ? '点击释放' : h.charge + '/' + PULSE_COST}</View>
        </View>
      </View>
      <View className="fire-control-center">
        <View className="fire-btn" onTouchStart={() => game.trigger(true)}
          onTouchEnd={() => game.trigger(false)} onTouchCancel={game.release}>
          <View className="fire-btn-ring" /><Text className="fire-btn-inner">射击</Text>
        </View>
      </View>
      <View style={weapon} className={'weapon-dock' + (lowAmmo ? ' low-ammo' : h.reload ? ' reloading' : '')}>
        <View className="weapon-status" style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <View className="ammo-nums">
            <Text className={'ammo-current' + (lowAmmo ? ' low' : '')}>{h.burst ? '∞' : h.ammo}</Text>
            {!h.burst && <Text className="ammo-max"> / {h.maxAmmo}</Text>}
          </View>
          <View className="bar-track ammo-track"><View className={'bar-fill ammo-fill' + (h.reload ? ' reloading' : '')}
            style={{ width: h.reload ? reload : h.ammo * 100 / h.maxAmmo + '%' }} /></View>
          <View className="ammo-hint">{h.burst ? <Text className="burst-time">无限火力 {h.burst}s</Text> : h.reload ? '换弹 ' + reload : h.aimAssist ? '辅助' : '霓虹脉冲'}</View>
        </View>
        <View className={'reload-btn' + (!h.reload && h.ammo < h.maxAmmo ? ' ready' : '')} onClick={game.reload}>
          ↻ {h.burst ? '免换弹' : h.reload ? '换弹中' : '换弹'}
        </View>
      </View>
    </View>
  </View>
}
