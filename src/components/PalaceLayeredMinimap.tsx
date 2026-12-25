import React, { useState } from 'react';
import {
  PALACE_ROOM_SPEC_MAP,
  type PalaceRoomId,
} from '../game/palaceLayout';
import {
  PALACE_GATES,
  PALACE_INTERIOR_H,
  PALACE_INTERIOR_W,
  PALACE_KOI_PONDS,
  PALACE_ROOMS,
  STORYBOOK_CITIES,
  STORYBOOK_WORLD_H,
  STORYBOOK_WORLD_W,
} from '../game/storybookMap';

export type MinimapLayerMode = 'world' | 'palace' | 'room';

interface PalaceLayeredMinimapProps {
  // Position in the 3200x1800 palace coordinate space
  palacePos: { x: number; y: number };
  // Current room ID (drives the 殿 inner floorplan!)
  roomId: PalaceRoomId;
  // Normalized player coordinates (0..100) inside the active room detail / 3D scene
  roomPosPct?: { x: number; y: number } | null;
  palaceUnits?: Array<{ x: number; y: number; side: 'defender' | 'attacker' }>;
  palaceClosedGates?: string[];
  // World position fallback for the 世 layer
  worldPos?: { x: number; y: number };
  // Prefer room layer when inside dedicated detail / 3D view
  preferRoomLayer?: boolean;
  onToggleZoom?: () => void;
  onSelectRoom?: (roomId: PalaceRoomId) => void;
}

