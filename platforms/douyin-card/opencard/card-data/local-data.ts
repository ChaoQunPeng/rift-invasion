import type { CardData } from './types'

// 离线展示数据，不请求额外服务。
export const localCardData: CardData = {
  contractVersion: '1.0',
  displayMode: 'initial',
  views: {
    initial: { title: '果冻来袭', subtitle: '异界入侵', highlight: '点一下，换个颜色' },
    expanded: { title: '果冻来袭', body: '观察漂浮、回弹和变色', tags: ['3D'] }
  }
}
