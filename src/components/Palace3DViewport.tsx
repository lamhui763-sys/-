import React, { useEffect, useRef, useState } from 'react';
import { PALACE_ROOM_SPEC_MAP } from '../game/palaceLayout';
import {
  mountPalace3DScene,
  type CameraPreset3D,
  type Palace3DController,
} from '../game/palace3dScene';

interface Palace3DViewportProps {
  roomId: 'throne' | 'bedchamber';
  onExitTo2D: () => void;
  onExitToPalaceMap: () => void;
  onRoomAction: () => void;
  onPositionChange?: (pctX: number, pctY: number) => void;
}

export const Palace3DViewport: React.FC<Palace3DViewportProps> = ({
  roomId,
  onExitTo2D,
  onExitToPalaceMap,
  onRoomAction,
  onPositionChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Palace3DController | null>(null);
  const onPosRef = useRef(onPositionChange);
  onPosRef.current = onPositionChange;

  const [webglError, setWebglError] = useState<string | null>(null);
  const [seatedOnThrone, setSeatedOnThrone] = useState(false);
  const [blockedHint, setBlockedHint] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const blockTimerRef = useRef<number | null>(null);

  const spec = PALACE_ROOM_SPEC_MAP[roomId];

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    setWebglError(null);
    setSeatedOnThrone(false);
    try {
      const ctrl = mountPalace3DScene({
        container: el,
        roomId,
        onPositionChange: (px, py, seated) => {
          setSeatedOnThrone(seated);
          onPosRef.current?.(px, py);
        },
        onBlocked: (label) => {
          setBlockedHint(label);
          if (blockTimerRef.current) window.clearTimeout(blockTimerRef.current);
          blockTimerRef.current = window.setTimeout(() => setBlockedHint(null), 900);
        },
      });
      controllerRef.current = ctrl;
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : '此裝置無法建立 WebGL 3D 畫布');
    }

    return () => {
      if (blockTimerRef.current) window.clearTimeout(blockTimerRef.current);
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, [roomId]);

  const sendMove = (dx: number, dz: number) => {
    controllerRef.current?.setMoveInput(dx, dz);
  };

  const setPreset = (p: CameraPreset3D) => {
    controllerRef.current?.setCameraPreset(p);
  };

  return (
    <div
      data-testid="palace-3d-viewport"
      className="fixed inset-0 z-[26] bg-[#1A120D] flex flex-col overflow-hidden"
    >
      {/* Dedicated isolated WebGL mount (no React overlays inside) */}
      <div ref={mountRef} className="w-full h-full relative" />

      {/* Top minimal spec badge (solid rgba, NO backdrop-filter over WebGL!) */}
      <div
        className="fixed top-[54px] left-2 z-[28] rounded-xl border border-[#D4AF37]/70 px-2.5 py-1.5 shadow-lg max-w-[calc(100vw-130px)]"
        style={{ backgroundColor: 'rgba(24, 17, 12, 0.92)' }}
      >
        <div className="text-[11px] font-bold text-[#FEF08A] truncate">
          {spec.icon} {spec.name}・3D實景試點
        </div>
        <div className="text-[9.5px] text-[#E6D5B8] leading-tight">
          拖曳旋轉前後左右 · 點地或方向鍵行走 · 雙指／滾輪縮放
        </div>
        {seatedOnThrone && (
          <div className="text-[10px] font-bold text-[#FACC15] mt-0.5">
            👑 陛下已就座空置龍椅臨朝
          </div>
        )}
        {blockedHint && (
          <div className="text-[9.5px] text-[#FCA5A5] mt-0.5">
            阻擋：{blockedHint}
          </div>
        )}
      </div>

      {/* WebGL fallback banner if unavailable */}
      {webglError && (
        <div
          className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-[30] rounded-2xl border-2 border-[#FDE047] p-4 text-center space-y-2.5 shadow-2xl"
          style={{ backgroundColor: 'rgba(30, 20, 14, 0.96)' }}
        >
          <div className="text-sm font-bold text-[#FEF08A]">
            此裝置暫未能啟用 WebGL 3D 渲染
          </div>
          <div className="text-xs text-[#E6D5B8]">{webglError}</div>
          <button
            type="button"
            onClick={onExitTo2D}
            className="px-4 py-2 rounded-xl bg-[#B45309] border border-[#FDE047] text-[#FFFBEB] text-xs font-bold cursor-pointer"
          >
            切換至 2.5D 放大近景模式
          </button>
        </div>
      )}

      {/* Compact mobile-friendly virtual D-pad (bottom-left above dock) */}
      <div className="fixed bottom-[112px] left-3 z-[28] grid grid-cols-3 gap-1 w-[108px] select-none">
        <div />
        <button
          type="button"
          aria-label="向前走"
          onPointerDown={() => sendMove(0, -1)}
          onPointerUp={() => sendMove(0, 0)}
          onPointerLeave={() => sendMove(0, 0)}
          onPointerCancel={() => sendMove(0, 0)}
          className="w-8 h-8 rounded-lg border border-[#D4AF37]/60 text-[#FEF3C7] text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'rgba(34, 24, 16, 0.86)' }}
        >
          ▲
        </button>
        <div />
        <button
          type="button"
          aria-label="向左走"
          onPointerDown={() => sendMove(-1, 0)}
          onPointerUp={() => sendMove(0, 0)}
          onPointerLeave={() => sendMove(0, 0)}
          onPointerCancel={() => sendMove(0, 0)}
          className="w-8 h-8 rounded-lg border border-[#D4AF37]/60 text-[#FEF3C7] text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'rgba(34, 24, 16, 0.86)' }}
        >
          ◀
        </button>
        <button
          type="button"
          aria-label="向後走"
          onPointerDown={() => sendMove(0, 1)}
          onPointerUp={() => sendMove(0, 0)}
          onPointerLeave={() => sendMove(0, 0)}
          onPointerCancel={() => sendMove(0, 0)}
          className="w-8 h-8 rounded-lg border border-[#D4AF37]/60 text-[#FEF3C7] text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'rgba(34, 24, 16, 0.86)' }}
        >
          ▼
        </button>
        <button
          type="button"
          aria-label="向右走"
          onPointerDown={() => sendMove(1, 0)}
          onPointerUp={() => sendMove(0, 0)}
          onPointerLeave={() => sendMove(0, 0)}
          onPointerCancel={() => sendMove(0, 0)}
          className="w-8 h-8 rounded-lg border border-[#D4AF37]/60 text-[#FEF3C7] text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'rgba(34, 24, 16, 0.86)' }}
        >
          ▶
        </button>
      </div>

      {/* Unified Collapsible Bottom Control Dock (no backdrop-filter, no pulsing dots!) */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[28] w-[min(94vw,520px)] flex flex-col items-center">
        <button
          type="button"
          data-testid="palace-3d-dock-toggle"
          onClick={() => setDockOpen((v) => !v)}
          className="px-3 py-0.5 rounded-t-lg border border-b-0 border-[#D4AF37]/65 text-[10px] font-bold text-[#FDE68A] cursor-pointer"
          style={{ backgroundColor: 'rgba(26, 18, 12, 0.92)' }}
        >
          {dockOpen ? '▾ 收合控制列' : '▴ 展開控制列'}
        </button>
        {dockOpen && (
          <div
            className="w-full rounded-xl border border-[#D4AF37]/75 p-2 shadow-2xl space-y-1.5"
            style={{ backgroundColor: 'rgba(24, 17, 12, 0.94)' }}
          >
            {/* Camera angle presets: 前 / 左 / 右 / 後 / 俯 + Zoom */}
            <div className="flex items-center justify-between gap-1 overflow-x-auto">
              {(
                [
                  { id: 'front', label: '正前' },
                  { id: 'left', label: '左視' },
                  { id: 'right', label: '右視' },
                  { id: 'back', label: '後視' },
                  { id: 'top', label: '俯瞰' },
                ] as const
              ).map((ang) => (
                <button
                  key={ang.id}
                  type="button"
                  data-testid={`palace-3d-cam-${ang.id}`}
                  onClick={() => setPreset(ang.id)}
                  className="px-2 py-1 rounded-lg bg-[#2D2118] hover:bg-[#3F2E21] border border-[#C8A464]/50 text-[#FEF3C7] text-[10px] font-bold whitespace-nowrap cursor-pointer"
                >
                  {ang.label}
                </button>
              ))}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="拉近鏡頭"
                  onClick={() => controllerRef.current?.adjustZoom(-1.4)}
                  className="w-6 h-6 rounded bg-[#3A281A] border border-[#C8A464]/50 text-[#FDE68A] text-xs font-bold cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="拉遠鏡頭"
                  onClick={() => controllerRef.current?.adjustZoom(1.4)}
                  className="w-6 h-6 rounded bg-[#3A281A] border border-[#C8A464]/50 text-[#FDE68A] text-xs font-bold cursor-pointer"
                >
                  -
                </button>
              </div>
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="palace-3d-to-2d-btn"
                onClick={onExitTo2D}
                className="py-1.5 rounded-lg bg-[#2A2013] hover:bg-[#3A2C1B] border border-[#C8A464]/55 text-[#FDE68A] text-[10px] font-bold cursor-pointer"
              >
                2.5D 近景
              </button>
              <button
                type="button"
                data-testid="palace-3d-action-btn"
                onClick={onRoomAction}
                className="py-1.5 rounded-lg bg-[#B45309] hover:bg-[#D97706] border border-[#FDE047]/80 text-[#FFFBEB] text-[10px] font-bold cursor-pointer"
              >
                {spec.icon} {spec.primaryActionLabel}
              </button>
              <button
                type="button"
                data-testid="palace-3d-exit-btn"
                onClick={onExitToPalaceMap}
                className="py-1.5 rounded-lg bg-[#3A221D] hover:bg-[#4F2D27] border border-[#FCA5A5]/50 text-[#FECACA] text-[10px] font-bold cursor-pointer"
              >
                ↩ 回皇宮總圖
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
