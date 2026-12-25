import { assetManager } from './assets';
import {
  CITY_INTERIOR_H,
  CITY_INTERIOR_W,
  findNearbyCityOnWorld,
  getCityInteriorInteractables,
  getPalaceInteractables,
  getPalaceRoomAt,
  PALACE_FURNITURE_OBSTACLES,
  PALACE_GATES,
  PALACE_INTERIOR_H,
  PALACE_INTERIOR_W,
  PALACE_KOI_PONDS,
  PALACE_MAP_IMAGE_URL,
  PALACE_MINISTER_SPOTS,
  PALACE_PILLARS,
  PALACE_ROOMS,
  STORYBOOK_CITIES,
  STORYBOOK_LANDMARKS,
  STORYBOOK_MAP_IMAGE_URL,
  STORYBOOK_PALACE_POINT,
  STORYBOOK_WORLD_H,
  STORYBOOK_WORLD_W,
  type InteriorInteractable,
  type StorybookCityDef,
} from './storybookMap';
import {
  getPalaceRoomZoom,
  PALACE_ROOM_SPEC_MAP,
  type PalaceRoomId,
  type PalaceRoomProp,
} from './palaceLayout';
import type { PalaceCombatState, PalaceCombatUnit } from './palaceCombat';
import { computeRoyalGuardEscortCount } from '../shared/governance';
import { ensureInnerCourtState } from '../shared/innerCourt';
import { getDayPhase } from '../shared/rules';
import type { IslandState, Player, TalentCandidate } from '../shared/types';

export interface PlayableCamera {
  x: number;
  y: number;
  zoom: number;
}

class StorybookImageLoader {
  private img: HTMLImageElement | null = null;
  private loaded = false;
  private errored = false;
  private retried = false;
  private readonly url: string;

  constructor(url: string) {
    this.url = url;
    if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
      this.startLoad();
    }
  }

  private startLoad(): void {
    const img = new Image();
    img.decoding = 'async';
    // CRITICAL: bind onload/onerror BEFORE assigning img.src so cached images never miss the event!
    img.onload = () => {
      this.loaded = img.naturalWidth > 0;
      this.errored = !this.loaded;
    };
    img.onerror = () => {
      this.errored = true;
      this.loaded = false;
    };
    img.src = this.url;
    this.img = img;
  }

  public get(): HTMLImageElement | null {
    if (typeof Image === 'undefined') return null;
    if (!this.img) {
      this.startLoad();
      return null;
    }
    if (this.img.complete && this.img.naturalWidth > 0) {
      this.loaded = true;
      this.errored = false;
      return this.img;
    }
    if (this.errored && !this.retried) {
      this.retried = true;
      this.errored = false;
      this.startLoad();
    }
    return this.loaded && this.img.naturalWidth > 0 ? this.img : null;
  }

  public getStatus(): 'loading' | 'loaded' | 'error' {
    if (this.img && this.img.complete && this.img.naturalWidth > 0) return 'loaded';
    if (this.errored) return 'error';
    return 'loading';
  }
}

const mapImgLoader = new StorybookImageLoader(STORYBOOK_MAP_IMAGE_URL);
const palaceImgLoader = new StorybookImageLoader(PALACE_MAP_IMAGE_URL);

export function getPalaceImageLoadStatus(): 'loading' | 'loaded' | 'error' {
  return palaceImgLoader.getStatus();
}

