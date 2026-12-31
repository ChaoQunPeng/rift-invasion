import { useRef, useState, useEffect } from "react";
import { Canvas, Text, View } from "@tarojs/components";
import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
import type { MiniappRuntimeApi } from "@open-dy/threejs";
import { mountWisp, type CanvasInfo } from "../../engine/wisp";


import {
  useCardTaro,
  useReady,
  useDidShow,
  useDidHide,
  useUnload,
} from "@tarojs/taro";
import "./index.css";

// 采用官方卡面 Canvas 预加载与可见性流程。
function useOpenCardCanvas<
  Info extends { node: unknown; width: number; height: number },
>(selector: string, mount: (taro: openCardTaro, info: Info) => () => void) {
  const api = useRef<openCardTaro | undefined>(undefined);
  const ready = useRef(false);
  const active = useRef(false);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const mountRef = useRef(mount);
  mountRef.current = mount;

  /* 等待卡面可见且节点有尺寸再创建 WebGL。 */
  function start() {
    const taro = api.current;
    if (!taro || !ready.current || !active.current || cleanup.current) return;
    setFailed(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer:
      | ReturnType<openCardTaro["createIntersectionObserver"]>
      | undefined;
    let waiting = false;
    let observerAttempted = false;

    /* 取消预加载期间的可见性监听。 */
    function cancel() {
      clearTimeout(timer);
      observer?.disconnect?.();
    }
    cleanup.current = cancel;

    // 预加载时节点可能暂时没有尺寸。
    const query = (misses = 0) => {
      if (cleanup.current !== cancel) return;
      waiting = false;
      clearTimeout(timer);
      const id = setTimeout(() => {
        if (cleanup.current !== cancel || timer !== id) return;
        if (misses < 5) return query(misses + 1);
        release();
        setFailed(true);
      }, 200);
      timer = id;
      const q = taro.createSelectorQuery();
      q.select(selector).fields({ node: true, rect: true, size: true });
      q.exec((results) => {
        if (cleanup.current !== cancel || timer !== id) return;
        const info = results?.[0] as Info | undefined;
        if (!info?.node) return;
        if (info.width === 0 || info.height === 0) {
          clearTimeout(id);
          waiting = true;
          const next = setTimeout(() => {
            if (timer === next) query();
          }, 200);
          timer = next;
          if (observerAttempted) return;
          observerAttempted = true;
          try {
            observer = taro.createIntersectionObserver?.({
              thresholds: [0, 0.01],
            });
            observer?.relativeToViewport();
            observer?.observe(selector, ({ intersectionRatio = 0 }) => {
              if (waiting && intersectionRatio > 0) query();
            });
          } catch {
            /* 旧宿主继续用定时复查 */
          }
          return;
        }
        if (!(info.width > 0 && info.height > 0)) return;
        release();
        try {
          cleanup.current = mountRef.current(taro, info);
        } catch (error) {
          console.warn("[canvas] init failed", error);
          setFailed(true);
        }
      });
    };
    // 先让宿主提交静态卡面，隐藏时 cancel 会取消待执行的查询。
    timer = setTimeout(() => query(), 0);
  }

  /* 释放监听或渲染实例。 */
  function release() {
    const stop = cleanup.current;
    cleanup.current = undefined;
    stop?.();
  }
  /* 离开卡面时停止渲染。 */
  function hide() {
    active.current = false;
    release();
  }
  useCardTaro((taro) => {
    api.current = taro;
    start();
    return () => {
      api.current = undefined;
      release();
    };
  });
  useReady(() => {
    ready.current = true;
    start();
  });
  useDidShow(() => {
    active.current = true;
    start();
  });
  useDidHide(hide);
  useUnload(hide);
  return { failed, retry: start };
}

// 卡面标题和入口固定，不依赖业务数据或三维场景。
export default function IndexPage() {
  const mountedRef = useRef(true);
  const [rendered, setRendered] = useState(false);
  const [launching, setLaunching] = useState(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  // 从战局返回后恢复入口。
  useDidShow(() => setLaunching(false));

  const enterGame = useRef<() => void>();
  const [launchFailed, setLaunchFailed] = useState(false);
  useCardTaro((taro) => {
    // 只在玩家点击后进入本卡落地页，预览与线上环境由宿主 SDK 选择。
    enterGame.current = () => {
      setLaunching(true);
      setLaunchFailed(false);
      // 只有推广页的开始按钮携带开局标记，普通入口仍展示首页。
      void navigateToMiniProgram(taro, { path: "pages/index/index?autoStart=1" }).catch(
        () => {
          if (!mountedRef.current) return;
          setLaunching(false);
          setLaunchFailed(true);
        },
      );
    };
  });

  const model = useRef<ReturnType<typeof mountWisp>>();
  // 点击精灵轮换五种造型并回弹，不触发游戏跳转。
  function tap() {
    if (!model.current) return;
    model.current.tap();
  }
  const { failed, retry } = useOpenCardCanvas<CanvasInfo>(
    "#wisp",
    (api, info) => {
      const instance = mountWisp(api as unknown as MiniappRuntimeApi, info);
      model.current = instance;
      // mountWisp 已同步绘制第一帧，此时再撤下静态精灵。
      setRendered(true);
      return () => {
        if (mountedRef.current) setRendered(false);
        instance.dispose();
        model.current = undefined;
      };
    },
  );
  return (
    <View className="widget-root">
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        <Text className="label">快来阻击来袭的果冻吧</Text>
        <View className="stage">
          <Canvas className="scene" type="webgl" id="wisp" onClick={tap} />
          {/* 使用基础视图绘制蓝色果冻，首屏无需下载素材，失败时保留。 */}
          {!rendered && <View className="poster">
            <View className="jelly">
              <View className="shine" />
              <View className="eye" />
              <View className="eye" />
            </View>
          </View>}
        </View>
        {failed && <Text className="hint" onClick={retry}>精灵加载失败，点击重试</Text>}
        <View className="action" onClick={launching ? undefined : () => enterGame.current?.()}>
          <Text className="caption">
            {launching ? "进入中…" : launchFailed ? "点击重试" : "立即迎战"}
          </Text>
        </View>
      </View>
    </View>
  );
}
