import { Text, View } from '@tarojs/components'
import { MAGAZINE_SIZE, MAX_HEALTH, PULSE_COST } from '../../engine/shared'
import type { useCardPlatform } from '../../engine/useCardPlatform'

import { inset } from './inset'

type Controls = ReturnType<typeof useCardPlatform>

const panel = inset('8px', '2.5vw')
const timer = inset('7px', '3vw')
const pulse = { ...inset('8px', '8px'), display: 'flex', flexDirection: 'column' as const, justifyContent: 'center', gap: '5px' }
const weapon = inset('9px', '2vw')

// 生存时间按整秒显示，保留结算用的原始小数。
function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, '0')).join(':')
}

// 使用同一套 HUD 主题，所有触控只发送命令，不在组件中执行战斗判定。
export function BattleHud({ game, top }: { game: Controls; top: number }) {
  const h = game.hud
  const lowAmmo = !h.reload && h.ammo <= MAGAZINE_SIZE * 0.2
  const reload = Math.round(h.progress * 100) + '%'
  const ready = h.charge === PULSE_COST
  return <View className="hud-root">
    <View className={'damage-vignette' + (h.hurt ? ' active' : '')} />
    {h.pulse > 0 && <View key={'pulse' + h.pulse} className="pulse-wave" />}
    <View className="hud-top" style={{ top: top + 12 + 'px' }}>
      <View style={panel} className={'hud-panel health-panel' + (h.health <= 30 ? ' danger' : '')}>
        <View className="hud-label">生命 HP</View>
        <View className="health-value" style={{ marginBottom: '5px' }}>{Math.ceil(h.health)}</View>
        <View className="bar-track"><View className="bar-fill health-fill" style={{ width: h.health * 100 / MAX_HEALTH + '%' }} /></View>
        {h.combo > 0 && <View className="combo-meter" style={{ marginTop: '5px' }}>{h.combo} 连杀 · ×{h.multiplier}
          <View className="meter" style={{ width: h.comboRatio * 100 + '%' }} /></View>}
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
          <View className="icon-btn" onClick={game.reset}>校准</View>
          <View className="icon-btn" onClick={game.pause}>暂停</View>
        </View>
      </View>
    </View>
    {!game.motionOn && <View className="drag-tip" style={{ top: top + 120 + 'px' }}>滑动瞄准 · 暂停可设置体感与实景</View>}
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
      <View className={'pulse-button' + (ready ? '' : ' charging')} style={pulse} onClick={game.pulse}>
        <Text>脉冲 {ready ? '释放' : h.charge + ' / ' + PULSE_COST}</Text>
        <View className="meter" style={{ width: 100 * h.charge / PULSE_COST + '%' }} />
      </View>
      <View className="radar-box">
        <View className="radar-fov-cone" /><View className="radar-ring r1" /><View className="radar-ring r2" />
        <View className="radar-cross-h" /><View className="radar-cross-v" /><View className="radar-player" />
        {h.blips.map(b => <View key={b.id} className={'radar-blip type-' + b.type + (b.urgent ? ' urgent' : '')}
          style={{ left: 50 + b.x * 46 + '%', top: 50 + b.y * 46 + '%' }} />)}
        <View className="radar-tag">360° RADAR</View>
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
            <Text className={'ammo-current' + (lowAmmo ? ' low' : '')}>{h.ammo}</Text>
            <Text className="ammo-sep">/</Text><Text className="ammo-max">{MAGAZINE_SIZE}</Text>
          </View>
          <View className="bar-track ammo-track"><View className={'bar-fill ammo-fill' + (h.reload ? ' reloading' : '')}
            style={{ width: h.reload ? reload : h.ammo * 100 / MAGAZINE_SIZE + '%' }} /></View>
          <View className="ammo-hint">{h.reload ? '换弹 ' + reload : [h.aimAssist && '辅助', h.autoFire && '自动'].filter(Boolean).join(' · ') || '霓虹脉冲'}</View>
        </View>
        <View className={'reload-btn' + (!h.reload && h.ammo < MAGAZINE_SIZE ? ' ready' : '')} onClick={game.reload}>
          ↻ {h.reload ? '换弹中' : '换弹'}
        </View>
      </View>
    </View>
  </View>
}
