import { AudioManager } from './AudioManager'
import { blankProfile, initialHud, type Profile } from './GameEngine'
import { useEffect, useRef, useState } from 'react'
import { trackFrames, trackMotion } from './devices'
import type { MiniappRuntimeApi } from '@open-dy/threejs'
import { mountWisp, type CanvasInfo } from './wisp'
import Taro, { useReady, useDidHide, useDidShow, useUnload } from '@tarojs/taro'

// 首次进入尚无本机存档，与 H5 分端保存。
const profileKey = 'jelly-guard-profile-v1'
function readProfile(): Profile {
  return Taro.getStorageSync(profileKey) || blankProfile
}
// 存储配额不足时允许继续当前对局。
function saveProfile(profile: Profile) {
  try { Taro.setStorageSync(profileKey, profile) }
  catch (error) { console.warn('本机未能保存战绩', error) }
}

// 全屏页使用自己的 WebGL 画布，不依赖卡面上下文。
export function useCardPlatform() {
  const model = useRef<ReturnType<typeof mountWisp>>()
  const [audio] = useState(() => new AudioManager())
  const [soundOn, setSoundOn] = useState(true)
  // 本页各局共用音效开关，不修改手机音量。
  function toggleSound() {
    audio.setEnabled(!soundOn)
    setSoundOn(!soundOn)
  }
  const inForeground = useRef(true)
  const [cameraOn, setCamera] = useState(false)
  const [pixels, setPixels] = useState(false)
  const wantCamera = useRef(true)
  const [wantMotion, setWantMotion] = useState(true)
  const [motionOn, setMotion] = useState(false)
  const [video, setVideo] = useState('实景关闭')
  const [motion, setStatus] = useState('拖动瞄准')
  const [hud, setHud] = useState(() => ({ ...initialHud, profile: readProfile() }))
  const inBattle = hud.phase === 'playing'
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
    if (!inBattle || !cameraOn || !pixels || !model.current) return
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
      frameStatus('帧模式失败 · 已切回原生')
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
  }, [cameraOn, pixels, inBattle])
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
  // 关闭体感时仍保留触摸控制。
  function toggleMotion() {
    // 暂停页只改变偏好，恢复战斗后再订阅传感器。
    setWantMotion(value => !value)
  }
  const ready = useRef(false)
  const generation = useRef(0)
  const [failed, setFailed] = useState(false)
  // 页面隐藏时作废尚未返回的节点查询。
  function stop() {
    audio.stop()
    inForeground.current = false
    generation.current++
    model.current?.suspend()
    closeVideo()
    closeMotion()
    model.current?.pause()
  }
  // 仅退出页面时释放画布，后台恢复沿用原战局。
  function unload() {
    ready.current = false
    stop()
    audio.dispose()
    model.current?.dispose()
    model.current = undefined
  }
  // 在页面布局完成后读取真实尺寸，避免零尺寸画布。
  function start() {
    inForeground.current = true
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
  // 首页不申请权限；对局暂停时停帧，查看图鉴期间冻结瞄准方向。
  useEffect(() => {
    if (inBattle && inForeground.current) {
      model.current?.resume()
      if (wantCamera.current && !cameraOn) enableVideo()
      if (wantMotion && !gyro.current) enableMotion()
    } else {
      if (hud.phase !== 'result') audio.stop()
      model.current?.pause()
      closeMotion()
      if (hud.phase === 'home' || hud.phase === 'result') closeVideo()
    }
  }, [hud.phase])
  useReady(() => { ready.current = true; start() })
  useDidShow(start)
  useDidHide(stop)
  useUnload(unload)

  // 按触点编号跟随瞄准手指，另一只手按扳机时不切换视角。
  function beginAim(touch: TouchPoint) {
    finger.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
  }
  function drag(touches: ArrayLike<TouchPoint>) {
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
    closeVideo, toggleVideo, switchMode, toggleMotion,
    // 校准提示由宿主展示，不需要在 React 内维护计时器。
    reset: () => {
      model.current?.reset()
      void Taro.showToast({ title: '视角已重新校准', icon: 'none', duration: 1400 })
    },
    mounted, wantMotion, soundOn, toggleSound,
    pause: () => model.current?.suspend(),
    play: () => model.current?.play(),
    home: () => model.current?.home(),
    archive: () => model.current?.archive(),
    pulse: () => model.current?.pulse(),
    toggle: (key: 'autoFire' | 'aimAssist') => model.current?.toggle(key),
    trigger: (held: boolean) => model.current?.trigger(held),
    release: () => model.current?.release(),
    reload: () => model.current?.reload(),
    restart: () => {
      audio.stop()
      audio.prepare()
      model.current?.reset()
      model.current?.restart()
    },
  }
}

type TouchPoint = { identifier: number | string; clientX: number; clientY: number }