function drawEmperorAndGuards(
  ctx: CanvasRenderingContext2D,
  island: IslandState,
  x: number,
  y: number,
  facing: number,
  playerName: string,
  nowSec: number,
  isMoving: boolean,
  maxGuards?: number,
  spriteScale = 1
) {
  const sc = Math.max(0.75, Math.min(2.4, spriteScale));
  const bob = (isMoving ? Math.sin(nowSec * 12) * 3 : Math.sin(nowSec * 2.4) * 1.1) * Math.min(1.4, sc);
  const rawCount = computeRoyalGuardEscortCount(island);
  const guardCount = maxGuards !== undefined ? Math.min(rawCount, maxGuards) : rawCount;
  const offsets = [
    { dx: -44 * Math.min(1.45, sc), dy: 20 * Math.min(1.3, sc) },
    { dx: 44 * Math.min(1.45, sc), dy: 20 * Math.min(1.3, sc) },
    { dx: -30 * Math.min(1.45, sc), dy: -28 * Math.min(1.3, sc) },
    { dx: 30 * Math.min(1.45, sc), dy: -28 * Math.min(1.3, sc) },
  ];

  // Flanking Royal Guards walking beside the Emperor
  for (let i = 0; i < guardCount; i++) {
    const off = offsets[i];
    const gx = x + off.dx + (isMoving ? Math.cos(nowSec * 10 + i * 1.7) * 3 : 0);
    const gy = y + off.dy + (isMoving ? Math.sin(nowSec * 10 + i * 1.7) * 2.5 : 0);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(gx, gy + 18 * sc * 0.85, 13 * sc * 0.9, 6 * sc * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(gx, gy + (isMoving ? Math.sin(nowSec * 11 + i) * 2 : 0));
    const drawn = assetManager.draw(ctx, 'royal_guard', 0, -4 * sc, 34 * sc, 42 * sc);
    if (!drawn) {
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.arc(0, 0, 12 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Emperor shadow + golden imperial halo
  ctx.save();
  const haloR = 36 * sc * 0.95;
  const halo = ctx.createRadialGradient(x, y + 6, 4, x, y + 6, haloR);
  halo.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  halo.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y + 6, haloR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.beginPath();
  ctx.ellipse(x, y + 20 * sc * 0.85, 17 * sc * 0.9, 7 * sc * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(x, y + bob);
  if (facing < 0) ctx.scale(-1, 1);
  const empDrawn = assetManager.draw(ctx, 'emperor', 0, -6 * sc, 46 * sc, 56 * sc);
  if (!empDrawn) {
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(0, 0, 16 * sc, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Emperor name tag scaled gently
  ctx.save();
  const fontPx = Math.round(Math.max(12, Math.min(16, 12 * (0.85 + sc * 0.18))));
  ctx.font = `bold ${fontPx}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center';
  const label = `👑 ${playerName}`;
  const tw = ctx.measureText(label).width;
  const tagY = y - 34 * sc - 16;
  ctx.fillStyle = 'rgba(28, 22, 16, 0.86)';
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - tw / 2 - 8, tagY, tw + 16, fontPx + 8, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FEF08A';
  ctx.fillText(label, x, tagY + fontPx + 2);
  ctx.restore();
}

function drawParchmentBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  sub?: string,
  highlight = false
) {
  ctx.save();
  // Opaque warm parchment scroll covering every baked-in English pixel cleanly!
  ctx.shadowColor = 'rgba(20, 10, 0, 0.65)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = highlight ? '#FCE8A6' : '#F4DFB4';
  ctx.strokeStyle = highlight ? '#92400E' : '#5E3A17';
  ctx.lineWidth = highlight ? 4 : 3;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  // Inner decorative border
  ctx.strokeStyle = highlight ? 'rgba(180,83,9,0.45)' : 'rgba(94,58,23,0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - w / 2 + 5, y - h / 2 + 5, w - 10, h - 10, 7);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#331A04';
  ctx.font = `bold ${sub ? 22 : 24}px "Noto Serif TC", "Noto Sans TC", serif`;
  ctx.fillText(title, x, sub ? y - 8 : y + 1);
  if (sub) {
    ctx.fillStyle = '#7C3A0E';
    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.fillText(sub, x, y + 17);
  }
  ctx.restore();
}

export function renderStorybookWorldScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  island: IslandState,
  me: Player,
  pos: { x: number; y: number; facing: number; moving: boolean },
  targetPoint: { x: number; y: number } | null,
  cam: PlayableCamera,
  nowSec: number
): void {
  const isMobile = width < 640;
  // Good playable zoom: shows crisp terrain details around Emperor + nearby bridges/cities
  const zoom = isMobile ? 0.62 : 0.78;
  cam.zoom = zoom;

  const viewW = width / zoom;
  const viewH = height / zoom;
  const minCamX = Math.min(STORYBOOK_WORLD_W / 2, viewW / 2);
  const maxCamX = Math.max(STORYBOOK_WORLD_W / 2, STORYBOOK_WORLD_W - viewW / 2);
  const minCamY = Math.min(STORYBOOK_WORLD_H / 2, viewH / 2);
  const maxCamY = Math.max(STORYBOOK_WORLD_H / 2, STORYBOOK_WORLD_H - viewH / 2);
  cam.x = Math.max(minCamX, Math.min(maxCamX, pos.x));
  cam.y = Math.max(minCamY, Math.min(maxCamY, pos.y));

  ctx.save();
  ctx.fillStyle = '#1B495B';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);

  // 1. Draw the TRUE 2048x1152 warm storybook world map artwork as the playable ground!
  const mapImg = mapImgLoader.get();
  if (mapImg) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mapImg, 0, 0, STORYBOOK_WORLD_W, STORYBOOK_WORLD_H);
  } else {
    // Fallback while image finishes loading
    const sea = ctx.createRadialGradient(1920, 1080, 200, 1920, 1080, 2200);
    sea.addColorStop(0, '#4FA3BA');
    sea.addColorStop(1, '#1E4C5E');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, STORYBOOK_WORLD_W, STORYBOOK_WORLD_H);
    ctx.fillStyle = '#C9D3A2';
    ctx.beginPath();
    ctx.ellipse(1920, 820, 700, 520, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Clean title in bottom-right ornate scroll (artwork itself now has zero English text!)
  drawParchmentBanner(ctx, 3580, 2050, 210, 48, '天下輿圖', undefined, false);

  // 3. Draw crisp Chinese scroll labels for all 5 cities
  const nearbyCity = findNearbyCityOnWorld(pos.x, pos.y);
  const foundedMap = new Map((island.civilization.feudal?.cities ?? []).map((c) => [c.id, c]));

  for (const city of STORYBOOK_CITIES) {
    const founded = foundedMap.get(city.id);
    const isNear = nearbyCity?.id === city.id;
    const sub =
      city.id === 'capital'
        ? '王島首府 · 點按入城'
        : founded
          ? `Lv.${founded.level} · 點按入城`
          : `${city.regionLabel} · 點按入城`;
    // Pulsing golden entry halo around city center when close
    if (isNear) {
      const pulse = 0.45 + 0.25 * Math.sin(nowSec * 5);
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${pulse})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(city.x, city.y, city.enterRadius * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawParchmentBanner(
      ctx,
      city.bannerX,
      city.bannerY,
      city.bannerW,
      city.bannerH,
      city.id === 'capital' ? '👑 首府皇城' : city.name,
      sub,
      isNear || city.id === 'capital'
    );
  }

  // Direct clickable palace marker badge above the golden domes
  ctx.save();
  const palaceNear = Math.hypot(pos.x - STORYBOOK_PALACE_POINT.x, pos.y - STORYBOOK_PALACE_POINT.y) < 150;
  if (palaceNear) {
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(STORYBOOK_PALACE_POINT.x, STORYBOOK_PALACE_POINT.y, 95, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Living world NPCs on the painted map (farmers in fields, soldiers on gates, caravans on bridges, bandits!)
  // Working farmers in the painted fields south of capital
  const farmWorkers = [
    { x: 1750, y: 1120 },
    { x: 2040, y: 1160 },
    { x: 1860, y: 1240 },
    { x: 2880, y: 1050 },
  ];
  for (let i = 0; i < farmWorkers.length; i++) {
    const fw = farmWorkers[i];
    const fx = fw.x + Math.sin(nowSec * 0.7 + i * 2) * 18;
    const fy = fw.y + Math.cos(nowSec * 0.6 + i) * 12;
    ctx.save();
    ctx.translate(fx, fy);
    assetManager.draw(ctx, 'farmer', 0, 0, 28, 34);
    ctx.restore();
  }

  // Patrolling soldiers near capital wall gates and bridges
  const patrols = [
    { x: 2290, y: 740 },
    { x: 1470, y: 760 },
    { x: 1760, y: 1380 },
  ];
  for (let i = 0; i < patrols.length; i++) {
    const pt = patrols[i];
    const sx = pt.x + Math.sin(nowSec * 0.9 + i * 1.6) * 26;
    ctx.save();
    ctx.translate(sx, pt.y);
    assetManager.draw(ctx, 'soldier', 0, 0, 28, 34);
    ctx.restore();
  }

  // Trade caravan rolling across the East Stone Bridge -> 青州平原城
  const caravanT = (nowSec * 0.035) % 1;
  const pingPong = caravanT < 0.5 ? caravanT * 2 : (1 - caravanT) * 2;
  const cvX = 2240 + (2920 - 2240) * pingPong;
  const cvY = 745 + (735 - 745) * pingPong;
  ctx.save();
  ctx.fillStyle = '#F59E0B';
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cvX, cvY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🐪', cvX, cvY + 1);
  ctx.restore();

  // Mountain bandit camp near red ridge
  const banditLv = island.civilization.feudal?.bandits?.threatLevel ?? 0;
  if (banditLv >= 20) {
    const bc = STORYBOOK_LANDMARKS.find((l) => l.id === 'bandit_camp')!;
    ctx.save();
    ctx.fillStyle = 'rgba(153, 27, 27, 0.85)';
    ctx.strokeStyle = '#FECACA';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bc.x, bc.y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🗡️', bc.x, bc.y + 1);
    ctx.fillStyle = '#FEE2E2';
    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.fillText(`山賊寨 ${banditLv}%`, bc.x, bc.y + 38);
    ctx.restore();
  }

  // Click target ripple ring
  if (targetPoint) {
    ctx.save();
    const r = 14 + Math.sin(nowSec * 9) * 4;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(targetPoint.x, targetPoint.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Emperor + 2-4 Flanking Royal Guards walking directly across the storybook world!
  drawEmperorAndGuards(ctx, island, pos.x, pos.y, pos.facing, me.name, nowSec, pos.moving);

  ctx.restore();

  // 6. Subtle warm night/dusk tint (never obscures the painted artwork!)
  const phase = getDayPhase(island.dayTime);
  if (phase === 'dusk' || phase === 'night') {
    ctx.save();
    ctx.fillStyle = phase === 'night' ? 'rgba(12, 20, 38, 0.34)' : 'rgba(120, 53, 15, 0.14)';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

export function renderCityInteriorScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  island: IslandState,
  me: Player,
  city: StorybookCityDef,
  pos: { x: number; y: number; facing: number; moving: boolean },
  targetPoint: { x: number; y: number } | null,
  cam: PlayableCamera,
  nowSec: number
): InteriorInteractable | null {
  const isMobile = width < 640;
  const zoom = isMobile ? 0.66 : 0.92;
  cam.zoom = zoom;

  const viewW = width / zoom;
  const viewH = height / zoom;
  cam.x = Math.max(Math.min(CITY_INTERIOR_W / 2, viewW / 2), Math.min(Math.max(CITY_INTERIOR_W / 2, CITY_INTERIOR_W - viewW / 2), pos.x));
  cam.y = Math.max(Math.min(CITY_INTERIOR_H / 2, viewH / 2), Math.min(Math.max(CITY_INTERIOR_H / 2, CITY_INTERIOR_H - viewH / 2), pos.y));

  ctx.save();
  ctx.fillStyle = city.theme === 'harbor' ? '#1E5B70' : city.theme === 'oasis' ? '#C79F5B' : '#3A4A33';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);

  // Outer courtyard ground with city biome tint
  ctx.fillStyle = city.groundColor;
  ctx.fillRect(40, 40, CITY_INTERIOR_W - 80, CITY_INTERIOR_H - 80);

  // Harbor water strip for 瀛洲貿易港城
  if (city.theme === 'harbor') {
    ctx.fillStyle = '#2B7A9E';
    ctx.fillRect(0, 960, CITY_INTERIOR_W, 140);
    ctx.fillRect(0, 0, 110, CITY_INTERIOR_H);
  }
  // Oasis pool for 西境綠洲鎮
  if (city.theme === 'oasis') {
    ctx.fillStyle = '#2AA6B5';
    ctx.beginPath();
    ctx.ellipse(220, 910, 110, 58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E8D6AF';
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  // Irrigated canal for 青州平原城
  if (city.theme === 'plains') {
    ctx.fillStyle = '#2B8AB8';
    ctx.fillRect(570, 540, 54, 490);
    ctx.fillStyle = '#C9B796';
    ctx.fillRect(560, 595, 74, 70);
  }

  // Cobblestone Crossroads & Plaza
  ctx.fillStyle = city.roadColor;
  ctx.strokeStyle = 'rgba(80, 58, 32, 0.35)';
  ctx.lineWidth = 4;
  ctx.fillRect(720, 200, 160, 840);
  ctx.fillRect(210, 560, 1180, 105);
  ctx.beginPath();
  ctx.arc(800, 610, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Outer Stone City Wall with battlements
  ctx.strokeStyle = city.wallColor;
  ctx.lineWidth = 34;
  ctx.strokeRect(58, 58, CITY_INTERIOR_W - 116, CITY_INTERIOR_H - 116);
  ctx.strokeStyle = '#3D3128';
  ctx.lineWidth = 4;
  ctx.strokeRect(75, 75, CITY_INTERIOR_W - 150, CITY_INTERIOR_H - 150);

  // Open South Gate gap
  ctx.fillStyle = city.roadColor;
  ctx.fillRect(735, 1005, 130, 80);

  // Draw interactive districts using real SVG sprites!
  const interactables = getCityInteriorInteractables(city);
  let nearest: InteriorInteractable | null = null;
  let nearestDist = Infinity;

  for (const item of interactables) {
    const d = Math.hypot(pos.x - item.x, pos.y - item.y);
    if (d <= item.radius && d < nearestDist) {
      nearest = item;
      nearestDist = d;
    }
  }

  const drawBuildingBlock = (
    item: InteriorInteractable,
    assetId: Parameters<typeof assetManager.draw>[1],
    w: number,
    h: number,
    npcAsset?: Parameters<typeof assetManager.draw>[1],
    extraAssets?: Array<{ id: Parameters<typeof assetManager.draw>[1]; dx: number; dy: number; w: number; h: number }>
  ) => {
    const isActive = nearest?.id === item.id;
    ctx.save();
    if (isActive) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(item.x - w / 2 - 22, item.y - h / 2 - 18, w + 44, h + 46, 18);
      ctx.fill();
      ctx.stroke();
    }
    assetManager.draw(ctx, assetId, item.x, item.y - 6, w, h);
    if (extraAssets) {
      for (const ea of extraAssets) {
        assetManager.draw(ctx, ea.id, item.x + ea.dx, item.y + ea.dy, ea.w, ea.h);
      }
    }
    if (npcAsset) {
      const nx = item.x + Math.sin(nowSec * 1.1 + item.x * 0.01) * 42;
      assetManager.draw(ctx, npcAsset, nx, item.y + h * 0.48, 30, 36);
    }
    ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(item.label).width;
    ctx.fillStyle = isActive ? '#78350F' : 'rgba(40, 26, 14, 0.85)';
    ctx.beginPath();
    ctx.roundRect(item.x - tw / 2 - 10, item.y + h * 0.56, tw + 20, 24, 8);
    ctx.fill();
    ctx.fillStyle = isActive ? '#FEF08A' : '#F5E6C8';
    ctx.fillText(item.label, item.x, item.y + h * 0.56 + 17);
    ctx.restore();
  };

  drawBuildingBlock(
    interactables[0],
    city.id === 'capital' ? 'imperial_palace' : 'official_mansion',
    210,
    170,
    'royal_guard'
  );
  drawBuildingBlock(interactables[1], 'tiled_house', 120, 96, 'civilian', [
    { id: 'tiled_house', dx: -115, dy: 12, w: 98, h: 82 },
    { id: 'tiled_house', dx: 112, dy: 12, w: 98, h: 82 },
  ]);
  drawBuildingBlock(interactables[2], 'market_bazaar', 175, 130, 'merchant');
  drawBuildingBlock(interactables[3], 'farmland', 140, 108, 'farmer', [
    { id: 'pig_farm', dx: -110, dy: 28, w: 82, h: 66 },
    { id: 'chicken_coop', dx: 112, dy: 28, w: 82, h: 66 },
  ]);
  drawBuildingBlock(interactables[4], 'barracks', 165, 128, 'soldier', [
    { id: 'fortress', dx: 125, dy: -16, w: 86, h: 78 },
  ]);
  drawBuildingBlock(interactables[5], 'city_gate', 150, 96);

  // Walking civilians along the main crossroads
  for (let i = 0; i < 4; i++) {
    const cx = 360 + ((nowSec * (28 + i * 7) + i * 270) % 880);
    const cy = 610 + (i % 2 === 0 ? -18 : 22);
    assetManager.draw(ctx, i % 2 === 0 ? 'civilian' : 'merchant', cx, cy, 26, 32);
  }

  // City title banner at plaza
  drawParchmentBanner(ctx, 800, 105, 320, 52, `${city.name}`, city.subtitle, false);

  if (targetPoint) {
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(targetPoint.x, targetPoint.y, 12 + Math.sin(nowSec * 9) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawEmperorAndGuards(ctx, island, pos.x, pos.y, pos.facing, me.name, nowSec, pos.moving);
  ctx.restore();

  return nearest;
}

function drawPalaceCombatUnit(
  ctx: CanvasRenderingContext2D,
  u: PalaceCombatUnit,
  nowSec: number
): void {
  if (!u.alive) return;
  const bob = Math.sin(nowSec * 9 + u.x * 0.02) * 1.8;

  ctx.save();
  // Boss aura for formidable rebel general
  if (u.isFormidable) {
    const aura = ctx.createRadialGradient(u.x, u.y, 8, u.x, u.y, 52);
    aura.addColorStop(0, 'rgba(239, 68, 68, 0.55)');
    aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(u.x, u.y, 52, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(u.x, u.y + 18, u.radius * 0.82, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Team ring under feet
  ctx.strokeStyle = u.side === 'defender' ? 'rgba(56, 189, 248, 0.85)' : 'rgba(248, 113, 113, 0.9)';
  ctx.lineWidth = u.isFormidable ? 3.5 : 2.5;
  ctx.beginPath();
  ctx.ellipse(u.x, u.y + 16, u.radius + 3, 9, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(u.x, u.y + bob);
  if (u.facing < 0) ctx.scale(-1, 1);

  const spriteId =
    u.kind === 'royal_guard'
      ? 'royal_guard'
      : u.kind === 'loyal_general' || u.kind === 'palace_soldier' || u.kind === 'rebel_soldier' || u.kind === 'rebel_general'
        ? 'soldier'
        : 'civilian';
  const sizeW = u.isFormidable ? 54 : 38;
  const sizeH = u.isFormidable ? 64 : 46;
  const drawn = assetManager.draw(ctx, spriteId, 0, -4, sizeW, sizeH);
  if (!drawn) {
    ctx.fillStyle = u.side === 'defender' ? '#2563EB' : '#DC2626';
    ctx.beginPath();
    ctx.arc(0, 0, u.radius * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distinct tint badge for attackers / loyal general / hit flash
  if (u.hitFlashTimer > 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(0, -4, u.radius * 0.95, 0, Math.PI * 2);
    ctx.fill();
  } else if (u.kind === 'assassin') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.arc(0, -4, u.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
  } else if (u.side === 'attacker') {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.28)';
    ctx.beginPath();
    ctx.arc(0, -4, u.radius * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // HP Bar + compact name tag
  const barW = u.isFormidable ? 64 : 44;
  const pct = Math.max(0, Math.min(1, u.hp / u.maxHp));
  ctx.fillStyle = 'rgba(15, 10, 8, 0.82)';
  ctx.fillRect(u.x - barW / 2, u.y - (u.isFormidable ? 54 : 42), barW, 6);
  ctx.fillStyle = u.side === 'defender' ? '#38BDF8' : '#EF4444';
  ctx.fillRect(u.x - barW / 2 + 1, u.y - (u.isFormidable ? 53 : 41), (barW - 2) * pct, 4);

  ctx.font = `bold ${u.isFormidable ? 13 : 11}px "Noto Sans TC", sans-serif`;
  ctx.textAlign = 'center';
  const tw = ctx.measureText(u.name).width;
  ctx.fillStyle = u.side === 'attacker' ? 'rgba(90, 14, 14, 0.88)' : 'rgba(14, 34, 58, 0.86)';
  ctx.beginPath();
  ctx.roundRect(u.x - tw / 2 - 5, u.y - (u.isFormidable ? 72 : 59), tw + 10, 16, 6);
  ctx.fill();
  ctx.fillStyle = u.side === 'attacker' ? '#FECACA' : '#E0F2FE';
  ctx.fillText(u.name, u.x, u.y - (u.isFormidable ? 60 : 47));
  ctx.restore();
}

export function renderPalaceInteriorScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  island: IslandState,
  me: Player,
  pos: { x: number; y: number; facing: number; moving: boolean },
  targetPoint: { x: number; y: number } | null,
  cam: PlayableCamera,
  nowSec: number,
  zoomMode: 'walk' | 'overview' = 'walk',
  combatState?: PalaceCombatState | null
): InteriorInteractable | null {
  const isMobile = width < 640;
  const overviewZoom = Math.min(width / PALACE_INTERIOR_W, height / PALACE_INTERIOR_H) * 0.98;
  const currentRoom = getPalaceRoomAt(pos.x, pos.y);
  const currentRoomId: PalaceRoomId = currentRoom?.id ?? 'courtyard';
  const currentSpec = PALACE_ROOM_SPEC_MAP[currentRoomId];
  const targetWalkZoom = getPalaceRoomZoom(currentRoomId, isMobile);
  const targetZoom = zoomMode === 'overview' ? overviewZoom : targetWalkZoom;
  // Smooth camera zoom glide as player walks between grand halls and intimate rooms!
  const zoom = cam.zoom > 0.1 ? cam.zoom + (targetZoom - cam.zoom) * 0.14 : targetZoom;
  cam.zoom = zoom;
  const activeSpriteScale = zoomMode === 'overview' ? 1.0 : Math.min(1.42, currentSpec.mapSpriteScale * 0.86);

  if (zoomMode === 'overview') {
    cam.x = PALACE_INTERIOR_W / 2;
    cam.y = PALACE_INTERIOR_H / 2;
  } else {
    const viewW = width / zoom;
    const viewH = height / zoom;
    cam.x = Math.max(
      Math.min(PALACE_INTERIOR_W / 2, viewW / 2),
      Math.min(Math.max(PALACE_INTERIOR_W / 2, PALACE_INTERIOR_W - viewW / 2), pos.x)
    );
    cam.y = Math.max(
      Math.min(PALACE_INTERIOR_H / 2, viewH / 2),
      Math.min(Math.max(PALACE_INTERIOR_H / 2, PALACE_INTERIOR_H - viewH / 2), pos.y)
    );
  }

  ctx.save();
  ctx.fillStyle = '#0D131D';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);

  // 1. Project the 2048x1152 warm storybook palace illustration cleanly onto 3200x1800
  const palaceImg = palaceImgLoader.get();
  if (palaceImg) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(palaceImg, 0, 0, PALACE_INTERIOR_W, PALACE_INTERIOR_H);
  } else {
    // Rich architectural fallback so the palace is NEVER blank even while WebP decodes!
    ctx.fillStyle = '#1E1510';
    ctx.fillRect(0, 0, PALACE_INTERIOR_W, PALACE_INTERIOR_H);
    for (const rm of PALACE_ROOMS) {
      ctx.fillStyle = rm.floorColor;
      ctx.strokeStyle = '#7F1D1D';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(rm.x1, rm.y1, rm.x2 - rm.x1, rm.y2 - rm.y1, 16);
      ctx.fill();
      ctx.stroke();
    }
    // Red carpet in throne hall
    ctx.fillStyle = '#991B1B';
    ctx.fillRect(Math.round(PALACE_INTERIOR_W * 0.46), Math.round(PALACE_INTERIOR_H * 0.16), Math.round(PALACE_INTERIOR_W * 0.08), Math.round(PALACE_INTERIOR_H * 0.24));
    // Koi ponds & wooden bridge
    ctx.fillStyle = '#257D8F';
    for (const pond of PALACE_KOI_PONDS) {
      ctx.beginPath();
      ctx.ellipse(pond.cx, pond.cy, pond.rx, pond.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#A16207';
    ctx.fillRect(Math.round(PALACE_INTERIOR_W * 0.34), Math.round(PALACE_INTERIOR_H * 0.76), Math.round(PALACE_INTERIOR_W * 0.095), Math.round(PALACE_INTERIOR_H * 0.075));
    // Furniture & Pillars
    for (const f of PALACE_FURNITURE_OBSTACLES) {
      ctx.fillStyle = f.kind === 'throne' ? '#D97706' : f.kind === 'bed' ? '#9D174D' : '#6B4226';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.fillRect(f.x1, f.y1, f.x2 - f.x1, f.y2 - f.y1);
      ctx.strokeRect(f.x1, f.y1, f.x2 - f.x1, f.y2 - f.y1);
    }
    for (const p of PALACE_PILLARS) {
      ctx.fillStyle = p.kind === 'pillar' ? '#991B1B' : p.kind === 'brazier' ? '#B45309' : '#64748B';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 1b. Show subtle pillar/furniture bounds only during active combat (clean open floor in peaceful work mode!)
  if (combatState?.active) {
    ctx.save();
    for (const p of PALACE_PILLARS) {
      ctx.strokeStyle =
        p.kind === 'pillar'
          ? 'rgba(220, 38, 38, 0.35)'
          : p.kind === 'brazier'
            ? 'rgba(245, 158, 11, 0.35)'
            : 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.lineWidth = 2;
    for (const f of PALACE_FURNITURE_OBSTACLES) {
      ctx.strokeRect(f.x1, f.y1, f.x2 - f.x1, f.y2 - f.y1);
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 2. Animated swimming koi inside the two pond lobes (御花園錦鯉池)
  PALACE_KOI_PONDS.forEach((pond, pIdx) => {
    for (let k = 0; k < 3; k++) {
      const ang = nowSec * (0.45 + k * 0.12) * (k % 2 === 0 ? 1 : -1) + k * 2.1 + pIdx * 1.4;
      const kx = pond.cx + Math.cos(ang) * pond.rx * (0.32 + k * 0.14);
      const ky = pond.cy + Math.sin(ang) * pond.ry * (0.28 + k * 0.15);
      const dir = Math.atan2(
        Math.cos(ang) * pond.ry * (k % 2 === 0 ? 1 : -1),
        -Math.sin(ang) * pond.rx * (k % 2 === 0 ? 1 : -1)
      );
      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(dir);
      ctx.fillStyle = k === 1 ? '#FEF3C7' : '#F97316';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = k === 1 ? '#FDBA74' : '#EA580C';
      const wag = Math.sin(nowSec * 8 + k * 2) * 3;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-19, -5 + wag);
      ctx.lineTo(-19, 5 + wag);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });

  // 3. Gently flickering golden lantern glows at hall pillars & archways
  const lanterns = [
    { x: Math.round(PALACE_INTERIOR_W * 0.365), y: Math.round(PALACE_INTERIOR_H * 0.34) },
    { x: Math.round(PALACE_INTERIOR_W * 0.635), y: Math.round(PALACE_INTERIOR_H * 0.34) },
    { x: Math.round(PALACE_INTERIOR_W * 0.425), y: Math.round(PALACE_INTERIOR_H * 0.56) },
    { x: Math.round(PALACE_INTERIOR_W * 0.575), y: Math.round(PALACE_INTERIOR_H * 0.56) },
    { x: Math.round(PALACE_INTERIOR_W * 0.725), y: Math.round(PALACE_INTERIOR_H * 0.75) },
  ];
  for (let i = 0; i < lanterns.length; i++) {
    const ln = lanterns[i];
    const pulse = 0.22 + 0.08 * Math.sin(nowSec * 3.8 + i * 1.9);
    const r = 68 + Math.sin(nowSec * 2.5 + i) * 6;
    const g = ctx.createRadialGradient(ln.x, ln.y, 4, ln.x, ln.y, r);
    g.addColorStop(0, `rgba(253, 224, 71, ${pulse})`);
    g.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ln.x, ln.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Drifting pink peach-blossom petals over 御花園
  ctx.save();
  for (let i = 0; i < 20; i++) {
    const baseT = (nowSec * (0.045 + (i % 4) * 0.012) + i * 0.37) % 1;
    const px = PALACE_INTERIOR_W * (0.24 + ((i * 0.13 + baseT * 0.22) % 0.56));
    const py = PALACE_INTERIOR_H * (0.62 + baseT * 0.32) + Math.sin(nowSec * 2 + i) * 14;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(nowSec * 1.2 + i);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 207, 232, 0.85)' : 'rgba(249, 168, 212, 0.78)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // 4b. Defensible Palace Gates (visible heavy vermilion doors when closed, cracked rubble when breached, HP bars!)
  if (combatState) {
    for (const g of PALACE_GATES) {
      const st = combatState.gates[g.id];
      if (!st) continue;
      if (st.closed && !st.breached) {
        ctx.save();
        const shake = st.hitFlashTimer > 0 ? Math.sin(nowSec * 60) * 4 : 0;
        ctx.fillStyle = st.hitFlashTimer > 0 ? '#DC2626' : '#7F1D1D';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 4;
        ctx.fillRect(g.x1 + shake, g.y1, g.x2 - g.x1, g.y2 - g.y1);
        ctx.strokeRect(g.x1 + shake, g.y1, g.x2 - g.x1, g.y2 - g.y1);
        // Gate lock badge & HP bar
        const label = `🔒 ${g.name} (${st.hp}/${st.maxHp})`;
        ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(24, 14, 10, 0.9)';
        ctx.beginPath();
        ctx.roundRect(g.cx - tw / 2 - 7, g.cy - 28, tw + 14, 20, 6);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.fillText(label, g.cx, g.cy - 14);
        if (st.hp < st.maxHp) {
          const bw = 90;
          ctx.fillStyle = 'rgba(0,0,0,0.8)';
          ctx.fillRect(g.cx - bw / 2, g.cy + 14, bw, 7);
          ctx.fillStyle = st.hp > st.maxHp * 0.4 ? '#F59E0B' : '#EF4444';
          ctx.fillRect(g.cx - bw / 2 + 1, g.cy + 15, (bw - 2) * (st.hp / st.maxHp), 5);
        }
        ctx.restore();
      } else if (st.breached) {
        ctx.save();
        ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
        ctx.beginPath();
        ctx.roundRect(g.cx - 56, g.cy - 14, 112, 22, 6);
        ctx.fill();
        ctx.fillStyle = '#FECACA';
        ctx.fillText(`💥 ${g.name}已破`, g.cx, g.cy + 1);
        ctx.restore();
      }
    }
  }

  // 5a. Warm architectural wing overlays for the 8 expanded palace zones along outer perimeter
  for (const rm of PALACE_ROOMS) {
    const spec = PALACE_ROOM_SPEC_MAP[rm.id];
    if (!spec?.isNewExpansion || rm.id === 'palace_gate' || rm.id === 'south_corridor') continue;
    ctx.save();
    ctx.fillStyle = rm.floorColor;
    ctx.globalAlpha = 0.24;
    ctx.strokeStyle = rm.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(rm.x1 + 8, rm.y1 + 8, rm.x2 - rm.x1 - 16, rm.y2 - rm.y1 - 16, 14);
    ctx.fill();
    ctx.globalAlpha = 0.65;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Compact translucent room markers (shows all 15 named rooms without cluttering central courtyard!)
  const pendingCount = (island.civilization.feudal?.government?.memorials ?? []).filter(
    (m) => m.status === 'pending' || m.status === 'debated'
  ).length;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const rm of PALACE_ROOMS) {
    if (rm.id === 'west_corridor' || rm.id === 'east_corridor' || rm.id === 'courtyard' || rm.id === 'palace_gate') {
      continue;
    }
    const spec = PALACE_ROOM_SPEC_MAP[rm.id];
    const isThroneAlert = rm.id === 'throne' && pendingCount > 0;
    const isPilot3D = spec?.supports3D;
    const placardText = isThroneAlert
      ? `${rm.name}・待批${pendingCount}${isPilot3D ? ' [3D]' : ''}`
      : `${spec?.icon ?? ''} ${rm.id === 'east_side_hall' ? '東偏殿' : rm.id === 'west_side_hall' ? '西側殿' : rm.name}${isPilot3D ? ' [3D]' : ''}`.trim();
    ctx.font = `bold ${spec?.isNewExpansion ? 13 : 15}px "Noto Serif TC", "Noto Sans TC", serif`;
    const tw = ctx.measureText(placardText).width;
    ctx.fillStyle = isThroneAlert
      ? 'rgba(124, 45, 18, 0.9)'
      : spec?.isNewExpansion
        ? 'rgba(34, 24, 16, 0.8)'
        : 'rgba(28, 20, 14, 0.74)';
    ctx.strokeStyle = isThroneAlert
      ? '#FDE047'
      : isPilot3D
        ? '#FACC15'
        : 'rgba(212, 175, 55, 0.58)';
    ctx.lineWidth = isThroneAlert || isPilot3D ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.roundRect(rm.labelX - tw / 2 - 10, rm.labelY - 13, tw + 20, 26, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isThroneAlert ? '#FEF08A' : isPilot3D ? '#FEF3C7' : '#FDE68A';
    ctx.fillText(placardText, rm.labelX, rm.labelY + 1);
  }
  ctx.restore();

  // 5b. Living working palace staff (maids, eunuchs, patrolling soldiers) driven by real innerCourt roster!
  const ic = ensureInnerCourtState(island, island.civilization.feudal);
  const drawLivingStaff = (
    x: number,
    y: number,
    sprite: 'civilian' | 'soldier' | 'royal_guard',
    label: string,
    tint: string,
    bobSeed: number
  ) => {
    const bob = Math.sin(nowSec * 6.5 + bobSeed) * 1.6;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(x, y + 15, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    assetManager.draw(ctx, sprite, x, y - 4 + bob, 28, 34);
    ctx.font = 'bold 10px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(22, 16, 12, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - tw / 2 - 5, y - 36, tw + 10, 14, 5);
    ctx.fill();
    ctx.fillStyle = tint;
    ctx.fillText(label, x, y - 26);
    ctx.restore();
  };

  if (!combatState?.active) {
    // Palace Maids (宮女) walking & serving tea/scrolls
    const maidVisible = Math.min(5, Math.max(2, Math.round(ic.staff.maids / 6)));
    const maidPaths = [
      { ax: 0.72, ay: 0.43, bx: 0.54, by: 0.47, label: '宮女・奉茶' },
      { ax: 0.25, ay: 0.46, bx: 0.36, by: 0.43, label: '宮女・整理卷軸' },
      { ax: 0.56, ay: 0.72, bx: 0.68, by: 0.78, label: '宮女・備茗' },
      { ax: 0.78, ay: 0.45, bx: 0.85, by: 0.35, label: '宮女・灑掃' },
      { ax: 0.41, ay: 0.66, bx: 0.52, by: 0.74, label: '宮女・賞荷' },
    ];
    for (let i = 0; i < maidVisible; i++) {
      const mp = maidPaths[i];
      const t = (Math.sin(nowSec * (0.28 + i * 0.05) + i * 1.4) + 1) * 0.5;
      drawLivingStaff(
        PALACE_INTERIOR_W * (mp.ax + (mp.bx - mp.ax) * t),
        PALACE_INTERIOR_H * (mp.ay + (mp.by - mp.ay) * t),
        'civilian',
        mp.label,
        '#FBCFE8',
        i * 1.3
      );
    }

    // Eunuchs (太監) attending throne steps & courtyard
    const eunuchVisible = Math.min(4, Math.max(1, Math.round(ic.staff.eunuchs / 5)));
    const eunuchPaths = [
      { ax: 0.46, ay: 0.35, bx: 0.54, by: 0.35, label: '太監・候旨' },
      { ax: 0.42, ay: 0.50, bx: 0.58, by: 0.50, label: '太監・傳報' },
      { ax: 0.33, ay: 0.46, bx: 0.24, by: 0.39, label: '太監・磨墨' },
      { ax: 0.62, ay: 0.66, bx: 0.68, by: 0.60, label: '太監・司燈' },
    ];
    for (let i = 0; i < eunuchVisible; i++) {
      const ep = eunuchPaths[i];
      const t = (Math.sin(nowSec * (0.22 + i * 0.04) + i * 2.1) + 1) * 0.5;
      drawLivingStaff(
        PALACE_INTERIOR_W * (ep.ax + (ep.bx - ep.ax) * t),
        PALACE_INTERIOR_H * (ep.ay + (ep.by - ep.ay) * t),
        'civilian',
        ep.label,
        '#C4B5FD',
        i * 2.4 + 0.5
      );
    }

    // Patrolling Palace Soldiers / Guards (侍衛巡邏)
    const soldierPaths = [
      { ax: 0.56, ay: 0.89, bx: 0.65, by: 0.89, label: '午門侍衛' },
      { ax: 0.39, ay: 0.29, bx: 0.39, by: 0.37, label: '殿前侍衛' },
      { ax: 0.61, ay: 0.29, bx: 0.61, by: 0.37, label: '殿前侍衛' },
      { ax: 0.34, ay: 0.59, bx: 0.40, by: 0.59, label: '西廊巡衛' },
      { ax: 0.60, ay: 0.59, bx: 0.67, by: 0.59, label: '東廊巡衛' },
    ];
    for (let i = 0; i < soldierPaths.length; i++) {
      const sp = soldierPaths[i];
      const t = (Math.sin(nowSec * (0.35 + i * 0.05) + i * 1.1) + 1) * 0.5;
      drawLivingStaff(
        PALACE_INTERIOR_W * (sp.ax + (sp.bx - sp.ax) * t),
        PALACE_INTERIOR_H * (sp.ay + (sp.by - sp.ay) * t),
        i === 0 ? 'royal_guard' : 'soldier',
        sp.label,
        '#BAE6FD',
        i * 1.7 + 3
      );
    }
  }

  // 6. Real hired ministers actively stationed inside the palace!
  const ministers: TalentCandidate[] = (island.civilization.talentMarket?.hired ?? [])
    .filter((t) => !t.arrested)
    .slice(0, PALACE_MINISTER_SPOTS.length);

  const baseInteractables = getPalaceInteractables();
  const interactables: InteriorInteractable[] = [...baseInteractables];
  const getMinisterLivePos = (sp: (typeof PALACE_MINISTER_SPOTS)[number], idx: number) => {
    // Every stationed minister paces & breathes naturally like a living person (none stand frozen like statues)
    const speed = idx === 5 ? 0.45 : 0.32 + idx * 0.04;
    const ampX = idx === 5 ? 42 : idx === 4 ? 14 : 18;
    const ampY = idx === 5 ? 18 : 8;
    return {
      mx: sp.x + Math.sin(nowSec * speed + idx * 1.7) * ampX,
      my: sp.y + Math.cos(nowSec * (speed * 0.85) + idx * 2.1) * ampY,
      bob: Math.sin(nowSec * 5.8 + idx * 1.3) * 1.6,
    };
  };

  ministers.forEach((m, idx) => {
    const sp = PALACE_MINISTER_SPOTS[idx];
    if (!sp) return;
    const { mx, my } = getMinisterLivePos(sp, idx);
    interactables.push({
      id: `min_${m.id}`,
      label: `大臣「${m.name}」`,
      hint: `${sp.roleLabel}・忠誠 ${m.loyalty ?? 70}%（點按面聖對話）`,
      x: mx,
      y: my,
      radius: 105,
      action: 'talk_minister',
      talentId: m.id,
    });
  });

  let nearest: InteriorInteractable | null = null;
  let nearestDist = Infinity;
  for (const item of interactables) {
    const d = Math.hypot(pos.x - item.x, pos.y - item.y);
    if (d <= item.radius && d < nearestDist) {
      nearest = item;
      nearestDist = d;
    }
  }

  // Subtle workstation highlight ONLY when standing near a station (no giant static rings cluttering the palace!)
  if (!combatState?.active && nearest && nearest.action !== 'exit_to_city') {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(nearest.x, nearest.y, 44 + Math.sin(nowSec * 5) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Draw the living ministers with role labels
  ministers.forEach((m, idx) => {
    const sp = PALACE_MINISTER_SPOTS[idx];
    if (!sp) return;
    const { mx, my, bob } = getMinisterLivePos(sp, idx);
    const isNear = nearest?.talentId === m.id;
    ctx.save();
    if (isNear && !combatState?.active) {
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(mx, my, 42, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(mx, my + 20, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    assetManager.draw(ctx, 'civilian', mx, my - 4 + bob, 38, 46);
    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const tag = `${m.name} · ${sp.roleLabel}`;
    const tw = ctx.measureText(tag).width;
    ctx.fillStyle = isNear ? '#78350F' : 'rgba(28, 22, 16, 0.88)';
    ctx.strokeStyle = isNear ? '#FDE047' : 'rgba(200, 164, 100, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx - tw / 2 - 8, my - 52, tw + 16, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isNear ? '#FEF08A' : '#FDE68A';
    ctx.fillText(tag, mx, my - 37);
    ctx.restore();
  });

  // 7. South exit gate banner (午門宮門)
  drawParchmentBanner(
    ctx,
    Math.round(PALACE_INTERIOR_W * 0.605),
    Math.round(PALACE_INTERIOR_H * 0.94),
    248,
    48,
    '午門宮門（出宮）',
    undefined,
    nearest?.action === 'exit_to_city'
  );

  // Click-to-walk golden ripple marker
  if (targetPoint) {
    ctx.save();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(targetPoint.x, targetPoint.y, 16 + Math.sin(nowSec * 9) * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Golden indicator ONLY when the real Emperor player walks onto the empty dragon throne seat
  const seatedOnThrone =
    !combatState?.active &&
    (Math.hypot(pos.x - PALACE_INTERIOR_W * 0.5, pos.y - PALACE_INTERIOR_H * 0.162) < 120 ||
      (pos.x >= PALACE_INTERIOR_W * 0.45 &&
        pos.x <= PALACE_INTERIOR_W * 0.55 &&
        pos.y >= PALACE_INTERIOR_H * 0.13 &&
        pos.y <= PALACE_INTERIOR_H * 0.21));
  if (seatedOnThrone) {
    ctx.save();
    const pulse = Math.sin(nowSec * 3.5);
    const halo = ctx.createRadialGradient(pos.x, pos.y + 8, 8, pos.x, pos.y + 8, 72 + pulse * 6);
    halo.addColorStop(0, 'rgba(253, 224, 71, 0.36)');
    halo.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y + 8, 72 + pulse * 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.95)';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 18, 52 + pulse * 4, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(28, 18, 8, 0.92)';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pos.x - 56, pos.y - 80, 112, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.fillText('👑 陛下就座臨朝', pos.x, pos.y - 63);
    ctx.restore();
  }

  // 8. Real-time combat entities OR peaceful escort guards + Emperor!
  if (combatState?.active) {
    // Draw live defenders & attackers sorted by Y for crisp isometric overlap
    const sortedUnits = [...combatState.units].sort((a, b) => a.y - b.y);
    for (const u of sortedUnits) {
      drawPalaceCombatUnit(ctx, u, nowSec);
    }
    // Emperor alone (escort guards are now live independent fighters in combatState.units!)
    drawEmperorAndGuards(ctx, island, pos.x, pos.y, pos.facing, me.name, nowSec, pos.moving, 0, activeSpriteScale);
    // Emperor live combat HP/shield bar
    const ePct = Math.max(0, Math.min(1, combatState.emperorHp / combatState.emperorMaxHp));
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(pos.x - 36, pos.y - 72, 72, 8);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(pos.x - 35, pos.y - 71, 70 * ePct, 6);
    if (combatState.emperorHitFlash > 0) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.48)';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    const escortCount = combatState?.guardAssignments.escort ?? computeRoyalGuardEscortCount(island);
    drawEmperorAndGuards(ctx, island, pos.x, pos.y, pos.facing, me.name, nowSec, pos.moving, escortCount, activeSpriteScale);
  }

  // 9. Slash arcs & floating damage numbers (active even on peaceful sword swing!)
  if (combatState) {
    for (const fx of combatState.fx) {
      const alpha = Math.max(0, Math.min(1, fx.life / fx.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      if (fx.kind === 'slash') {
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle ?? 0);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, fx.radius ?? 44, -0.95, 0.95);
        ctx.stroke();
      } else if (fx.kind === 'dmg' && fx.text) {
        ctx.font = 'bold 18px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(15, 10, 8, 0.92)';
        ctx.lineWidth = 4;
        ctx.strokeText(fx.text, fx.x, fx.y);
        ctx.fillStyle = fx.color;
        ctx.fillText(fx.text, fx.x, fx.y);
      }
      ctx.restore();
    }
  }

  ctx.restore();

  return nearest;
}

// ============================================================
// Dedicated Zoomed-In 2.5D Room Detail Renderer (All 15 Rooms!)
// Smaller rooms zoom noticeably closer with visibly larger characters (1.38x - 2.00x).
// Also serves as the seamless fallback for non-WebGL devices on 3D pilot halls.
// ============================================================
function drawDetailProp(
  ctx: CanvasRenderingContext2D,
  prop: PalaceRoomProp,
  roomW: number,
  roomH: number,
  nowSec: number
): void {
  const cx = (prop.x / 100) * roomW;
  const cy = (prop.y / 100) * roomH;
  const pw = (prop.w / 100) * roomW;
  const ph = (prop.h / 100) * roomH;
  const x1 = cx - pw / 2;
  const y1 = cy - ph / 2;

  ctx.save();
  // Ground shadow for solid 2.5D depth
  if (prop.solid && prop.kind !== 'koi_pond') {
    ctx.fillStyle = 'rgba(18, 10, 4, 0.28)';
    ctx.beginPath();
    ctx.roundRect(x1 + 5, y1 + 8, pw, ph, 10);
    ctx.fill();
  }

  switch (prop.kind) {
    case 'carpet': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#E5B94B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 6);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = prop.accent ?? '#E5B94B';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x1 + 8, y1 + 8, Math.max(4, pw - 16), Math.max(4, ph - 16));
      break;
    }
    case 'throne': {
      // Raised marble dais + EMPTY golden dragon throne (no seated statue!)
      ctx.fillStyle = '#E8DCC4';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1 - 16, y1 - 8, pw + 32, ph + 20, 8);
      ctx.fill();
      ctx.stroke();
      // Throne wooden/gold frame + armrests + empty yellow silk cushion
      ctx.fillStyle = '#B47919';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x1 + 4, y1, pw - 8, ph - 6, 8);
      ctx.fill();
      ctx.stroke();
      // Empty seat cushion
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.roundRect(x1 + 14, y1 + ph * 0.34, Math.max(12, pw - 28), ph * 0.45, 5);
      ctx.fill();
      break;
    }
    case 'dragon_screen':
    case 'screen': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#FDE68A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 6);
      ctx.fill();
      ctx.stroke();
      // Folding panels
      for (let i = 1; i < 4; i++) {
        const px = x1 + (pw / 4) * i;
        ctx.beginPath();
        ctx.moveTo(px, y1 + 2);
        ctx.lineTo(px, y1 + ph - 2);
        ctx.stroke();
      }
      break;
    }
    case 'pillar': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#F59E0B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,160,0.35)';
      ctx.beginPath();
      ctx.ellipse(cx - pw * 0.14, cy - ph * 0.14, pw * 0.2, ph * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'brazier':
    case 'lantern': {
      const pulse = 0.28 + 0.1 * Math.sin(nowSec * 5 + cx * 0.05);
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, pw * 1.15);
      glow.addColorStop(0, `rgba(251, 146, 60, ${pulse})`);
      glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, pw * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(10, pw * 0.44), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(5, pw * 0.22), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bed':
    case 'bunk_bed': {
      // Carved bedframe
      ctx.fillStyle = '#4A2413';
      ctx.strokeStyle = prop.accent ?? '#FDE047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 10);
      ctx.fill();
      ctx.stroke();
      // Silk quilt
      ctx.fillStyle = prop.color;
      ctx.beginPath();
      ctx.roundRect(x1 + 8, y1 + ph * 0.28, Math.max(12, pw - 16), ph * 0.64, 6);
      ctx.fill();
      // Pillow
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.roundRect(x1 + pw * 0.2, y1 + 8, pw * 0.6, Math.max(12, ph * 0.2), 6);
      ctx.fill();
      break;
    }
    case 'desk':
    case 'ledger_desk':
    case 'chopping_table':
    case 'table': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#D97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 8);
      ctx.fill();
      ctx.stroke();
      // Open scroll / paper accent on desk
      ctx.fillStyle = prop.accent ?? '#FEF3C7';
      ctx.globalAlpha = 0.85;
      ctx.fillRect(cx - pw * 0.22, cy - ph * 0.22, pw * 0.44, ph * 0.44);
      ctx.globalAlpha = 1;
      break;
    }
    case 'tea_table': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#E5B94B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pw * 0.46, ph * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Teapot & 2 cups
      ctx.fillStyle = '#86EFAC';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(cx - 14, cy + 8, 4.5, 0, Math.PI * 2);
      ctx.arc(cx + 14, cy - 6, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'koi_pond': {
      ctx.fillStyle = '#257D91';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Swimming koi
      for (let k = 0; k < 4; k++) {
        const ang = nowSec * 0.7 + k * 1.6;
        const kx = cx + Math.cos(ang) * pw * 0.28;
        const ky = cy + Math.sin(ang) * ph * 0.28;
        ctx.fillStyle = k % 2 === 0 ? '#FB923C' : '#FEF3C7';
        ctx.beginPath();
        ctx.ellipse(kx, ky, 9, 3.8, ang + Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'bridge': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 6);
      ctx.fill();
      ctx.stroke();
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(x1 + (pw / 6) * i, y1 + 3);
        ctx.lineTo(x1 + (pw / 6) * i, y1 + ph - 3);
        ctx.stroke();
      }
      break;
    }
    case 'pavilion': {
      ctx.strokeStyle = '#3F6A57';
      ctx.fillStyle = 'rgba(63, 106, 87, 0.22)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 18);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'stove': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 10);
      ctx.fill();
      ctx.stroke();
      // Glowing iron wok + rising steam puff
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(cx - pw * 0.2, cy, Math.min(pw, ph) * 0.28, 0, Math.PI * 2);
      ctx.arc(cx + pw * 0.2, cy, Math.min(pw, ph) * 0.26, 0, Math.PI * 2);
      ctx.fill();
      const sy = ((nowSec * 22) % 24);
      ctx.fillStyle = `rgba(255, 250, 240, ${0.5 - sy / 60})`;
      ctx.beginPath();
      ctx.arc(cx - pw * 0.2, cy - sy, 9 + sy * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'gold_chest': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 8);
      ctx.fill();
      ctx.stroke();
      // Gold clasp strip
      ctx.fillStyle = prop.accent ?? '#FACC15';
      ctx.fillRect(cx - 8, cy - 6, 16, 12);
      break;
    }
    case 'grain_sack': {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.ellipse(cx, cy - ph * 0.14, pw * 0.34, ph * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'well': {
      ctx.fillStyle = '#64748B';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(pw, ph) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0E7490';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(pw, ph) * 0.32, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'peach_tree':
    case 'bonsai': {
      ctx.fillStyle = prop.color;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pw * 0.48, ph * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx - pw * 0.12, cy - ph * 0.12, pw * 0.24, ph * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      ctx.fillStyle = prop.color;
      ctx.strokeStyle = prop.accent ?? '#D4AF37';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x1, y1, pw, ph, 8);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  // Crisp subtle furniture label
  if (prop.miniLabel && prop.kind !== 'carpet') {
    ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(prop.miniLabel).width;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.72)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2 - 5, y1 + ph - 14, tw + 10, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.fillText(prop.miniLabel, cx, y1 + ph - 6);
  }
  ctx.restore();
}

export function renderPalaceRoomDetailScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  island: IslandState,
  me: Player,
  roomId: PalaceRoomId,
  posPct: { x: number; y: number; facing: number; moving: boolean },
  targetPct: { x: number; y: number } | null,
  nowSec: number
): { nearDoorLabel: string | null; nearDoorTarget: PalaceRoomId | null } {
  const spec = PALACE_ROOM_SPEC_MAP[roomId];
  const rw = spec.detailWidth;
  const rh = spec.detailHeight;
  const fitScale = Math.min((width * 0.96) / rw, (height * 0.78) / rh);
  const scale = Math.max(0.45, Math.min(1.45, fitScale));
  const ox = (width - rw * scale) / 2;
  const oy = (height - rh * scale) / 2 + 12;

  ctx.save();
  // Warm dark lacquer surround frame
  const bg = ctx.createRadialGradient(width / 2, height / 2, 40, width / 2, height / 2, Math.max(width, height) * 0.72);
  bg.addColorStop(0, '#2A1D14');
  bg.addColorStop(1, '#0E0A07');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Outer thick vermilion palace wall
  ctx.fillStyle = spec.wallColor;
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-22, -22, rw + 44, rh + 44, 18);
  ctx.fill();
  ctx.stroke();

  // Floor fill + subtle architectural pattern
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, rw, rh, 10);
  ctx.clip();
  ctx.fillStyle = spec.floorColor;
  ctx.fillRect(0, 0, rw, rh);

  ctx.strokeStyle = 'rgba(70, 44, 18, 0.14)';
  ctx.lineWidth = 1.5;
  if (spec.floorPattern === 'wood') {
    for (let y = 0; y < rh; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(rw, y);
      ctx.stroke();
    }
  } else if (spec.floorPattern === 'marble' || spec.floorPattern === 'stone' || spec.floorPattern === 'brick') {
    const step = spec.floorPattern === 'marble' ? 68 : 48;
    for (let x = 0; x < rw; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, rh);
      ctx.stroke();
    }
    for (let y = 0; y < rh; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(rw, y);
      ctx.stroke();
    }
  } else if (spec.floorPattern === 'garden') {
    // Winding stone stepping path
    ctx.fillStyle = 'rgba(220, 206, 178, 0.7)';
    ctx.beginPath();
    ctx.ellipse(rw * 0.52, rh * 0.48, rw * 0.24, rh * 0.16, 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Render floor rugs / non-solid props first
  for (const p of spec.props) {
    if (!p.solid) drawDetailProp(ctx, p, rw, rh, nowSec);
  }

  // Doors linking adjacent palace rooms (clickable & walkable!)
  const px = (posPct.x / 100) * rw;
  const py = (posPct.y / 100) * rh;
  let nearDoorLabel: string | null = null;
  let nearDoorTarget: PalaceRoomId | null = null;

  for (const d of spec.doors) {
    const dx = (d.x / 100) * rw;
    const dy = (d.y / 100) * rh;
    const dw = (d.w / 100) * rw;
    const dh = (d.h / 100) * rh;
    const isNear = Math.hypot(px - dx, py - dy) < 92;
    if (isNear) {
      nearDoorLabel = d.label;
      nearDoorTarget = d.targetRoomId;
    }
    ctx.save();
    ctx.fillStyle = isNear ? '#22C55E' : '#166534';
    ctx.strokeStyle = isNear ? '#FEF08A' : '#86EFAC';
    ctx.lineWidth = isNear ? 3.5 : 2;
    ctx.beginPath();
    ctx.roundRect(dx - dw / 2, dy - dh / 2, dw, dh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `→ ${d.label}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(18, 12, 8, 0.88)';
    ctx.beginPath();
    ctx.roundRect(dx - tw / 2 - 7, dy - 11, tw + 14, 22, 7);
    ctx.fill();
    ctx.fillStyle = isNear ? '#FEF08A' : '#BBF7D0';
    ctx.fillText(label, dx, dy + 0.5);
    ctx.restore();
  }

  // Solid furniture & architectural props
  for (const p of spec.props) {
    if (p.solid) drawDetailProp(ctx, p, rw, rh, nowSec);
  }

  // Living room NPCs scaled noticeably larger inside intimate rooms!
  const npcScale = spec.detailSpriteScale * 0.72;
  for (let i = 0; i < spec.npcs.length; i++) {
    const npc = spec.npcs[i];
    const nx = ((npc.x + Math.sin(nowSec * 0.7 + i * 1.9) * (npc.patrolDx ?? 0)) / 100) * rw;
    const ny = ((npc.y + Math.cos(nowSec * 0.6 + i * 2.1) * (npc.patrolDy ?? 0)) / 100) * rh;
    const bob = Math.sin(nowSec * 6 + i) * 1.8;
    const sprite = npc.role === 'guard' ? 'royal_guard' : 'civilian';
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(nx, ny + 18 * npcScale, 13 * npcScale, 6 * npcScale, 0, 0, Math.PI * 2);
    ctx.fill();
    assetManager.draw(ctx, sprite, nx, ny - 4 * npcScale + bob, 32 * npcScale, 40 * npcScale);
    ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(npc.name).width;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.8)';
    ctx.beginPath();
    ctx.roundRect(nx - tw / 2 - 6, ny - 32 * npcScale - 14, tw + 12, 17, 6);
    ctx.fill();
    ctx.fillStyle = npc.tint;
    ctx.fillText(npc.name, nx, ny - 32 * npcScale - 2);
    ctx.restore();
  }

  // Walk target ripple
  if (targetPct) {
    ctx.save();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc((targetPct.x / 100) * rw, (targetPct.y / 100) * rh, 14 + Math.sin(nowSec * 9) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Enlarged Emperor + Escort Guards inside this room (visibly bigger in smaller rooms!)
  drawEmperorAndGuards(ctx, island, px, py, posPct.facing, me.name, nowSec, posPct.moving, 2, spec.detailSpriteScale * 0.82);

  // Room title crest along top wall
  drawParchmentBanner(
    ctx,
    rw / 2,
    -18,
    Math.min(340, rw * 0.56),
    42,
    `${spec.icon} ${spec.name}`,
    undefined,
    true
  );

  ctx.restore();

  return { nearDoorLabel, nearDoorTarget };
}