export const PalaceLayeredMinimap: React.FC<PalaceLayeredMinimapProps> = ({
  palacePos,
  roomId,
  roomPosPct,
  palaceUnits,
  palaceClosedGates,
  worldPos,
  preferRoomLayer = false,
  onToggleZoom,
}) => {
  const [layer, setLayer] = useState<MinimapLayerMode>(preferRoomLayer ? 'room' : 'room');
  const activeSpec = PALACE_ROOM_SPEC_MAP[roomId] ?? PALACE_ROOM_SPEC_MAP.courtyard;
  const closedSet = new Set(palaceClosedGates ?? []);

  // Compute live player dot (0..100) on the 殿 layer from either explicit detail/3D coords
  // or proportionally projected from the 3200x1800 palace zone rectangle.
  const roomZone = PALACE_ROOMS.find((r) => r.id === roomId) ?? PALACE_ROOMS[0];
  const playerPctX =
    roomPosPct != null
      ? Math.max(6, Math.min(94, roomPosPct.x))
      : Math.max(
          8,
          Math.min(
            92,
            ((palacePos.x - roomZone.x1) / Math.max(1, roomZone.x2 - roomZone.x1)) * 100
          )
        );
  const playerPctY =
    roomPosPct != null
      ? Math.max(8, Math.min(92, roomPosPct.y))
      : Math.max(
          10,
          Math.min(
            90,
            ((palacePos.y - roomZone.y1) / Math.max(1, roomZone.y2 - roomZone.y1)) * 100
          )
        );

  // Full Palace map projection
  const toPX = (x: number) => 6 + (Math.max(0, Math.min(PALACE_INTERIOR_W, x)) / PALACE_INTERIOR_W) * 108;
  const toPY = (y: number) => 6 + (Math.max(0, Math.min(PALACE_INTERIOR_H, y)) / PALACE_INTERIOR_H) * 76;

  // World map projection
  const wp = worldPos ?? { x: STORYBOOK_CITIES[0].x, y: STORYBOOK_CITIES[0].y };
  const toWX = (x: number) => 6 + (Math.max(0, Math.min(STORYBOOK_WORLD_W, x)) / STORYBOOK_WORLD_W) * 108;
  const toWY = (y: number) => 6 + (Math.max(0, Math.min(STORYBOOK_WORLD_H, y)) / STORYBOOK_WORLD_H) * 76;

  return (
    <div
      data-testid="palace-minimap"
      className="hud-surface rounded-xl p-1 pointer-events-auto self-start shrink-0 shadow-lg border border-[#D4AF37]/70 flex flex-col gap-0.5 select-none"
      style={{ backgroundColor: 'rgba(23, 17, 13, 0.92)' }}
    >
      {/* Breadcrumb Layer Switcher: 世 → 宮 → 殿 */}
      <div className="flex items-center justify-between gap-0.5" data-testid="palace-minimap-tabs">
        {(
          [
            { id: 'world', label: '世' },
            { id: 'palace', label: '宮' },
            { id: 'room', label: '殿' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`minimap-layer-${tab.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setLayer(tab.id);
            }}
            className={`flex-1 py-0.5 rounded text-[9px] font-bold leading-none cursor-pointer transition-colors ${
              layer === tab.id
                ? 'bg-[#B45309] text-[#FEF3C7] border border-[#FDE047]/80'
                : 'bg-[#261C15] text-[#C8B28E] hover:text-[#FDE68A] border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onToggleZoom}
        aria-label={layer === 'room' ? `${activeSpec.name}殿內小地圖` : layer === 'palace' ? '皇宮總圖小地圖' : '天下輿圖小地圖'}
        title="點擊切換全景／近景"
        className="block cursor-pointer rounded-lg overflow-hidden"
      >
        <svg viewBox="0 0 120 88" className="w-[96px] h-[70px] md:w-[132px] md:h-[96px] block">
          {/* LAYER 1: 殿 — Active Room Detailed Floorplan with Furniture, Doors & NPCs */}
          {layer === 'room' && (
            <>
              <rect x="0" y="0" width="120" height="88" rx="6" fill="#1A130E" />
              {/* Room floor */}
              <rect
                x="6"
                y="6"
                width="108"
                height="72"
                rx="3"
                fill={activeSpec.floorColor}
                fillOpacity="0.28"
                stroke={activeSpec.accent}
                strokeWidth="1.6"
              />
              {/* Room doors (green exit notches) */}
              {activeSpec.doors.map((d) => {
                const dx = 6 + (d.x / 100) * 108;
                const dy = 6 + (d.y / 100) * 72;
                const dw = Math.max(4, (d.w / 100) * 108);
                const dh = Math.max(3, (d.h / 100) * 72);
                return (
                  <rect
                    key={d.id}
                    x={dx - dw / 2}
                    y={dy - dh / 2}
                    width={dw}
                    height={dh}
                    rx="1"
                    fill="#4ADE80"
                    stroke="#052E16"
                    strokeWidth="0.6"
                  />
                );
              })}
              {/* Furniture & architectural props inside this exact room */}
              {activeSpec.props.map((p) => {
                const px = 6 + (p.x / 100) * 108;
                const py = 6 + (p.y / 100) * 72;
                const pw = Math.max(3.2, (p.w / 100) * 108);
                const ph = Math.max(3.2, (p.h / 100) * 72);
                const isCircle = p.kind === 'pillar' || p.kind === 'brazier' || p.kind === 'well' || p.kind === 'peach_tree' || p.kind === 'koi_pond' || p.kind === 'bonsai';
                return (
                  <g key={p.id}>
                    {isCircle ? (
                      <ellipse
                        cx={px}
                        cy={py}
                        rx={pw / 2}
                        ry={ph / 2}
                        fill={p.color}
                        fillOpacity={p.solid ? 0.92 : 0.6}
                        stroke={p.accent ?? '#1C1208'}
                        strokeWidth="0.6"
                      />
                    ) : (
                      <rect
                        x={px - pw / 2}
                        y={py - ph / 2}
                        width={pw}
                        height={ph}
                        rx="1"
                        fill={p.color}
                        fillOpacity={p.solid ? 0.92 : 0.45}
                        stroke={p.accent ?? '#1C1208'}
                        strokeWidth="0.6"
                      />
                    )}
                    {p.miniLabel && (
                      <text
                        x={px}
                        y={py + 1.8}
                        textAnchor="middle"
                        fontSize="5.2"
                        fill="#FFFBEB"
                        fontWeight="bold"
                      >
                        {p.miniLabel}
                      </text>
                    )}
                  </g>
                );
              })}
              {/* Stationed NPCs inside this room */}
              {activeSpec.npcs.map((n) => (
                <circle
                  key={n.id}
                  cx={6 + (n.x / 100) * 108}
                  cy={6 + (n.y / 100) * 72}
                  r="2.1"
                  fill={n.role === 'guard' ? '#38BDF8' : n.role === 'maid' ? '#F472B6' : n.role === 'chef' ? '#FB923C' : '#E2E8F0'}
                  stroke="#1C1208"
                  strokeWidth="0.5"
                />
              ))}
              {/* Emperor golden dot */}
              <circle
                cx={6 + (playerPctX / 100) * 108}
                cy={6 + (playerPctY / 100) * 72}
                r="3.6"
                fill="#FACC15"
                stroke="#1C1208"
                strokeWidth="1"
              />
              {/* Bottom caption */}
              <text x="60" y="85" textAnchor="middle" fontSize="6.4" fill="#FDE68A" fontWeight="bold">
                殿・{activeSpec.shortName}{activeSpec.supports3D ? '(3D)' : ''}
              </text>
            </>
          )}

          {/* LAYER 2: 宮 — Full 15-Zone Imperial Palace Map */}
          {layer === 'palace' && (
            <>
              <rect x="0" y="0" width="120" height="88" rx="6" fill="#17110D" />
              {PALACE_ROOMS.map((rm) => {
                const isActive = rm.id === roomId;
                return (
                  <rect
                    key={rm.id}
                    x={toPX(rm.x1)}
                    y={toPY(rm.y1)}
                    width={Math.max(2, toPX(rm.x2) - toPX(rm.x1))}
                    height={Math.max(2, toPY(rm.y2) - toPY(rm.y1))}
                    rx="1.2"
                    fill={
                      isActive
                        ? '#B45309'
                        : rm.id === 'garden'
                          ? '#26402B'
                          : rm.id === 'throne'
                            ? '#6B2418'
                            : rm.id === 'study'
                              ? '#5C3D24'
                              : rm.id === 'bedchamber'
                                ? '#5A2B26'
                                : rm.id === 'imperial_kitchen'
                                  ? '#7C2D12'
                                  : rm.id === 'treasury_vault'
                                    ? '#6B5614'
                                    : rm.id === 'servants_quarters'
                                      ? '#4C1D95'
                                      : '#3C3025'
                    }
                    stroke={isActive ? '#FDE047' : '#D4AF37'}
                    strokeOpacity={isActive ? 1 : 0.45}
                    strokeWidth={isActive ? 1.1 : 0.6}
                  />
                );
              })}
              {PALACE_KOI_PONDS.map((p, i) => (
                <ellipse
                  key={i}
                  cx={toPX(p.cx)}
                  cy={toPY(p.cy)}
                  rx={Math.max(2, (p.rx / PALACE_INTERIOR_W) * 108)}
                  ry={Math.max(1.5, (p.ry / PALACE_INTERIOR_H) * 76)}
                  fill="#2B8EA3"
                />
              ))}
              {PALACE_GATES.map((g) => (
                <rect
                  key={g.id}
                  x={toPX(g.cx) - 2.6}
                  y={toPY(g.cy) - 1.3}
                  width="5.2"
                  height="2.6"
                  rx="0.6"
                  fill={closedSet.has(g.id) ? '#EF4444' : '#86EFAC'}
                />
              ))}
              <text x={toPX(PALACE_INTERIOR_W * 0.135)} y={toPY(PALACE_INTERIOR_H * 0.13)} textAnchor="middle" fontSize="4.6" fill="#FED7AA">膳房</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.868)} y={toPY(PALACE_INTERIOR_H * 0.13)} textAnchor="middle" fontSize="4.6" fill="#FDE68A">庫房</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.688)} y={toPY(PALACE_INTERIOR_H * 0.095)} textAnchor="middle" fontSize="4.5" fill="#E9D5FF">廂房</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.5)} y={toPY(PALACE_INTERIOR_H * 0.25)} textAnchor="middle" fontSize="5.6" fill="#FDE68A" fontWeight="bold">朝堂</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.19)} y={toPY(PALACE_INTERIOR_H * 0.45)} textAnchor="middle" fontSize="5.4" fill="#F5E6C8">書房</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.80)} y={toPY(PALACE_INTERIOR_H * 0.42)} textAnchor="middle" fontSize="5.4" fill="#F5E6C8">寢宮</text>
              <text x={toPX(PALACE_INTERIOR_W * 0.56)} y={toPY(PALACE_INTERIOR_H * 0.72)} textAnchor="middle" fontSize="5.4" fill="#BBF7D0">御花園</text>
              {(palaceUnits ?? []).map((u, idx) => (
                <circle
                  key={idx}
                  cx={toPX(u.x)}
                  cy={toPY(u.y)}
                  r="1.9"
                  fill={u.side === 'defender' ? '#38BDF8' : '#EF4444'}
                  stroke="#16110E"
                  strokeWidth="0.4"
                />
              ))}
              <circle cx={toPX(palacePos.x)} cy={toPY(palacePos.y)} r="3.4" fill="#FACC15" stroke="#1C1208" strokeWidth="1" />
              <text x="60" y="85" textAnchor="middle" fontSize="6.4" fill="#FDE68A" fontWeight="bold">
                皇宮總圖（15處）
              </text>
            </>
          )}

          {/* LAYER 3: 世 — World Overview */}
          {layer === 'world' && (
            <>
              <rect x="0" y="0" width="120" height="88" rx="6" fill="#183A4A" />
              <ellipse cx="60" cy="36" rx="22" ry="20" fill="#708B5A" opacity="0.85" />
              <ellipse cx="96" cy="34" rx="16" ry="18" fill="#6F9456" opacity="0.85" />
              <ellipse cx="52" cy="64" rx="26" ry="13" fill="#8D6E52" opacity="0.85" />
              <ellipse cx="19" cy="38" rx="12" ry="19" fill="#6E8F64" opacity="0.85" />
              <ellipse cx="98" cy="64" rx="14" ry="12" fill="#C4A060" opacity="0.85" />
              {STORYBOOK_CITIES.map((c) => (
                <g key={c.id}>
                  <circle
                    cx={toWX(c.x)}
                    cy={toWY(c.y)}
                    r={c.id === 'capital' ? 3.5 : 2.5}
                    fill={c.id === 'capital' ? '#FACC15' : '#FEF3C7'}
                    stroke="#3B1F0A"
                    strokeWidth="0.7"
                  />
                  <text
                    x={toWX(c.x)}
                    y={toWY(c.y) - 4.5}
                    textAnchor="middle"
                    fontSize="4.6"
                    fill="#FFFBEB"
                    fontWeight="bold"
                  >
                    {c.name.slice(0, 2)}
                  </text>
                </g>
              ))}
              <circle cx={toWX(wp.x)} cy={toWY(wp.y)} r="2.8" fill="#EF4444" stroke="#FFFFFF" strokeWidth="0.7" />
              <text x="60" y="85" textAnchor="middle" fontSize="6.4" fill="#FDE68A" fontWeight="bold">
                天下輿圖（當前：皇城）
              </text>
            </>
          )}
        </svg>
      </button>
    </div>
  );
};
