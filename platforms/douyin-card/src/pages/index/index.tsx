import { Camera, Canvas, Text, View } from '@tarojs/components'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { initialHud } from '../../engine/GameEngine'
import { useCardPlatform } from '../../engine/useCardPlatform'

// 落地页仅展示快照、转发触摸和宿主相机事件。
export default function Index() {
  const { hud, cameraOn, pixels, motionOn, video, motion, failed, start, beginAim, drag,
    closeVideo, toggleVideo, switchMode, toggleMotion, reset, cycleMode, trigger,
    release, reload, restart } = useCardPlatform()
  return (
    <View className="relative h-screen w-full overflow-hidden bg-[#09132b] text-white">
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
      {/* 战场反馈层不拦截滑动瞄准。 */}
      <View className="absolute inset-0 z-20 pointer-events-none"
        style={{ pointerEvents: 'none', boxShadow: hud.hurt ? 'inset 0 0 48px #ff3355' : 'none' }}>
        {hud.indicators.map(item => (
          <Text key={item.id} className="absolute text-xl" style={{
            left: item.left + '%', top: item.top + '%', opacity: item.intensity,
            color: item.urgent ? '#ff4269' : '#ffe38a',
            transform: 'translate(-50%, -50%) rotate(' + item.angle + 'rad)',
          }}>▲</Text>
        ))}
        {hud.hit && <Text className="absolute text-cyan-200 font-bold" style={{ top: '45%', left: '47%' }}>命中</Text>}
      </View>
      <View className="absolute top-0 left-0 right-0 z-20 px-4">
        <CustomNavSpace />
        <View className="mt-3 flex flex-row items-center justify-between rounded-2xl bg-slate-950/75 px-4 py-3">
          <View className="flex flex-col">
            <Text className="text-base font-bold">无尽 · 第 {hud.wave} 波 · {hud.seconds}s</Text>
            <Text className="text-xs text-cyan-100 mt-1">{video} / {motion}</Text>
          </View>
          <Text className="text-cyan-200 font-bold">{hud.score} 分 · {hud.kills} 击杀</Text>
        </View>
        <View className="mt-2 flex flex-row justify-between items-start">
          <Text className="rounded-full bg-slate-950/75 px-3 py-2 font-bold" style={{ color: hud.hurt ? '#ff6380' : '#93f5eb' }}>生命 {hud.health}</Text>
          <View className="relative w-20 h-20 rounded-full border border-cyan-200 bg-slate-950/75">
            <Text className="absolute text-cyan-200" style={{ left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }}>▲</Text>
            {hud.blips.map(b => <View key={b.id} className="absolute w-2 h-2 rounded-full" style={{
              left: (50 + b.x * 46) + '%', top: (50 + b.y * 46) + '%',
              transform: 'translate(-50%,-50%)', backgroundColor: b.urgent ? '#ff4269' : '#ffdf86',
            }} />)}
          </View>
        </View>
      </View>
      <View className="absolute bottom-0 left-0 right-0 z-20 px-4" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
        <View className="flex flex-row justify-center mb-3">
          <Text className="rounded-full bg-slate-950/75 px-4 py-2 text-sm">{failed ? '画布初始化失败' : hud.reload ? '换弹中…' : '弹药 ' + hud.ammo + ' / ' + initialHud.ammo}</Text>
        </View>
        <View className="flex flex-row items-center justify-between rounded-2xl bg-slate-950/80 px-2 text-sm">
          <View className="px-2 py-4" onClick={toggleVideo}><Text>{cameraOn ? '关实景' : '开实景'}</Text></View>
          <View className="px-2 py-4" onClick={switchMode}><Text>{pixels ? '切回原生' : '切换合成'}</Text></View>
          <View className="px-2 py-4" onClick={toggleMotion}><Text>{motionOn ? '关体感' : '开体感'}</Text></View>
          <View className="px-2 py-4" onClick={() => reset()}><Text>校准</Text></View>
        </View>
        {failed ? <View className="mt-3 rounded-full bg-cyan-200 py-4 text-center text-slate-950" onClick={start}>重新加载</View> :
          <View className="mt-3 flex flex-row items-center justify-between">
            <View className="bg-slate-950/80 px-4 py-4 rounded-full" onClick={() => cycleMode()}>{hud.mode}</View>
            <View className="rounded-full bg-[#93f5eb] py-4 px-8 text-center text-[#09132b]"
              onTouchStart={() => trigger(true)}
              onTouchEnd={() => trigger(false)}
              onTouchCancel={() => release()}>
              <Text className="font-bold">按住开火</Text>
            </View>
            <View className="bg-slate-950/80 px-4 py-4 rounded-full" onClick={() => reload()}>换弹</View>
          </View>}
      </View>
      {hud.health === 0 && <View className="absolute inset-0 z-30 flex flex-col justify-center items-center bg-slate-950/75">
        <Text className="text-2xl font-bold">本局结束</Text>
        <Text className="mt-3 text-cyan-200">第 {hud.wave} 波 · 生存 {hud.seconds} 秒</Text>
        <Text className="mt-2">{hud.kills} 击杀 · {hud.score} 分</Text>
        <View className="mt-6 rounded-full bg-[#93f5eb] px-8 py-4 text-[#09132b]" onClick={() => restart()}>再来一局</View>
      </View>}
    </View>
  )
}
