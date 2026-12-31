import { useRef, useState } from "react";
import { Canvas, Text, View } from "@tarojs/components";
import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
import type { MiniappRuntimeApi } from "@open-dy/threejs";
import { mountWisp, type CanvasInfo } from "../../engine/wisp";
import { useCallback, useEffect } from "react";

import {
  useLoad,
  useCardTaro,
  useReady,
  useDidShow,
  useDidHide,
  useUnload,
} from "@tarojs/taro";
import {
  extractOpenCardLoadData,
  resolveCardData,
  type CardData,
  type OpenCardLoadData,
} from "@/services/card-data";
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
          }, 1000);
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
    query();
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

// 由宿主加载卡片数据，画布首帧常驻。
export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const [cardData, setCardData] = useState<CardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) {
      return;
    }

    const data = await resolveCardData(taro, loadDataRef.current);
    if (!mountedRef.current) {
      return;
    }
    setCardData(data ?? null);
    setIsLoading(false);
  }, []);

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) {
      return;
    }
    bootstrappedRef.current = true;
    void bootstrapCardData();
  }, [bootstrapCardData]);

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
    tryBootstrapCardData();
  });

  const enterGame = useRef<() => void>();
  const [launchFailed, setLaunchFailed] = useState(false);
  useCardTaro((taro) => {
    taroRef.current = taro;
    // 只在玩家点击后进入本卡落地页，预览与线上环境由宿主 SDK 选择。
    enterGame.current = () => {
      setLaunchFailed(false);
      // 只有推广页的开始按钮携带开局标记，普通入口仍展示首页。
      void navigateToMiniProgram(taro, { path: "pages/index/index?autoStart=1" }).catch(
        () => {
          if (mountedRef.current) setLaunchFailed(true);
        },
      );
    };
    tryBootstrapCardData();
  });

  const model = useRef<ReturnType<typeof mountWisp>>();
  // 只触发精灵换色和回弹，卡面不再记录互动次数。
  function tap() {
    if (!model.current) return;
    model.current.tap();
  }
  const { failed, retry } = useOpenCardCanvas<CanvasInfo>(
    "#wisp",
    (api, info) => {
      const instance = mountWisp(api as unknown as MiniappRuntimeApi, info);
      model.current = instance;
      return () => {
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
        {/* 卡片数据加载完成后，在模型上方原位显示迎战提示。 */}
        <Text className="label">
          {isLoading && !cardData ? "正在唤醒精灵" : "快来阻击来袭的果冻吧"}
        </Text>
        <Canvas className="stage" type="webgl" id="wisp" onClick={tap} />
        {failed && <Text className="hint" onClick={retry}>精灵加载失败，点击重试</Text>}
        <View className="action" onClick={() => enterGame.current?.()}>
          <Text className="caption">
            {launchFailed ? "打开失败 · 点击重试" : "立即迎战"}
          </Text>
        </View>
      </View>
    </View>
  );
}
