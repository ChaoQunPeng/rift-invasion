import { LIVE_CAMERA_ENABLED } from './cardScene'
import { AudioManager } from './AudioManager'
import { blankProfile, initialHud, type Profile } from './GameEngine'
import { useEffect, useRef, useState } from 'react'
import { trackFrames, trackMotion } from './devices'
import type { MiniappRuntimeApi } from '@open-dy/threejs'
import { mountWisp, type CanvasInfo } from './wisp'
import Taro, { useRouter, useReady, useDidHide, useDidShow, useUnload } from '@tarojs/taro'

// 首次进入尚无本机存档，与 H5 分端保存。
const profileKey = 'jelly-guard-profile-v1'
function readProfile(): Profile {
  // 仅允许手动开火，忽略旧存档中的自动射击设置。
  const profile = Taro.getStorageSync(profileKey) || blankProfile
  return { ...profile, autoFire: false }
}
// 存储配额不足时允许继续当前对局。
function saveProfile(profile: Profile) {
  try { Taro.setStorageSync(profileKey, profile) }
  catch (error) { console.warn('本机未能保存战绩', error) }
}

// 全屏页使用自己的 WebGL 画布，不依赖卡面上下文。
export function useCardPlatform() {
  // 只在页面首次进入时读取推广页的开局意图，返回首页时不再触发。
  const { params } = useRouter()
  const [autoStart, setAutoStart] = useState(params.autoStart === '1')
  const model = useRef<ReturnType<typeof mountWisp>>()
  const [audio] = useState(() => new AudioManager())
  const [soundOn, setSoundOn] = useState(true)
  // 音乐与射击反馈独立控制，暂停页调整后在继续战斗时生效。
  const [musicOn, setMusicOn] = useState(true)
  // 本页各局共用音效开关，不修改手机音量。
  function toggleSound() {
    audio.setEnabled(!soundOn)
    setSoundOn(!soundOn)
  }
  const inForeground = useRef(true)
  // 自动开局只代表进入战斗，是否允许取景由发行配置决定。
  const preview = LIVE_CAMERA_ENABLED && autoStart
  const [cameraOn, setCamera] = useState<boolean>(preview)
  const previewAttempted = useRef<boolean>(preview)
  const [pixels, setPixels] = useState(false)
  const wantCamera = useRef<boolean>(LIVE_CAMERA_ENABLED)
  const [motionOn, setMotion] = useState(false)
  const [video, setVideo] = useState(preview ? '原生叠加' : '实景关闭')
  const [motion, setStatus] = useState('拖动瞄准')
  const [hud, setHud] = useState(() => ({ ...initialHud, profile: readProfile() }))
  const inBattle = hud.phase === 'playing'
  const [visible, setVisible] = useState(true)
  const frames = useRef<() => void>()
  const gyro = useRef<() => void>()
  const finger = useRef({ id: -1 as number | string, x: 0, y: 0 })
  // 两个权限独立使用，单项失败不会关闭另一个输入源。
  function closeVideo(reason = '实景关闭') {
    setPixels(false)
    setCamera(false)
    setVideo(reason)
    frames.current?.()
    frames.current = undefined
  }
  function closeMotion(reason = '拖动瞄准') {
    setMotion(false)
    setStatus(reason)
    gyro.current?.()
    gyro.current = undefined
  }
  // 原生取景不依赖初始化回调。用户关闭后，切回页面时保留其选择。
  function enableVideo() {
    if (!LIVE_CAMERA_ENABLED) return
    wantCamera.current = true
    setPixels(false)
    setVideo('原生叠加')
    setCamera(true)
  }
  // 手动开关优先于进场默认值。
  function toggleVideo() {
    if (!model.current) return
    if (!cameraOn) return enableVideo()
    wantCamera.current = false
    closeVideo()
  }
  // 部分宿主的原生层级会遮住 WebGL，可切换为同一画布内的纹理合成。
  function switchMode() {
    if (!cameraOn) return enableVideo()
    setPixels(!pixels)
    setVideo(pixels ? '原生叠加' : '正在接收相机帧')
  }
  // 相机已挂载后再切换到像素模式，不依赖可能缺失的 initdone 事件。
  useEffect(() => {
    if (!LIVE_CAMERA_ENABLED || !inBattle || !visible || !cameraOn || !pixels || !model.current) return
    let active = true
    const timer = setTimeout(() => {
      if (active) setVideo('未收到帧 · 请切回原生')
    }, 3500)
    function frameStatus(text: string) {
      clearTimeout(timer)
      if (active) setVideo(text)
    }
    function frameError(reason: string) {
      if (!active) return
      console.error('实景合成失败', reason)
      clearTimeout(timer)
      setVideo('帧模式失败 · 已切回原生')
      setPixels(false)
    }
    try {
      frames.current = trackFrames(model.current, frameStatus, frameError)
    } catch (error) {
      frameError(String(error))
    }
    return () => {
      active = false
      clearTimeout(timer)
      frames.current?.()
      frames.current = undefined
    }
  }, [cameraOn, pixels, inBattle, visible])
  // 只有宿主返回有效传感器样本，才显示已连接。
  function enableMotion() {
    if (!model.current || gyro.current) return
    setMotion(true)
    setStatus('体感连接中')
    try {
      gyro.current = trackMotion(model.current, setStatus, closeMotion)
    } catch (error) {
      closeMotion(String(error))
    }
  }
  const ready = useRef(false)
  const generation = useRef(0)
  const [failed, setFailed] = useState(false)
  // 切回页面或加载失败后重试时，给玩家完整的阅读时间。
  const [noticeRead, setNoticeRead] = useState(false)
  useEffect(() => {
    if (!autoStart) return
    if (!visible || failed) {
      setNoticeRead(false)
      return
    }
    const timer = setTimeout(() => setNoticeRead(true), 1500)
    return () => clearTimeout(timer)
  }, [autoStart, visible, failed])
  // 页面隐藏时作废尚未返回的节点查询。
  function stop() {
    audio.pauseMusic()
    audio.stop()
    inForeground.current = false
    setVisible(false)
    previewAttempted.current = false
    generation.current++
    model.current?.suspend()
    closeVideo()
    closeMotion()
    model.current?.pause()
  }
  // 返回推广页时结束战斗音乐并释放播放器，切后台则只暂停以便续播。
  function unload() {
    ready.current = false
    stop()
    audio.stopMusic()
    audio.dispose()
    model.current?.dispose()
    model.current = undefined
  }
  // 推广页直达、首页开始和再来一局共用音效准备与战局重置流程。
  function restart() {
    audio.stop()
    audio.prepare()
    model.current?.reset()
    model.current?.restart()
  }
  // 在页面布局完成后读取真实尺寸，避免零尺寸画布。
  function start() {
    inForeground.current = true
    setVisible(true)
    if (!ready.current) return
    if (model.current) return
    const id = ++generation.current
    setFailed(false)
    const q = Taro.createSelectorQuery()
    q.select('#wisp').fields({ node: true, size: true, rect: true })
    q.exec(results => {
      if (generation.current !== id) return
      const info = results[0] as CanvasInfo
      if (!info?.node || !info.width || !info.height) return setFailed(true)
      try {
        model.current = mountWisp(Taro as unknown as MiniappRuntimeApi, info, setHud, hud.profile, saveProfile, audio.play)
        setMounted(true)
      } catch (error) {
        console.error('果冻精灵 WebGL 初始化失败', error)
        setFailed(true)
      }
    })
  }
  // 挂载完成前不允许进入战斗。
  const [mounted, setMounted] = useState(false)
  // 提示与画布准备完成后直接开局，不依赖取景权限。
  useEffect(() => {
    if (!autoStart || !mounted || !noticeRead || !inForeground.current) return
    restart()
    setAutoStart(false)
  }, [autoStart, mounted, noticeRead])
  // 首页和战斗共用播放状态，点击开始时不打断音乐，阵亡时让出失败提示。
  const musicMode = hud.phase === 'dying' || hud.phase === 'result'
    ? 'stop'
    : (hud.phase === 'home' || inBattle) && visible && musicOn ? 'play' : 'pause'
  useEffect(() => {
    if (musicMode === 'stop') {
      audio.stopMusic()
    } else if (musicMode === 'play' && inForeground.current) {
      audio.playMusic()
    } else {
      audio.pauseMusic()
    }
  }, [audio, musicMode])

  // 普通首页不申请权限，自动开局的安全提示期间不启动战斗和体感。
  useEffect(() => {
    if (hud.phase === 'home' && autoStart && visible && !failed) {
      // 从后台返回或重试画布初始化时，重新挂载已释放的相机。
      if (!previewAttempted.current && wantCamera.current) {
        previewAttempted.current = true
        enableVideo()
      }
      return
    }
    if (inBattle && inForeground.current) {
      // 提示期间若授权被拒，进入战斗时不重复申请，仍可在暂停页手动开启。
      if (!previewAttempted.current && wantCamera.current && !cameraOn) enableVideo()
      previewAttempted.current = false
      model.current?.resume()
      // 进入或恢复战斗时自动启用体感，设备不支持时仍可滑动瞄准。
      enableMotion()
    } else {
      // 阵亡时冻结取景和方向输入，保留渲染循环与能量衰减音效。
      if (hud.phase === 'dying') {
        closeMotion()
        return
      }
      if (hud.phase !== 'result') audio.stop()
      model.current?.pause()
      closeMotion()
      if (hud.phase === 'home' || hud.phase === 'result') {
        previewAttempted.current = false
        closeVideo()
      }
    }
  }, [hud.phase, visible, autoStart, failed])
  useReady(() => { ready.current = true; start() })
  useDidShow(start)
  useDidHide(stop)
  useUnload(unload)

  // 按触点编号跟随瞄准手指，另一只手按扳机时不切换视角。
  function beginAim(touch: TouchPoint) {
    finger.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
  }
  function drag(touches: ArrayLike<TouchPoint>) {
    if (!inBattle) return
    const p = finger.current
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i]
      if (t.identifier !== p.id) continue
      model.current?.aim((t.clientX - p.x) * 0.003, (t.clientY - p.y) * 0.003)
      p.x = t.clientX
      p.y = t.clientY
      break
    }
  }

  // 页面只拿展示数据与命令，不能直接控制渲染器和设备订阅。
  return {
    hud, cameraOn, pixels, motionOn, video, motion, failed, start, beginAim, drag,
    closeVideo, toggleVideo, switchMode,
    // 回正提示由宿主展示，不需要在 React 内维护计时器。
    reset: () => {
      model.current?.reset()
      void Taro.showToast({ title: '视角已回正', icon: 'none', duration: 1400 })
    },
    mounted, soundOn, toggleSound, musicOn,
    toggleMusic: () => setMusicOn(value => !value),
    pause: () => model.current?.suspend(),
    play: () => model.current?.play(),
    home: () => model.current?.home(),
    archive: () => model.current?.archive(),
    pulse: () => model.current?.pulse(),
    toggle: (key: 'aimAssist') => model.current?.toggle(key),
    trigger: (held: boolean) => model.current?.trigger(held),
    release: () => model.current?.release(),
    reload: () => model.current?.reload(),
    autoStart, restart,
  }
}

type TouchPoint = { identifier: number | string; clientX: number; clientY: number }
