// 真机宿主会重置类样式中的边距。直接给面板设置四边内距，宽度包含边框和内距。
export function inset(vertical: string, horizontal: string) {
  return {
    boxSizing: 'border-box' as const,
    paddingTop: vertical, paddingBottom: vertical,
    paddingLeft: horizontal, paddingRight: horizontal,
  }
}
