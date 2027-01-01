import orbitUrl from '../assets/orbit'
import Taro from '@tarojs/taro'
import type { SoundCue } from './GameEngine'

// 每层依次为延迟和时长（毫秒）、起止频率、峰值、噪声占比。
// 每发间隔为 135ms，将枪声和普通命中尾音控制在间隔以内。
type Layer = [number, number, number, number, number, number]
const effects: Record<SoundCue, Layer[]> = {
  // 拾取上扬，屏障抵挡使用短促下行音。
  pickup: [[0, 220, 620, 1350, .3, 0]],
  block: [[0, 120, 760, 320, .28, .06]],
  shot: [[0, 110, 740, 105, .44, .08], [0, 38, 215, 70, .35, .42]],
  hit: [[0, 75, 520, 1220, .32, .04], [4, 52, 1650, 970, .18, .15]],
  crit: [[0, 125, 1350, 2280, .34, .02], [0, 85, 2740, 2020, .18, .04]],
  kill: [[0, 175, 460, 75, .52, .2], [26, 146, 980, 1950, .35, .02]],
  reload: [[0, 85, 600, 180, .31, .7], [170, 100, 330, 120, .4, .55]],
  ready: [[0, 65, 1450, 420, .3, .45], [36, 76, 760, 260, .26, .25]],
  // 双层下行扫频模拟能量耗尽，尾音在失败标题出现时消散。
  death: [[200, 1000, 520, 65, .34, .06], [380, 820, 290, 48, .42, .13]],
  hurt: [[0, 260, 222, 62, .56, .18], [0, 105, 320, 80, .32, .6]],
  pulse: [[0, 410, 190, 58, .48, .16], [0, 320, 260, 1380, .38, .08]],
}

// 用单声道 PCM 合成短促的扫频和机械噪声，首尾淡化避免截断爆音。
function renderEffect(layers: Layer[]) {
  const rate = 24000
  const frames = Math.max(...layers.map(([delay, length]) => delay + length)) * 24
  const samples = new Float32Array(frames)
  for (const [delay, length, from, to, gain, noise] of layers) {
    let phase = 0
    const size = length * 24
    for (let i = 0; i < size; i++) {
      const t = i / size
      phase += 2 * Math.PI * (from + (to - from) * t) / rate
      const envelope = Math.min(1, i / 36) * (1 - t) ** 2
      samples[delay * 24 + i] += gain * envelope *
        ((1 - noise) * Math.sin(phase) + noise * (Math.random() * 2 - 1))
    }
  }

  // 抖音播放器通过文件地址读取 WAV，写入标准 16 位小端文件头。
  const buffer = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(buffer)
  view.setUint32(0, 0x52494646) // RIFF
  view.setUint32(4, buffer.byteLength - 8, true)
  view.setUint32(8, 0x57415645) // WAVE
  view.setUint32(12, 0x666d7420) // fmt
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  view.setUint32(36, 0x64617461) // data
  view.setUint32(40, frames * 2, true)
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, sample * 32767, true))
  return buffer
}

// 每个音效使用固定文件名和独立播放器，枪声不会打断命中反馈。
export class AudioManager {
  private players = new Map<SoundCue, ReturnType<typeof Taro.createInnerAudioContext>>()
  private enabled = true
  private music?: ReturnType<typeof Taro.createInnerAudioContext>

  // 推广页由宿主暂停音乐，首页和战斗共用一个在线播放器，保留独立音量和开关。
  playMusic() {
    if (!this.music) {
      const player = Taro.createInnerAudioContext()
      this.music = player
      // 在线音源加载失败时释放实例，恢复游戏时重新加载，战斗音效仍可正常播放。
      player.onError(error => {
        if (this.music !== player) return
        console.warn('背景音乐播放失败', orbitUrl, error)
        this.music = undefined
        player.destroy()
        void Taro.showToast({ title: '音乐加载失败，暂停后继续可重试', icon: 'none' })
      })
      // 抖音要求先绑定音源，再设置循环和音量。
      player.src = orbitUrl
      player.loop = true
      player.volume = 0.22
    }
    this.music.play()
  }

  // 暂停和切后台保留进度，恢复时接着播放。
  pauseMusic() {
    this.music?.pause()
  }

  // 阵亡、结算或退出页面时结束本次播放。
  stopMusic() {
    this.music?.stop()
  }

  // 首次点击开始时准备，重开沿用同一组播放器。
  prepare() {
    if (this.players.size) return
    try {
      const fs = Taro.getFileSystemManager()
      for (const cue of Object.keys(effects) as SoundCue[]) {
        const path = 'ttfile://user/jelly-guard-' + cue + '.wav'
        fs.writeFileSync(path, renderEffect(effects[cue]))
        const player = Taro.createInnerAudioContext()
        this.players.set(cue, player)
        player.onError(error => console.warn('战斗音效播放失败', cue, error))
        player.src = path
      }
    } catch (error) {
      // 宿主文件配额不足时仍允许正常进入战斗。
      this.dispose()
      console.warn('无法准备战斗音效', error)
    }
  }

  // 同一短音尚未结束时不叠加，避免密集受击产生爆音。
  play = (cue: SoundCue) => {
    const player = this.players.get(cue)
    if (this.enabled && player?.paused) player.play()
  }

  // 暂停菜单的开关仅影响游戏声音，保持设备静音偏好。
  setEnabled(value: boolean) {
    this.enabled = value
    if (!value) this.stop()
  }

  // 切后台或暂停时立即停止未播完的尾音。
  stop() {
    this.players.forEach(player => { if (!player.paused) player.stop() })
  }

  // 离开落地页释放所有原生音频实例。
  dispose() {
    this.music?.destroy()
    this.music = undefined
    this.players.forEach(player => player.destroy())
    this.players.clear()
  }
}
