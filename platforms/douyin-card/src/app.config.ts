export default defineAppConfig({
  pages: [
    'pages/index/index'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationStyle: 'custom',
    navigationBarBackgroundColor: '#ffffff',
    // 未单独设置导航标题的页面沿用游戏名称。
    navigationBarTitleText: '果冻来袭',
    navigationBarTextStyle: 'black',
  },
})
