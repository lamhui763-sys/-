import { fbm2 } from '../shared/noise';
import {
  BIOME_DEFINITIONS,
  CRAFT_ITEM_GUIDES,
  createInitialEnemies,
  createInitialResources,
  distanceBetween,
  EAST_LAGOON,
  FRONTIER_REGIONS,
  getBiomeAt,
  getCoastFactor,
  getIslandNormalizedDistance,
  getTerrainAt,
  ISLAND_CENTER_X,
  ISLAND_CENTER_Y,
  ISLAND_RADIUS_X,
  ISLAND_RADIUS_Y,
  LAND_BRIDGES,
  OUTPOST_TEMPLATES,
  PROFESSION_DEFINITIONS,
  sampleClimateFields,
  WEST_OASIS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../shared/rules';
import { COMMONER_HOUSING_TIERS } from '../shared/feudal';
import { computeRoyalGuardEscortCount } from '../shared/governance';
import { HILL_ZONES, MOUNTAIN_ZONES, RIVER_PATHS } from '../shared/systems';
import { assetManager } from './assets';
import type { BiomeId, CraftAction, Enemy, IslandState, Player, ResourceNode } from '../shared/types';

const TERRAIN_CACHE_SCALE = 0.16;

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'circle' | 'heart' | 'spark';
}

const PARTICLE_POOL_SIZE = 120;
const TITLE_PREVIEW_RESOURCES = createInitialResources();
const TITLE_PREVIEW_ENEMIES = createInitialEnemies();

const DEEP_SEA_WAVES: Array<{ x: number; y: number }> = [];
for (let row = 0; row < 22; row++) {
  for (let col = 0; col < 30; col++) {
    const wx = 180 + col * 430;
    const wy = 160 + row * 410;
    if (getTerrainAt(wx, wy) === 'deep_sea') {
      DEEP_SEA_WAVES.push({ x: wx, y: wy });
    }
  }
}

const INK = '#16110E';

export class IslandRenderer {
  private particles: PooledParticle[] = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 3,
    color: '#fff',
    kind: 'circle',
  }));
  private particleCursor = 0;

  public camX = ISLAND_CENTER_X;
  public camY = ISLAND_CENTER_Y;
  private walkDistances = new Map<string, number>();
  private lastPositions = new Map<string, { x: number; y: number }>();
  private textWidthCache = new Map<string, number>();
  private terrainCache: HTMLCanvasElement | null = null;
  private spriteCache = new Map<string, HTMLCanvasElement>();
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;

  private measureCached(ctx: CanvasRenderingContext2D, text: string): number {
    const key = `${ctx.font}|${text}`;
    let w = this.textWidthCache.get(key);
    if (w === undefined) {
      w = ctx.measureText(text).width;
      if (this.textWidthCache.size > 240) this.textWidthCache.clear();
      this.textWidthCache.set(key, w);
    }
    return w;
  }

  private traceOrganicCoastPath(ctx: CanvasRenderingContext2D, scale: number) {
    ctx.beginPath();
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const factor = getCoastFactor(theta);
      const x = ISLAND_CENTER_X + Math.cos(theta) * ISLAND_RADIUS_X * factor * scale;
      const y = ISLAND_CENTER_Y + Math.sin(theta) * ISLAND_RADIUS_Y * factor * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private traceOutpostCoastPath(
    ctx: CanvasRenderingContext2D,
    op: (typeof OUTPOST_TEMPLATES)[number],
    scale: number
  ) {
    ctx.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const sampleX = op.x + Math.cos(theta) * op.rx * scale;
      const sampleY = op.y + Math.sin(theta) * op.ry * scale;
      const warp = 1 + 0.12 * fbm2(sampleX / 240, sampleY / 240, op.x + op.y, 2);
      const x = op.x + Math.cos(theta) * op.rx * scale * warp;
      const y = op.y + Math.sin(theta) * op.ry * scale * warp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private traceFrontierCoastPath(
    ctx: CanvasRenderingContext2D,
    reg: (typeof FRONTIER_REGIONS)[number],
    scale: number
  ) {
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const sampleX = reg.x + Math.cos(theta) * reg.rx * scale;
      const sampleY = reg.y + Math.sin(theta) * reg.ry * scale;
      const warp = 1 + 0.1 * fbm2(sampleX / 360, sampleY / 360, reg.x + reg.y, 2);
      const x = reg.x + Math.cos(theta) * reg.rx * scale * warp;
      const y = reg.y + Math.sin(theta) * reg.ry * scale * warp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private ensureTerrainCache() {
    if (this.terrainCache || typeof document === 'undefined') return;
    const cacheW = Math.round(WORLD_WIDTH * TERRAIN_CACHE_SCALE);
    const cacheH = Math.round(WORLD_HEIGHT * TERRAIN_CACHE_SCALE);
    const off = document.createElement('canvas');
    off.width = cacheW;
    off.height = cacheH;
    const octx = off.getContext('2d');
    if (!octx) return;

    // 1. High-resolution Perlin-Noise Biome Pixel Buffer (1120x805) with smooth organic climate blending
    const gridW = 1120;
    const gridH = 805;
    const gridCanvas = document.createElement('canvas');
    gridCanvas.width = gridW;
    gridCanvas.height = gridH;
    const gctx = gridCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(gridW, gridH);
      const data = img.data;
      const biomeRgb: Record<BiomeId, [number, number, number]> = {
        meadow: [74, 97, 62],
        forest: [45, 68, 47],
        savanna: [181, 155, 76],
        rocky: [118, 114, 107],
        marsh: [74, 60, 82],
        desert: [199, 155, 91],
        snow: [184, 204, 212],
        beach: [203, 184, 138],
        ocean: [16, 42, 51],
      };

      const smooth = (edge0: number, edge1: number, x: number) => {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
      };
      const mixRgb = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ];

      for (let gy = 0; gy < gridH; gy++) {
        const wy = ((gy + 0.5) / gridH) * WORLD_HEIGHT;
        for (let gx = 0; gx < gridW; gx++) {
          const wx = ((gx + 0.5) / gridW) * WORLD_WIDTH;
          const terrain = getTerrainAt(wx, wy);
          let r: number;
          let g: number;
          let b: number;

          if (terrain === 'deep_sea') {
            const dCenter = Math.hypot((wx - ISLAND_CENTER_X) / 3800, (wy - ISLAND_CENTER_Y) / 2800);
            const t = Math.min(1, dCenter);
            const waveTone = fbm2(wx / 520, wy / 520, 77, 2) * 8;
            r = Math.round(25 - t * 10 + waveTone);
            g = Math.round(70 - t * 30 + waveTone);
            b = Math.round(82 - t * 34 + waveTone);
          } else if (terrain === 'shallows') {
            r = 38;
            g = 97;
            b = 108;
          } else if (terrain === 'sand') {
            const grain = fbm2(wx / 240, wy / 240, 409, 2) * 14;
            r = Math.round(biomeRgb.beach[0] + grain);
            g = Math.round(biomeRgb.beach[1] + grain);
            b = Math.round(biomeRgb.beach[2] + grain);
          } else {
            const d = getIslandNormalizedDistance(wx, wy);
            let rgb: [number, number, number] = biomeRgb[getBiomeAt(wx, wy)];
            if (d > 0.2 && d < 0.78) {
              const { temperature, moisture, elevation } = sampleClimateFields(wx, wy);
              // Base savanna <-> forest blend over moisture
              rgb = mixRgb(biomeRgb.savanna, biomeRgb.forest, smooth(-0.1, 0.08, moisture));
              // Elevation rocky blend
              rgb = mixRgb(rgb, biomeRgb.rocky, smooth(0.11, 0.25, elevation));
              // High moisture marsh blend
              rgb = mixRgb(rgb, biomeRgb.marsh, smooth(0.13, 0.27, moisture));
              // Hot + dry desert blend
              const desertW = smooth(0.11, 0.25, temperature) * (1 - smooth(-0.04, 0.1, moisture));
              rgb = mixRgb(rgb, biomeRgb.desert, desertW);
              // Cold snow blend
              rgb = mixRgb(rgb, biomeRgb.snow, smooth(-0.13, -0.27, temperature));
              // Smoothly merge into central starting meadow
              if (d < 0.3) {
                rgb = mixRgb(biomeRgb.meadow, rgb, smooth(0.2, 0.3, d));
              }
            }
            const grain = fbm2(wx / 210, wy / 210, 409, 2) * 14;
            r = Math.max(0, Math.min(255, Math.round(rgb[0] + grain)));
            g = Math.max(0, Math.min(255, Math.round(rgb[1] + grain)));
            b = Math.max(0, Math.min(255, Math.round(rgb[2] + grain)));
          }

          const idx = (gy * gridW + gx) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
      }
      gctx.putImageData(img, 0, 0);
      octx.imageSmoothingEnabled = true;
      octx.drawImage(gridCanvas, 0, 0, cacheW, cacheH);
    }

    octx.scale(TERRAIN_CACHE_SCALE, TERRAIN_CACHE_SCALE);

    // 2. Crisp hand-drawn Don't Starve ink shorelines for Main Continent + 3 Uninhabited Satellite Islands
    this.drawOrganicCoast(octx, 0.985, 'rgba(0,0,0,0)', INK, 5);
    this.drawOrganicCoast(octx, 0.78, 'rgba(0,0,0,0)', 'rgba(22, 17, 14, 0.55)', 3.5);

    for (const op of OUTPOST_TEMPLATES) {
      octx.save();
      this.traceOutpostCoastPath(octx, op, 0.99);
      octx.strokeStyle = INK;
      octx.lineWidth = 4;
      octx.stroke();

      this.traceOutpostCoastPath(octx, op, 0.78);
      octx.strokeStyle = 'rgba(22, 17, 14, 0.55)';
      octx.lineWidth = 3;
      octx.stroke();
      octx.restore();
    }

    for (const reg of FRONTIER_REGIONS) {
      octx.save();
      this.traceFrontierCoastPath(octx, reg, 0.985);
      octx.strokeStyle = INK;
      octx.lineWidth = 5;
      octx.stroke();

      this.traceFrontierCoastPath(octx, reg, 0.8);
      octx.strokeStyle = 'rgba(22, 17, 14, 0.55)';
      octx.lineWidth = 3.5;
      octx.stroke();
      octx.restore();
    }

    // Overland Stone Bridges & Causeways linking Capital & Frontier Continents
    for (const br of LAND_BRIDGES) {
      const bw = br.xMax - br.xMin;
      const bh = br.yMax - br.yMin;
      octx.save();
      octx.fillStyle = '#9C8D73';
      octx.strokeStyle = INK;
      octx.lineWidth = 6;
      octx.fillRect(br.xMin, br.yMin, bw, bh);
      octx.strokeRect(br.xMin, br.yMin, bw, bh);
      octx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      octx.lineWidth = 4;
      octx.setLineDash([28, 22]);
      octx.beginPath();
      if (bw > bh) {
        octx.moveTo(br.xMin + 20, (br.yMin + br.yMax) / 2);
        octx.lineTo(br.xMax - 20, (br.yMin + br.yMax) / 2);
      } else {
        octx.moveTo((br.xMin + br.xMax) / 2, br.yMin + 20);
        octx.lineTo((br.xMin + br.xMax) / 2, br.yMax - 20);
      }
      octx.stroke();
      octx.restore();
    }

    // 3. Unique Hand-Drawn Biome Ground Textures across Main Continent & Satellite Islands
    const drawBiomeDetail = (rx: number, ry: number, seed: number) => {
      const biome = getBiomeAt(rx, ry);
      if (biome === 'snow') {
        // Frost snowdrifts & ice crystals
        octx.strokeStyle = 'rgba(248, 252, 255, 0.65)';
        octx.lineWidth = 2;
        octx.beginPath();
        octx.moveTo(rx - 9, ry + 2);
        octx.quadraticCurveTo(rx, ry - 4, rx + 10, ry + 2);
        octx.stroke();
        if (seed % 3 === 0) {
          octx.strokeStyle = 'rgba(94, 138, 160, 0.45)';
          octx.lineWidth = 1.4;
          octx.beginPath();
          octx.moveTo(rx - 4, ry - 6);
          octx.lineTo(rx + 4, ry + 2);
          octx.moveTo(rx + 4, ry - 6);
          octx.lineTo(rx - 4, ry + 2);
          octx.stroke();
        }
      } else if (biome === 'desert') {
        // Wind-swept sand dune ripples & pebbles
        octx.strokeStyle = 'rgba(138, 92, 42, 0.42)';
        octx.lineWidth = 1.8;
        octx.beginPath();
        octx.moveTo(rx - 12, ry);
        octx.quadraticCurveTo(rx - 3, ry - 5, rx + 6, ry);
        octx.quadraticCurveTo(rx + 12, ry + 3, rx + 18, ry - 1);
        octx.stroke();
      } else if (biome === 'savanna') {
        octx.strokeStyle = 'rgba(72, 54, 16, 0.34)';
        octx.lineWidth = 1.6;
        octx.beginPath();
        octx.moveTo(rx - 5, ry + 2);
        octx.lineTo(rx - 3, ry - 7);
        octx.moveTo(rx + 2, ry + 3);
        octx.lineTo(rx + 6, ry - 6);
        octx.stroke();
      } else if (biome === 'forest' || biome === 'meadow') {
        octx.strokeStyle = 'rgba(22, 17, 14, 0.25)';
        octx.lineWidth = 1.5;
        octx.beginPath();
        octx.moveTo(rx - 4, ry + 2);
        octx.lineTo(rx - 6, ry - 4);
        octx.moveTo(rx, ry + 3);
        octx.lineTo(rx + 1, ry - 6);
        octx.moveTo(rx + 4, ry + 2);
        octx.lineTo(rx + 7, ry - 3);
        octx.stroke();
      } else if (biome === 'rocky') {
        octx.fillStyle = 'rgba(35, 33, 30, 0.32)';
        octx.beginPath();
        octx.moveTo(rx - 6, ry + 3);
        octx.lineTo(rx - 2, ry - 4);
        octx.lineTo(rx + 6, ry + 1);
        octx.closePath();
        octx.fill();
      } else if (biome === 'marsh') {
        octx.fillStyle = 'rgba(22, 16, 28, 0.38)';
        octx.beginPath();
        octx.ellipse(rx, ry, 15 + (seed % 9), 7 + (seed % 4), 0.2, 0, Math.PI * 2);
        octx.fill();
      } else if (biome === 'beach') {
        octx.fillStyle = 'rgba(70, 56, 36, 0.26)';
        octx.beginPath();
        octx.arc(rx, ry, 2.4, 0, Math.PI * 2);
        octx.fill();
      }
    };

    for (let i = 0; i < 1250; i++) {
      const rx = ((i * 787) % (ISLAND_RADIUS_X * 1.95)) - ISLAND_RADIUS_X * 0.97 + ISLAND_CENTER_X;
      const ry = ((i * 1193) % (ISLAND_RADIUS_Y * 1.95)) - ISLAND_RADIUS_Y * 0.97 + ISLAND_CENTER_Y;
      drawBiomeDetail(rx, ry, i);
    }

    for (const op of OUTPOST_TEMPLATES) {
      for (let i = 0; i < 45; i++) {
        const a = (i * 2.3999) % (Math.PI * 2);
        const r = Math.sqrt((i + 1) / 45) * 0.85;
        drawBiomeDetail(op.x + Math.cos(a) * op.rx * r, op.y + Math.sin(a) * op.ry * r, i);
      }
    }

    for (const reg of FRONTIER_REGIONS) {
      for (let i = 0; i < 160; i++) {
        const a = (i * 2.3999) % (Math.PI * 2);
        const r = Math.sqrt((i + 1) / 160) * 0.84;
        drawBiomeDetail(reg.x + Math.cos(a) * reg.rx * r, reg.y + Math.sin(a) * reg.ry * r, i);
      }
    }

    // East Lagoon (ink-rimmed)
    octx.beginPath();
    octx.ellipse(EAST_LAGOON.x, EAST_LAGOON.y, EAST_LAGOON.rx + 16, EAST_LAGOON.ry + 14, -0.15, 0, Math.PI * 2);
    octx.fillStyle = '#B7A273';
    octx.fill();
    octx.strokeStyle = INK;
    octx.lineWidth = 2.8;
    octx.stroke();

    octx.beginPath();
    octx.ellipse(EAST_LAGOON.x, EAST_LAGOON.y, EAST_LAGOON.rx, EAST_LAGOON.ry, -0.15, 0, Math.PI * 2);
    octx.fillStyle = '#2B7A8A';
    octx.fill();
    octx.stroke();

    // West Oasis Pond (ink-rimmed)
    octx.beginPath();
    octx.ellipse(WEST_OASIS.x, WEST_OASIS.y, WEST_OASIS.rx + 14, WEST_OASIS.ry + 12, 0.12, 0, Math.PI * 2);
    octx.fillStyle = '#B7A273';
    octx.fill();
    octx.stroke();

    octx.beginPath();
    octx.ellipse(WEST_OASIS.x, WEST_OASIS.y, WEST_OASIS.rx, WEST_OASIS.ry, 0.12, 0, Math.PI * 2);
    octx.fillStyle = '#2B7A8A';
    octx.fill();
    octx.stroke();

    // 4. Real Topography: Hills (passable terraced ridges), Rivers (irrigation waterways), High Mountains (impassable peaks)
    for (const h of HILL_ZONES) {
      octx.save();
      octx.fillStyle = 'rgba(116, 98, 66, 0.28)';
      octx.beginPath();
      octx.ellipse(h.x, h.y, h.rx, h.ry, 0, 0, Math.PI * 2);
      octx.fill();
      octx.strokeStyle = 'rgba(72, 56, 36, 0.48)';
      octx.lineWidth = 4;
      octx.stroke();

      octx.fillStyle = 'rgba(136, 114, 78, 0.25)';
      octx.beginPath();
      octx.ellipse(h.x, h.y - 18, h.rx * 0.7, h.ry * 0.65, 0, 0, Math.PI * 2);
      octx.fill();
      octx.strokeStyle = 'rgba(72, 56, 36, 0.35)';
      octx.lineWidth = 3;
      octx.stroke();
      octx.restore();
    }

    for (const rv of RIVER_PATHS) {
      if (rv.points.length < 2) continue;
      octx.save();
      octx.lineCap = 'round';
      octx.lineJoin = 'round';
      // Riverbank
      octx.strokeStyle = '#B7A273';
      octx.lineWidth = rv.width + 26;
      octx.beginPath();
      rv.points.forEach((pt, idx) => (idx === 0 ? octx.moveTo(pt.x, pt.y) : octx.lineTo(pt.x, pt.y)));
      octx.stroke();
      // Ink edge
      octx.strokeStyle = INK;
      octx.lineWidth = rv.width + 8;
      octx.beginPath();
      rv.points.forEach((pt, idx) => (idx === 0 ? octx.moveTo(pt.x, pt.y) : octx.lineTo(pt.x, pt.y)));
      octx.stroke();
      // River water
      octx.strokeStyle = '#29809E';
      octx.lineWidth = rv.width;
      octx.beginPath();
      rv.points.forEach((pt, idx) => (idx === 0 ? octx.moveTo(pt.x, pt.y) : octx.lineTo(pt.x, pt.y)));
      octx.stroke();
      // Center flow highlight
      octx.strokeStyle = 'rgba(186, 230, 253, 0.48)';
      octx.lineWidth = Math.max(8, rv.width * 0.25);
      octx.setLineDash([40, 32]);
      octx.beginPath();
      rv.points.forEach((pt, idx) => (idx === 0 ? octx.moveTo(pt.x, pt.y) : octx.lineTo(pt.x, pt.y)));
      octx.stroke();
      octx.setLineDash([]);
      octx.restore();
    }

    for (const mt of MOUNTAIN_ZONES) {
      octx.save();
      // Base rocky skirt
      octx.fillStyle = '#57534E';
      octx.strokeStyle = INK;
      octx.lineWidth = 6;
      octx.beginPath();
      octx.ellipse(mt.x, mt.y, mt.rx, mt.ry, 0, 0, Math.PI * 2);
      octx.fill();
      octx.stroke();

      // Draw 3 layered jagged craggy mountain peaks inside zone
      const peaks = [
        { ox: -mt.rx * 0.36, oy: 12, w: mt.rx * 0.42, h: mt.ry * 1.15 },
        { ox: mt.rx * 0.34, oy: 16, w: mt.rx * 0.4, h: mt.ry * 1.1 },
        { ox: 0, oy: -6, w: mt.rx * 0.56, h: mt.ry * 1.45 },
      ];
      for (const pk of peaks) {
        const px = mt.x + pk.ox;
        const py = mt.y + pk.oy;
        // Left sunlit slope
        octx.fillStyle = '#78716C';
        octx.beginPath();
        octx.moveTo(px - pk.w, py + pk.h * 0.42);
        octx.lineTo(px, py - pk.h * 0.68);
        octx.lineTo(px, py + pk.h * 0.46);
        octx.closePath();
        octx.fill();
        // Right shaded slope
        octx.fillStyle = '#44403C';
        octx.beginPath();
        octx.moveTo(px, py - pk.h * 0.68);
        octx.lineTo(px + pk.w, py + pk.h * 0.42);
        octx.lineTo(px, py + pk.h * 0.46);
        octx.closePath();
        octx.fill();
        // Snow cap
        octx.fillStyle = '#E2E8F0';
        octx.beginPath();
        octx.moveTo(px - pk.w * 0.28, py - pk.h * 0.34);
        octx.lineTo(px, py - pk.h * 0.68);
        octx.lineTo(px + pk.w * 0.28, py - pk.h * 0.34);
        octx.lineTo(px + pk.w * 0.1, py - pk.h * 0.24);
        octx.lineTo(px - pk.w * 0.08, py - pk.h * 0.3);
        octx.closePath();
        octx.fill();
        // Ink peak outline
        octx.strokeStyle = INK;
        octx.lineWidth = 4.5;
        octx.beginPath();
        octx.moveTo(px - pk.w, py + pk.h * 0.42);
        octx.lineTo(px, py - pk.h * 0.68);
        octx.lineTo(px + pk.w, py + pk.h * 0.42);
        octx.stroke();
      }
      octx.restore();
    }

    this.terrainCache = off;
  }

  private ensureLightCanvas(width: number, height: number) {
    if (typeof document === 'undefined') return;
    if (!this.lightCanvas) {
      this.lightCanvas = document.createElement('canvas');
      this.lightCtx = this.lightCanvas.getContext('2d');
    }
    if (this.lightCanvas.width !== width || this.lightCanvas.height !== height) {
      this.lightCanvas.width = width;
      this.lightCanvas.height = height;
    }
  }

  spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    kind: 'circle' | 'heart' | 'spark' = 'circle',
    speed = 55
  ) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 14;
      p.y = y + (Math.random() - 0.5) * 14;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - (kind === 'heart' || kind === 'spark' ? 28 : 10);
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.45;
      p.size = kind === 'heart' ? 6 : 2.5 + Math.random() * 2.5;
      p.color = color;
      p.kind = kind;
    }
  }

  updateParticles(dt: number) {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    island: IslandState | null,
    localPlayerId: string | null,
    isTitleMode: boolean,
    nearestNodeId: string | null,
    nearestPlayerId: string | null,
    nearestEnemyId: string | null,
    placementPreview?: { action: CraftAction; x: number; y: number } | null
  ) {
    this.ensureTerrainCache();

    // Camera positioning
    if (isTitleMode || !island || !localPlayerId || !island.players[localPlayerId]) {
      const targetX = ISLAND_CENTER_X + Math.cos(timeSec * 0.14) * 140;
      const targetY = ISLAND_CENTER_Y + Math.sin(timeSec * 0.11) * 90;
      this.camX += (targetX - this.camX) * 0.04;
      this.camY += (targetY - this.camY) * 0.04;
    } else {
      const me = island.players[localPlayerId];
      this.camX += (me.x - this.camX) * 0.16;
      this.camY += (me.y - this.camY) * 0.16;
    }

    const offsetX = Math.round(width / 2 - this.camX);
    const offsetY = Math.round(height / 2 - this.camY);

    ctx.fillStyle = '#0F2730';
    ctx.fillRect(0, 0, width, height);

    if (this.terrainCache) {
      const sx = Math.max(0, -offsetX);
      const sy = Math.max(0, -offsetY);
      const sw = Math.min(WORLD_WIDTH - sx, width - Math.max(0, offsetX));
      const sh = Math.min(WORLD_HEIGHT - sy, height - Math.max(0, offsetY));
      if (sw > 0 && sh > 0) {
        const dx = Math.max(0, offsetX);
        const dy = Math.max(0, offsetY);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(
          this.terrainCache,
          sx * TERRAIN_CACHE_SCALE,
          sy * TERRAIN_CACHE_SCALE,
          sw * TERRAIN_CACHE_SCALE,
          sh * TERRAIN_CACHE_SCALE,
          dx,
          dy,
          sw,
          sh
        );
      }
    }

    ctx.save();
    ctx.translate(offsetX, offsetY);

    const viewMinX = this.camX - width / 2 - 90;
    const viewMaxX = this.camX + width / 2 + 90;
    const viewMinY = this.camY - height / 2 - 90;
    const viewMaxY = this.camY + height / 2 + 90;

    // Hand-drawn ink wave arcs in deep sea
    ctx.strokeStyle = 'rgba(186, 224, 232, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < DEEP_SEA_WAVES.length; i++) {
      const w = DEEP_SEA_WAVES[i];
      if (w.x < viewMinX || w.x > viewMaxX || w.y < viewMinY || w.y > viewMaxY) continue;
      const wx = w.x + Math.sin(timeSec * 0.8 + i) * 12;
      const wy = w.y + Math.cos(timeSec * 0.6 + i) * 5;
      ctx.beginPath();
      ctx.arc(wx, wy, 20, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
    }

    // Dual lagoon shimmer
    ctx.strokeStyle = 'rgba(216, 240, 244, 0.38)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(
      EAST_LAGOON.x - 12,
      EAST_LAGOON.y - 6,
      92 + Math.sin(timeSec * 2) * 5,
      48,
      -0.15,
      0,
      Math.PI * 1.3
    );
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(
      WEST_OASIS.x - 6,
      WEST_OASIS.y - 5,
      74 + Math.cos(timeSec * 1.8) * 4,
      38,
      0.12,
      0,
      Math.PI * 1.3
    );
    ctx.stroke();

    const resourcesToDraw = island ? island.resources : TITLE_PREVIEW_RESOURCES;
    const enemiesToDraw = island ? island.enemies : TITLE_PREVIEW_ENEMIES;

    if (island) {
      this.drawStructures(ctx, island, timeSec);
    }

    for (const node of resourcesToDraw) {
      if (node.x < viewMinX || node.x > viewMaxX || node.y < viewMinY || node.y > viewMaxY) continue;
      this.drawResourceNode(ctx, node, timeSec, node.id === nearestNodeId);
    }

    for (const enemy of enemiesToDraw) {
      if (enemy.hp <= 0) continue;
      if (enemy.x < viewMinX || enemy.x > viewMaxX || enemy.y < viewMinY || enemy.y > viewMaxY) continue;
      this.drawEnemy(ctx, enemy, timeSec, enemy.id === nearestEnemyId);
    }

    if (island) {
      const players = Object.values(island.players).sort((a, b) => a.y - b.y);
      for (const p of players) {
        this.drawPlayer(ctx, p, timeSec, p.id === localPlayerId, p.id === nearestPlayerId, island.players, island);
      }
    }

    // Pooled Particles
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'heart') {
        ctx.translate(p.x, p.y);
        ctx.beginPath();
        ctx.arc(-2.5, -1, 3, 0, Math.PI * 2);
        ctx.arc(2.5, -1, 3, 0, Math.PI * 2);
        ctx.moveTo(-5.5, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(5.5, 0);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Warm Campfire / Torch glow in world space
    if (island?.structures.campfireLit) {
      const { campfireX, campfireY, firePitBuilt } = island.structures;
      const r = (firePitBuilt ? 210 : 165) + Math.sin(timeSec * 12) * 10;
      const glow = ctx.createRadialGradient(campfireX, campfireY, 8, campfireX, campfireY, r);
      glow.addColorStop(0, 'rgba(255, 165, 65, 0.34)');
      glow.addColorStop(1, 'rgba(255, 120, 30, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(campfireX, campfireY, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Placement Ghost Preview (when player is placing a building)
    if (placementPreview && !isTitleMode) {
      const guide = CRAFT_ITEM_GUIDES[placementPreview.action];
      const boxW = placementPreview.action === 'shelter' || placementPreview.action === 'slave_camp' || placementPreview.action === 'shipyard' ? 76 : 52;
      const boxH = placementPreview.action === 'shelter' || placementPreview.action === 'slave_camp' || placementPreview.action === 'shipyard' ? 56 : 42;
      const pulse = 0.72 + Math.sin(timeSec * 6) * 0.16;
      ctx.save();
      ctx.translate(placementPreview.x, placementPreview.y);
      ctx.fillStyle = `rgba(246, 196, 69, ${(0.18 * pulse).toFixed(3)})`;
      ctx.strokeStyle = `rgba(246, 196, 69, ${(0.95 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
      ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.88)';
      const tipText = `點擊放置「${guide?.name.split(' ')[0] ?? '建築'}」`;
      ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
      const tw = ctx.measureText(tipText).width;
      ctx.fillRect(-tw / 2 - 8, -boxH / 2 - 26, tw + 16, 20);
      ctx.fillStyle = '#FDE047';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tipText, 0, -boxH / 2 - 16);
      ctx.restore();
    }

    // Subtle directional arrow + distance hint toward the nearest gatherable resource node
    if (island && !isTitleMode && localPlayerId && island.players[localPlayerId]?.alive) {
      const me = island.players[localPlayerId];
      let guideNode: ResourceNode | null = null;
      let guideDist = 700;
      for (const n of island.resources) {
        if (n.amount <= 0) continue;
        const d = distanceBetween(me.x, me.y, n.x, n.y);
        if (d < guideDist) {
          guideDist = d;
          guideNode = n;
        }
      }
      if (guideNode && guideDist > 48) {
        const angle = Math.atan2(guideNode.y - me.y, guideNode.x - me.x);
        const orbitR = 50 + Math.sin(timeSec * 5) * 3;
        const ax = me.x + Math.cos(angle) * orbitR;
        const ay = me.y + Math.sin(angle) * orbitR;
        const shortName =
          guideNode.kind === 'tree'
            ? '樹'
            : guideNode.kind === 'coconut'
              ? '椰子'
              : guideNode.kind === 'sapling'
                ? '樹枝'
                : guideNode.kind === 'grass_tuft'
                  ? '草'
                  : guideNode.kind === 'flower'
                    ? '花'
                    : guideNode.kind === 'berry'
                      ? '漿果'
                      : guideNode.kind === 'carrot'
                        ? '蘿蔔'
                        : guideNode.kind === 'cactus'
                          ? '仙人掌'
                          : guideNode.kind === 'mushroom'
                            ? '蘑菇'
                            : guideNode.kind === 'reeds'
                              ? '蘆葦'
                              : guideNode.kind === 'spring'
                                ? '泉'
                                : guideNode.kind === 'flint_deposit'
                                  ? '燧石'
                                  : guideNode.kind === 'rock'
                                    ? '石'
                                    : guideNode.kind === 'iron_vein'
                                      ? '鐵'
                                      : guideNode.kind === 'coal_vein'
                                        ? '煤'
                                        : guideNode.kind === 'ice_glacier'
                                          ? '冰'
                                          : guideNode.kind === 'gold_vein'
                                            ? '金'
                                            : '魚';
        const meters = Math.max(1, Math.round(guideDist / 20));
        ctx.save();
        ctx.translate(ax, ay);
        ctx.save();
        ctx.rotate(angle);
        ctx.fillStyle = guideNode.id === nearestNodeId ? '#86EFAC' : '#F6C445';
        ctx.strokeStyle = '#16110E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        const distLabel = `${shortName} ${meters}m`;
        ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
        const lw = ctx.measureText(distLabel).width;
        const ly = Math.sin(angle) < 0 ? -18 : 20;
        ctx.fillStyle = 'rgba(20, 16, 14, 0.82)';
        ctx.beginPath();
        ctx.roundRect(-lw / 2 - 5, ly - 8, lw + 10, 16, 5);
        ctx.fill();
        ctx.fillStyle = guideNode.id === nearestNodeId ? '#86EFAC' : '#FDE047';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(distLabel, 0, ly);
        ctx.restore();
      }
    }

    ctx.restore();

    // Don't Starve Dusk / Pitch-Black Night Darkness Mask with Torch & Campfire Light Holes
    if (island && !isTitleMode) {
      const dt = island.dayTime;
      let darkness = 0;
      let tint = '8, 7, 12';
      if (dt >= 0.56 && dt < 0.76) {
        // Dusk orange-violet gloom
        const t = Math.sin(((dt - 0.56) / 0.2) * Math.PI * 0.5);
        darkness = 0.22 + t * 0.24;
        tint = '38, 22, 26';
      } else if (dt >= 0.76) {
        // Pitch-black Don't Starve night!
        darkness = 0.86;
        tint = '6, 6, 10';
      } else if (dt < 0.08) {
        const t = 1 - dt / 0.08;
        darkness = t * 0.35;
        tint = '16, 18, 28';
      }

      if (darkness > 0.04) {
        this.ensureLightCanvas(width, height);
        const lctx = this.lightCtx;
        if (lctx && this.lightCanvas) {
          lctx.globalCompositeOperation = 'source-over';
          lctx.clearRect(0, 0, width, height);
          lctx.fillStyle = `rgba(${tint}, ${darkness.toFixed(3)})`;
          lctx.fillRect(0, 0, width, height);

          // Cut out light circles using destination-out
          lctx.globalCompositeOperation = 'destination-out';

          const punchLight = (wx: number, wy: number, radius: number) => {
            const sx = wx + offsetX;
            const sy = wy + offsetY;
            if (sx + radius < 0 || sx - radius > width || sy + radius < 0 || sy - radius > height) return;
            const g = lctx.createRadialGradient(sx, sy, radius * 0.18, sx, sy, radius);
            g.addColorStop(0, 'rgba(0, 0, 0, 1)');
            g.addColorStop(0.6, 'rgba(0, 0, 0, 0.72)');
            g.addColorStop(1, 'rgba(0, 0, 0, 0)');
            lctx.fillStyle = g;
            lctx.beginPath();
            lctx.arc(sx, sy, radius, 0, Math.PI * 2);
            lctx.fill();
          };

          if (island.structures.campfireLit) {
            const r = (island.structures.firePitBuilt ? 250 : 195) + Math.sin(timeSec * 10) * 6;
            punchLight(island.structures.campfireX, island.structures.campfireY, r);
          }

          if (island.structures.lighthouseBuilt) {
            punchLight(island.structures.campfireX + 125, island.structures.campfireY + 18, 460);
          }

          if (island.structures.shelterLevel > 0) {
            punchLight(island.structures.shelterX, island.structures.shelterY, 120);
          }

          for (const p of Object.values(island.players)) {
            if (!p.alive) continue;
            if (p.hasTorch && p.torchFuel > 0) {
              punchLight(p.x, p.y - 10, 165 + Math.sin(timeSec * 14) * 5);
            } else if (p.id === localPlayerId) {
              // Tiny faint eye-glow around local survivor even in darkness
              punchLight(p.x, p.y - 10, 44);
            }
          }

          ctx.drawImage(this.lightCanvas, 0, 0);
        }
      }

      // Periodic Seasonal Weather & Atmosphere Layer
      this.drawSeasonAtmosphere(
        ctx,
        width,
        height,
        timeSec,
        island.environment?.season ?? 'breeze'
      );

      // Low-Sanity Gothic vignette (hallucination rim!)
      if (localPlayerId && island.players[localPlayerId]) {
        const me = island.players[localPlayerId];
        if (me.sanity < 45) {
          const intensity = ((45 - me.sanity) / 45) * 0.45;
          const vig = ctx.createRadialGradient(
            width / 2,
            height / 2,
            Math.min(width, height) * 0.3,
            width / 2,
            height / 2,
            Math.max(width, height) * 0.72
          );
          vig.addColorStop(0, 'rgba(0,0,0,0)');
          vig.addColorStop(1, `rgba(28, 6, 18, ${intensity.toFixed(3)})`);
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, width, height);
        }
      }
    }
  }

  private drawSeasonAtmosphere(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    season: 'breeze' | 'monsoon' | 'sunblaze' | 'frost'
  ) {
    ctx.save();
    if (season === 'monsoon') {
      ctx.fillStyle = 'rgba(14, 52, 74, 0.12)';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const px = ((i * 193 + timeSec * 240) % (width + 80)) - 40;
        const py = ((i * 137 + timeSec * 520) % (height + 80)) - 40;
        ctx.moveTo(px, py);
        ctx.lineTo(px - 8, py + 18);
      }
      ctx.stroke();
    } else if (season === 'sunblaze') {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.08)';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.32)';
      for (let i = 0; i < 16; i++) {
        const px = ((i * 251 + Math.sin(timeSec * 0.6 + i) * 45) % width + width) % width;
        const py = ((i * 179 - timeSec * 18) % height + height) % height;
        ctx.beginPath();
        ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (season === 'frost') {
      ctx.fillStyle = 'rgba(147, 197, 253, 0.1)';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
      for (let i = 0; i < 24; i++) {
        const px = ((i * 223 + Math.sin(timeSec * 1.1 + i) * 35) % width + width) % width;
        const py = ((i * 167 + timeSec * 55) % height + height) % height;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // breeze: subtle drifting leaves
      ctx.fillStyle = 'rgba(163, 230, 53, 0.25)';
      for (let i = 0; i < 10; i++) {
        const px = ((i * 311 + timeSec * 38) % width + width) % width;
        const py = ((i * 211 + Math.sin(timeSec * 1.2 + i) * 28) % height + height) % height;
        ctx.beginPath();
        ctx.ellipse(px, py, 3, 1.4, timeSec + i, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawOrganicCoast(
    ctx: CanvasRenderingContext2D,
    scale: number,
    fill: string,
    stroke: string | null,
    lineWidth: number
  ) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const factor = getCoastFactor(theta);
      const x = ISLAND_CENTER_X + Math.cos(theta) * ISLAND_RADIUS_X * factor * scale;
      const y = ISLAND_CENTER_Y + Math.sin(theta) * ISLAND_RADIUS_Y * factor * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    if (stroke && lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStructures(ctx: CanvasRenderingContext2D, island: IslandState, timeSec: number) {
    const s = island.structures;
    const feudal = island.civilization.feudal;
    const roadLv = feudal?.roads?.level ?? 0;
    const wallLv = feudal?.order?.wallLevel ?? 0;
    const canals = feudal?.canals ?? [];

    // Built Strategic Canals (stone-lined waterways boosting farming, transport & trade)
    for (const canal of canals) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 46;
      ctx.beginPath();
      ctx.moveTo(canal.fromX, canal.fromY);
      ctx.lineTo(canal.toX, canal.toY);
      ctx.stroke();

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 38;
      ctx.beginPath();
      ctx.moveTo(canal.fromX, canal.fromY);
      ctx.lineTo(canal.toX, canal.toY);
      ctx.stroke();

      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.moveTo(canal.fromX, canal.fromY);
      ctx.lineTo(canal.toX, canal.toY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 20]);
      ctx.lineDashOffset = -timeSec * 32;
      ctx.beginPath();
      ctx.moveTo(canal.fromX, canal.fromY);
      ctx.lineTo(canal.toX, canal.toY);
      ctx.stroke();
      ctx.setLineDash([]);

      const midX = (canal.fromX + canal.toX) / 2;
      const midY = (canal.fromY + canal.toY) / 2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(midX - 56, midY - 26, 112, 18);
      ctx.fillStyle = '#7DD3FC';
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🚢 ${canal.name}`, midX, midY - 17);
      ctx.restore();
    }

    // Visible Feudal Roads connecting campfire, shelter, slave camp & south harbor shipyard
    if (roadLv > 0) {
      const roadW = roadLv === 3 ? 28 : roadLv === 2 ? 22 : 16;
      const roadFill = roadLv === 3 ? '#D6C7A5' : roadLv === 2 ? '#94A3B8' : '#8A6D46';
      const roadBorder = roadLv === 3 ? '#C99838' : roadLv === 2 ? '#475569' : '#574128';
      const endpoints: Array<{ x: number; y: number }> = [
        { x: s.shelterX, y: s.shelterY + 18 },
      ];
      if (s.slaveCampBuilt) {
        endpoints.push({ x: s.slaveCampX, y: s.slaveCampY + 16 });
      }
      if (s.shipyardLevel > 0) {
        endpoints.push({ x: ISLAND_CENTER_X, y: ISLAND_CENTER_Y + ISLAND_RADIUS_Y * 0.86 });
      }
      if (s.scienceBuilt) {
        endpoints.push({ x: s.campfireX + 78, y: s.campfireY + 8 });
      }
      if (s.crockPotBuilt) {
        endpoints.push({ x: s.campfireX - 58, y: s.campfireY + 8 });
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const ep of endpoints) {
        ctx.strokeStyle = roadBorder;
        ctx.lineWidth = roadW + 4;
        ctx.beginPath();
        ctx.moveTo(s.campfireX, s.campfireY + 10);
        ctx.lineTo(ep.x, ep.y);
        ctx.stroke();

        ctx.strokeStyle = roadFill;
        ctx.lineWidth = roadW;
        ctx.beginPath();
        ctx.moveTo(s.campfireX, s.campfireY + 10);
        ctx.lineTo(ep.x, ep.y);
        ctx.stroke();

        if (roadLv >= 2) {
          ctx.strokeStyle = roadLv === 3 ? 'rgba(253, 224, 71, 0.55)' : 'rgba(226, 232, 240, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash(roadLv === 3 ? [10, 8] : [5, 7]);
          ctx.beginPath();
          ctx.moveTo(s.campfireX, s.campfireY + 10);
          ctx.lineTo(ep.x, ep.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // Overland Stone Bridge SVG markers
    for (const br of LAND_BRIDGES) {
      const bx = (br.xMin + br.xMax) / 2;
      const by = (br.yMin + br.yMax) / 2;
      assetManager.draw(ctx, 'stone_bridge', bx, by, Math.min(180, br.xMax - br.xMin), Math.min(110, br.yMax - br.yMin));
    }

    // Subtle Fortified City Wall Ring around camp when built (with city_wall & city_gate SVGs in feudal era)
    if (wallLv > 0) {
      const rx = 205 + wallLv * 22;
      const ry = 152 + wallLv * 16;
      const cx = (s.campfireX + s.shelterX) / 2;
      const cy = (s.campfireY + s.shelterY) / 2 + 8;
      ctx.save();
      ctx.strokeStyle = wallLv >= 3 ? '#F6C445' : wallLv === 2 ? '#CBD5E1' : '#94A3B8';
      ctx.lineWidth = 5 + wallLv * 1.5;
      ctx.setLineDash(wallLv >= 3 ? [22, 8] : [16, 10]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (island.civilization.era === 'feudal') {
        assetManager.draw(ctx, 'city_wall', cx - rx * 0.65, cy - ry * 0.72, 68, 44);
        assetManager.draw(ctx, 'city_wall', cx + rx * 0.65, cy - ry * 0.72, 68, 44);
        assetManager.draw(ctx, 'city_gate', cx, cy + ry - 8, 86, 62);
      }
      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🏰 城牆 Lv.${wallLv}（城內夜安）`, cx, cy - ry - 8);
      ctx.restore();
    }

    // Campfire or Stone Fire Pit
    ctx.save();
    ctx.translate(s.campfireX, s.campfireY);
    const stoneCount = s.firePitBuilt ? 10 : 7;
    const ringR = s.firePitBuilt ? 20 : 15;
    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2;
      ctx.fillStyle = s.firePitBuilt ? '#7A7D82' : '#5E666B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * ringR, Math.sin(a) * (ringR * 0.72), s.firePitBuilt ? 6.5 : 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Crossed logs
    ctx.strokeStyle = '#4A2B16';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-11, -5);
    ctx.lineTo(11, 5);
    ctx.moveTo(11, -5);
    ctx.lineTo(-11, 5);
    ctx.stroke();

    if (s.campfireLit) {
      const h = (s.firePitBuilt ? 22 : 16) + Math.sin(timeSec * 16) * 3.5;
      ctx.fillStyle = '#E85D24';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-10, 2);
      ctx.quadraticCurveTo(0, -h * 1.45, 10, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F6C445';
      ctx.beginPath();
      ctx.moveTo(-5, 2);
      ctx.quadraticCurveTo(0, -h * 0.85, 5, 2);
      ctx.fill();
    }
    ctx.restore();

    // Science Machine (iconic Don't Starve contraption!)
    if (s.scienceBuilt) {
      ctx.save();
      ctx.translate(s.campfireX + 78, s.campfireY - 22);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 18, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Timber pedestal
      ctx.fillStyle = '#7D5430';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-14, -4, 28, 20);
      ctx.strokeRect(-14, -4, 28, 20);

      // Spinning brass gear & lightning rod
      ctx.save();
      ctx.translate(0, -18);
      ctx.rotate(timeSec * 1.4);
      ctx.fillStyle = '#C99838';
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.fillRect(Math.cos(a) * 10 - 2.5, Math.sin(a) * 10 - 2.5, 5, 5);
      }
      ctx.restore();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(0, -40);
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(0, -42, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E8D7B4';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('科學機器', 0, 30);
      ctx.restore();
    }

    // Crock Pot
    if (s.crockPotBuilt) {
      ctx.save();
      ctx.translate(s.campfireX - 58, s.campfireY - 12);
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stone tripod legs
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-11, 12);
      ctx.lineTo(-5, -2);
      ctx.moveTo(11, 12);
      ctx.lineTo(5, -2);
      ctx.stroke();

      // Black cast-iron pot
      ctx.fillStyle = '#2B2B30';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -5, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Lid handle
      ctx.fillStyle = '#C99838';
      ctx.beginPath();
      ctx.arc(0, -18, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F6C445';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('烹飪鍋', 0, 26);
      ctx.restore();
    }

    // Wooden Shelter (becomes Golden Imperial Palace SVG in Feudal era!)
    ctx.save();
    ctx.translate(s.shelterX, s.shelterY);
    if (s.shelterLevel === 0) {
      ctx.strokeStyle = 'rgba(225, 206, 162, 0.55)';
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(-38, -28, 76, 56);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(232, 215, 180, 0.85)';
      ctx.font = '11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.shelterProgress > 0 ? `木屋地基 (${s.shelterProgress}%)` : '營地木屋位 · 需10木4石', 0, 4);
    } else if (island.civilization.era === 'feudal') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 32, 66, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      const drawn = assetManager.draw(ctx, 'imperial_palace', 0, -4, 146, 118);
      if (!drawn) {
        ctx.fillStyle = '#B45309';
        ctx.fillRect(-42, -26, 84, 52);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(-54, -26);
        ctx.lineTo(0, -56);
        ctx.lineTo(54, -26);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`👑 首府皇宮 Lv.${s.shelterLevel}`, 0, 52);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 26, 48 + s.shelterLevel * 6, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      const w = 72 + s.shelterLevel * 10;
      const h = 44 + s.shelterLevel * 4;
      ctx.fillStyle = s.shelterLevel >= 2 ? '#734B28' : '#8A5C34';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillRect(-w / 2, -h / 2 + 8, w, h - 8);
      ctx.strokeRect(-w / 2, -h / 2 + 8, w, h - 8);

      ctx.fillStyle = '#2B1B10';
      ctx.fillRect(-10, 4, 20, h / 2 - 4);
      ctx.strokeRect(-10, 4, 20, h / 2 - 4);

      ctx.fillStyle = s.shelterLevel >= 3 ? '#9A4424' : '#B58954';
      ctx.beginPath();
      ctx.moveTo(-w / 2 - 8, -h / 2 + 10);
      ctx.lineTo(0, -h / 2 - 26);
      ctx.lineTo(w / 2 + 8, -h / 2 + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#EFE3C8';
      ctx.font = '600 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`木屋 Lv.${s.shelterLevel}`, 0, h / 2 + 22);
    }
    ctx.restore();

    // Tribal Lighthouse (Master Crafting Lv.4 landmark)
    if (s.lighthouseBuilt) {
      ctx.save();
      ctx.translate(s.campfireX + 125, s.campfireY + 18);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 20, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rotating warm golden beacon sweep
      ctx.save();
      ctx.translate(0, -48);
      ctx.rotate(timeSec * 0.7);
      const beamGrad = ctx.createLinearGradient(0, 0, 175, 0);
      beamGrad.addColorStop(0, 'rgba(246, 196, 69, 0.34)');
      beamGrad.addColorStop(1, 'rgba(246, 196, 69, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(175, -36);
      ctx.lineTo(175, 36);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Stone base & tapered masonry tower
      ctx.fillStyle = '#9CA3AF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, 18);
      ctx.lineTo(-10, -42);
      ctx.lineTo(10, -42);
      ctx.lineTo(16, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Red accent band
      ctx.fillStyle = '#B84B3C';
      ctx.fillRect(-12, -16, 24, 10);
      ctx.strokeRect(-12, -16, 24, 10);

      // Lantern dome
      ctx.fillStyle = '#F6C445';
      ctx.beginPath();
      ctx.arc(0, -48, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(-12, -53);
      ctx.lineTo(0, -64);
      ctx.lineTo(12, -53);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FDE047';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('部落燈塔', 0, 32);
      ctx.restore();
    }

    if (s.waterCollectorLevel > 0) {
      ctx.save();
      ctx.translate(s.shelterX + 74, s.shelterY + 12);
      ctx.fillStyle = '#6B472B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(-11, -12, 22, 24);
      ctx.strokeRect(-11, -12, 22, 24);
      ctx.fillStyle = '#38A3C7';
      ctx.beginPath();
      ctx.ellipse(0, -11, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F7FA';
      ctx.font = '10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`集水器 Lv.${s.waterCollectorLevel}`, 0, 24);
      ctx.restore();
    }

    if (s.fishTrapLevel > 0) {
      ctx.save();
      ctx.translate(ISLAND_CENTER_X + 420, ISLAND_CENTER_Y + 950);
      ctx.strokeStyle = '#D9C7A3';
      ctx.lineWidth = 2;
      ctx.strokeRect(-14, -10, 28, 20);
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.fillStyle = '#EFE3C8';
      ctx.font = '10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`漁網 Lv.${s.fishTrapLevel}`, 0, 22);
      ctx.restore();
    }

    if (island.babyCradles.length > 0) {
      ctx.save();
      ctx.translate(s.shelterX - 58, s.shelterY + 28);
      ctx.fillStyle = '#C99A6B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -9, 28, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE68A';
      ctx.font = '10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`迎新搖籃 ×${island.babyCradles.length}`, 0, 22);
      ctx.restore();
    }

    // Coastal Shipyard Pier at South Harbor
    if (s.shipyardLevel > 0) {
      const syX = ISLAND_CENTER_X;
      const syY = ISLAND_CENTER_Y + ISLAND_RADIUS_Y * 0.86;
      ctx.save();
      ctx.translate(syX, syY);
      // Wooden dock planks
      ctx.fillStyle = '#6E472B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillRect(-32, -16, 64, 34);
      ctx.strokeRect(-32, -16, 64, 34);
      // Dock crane & sail mast
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(0, -48);
      ctx.lineTo(24, -36);
      ctx.stroke();
      ctx.fillStyle = s.shipyardLevel >= 3 ? '#38BDF8' : s.shipyardLevel >= 2 ? '#F6C445' : '#EFE3C8';
      ctx.beginPath();
      ctx.moveTo(2, -46);
      ctx.lineTo(22, -36);
      ctx.lineTo(2, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#BAE6FD';
      ctx.font = '600 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⚓ 海岸造船塢 Lv.${s.shipyardLevel}`, 0, 32);
      ctx.restore();
    }

    // Island Slave Camp (1 per island)
    if (s.slaveCampBuilt) {
      ctx.save();
      ctx.translate(s.slaveCampX, s.slaveCampY);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 20, 40, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Timber enclosure & stone base
      ctx.fillStyle = '#4B3626';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-30, -14, 60, 30);
      ctx.strokeRect(-30, -14, 60, 30);

      // Corrugated dark awning & overseer flag
      ctx.fillStyle = '#7C5332';
      ctx.beginPath();
      ctx.moveTo(-34, -14);
      ctx.lineTo(0, -32);
      ctx.lineTo(34, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Iron gate bars
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      for (let bx = -12; bx <= 12; bx += 6) {
        ctx.beginPath();
        ctx.moveTo(bx, -4);
        ctx.lineTo(bx, 16);
        ctx.stroke();
      }

      // Overseer golden banner
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22, -22);
      ctx.lineTo(22, -46);
      ctx.stroke();
      ctx.fillStyle = '#D99B38';
      ctx.beginPath();
      ctx.moveTo(22, -46);
      ctx.lineTo(38, -40);
      ctx.lineTo(22, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FDE047';
      ctx.font = '600 10.5px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⛓️ 奴隸所 (${island.civilization.slaves}人)`, 0, 34);
      ctx.restore();

      // Animated roaming slave workers walking between the slave camp and real resource nodes / repair targets
      const visibleWorkers = Math.min(6, island.civilization.slaves);
      const task = island.civilization.activeSlaveTask;
      const focus = island.civilization.aiFocusResource ?? 'all';
      const isRepairStalled =
        task === 'repair' &&
        s.shelterLevel >= 3 &&
        (s.lighthouseBuilt || s.campfireFuel >= 180);

      const preferredKinds: Set<string> =
        focus === 'food'
          ? new Set(['berry', 'carrot', 'mushroom', 'fish'])
          : focus === 'wood'
            ? new Set(['tree', 'coconut', 'sapling'])
            : focus === 'stone'
              ? new Set(['rock', 'flint_deposit'])
              : focus === 'water'
                ? new Set(['spring'])
                : focus === 'iron'
                  ? new Set(['iron_vein', 'rock'])
                  : task === 'storage'
                    ? new Set(['berry', 'spring', 'fish', 'iron_vein'])
                    : new Set(['tree', 'rock', 'berry', 'sapling']);

      let candidateTargets: Array<{ x: number; y: number; label: string }> = [];
      if (task === 'repair') {
        candidateTargets = [
          { x: s.shelterX, y: s.shelterY + 18, label: isRepairStalled ? '⚠️ 停滯' : '🔨 修補' },
          { x: s.campfireX, y: s.campfireY + 12, label: isRepairStalled ? '⚠️ 停滯' : '🔥 添柴' },
        ];
      } else {
        const nearby = island.resources
          .filter((r) => r.amount > 0 && preferredKinds.has(r.kind))
          .map((r) => ({
            node: r,
            dist: Math.hypot(r.x - s.slaveCampX, r.y - s.slaveCampY),
          }))
          .sort((a, b) => a.dist - b.dist)
          .slice(0, 6);
        candidateTargets = nearby.map(({ node }) => ({
          x: node.x,
          y: node.y + 10,
          label:
            node.kind === 'tree' || node.kind === 'coconut'
              ? '🪓 伐木'
              : node.kind === 'rock' || node.kind === 'iron_vein'
                ? '⛏️ 採礦'
                : node.kind === 'spring'
                  ? '💧 取水'
                  : '🧺 採集',
        }));
      }
      if (candidateTargets.length === 0) {
        candidateTargets = [
          { x: s.slaveCampX + 110, y: s.slaveCampY - 50, label: '🧺 採集' },
          { x: s.slaveCampX - 110, y: s.slaveCampY + 45, label: '🪓 伐木' },
        ];
      }

      for (let w = 0; w < visibleWorkers; w++) {
        const tgt = candidateTargets[w % candidateTargets.length];
        const homeX = s.slaveCampX + ((w % 3) - 1) * 14;
        const homeY = s.slaveCampY + 22;
        const cycle = (timeSec * 0.14 + w * 0.23) % 1;

        let wx = homeX;
        let wy = homeY;
        let stateLabel = tgt.label;
        let isWorking = false;
        let carryingCrate = false;

        if (isRepairStalled) {
          wx = homeX + Math.sin(timeSec * 1.4 + w) * 8;
          wy = homeY + Math.cos(timeSec * 1.2 + w) * 4;
          stateLabel = '⚠️ 停滯';
        } else if (cycle < 0.34) {
          const p = cycle / 0.34;
          wx = homeX + (tgt.x - homeX) * p;
          wy = homeY + (tgt.y - homeY) * p;
          stateLabel = '🏃 出勤';
        } else if (cycle < 0.72) {
          wx = tgt.x + Math.sin(timeSec * 9 + w) * 2;
          wy = tgt.y;
          isWorking = true;
          stateLabel = tgt.label;
        } else {
          const p = (cycle - 0.72) / 0.28;
          wx = tgt.x + (homeX - tgt.x) * p;
          wy = tgt.y + (homeY - tgt.y) * p;
          carryingCrate = true;
          stateLabel = '📦 入庫';
        }

        ctx.save();
        ctx.translate(wx, wy);

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 9, 7, 3, 0, 0, Math.PI * 2);
        ctx.fill();

        // Walking legs
        const stride = isWorking || isRepairStalled ? 0 : Math.sin(timeSec * 10 + w) * 2.5;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-2.2, 3);
        ctx.lineTo(-2.5 - stride, 8.5);
        ctx.moveTo(2.2, 3);
        ctx.lineTo(2.5 + stride, 8.5);
        ctx.stroke();

        // Worker tunic body
        ctx.fillStyle = w === 0 && island.civilization.seniorOverseers > 0 ? '#D99B38' : '#78909C';
        ctx.beginPath();
        ctx.roundRect(-5, -5, 10, 9, 3);
        ctx.fill();
        ctx.stroke();

        // Head + straw hat
        ctx.fillStyle = '#F5D6BA';
        ctx.beginPath();
        ctx.arc(0, -8.5, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#C9A86A';
        ctx.beginPath();
        ctx.ellipse(0, -11.5, 6.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Tool swing or carried resource crate
        if (isWorking) {
          const swing = Math.sin(timeSec * 12 + w) * 0.65;
          ctx.save();
          ctx.translate(5, -3);
          ctx.rotate(swing);
          ctx.strokeStyle = '#92400E';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(7, -6);
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.fillRect(5, -8, 4, 3);
          ctx.restore();
        } else if (carryingCrate) {
          ctx.fillStyle = '#B58954';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.3;
          ctx.fillRect(4, -5, 6, 6);
          ctx.strokeRect(4, -5, 6, 6);
        }

        // Compact floating action badge
        ctx.fillStyle = isRepairStalled ? '#FCA5A5' : '#FEF08A';
        ctx.font = '600 9px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(stateLabel, 0, -17);
        ctx.restore();
      }
    }

    // Satellite Uninhabited Outpost Flags & Labels
    for (const op of island.outposts) {
      ctx.save();
      ctx.translate(op.x, op.y);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flagpole
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -34);
      ctx.stroke();

      const ownedByUs = op.ownerIslandId === island.id;
      ctx.fillStyle = ownedByUs ? '#52B788' : op.ownerIslandId ? '#E05A47' : '#334155';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(22, -26 + Math.sin(timeSec * 4) * 2);
      ctx.lineTo(0, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ownedByUs ? '#86EFAC' : '#EFE3C8';
      ctx.font = '600 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      const flagText = op.isIndependent
        ? `🔥 烽火：${op.name}（已獨立叛變）`
        : ownedByUs
          ? `🚩 ${op.name}（我方領地）`
          : `${op.name} · 守軍 ${op.guardStrength}`;
      ctx.fillText(flagText, 0, 28);

      if (op.isIndependent) {
        const pulse = Math.sin(timeSec * 8) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(239, 68, 68, ${0.35 + pulse * 0.4})`;
        ctx.beginPath();
        ctx.arc(0, -10, 38 + pulse * 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -10, 26 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#FCA5A5';
        ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`🔥 烽火連天 · 獨立叛變！`, 0, -56);
      }
      ctx.restore();
    }

    // Capital Commoner Housing Quarter, Official Mansion, Market Bazaar & Barracks (SVG Sprites in Feudal Era)
    if (feudal && feudal.housing && feudal.housing.commonerCount > 0) {
      const tier = COMMONER_HOUSING_TIERS[Math.min(COMMONER_HOUSING_TIERS.length - 1, Math.max(0, feudal.housing.commonerLevel))];
      const hx = s.shelterX - 135;
      const hy = s.shelterY + 34;
      ctx.save();
      ctx.translate(hx, hy);
      const showCount = Math.min(3, feudal.housing.commonerCount);
      for (let i = 0; i < showCount; i++) {
        const ox = (i - 1) * 44;
        const drawn = assetManager.draw(ctx, 'tiled_house', ox, -2, 54, 48);
        if (!drawn) {
          ctx.fillStyle = '#785636';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.fillRect(ox - 10, -4, 20, 14);
          ctx.strokeRect(ox - 10, -4, 20, 14);
        }
      }
      ctx.fillStyle = '#FDE68A';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🏘️ ${tier.name} ×${feudal.housing.commonerCount}`, 0, 30);
      ctx.restore();

      // Official Mansion sprite
      if (feudal.housing.officialCount > 0) {
        const ox = s.shelterX + 145;
        const oy = s.shelterY + 28;
        ctx.save();
        ctx.translate(ox, oy);
        assetManager.draw(ctx, 'official_mansion', 0, -4, 72, 62);
        ctx.fillStyle = '#FDE68A';
        ctx.font = '600 10px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`🏛️ 官邸 ×${feudal.housing.officialCount}`, 0, 34);
        ctx.restore();
      }
    }

    // Capital Market Bazaar & Barracks sprites + Living Feudal NPCs
    if (island.civilization.era === 'feudal') {
      const mktX = s.campfireX + 132;
      const mktY = s.campfireY + 95;
      ctx.save();
      ctx.translate(mktX, mktY);
      assetManager.draw(ctx, 'market_bazaar', 0, 0, 82, 66);
      ctx.fillStyle = '#FDE68A';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏪 京城平準市集', 0, 38);
      ctx.restore();

      const barX = s.campfireX - 185;
      const barY = s.campfireY - 95;
      ctx.save();
      ctx.translate(barX, barY);
      assetManager.draw(ctx, 'barracks', 0, 0, 86, 68);
      ctx.fillStyle = '#FCA5A5';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⚔️ 兵營 (${feudal?.order.armyCount ?? 0}軍)`, 0, 38);
      ctx.restore();

      // Living Merchants at Market Bazaar
      for (let m = 0; m < 2; m++) {
        const mx = mktX - 24 + m * 48 + Math.sin(timeSec * 1.1 + m * 2) * 10;
        const my = mktY + 18 + Math.cos(timeSec * 1.4 + m) * 4;
        ctx.save();
        ctx.translate(mx, my);
        assetManager.draw(ctx, 'merchant', 0, 0, 30, 34);
        ctx.restore();
      }

      // Living Soldiers drilling & patrolling around Barracks
      const patrolCount = Math.min(3, Math.max(1, feudal?.order.armyCount ?? 2));
      for (let sd = 0; sd < patrolCount; sd++) {
        const ang = timeSec * 0.7 + sd * 2.1;
        const sx = barX + Math.cos(ang) * 48;
        const sy = barY + 18 + Math.sin(ang) * 20;
        ctx.save();
        ctx.translate(sx, sy);
        assetManager.draw(ctx, 'soldier', 0, Math.abs(Math.sin(timeSec * 6 + sd)) * -2, 30, 34);
        ctx.restore();
      }

      // Living Civilians strolling along capital streets
      const civCount = Math.min(4, Math.max(2, feudal?.housing?.commonerCount ?? 2));
      for (let cv = 0; cv < civCount; cv++) {
        const t = timeSec * 0.35 + cv * 1.6;
        const cx = s.campfireX + Math.cos(t) * (70 + cv * 22);
        const cy = s.campfireY + 25 + Math.sin(t * 0.9) * (42 + cv * 12);
        ctx.save();
        ctx.translate(cx, cy);
        assetManager.draw(ctx, 'civilian', 0, Math.abs(Math.sin(timeSec * 5 + cv)) * -2, 28, 32);
        ctx.restore();
      }
    }

    // Feudal Farmlands & Livestock Ranches (SVG sprites + Living Farmers)
    if (feudal?.farming) {
      const farm = feudal.farming;
      const baseFx = s.campfireX - 240;
      const baseFy = s.campfireY + 150;
      const plotCount = Math.min(6, farm.farmlandCount);
      for (let i = 0; i < plotCount; i++) {
        const px = baseFx + (i % 3) * 68;
        const py = baseFy + Math.floor(i / 3) * 52;
        ctx.save();
        ctx.translate(px, py);
        const drawn = assetManager.draw(ctx, 'farmland', 0, 0, 62, 46);
        if (!drawn) {
          ctx.fillStyle = '#5C4024';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.fillRect(-26, -16, 52, 32);
          ctx.strokeRect(-26, -16, 52, 32);
        }
        ctx.restore();
      }
      // Living Farmers tending fields
      if (island.civilization.era === 'feudal' && plotCount > 0) {
        for (let f = 0; f < Math.min(3, plotCount); f++) {
          const fx = baseFx + (f % 3) * 68 + Math.sin(timeSec * 1.3 + f) * 14;
          const fy = baseFy + Math.floor(f / 3) * 52 + 8 + Math.cos(timeSec * 1.8 + f) * 4;
          ctx.save();
          ctx.translate(fx, fy);
          assetManager.draw(ctx, 'farmer', 0, Math.sin(timeSec * 4 + f) * 1.5, 28, 32);
          ctx.restore();
        }
      }
      if (plotCount > 0) {
        ctx.save();
        ctx.fillStyle = '#BEF264';
        ctx.font = '600 10px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`🌾 領地農田 Lv.${farm.farmlandLevel} (×${farm.farmlandCount})`, baseFx + 68, baseFy + Math.ceil(plotCount / 3) * 52 + 12);
        ctx.restore();
      }

      // Livestock pens (Pigs, Chickens, Cattle) using SVG sprites
      const pens: Array<{ assetId: 'pig_farm' | 'chicken_coop' | null; icon: string; label: string; count: number; color: string }> = [
        { assetId: 'pig_farm' as const, icon: '🐷', label: `豬場×${farm.pigFarmCount}`, count: farm.pigFarmCount, color: '#F9A8D4' },
        { assetId: 'chicken_coop' as const, icon: '🐔', label: `雞舍×${farm.chickenFarmCount}`, count: farm.chickenFarmCount, color: '#FDE047' },
        { assetId: null, icon: '🐂', label: `牛牧×${farm.cattleRanchCount}`, count: farm.cattleRanchCount, color: '#D9C7A3' },
      ].filter((p) => p.count > 0);
      pens.forEach((pen, idx) => {
        const px = baseFx + 225 + idx * 78;
        const py = baseFy + 12;
        ctx.save();
        ctx.translate(px, py);
        const drawn = pen.assetId ? assetManager.draw(ctx, pen.assetId, 0, 0, 62, 50) : false;
        if (!drawn) {
          ctx.fillStyle = '#6B4E31';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.fillRect(-26, -18, 52, 34);
          ctx.strokeRect(-26, -18, 52, 34);
          ctx.font = '18px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pen.icon, 0, -1);
        }
        ctx.fillStyle = pen.color;
        ctx.font = '600 10px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pen.label, 0, 32);
        ctx.restore();
      });
    }

    // Feudal Cities across the expanded world (SVG mansion + walls + houses)
    for (const city of feudal?.cities ?? []) {
      ctx.save();
      ctx.translate(city.x, city.y);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 32, 68 + city.level * 10, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = city.level >= 3 ? '#F6C445' : '#CBD5E1';
      ctx.lineWidth = 4;
      ctx.strokeRect(-62, -38, 124, 76);

      assetManager.draw(ctx, 'official_mansion', 0, -8, 66, 56);
      assetManager.draw(ctx, 'tiled_house', -42, 6, 38, 34);
      assetManager.draw(ctx, 'tiled_house', 42, 6, 38, 34);
      assetManager.draw(ctx, 'city_gate', 0, 32, 46, 32);

      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 12px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🏙️ ${city.name} Lv.${city.level}`, 0, -52);
      ctx.fillStyle = '#BAE6FD';
      ctx.font = '600 10px "Noto Sans TC", sans-serif';
      ctx.fillText(`人口 ${city.population} · 民宅×${city.commonerHouseCount} · 防禦+${city.defenseBonus}`, 0, 56);
      ctx.restore();
    }

    // Military Fortresses (SVG sprite)
    for (const fort of feudal?.fortresses ?? []) {
      ctx.save();
      ctx.translate(fort.x, fort.y);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 22, 36 + fort.level * 5, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawn = assetManager.draw(ctx, 'fortress', 0, -4, 76, 68);
      if (!drawn) {
        const stoneCol = fort.level >= 3 ? '#64748B' : fort.level === 2 ? '#78716C' : '#857766';
        ctx.fillStyle = stoneCol;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.fillRect(-24, -22, 48, 38);
        ctx.strokeRect(-24, -22, 48, 38);
      }

      ctx.fillStyle = '#FCA5A5';
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🏯 ${fort.name} Lv.${fort.level} (防+${fort.defenseBonus})`, 0, 36);
      ctx.restore();
    }

    // Moving Trade Caravans along inter-city routes
    for (const cv of feudal?.caravans ?? []) {
      const targetCity = (feudal?.cities ?? []).find((c) => c.id === cv.toCityId);
      if (!targetCity) continue;
      const pct = Math.max(0, Math.min(1, cv.progress / 100));
      const x = s.campfireX + (targetCity.x - s.campfireX) * pct;
      const y = s.campfireY + (targetCity.y - s.campfireY) * pct;
      ctx.save();
      ctx.translate(x, y);
      assetManager.draw(ctx, 'merchant', 0, -4, 28, 32);
      ctx.fillStyle = 'rgba(20,16,14,0.82)';
      ctx.fillRect(-34, -30, 68, 15);
      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 9px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🐪 商隊 ${Math.round(cv.progress)}%`, 0, -19);
      ctx.restore();
    }
  }

  private getResourceSprite(key: string): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const cached = this.spriteCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 84;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.translate(36, 54);
    if (key === 'tree') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(3, 14, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5B3A24';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(-4, -2, 8, 16);
      ctx.strokeRect(-4, -2, 8, 16);
      for (const [yOff, halfW, tierH, col] of [
        [-2, 20, 20, '#2B4C35'],
        [-14, 16, 18, '#345C3F'],
        [-25, 11, 16, '#3D6B4A'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-halfW, yOff);
        ctx.lineTo(0, yOff - tierH);
        ctx.lineTo(halfW, yOff);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (key === 'coconut') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(4, 14, 17, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.quadraticCurveTo(0, -6, 0, -24);
      ctx.stroke();
      ctx.strokeStyle = '#7C5333';
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.translate(0, -24);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(a) * 14, Math.sin(a) * 10 - 6, Math.cos(a) * 24, Math.sin(a) * 16 + 4);
        ctx.stroke();
        ctx.strokeStyle = i % 2 === 0 ? '#3E734B' : '#4E8758';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      ctx.fillStyle = '#4B2E19';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-4, 3, 3.6, 0, Math.PI * 2);
      ctx.arc(4, 4, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (key === 'sapling') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, -12);
      ctx.moveTo(0, 1);
      ctx.lineTo(-9, -9);
      ctx.moveTo(0, -3);
      ctx.lineTo(9, -13);
      ctx.stroke();
      ctx.strokeStyle = '#8B623B';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (key === 'grass_tuft') {
      ctx.lineCap = 'round';
      for (const dx of [-7, -2, 3, 8]) {
        ctx.beginPath();
        ctx.moveTo(dx * 0.4, 8);
        ctx.quadraticCurveTo(dx, -2, dx * 1.4, -12);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#C6B159';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    } else if (key === 'flower_pink' || key === 'flower_gold') {
      ctx.strokeStyle = '#2B4C35';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(0, -3);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.3;
      const petalCol = key === 'flower_pink' ? '#E87A90' : '#E8B84B';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.fillStyle = petalCol;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 5, -5 + Math.sin(a) * 5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, -5, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'berry_full' || key === 'berry_empty') {
      ctx.fillStyle = '#33593B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.arc(-8, 3, 10, 0, Math.PI * 2);
      ctx.arc(8, 4, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (key === 'berry_full') {
        ctx.fillStyle = '#C93B3B';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1;
        for (const [bx, by] of [
          [-6, -3],
          [4, -5],
          [1, 4],
          [-9, 5],
          [8, 2],
        ]) {
          ctx.beginPath();
          ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (key === 'rock' || key === 'gold_vein') {
      ctx.fillStyle = key === 'gold_vein' ? '#63686E' : '#6D7378';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, 10);
      ctx.lineTo(-12, -10);
      ctx.lineTo(3, -15);
      ctx.lineTo(17, -2);
      ctx.lineTo(14, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = key === 'gold_vein' ? '#FACC15' : '#EAB308';
      ctx.beginPath();
      ctx.arc(-3, -4, key === 'gold_vein' ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.arc(7, 2, key === 'gold_vein' ? 3.8 : 2.5, 0, Math.PI * 2);
      if (key === 'gold_vein') {
        ctx.arc(3, -9, 3, 0, Math.PI * 2);
      }
      ctx.fill();
      if (key === 'gold_vein') ctx.stroke();
    } else if (key === 'flint_deposit') {
      ctx.fillStyle = '#3F444A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-8, 7);
      ctx.lineTo(-2, -6);
      ctx.lineTo(7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#525860';
      ctx.beginPath();
      ctx.moveTo(2, 9);
      ctx.lineTo(10, -3);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (key === 'reeds') {
      ctx.lineCap = 'round';
      for (const dx of [-6, 0, 6]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(dx * 0.5, 10);
        ctx.lineTo(dx * 1.2, -14);
        ctx.stroke();
        ctx.strokeStyle = '#6B7D4B';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#5B3520';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(dx * 1.2, -10, 2.6, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (key === 'mushroom') {
      ctx.fillStyle = '#EADDC4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.fillRect(-3.5, -2, 7, 11);
      ctx.strokeRect(-3.5, -2, 7, 11);
      ctx.fillStyle = '#C94A38';
      ctx.beginPath();
      ctx.arc(0, -3, 10, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F8F4EC';
      ctx.beginPath();
      ctx.arc(-4, -7, 1.8, 0, Math.PI * 2);
      ctx.arc(3, -8, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'carrot') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(-6, -9);
      ctx.moveTo(0, 2);
      ctx.lineTo(0, -11);
      ctx.moveTo(0, 2);
      ctx.lineTo(6, -9);
      ctx.stroke();
      ctx.strokeStyle = '#4B8B3B';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#E67322';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.lineTo(4, 2);
      ctx.lineTo(0, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (key === 'cactus') {
      // Spiky Don't Starve Desert Cactus with Pink Flower
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4B8B49';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-6, -20, 12, 32, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-15, -12, 9, 6, 3);
      ctx.roundRect(-15, -20, 6, 12, 3);
      ctx.roundRect(6, -8, 9, 6, 3);
      ctx.roundRect(9, -16, 6, 12, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.arc(0, -23, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (key === 'ice_glacier') {
      // Crystalline Polar Ice Glacier
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 11, 18, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7DD3FC';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, 10);
      ctx.lineTo(-9, -14);
      ctx.lineTo(-2, -4);
      ctx.lineTo(3, -22);
      ctx.lineTo(15, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.moveTo(-4, 8);
      ctx.lineTo(3, -15);
      ctx.lineTo(8, 8);
      ctx.closePath();
      ctx.fill();
    } else if (key === 'iron_vein') {
      // Rusty Iron Ore Vein Rock
      ctx.fillStyle = '#575B62';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, 10);
      ctx.lineTo(-11, -11);
      ctx.lineTo(5, -15);
      ctx.lineTo(17, -1);
      ctx.lineTo(14, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C26A3D';
      ctx.beginPath();
      ctx.arc(-4, -3, 4.2, 0, Math.PI * 2);
      ctx.arc(7, 2, 3.8, 0, Math.PI * 2);
      ctx.arc(3, -9, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (key === 'coal_vein') {
      // Glossy Black Coal Seam Rock
      ctx.fillStyle = '#33363C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-15, 10);
      ctx.lineTo(-12, -10);
      ctx.lineTo(2, -14);
      ctx.lineTo(16, -2);
      ctx.lineTo(13, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#141518';
      ctx.beginPath();
      ctx.arc(-4, -2, 4.5, 0, Math.PI * 2);
      ctx.arc(6, 3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6B7280';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    this.spriteCache.set(key, canvas);
    return canvas;
  }

  private drawResourceNode(
    ctx: CanvasRenderingContext2D,
    node: ResourceNode,
    timeSec: number,
    highlighted: boolean
  ) {
    ctx.save();
    ctx.translate(node.x, node.y);

    if (highlighted && node.amount > 0) {
      ctx.strokeStyle = '#F6C445';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 28 + Math.sin(timeSec * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      const badgeY = -38 + Math.sin(timeSec * 6) * 2;
      ctx.fillStyle = 'rgba(20, 16, 14, 0.9)';
      ctx.strokeStyle = '#F6C445';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-18, badgeY - 9, 36, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('[E]', 0, badgeY);
      ctx.restore();
    }

    if (node.amount <= 0) {
      ctx.globalAlpha = 0.35;
    }

    if (
      node.kind === 'tree' ||
      node.kind === 'coconut' ||
      node.kind === 'sapling' ||
      node.kind === 'grass_tuft' ||
      node.kind === 'reeds' ||
      node.kind === 'flower' ||
      node.kind === 'mushroom' ||
      node.kind === 'carrot' ||
      node.kind === 'cactus' ||
      node.kind === 'berry' ||
      node.kind === 'rock' ||
      node.kind === 'iron_vein' ||
      node.kind === 'coal_vein' ||
      node.kind === 'ice_glacier' ||
      node.kind === 'gold_vein' ||
      node.kind === 'flint_deposit'
    ) {
      const spriteKey =
        node.kind === 'flower'
          ? node.x % 2 === 0
            ? 'flower_pink'
            : 'flower_gold'
          : node.kind === 'berry'
            ? node.amount > 0
              ? 'berry_full'
              : 'berry_empty'
            : node.kind;
      const sprite = this.getResourceSprite(spriteKey);
      if (sprite) {
        const swayTilt =
          node.kind === 'rock' ||
          node.kind === 'gold_vein' ||
          node.kind === 'iron_vein' ||
          node.kind === 'coal_vein' ||
          node.kind === 'ice_glacier' ||
          node.kind === 'flint_deposit' ||
          node.kind === 'berry' ||
          node.kind === 'mushroom' ||
          node.kind === 'carrot' ||
          node.kind === 'cactus'
            ? 0
            : Math.sin(timeSec * 1.8 + node.x * 0.02) * 0.04;
        if (swayTilt !== 0) ctx.rotate(swayTilt);
        ctx.drawImage(sprite, -36, -54);
      }
    } else if (node.kind === 'spring') {
      ctx.strokeStyle = '#CBEBF2';
      ctx.lineWidth = 2;
      const r = 12 + Math.sin(timeSec * 3) * 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (node.kind === 'fish') {
      const fx = Math.sin(timeSec * 2.5 + node.x) * 8;
      ctx.fillStyle = '#D9822B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(fx, 0, 7.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx - 7, 0);
      ctx.lineTo(fx - 12, -4);
      ctx.lineTo(fx - 12, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, timeSec: number, highlighted: boolean) {
    ctx.save();
    ctx.translate(e.x, e.y);

    if (highlighted) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + Math.sin(timeSec * 7) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    const scuttle = Math.sin(timeSec * 8 + e.x * 0.1) * 2.2;

    if (e.kind === 'spider') {
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // 8 spindly ink legs
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const ly = -5 + i * 5;
          const wig = i % 2 === 0 ? scuttle : -scuttle;
          ctx.beginPath();
          ctx.moveTo(side * 6, ly);
          ctx.lineTo(side * 15, ly - 5 + wig);
          ctx.lineTo(side * 19, ly + 6 + wig);
          ctx.stroke();
        }
      }

      // Fuzzy black abdomen + head
      ctx.fillStyle = '#252126';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -1, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White glowing spider eyes
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(-4, 2, 2.3, 0, Math.PI * 2);
      ctx.arc(4, 2, 2.3, 0, Math.PI * 2);
      ctx.arc(0, 4, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'beefalo') {
      // Shaggy Don't Starve Beefalo
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sturdy legs
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      for (const lx of [-10, -4, 4, 10]) {
        ctx.beginPath();
        ctx.moveTo(lx, 4);
        ctx.lineTo(lx, 12 + (lx < 0 ? scuttle * 0.4 : -scuttle * 0.4));
        ctx.stroke();
      }
      // Shaggy brown fleece body
      ctx.fillStyle = '#5E3D26';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-2, -2, 18, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head + Curved Horns
      ctx.fillStyle = '#472D1C';
      ctx.beginPath();
      ctx.arc(13, -4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#E6D6B8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(10, -10);
      ctx.quadraticCurveTo(6, -20, 14, -19);
      ctx.moveTo(16, -10);
      ctx.quadraticCurveTo(22, -20, 26, -15);
      ctx.stroke();
    } else if (e.kind === 'tallbird') {
      // Iconic One-Eyed Don't Starve Tallbird
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 13, 13, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Long stilt legs
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-4, -2);
      ctx.lineTo(-7, 12 + scuttle * 0.5);
      ctx.moveTo(4, -2);
      ctx.lineTo(7, 12 - scuttle * 0.5);
      ctx.stroke();

      // Plump dark slate body
      ctx.fillStyle = '#1F2428';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, -10, 12, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Giant single eyeball + sharp orange beak
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(1, -13, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(2.5, -13, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.moveTo(8, -11);
      ctx.lineTo(18, -8);
      ctx.lineTo(8, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'tentacle') {
      // Writhing Marsh Tentacle
      const sway = Math.sin(timeSec * 3.8 + e.x * 0.05) * 6;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 9);
      ctx.quadraticCurveTo(sway, -8, -sway * 0.6, -26);
      ctx.stroke();
      ctx.strokeStyle = '#7E578C';
      ctx.lineWidth = 6.2;
      ctx.stroke();

      // Spikes along tentacle
      ctx.fillStyle = '#E9D5FF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      for (const [sx, sy] of [
        [-4, -2],
        [4 + sway * 0.3, -12],
        [-3 - sway * 0.3, -20],
      ]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (e.kind === 'hound') {
      // Snarling Wild Hound
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      for (const lx of [-8, 8]) {
        ctx.beginPath();
        ctx.moveTo(lx, 3);
        ctx.lineTo(lx + (lx < 0 ? -2 : 2), 11 + scuttle * 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = '#2A2528';
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Pointy wolf ears & snout
      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.lineTo(10, -14);
      ctx.lineTo(13, -5);
      ctx.lineTo(18, -2);
      ctx.lineTo(10, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F87171';
      ctx.beginPath();
      ctx.arc(11, -3, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'bandit') {
      // Mountain Bandit Raider (night threat outside city walls)
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 14, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7F1D1D';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-8, -8, 16, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E8CFB2';
      ctx.beginPath();
      ctx.arc(0, -13, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Red bandit headband
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-7, -17, 14, 4);
      // Curved blade
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(8, 2);
      ctx.lineTo(18, -11 + scuttle * 0.4);
      ctx.stroke();
      ctx.fillStyle = '#FCA5A5';
      ctx.font = 'bold 9px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('山賊', 0, -24);
    } else {
      // Coastal Sand Crab
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 9, 14, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 8, 2);
        ctx.lineTo(side * 15, 7 + scuttle * 0.5);
        ctx.moveTo(side * 9, -2);
        ctx.lineTo(side * 16, -6 - scuttle * 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = '#B84A39';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(-4, -5, 2, 0, Math.PI * 2);
      ctx.arc(4, -5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mini HP bar when injured
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#181412';
      ctx.fillRect(-16, -20, 32, 4.5);
      ctx.fillStyle = '#E05A47';
      ctx.fillRect(-15, -19, 30 * (e.hp / e.maxHp), 2.5);
    }

    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: Player,
    timeSec: number,
    isLocal: boolean,
    isHighlighted: boolean,
    allPlayers: Record<string, Player>,
    island?: IslandState
  ) {
    const prev = this.lastPositions.get(p.id) || { x: p.x, y: p.y };
    const movedDist = distanceBetween(prev.x, prev.y, p.x, p.y);
    const totalWalk = (this.walkDistances.get(p.id) || 0) + movedDist;
    this.walkDistances.set(p.id, totalWalk);
    this.lastPositions.set(p.id, { x: p.x, y: p.y });

    const isMoving = movedDist > 0.4 || Math.hypot(p.vx, p.vy) > 5;
    const bob = isMoving ? Math.abs(Math.sin(totalWalk * 0.14)) * 4 : Math.sin(timeSec * 2.2) * 1;
    const isBaby = p.role === 'baby';
    const scale = isBaby ? 0.72 : 1;
    const isFeudalEmperor = Boolean(island && island.civilization.era === 'feudal' && !isBaby);

    // Draw 2–4 Emperor Royal Guard Escorts visibly flanking & walking beside the Emperor
    if (isFeudalEmperor && p.alive && island) {
      const guardCount = computeRoyalGuardEscortCount(island);
      const offsets: Array<{ ox: number; oy: number }> = [
        { ox: -34, oy: 10 },
        { ox: 34, oy: 10 },
        { ox: -22, oy: 28 },
        { ox: 22, oy: 28 },
      ];
      for (let g = 0; g < guardCount; g++) {
        const off = offsets[g];
        const gBob = isMoving ? Math.abs(Math.sin(totalWalk * 0.14 + g * 1.4)) * 3.5 : Math.sin(timeSec * 2.8 + g) * 1;
        ctx.save();
        ctx.translate(p.x + off.ox, p.y + off.oy - gBob);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 12, 10, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        const drawn = assetManager.draw(ctx, 'royal_guard', 0, -4, 34, 40);
        if (!drawn) {
          ctx.fillStyle = '#B91C1C';
          ctx.fillRect(-7, -10, 14, 18);
          ctx.fillStyle = '#FACC15';
          ctx.fillRect(-6, -18, 12, 8);
        }
        ctx.restore();
      }
    }

    if (p.spouseId && p.id < p.spouseId && allPlayers[p.spouseId]) {
      const spouse = allPlayers[p.spouseId];
      if (distanceBetween(p.x, p.y, spouse.x, spouse.y) < 190) {
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 12);
        ctx.lineTo(spouse.x, spouse.y - 12);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(p.x, p.y);

    if (!p.alive) {
      ctx.globalAlpha = 0.45;
    }

    if (isLocal) {
      ctx.strokeStyle = 'rgba(246, 196, 69, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 14 * scale, 18 * scale, 8 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isHighlighted) {
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 14 * scale, 20 * scale, 9 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 14 * scale, 13 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sailing Hull Under Player when at Sea!
    if (p.isSailing && p.shipTier > 0) {
      ctx.save();
      const waveBob = Math.sin(timeSec * 4.5 + p.x * 0.03) * 2;
      ctx.translate(0, 12 + waveBob);
      // Sea foam wake ring
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 8, 30, 11, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Hull by ship tier
      ctx.fillStyle = p.shipTier === 1 ? '#7C4D2B' : p.shipTier === 2 ? '#4B5563' : '#334155';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-26, -2);
      ctx.lineTo(26, -2);
      ctx.lineTo(18, 12);
      ctx.lineTo(-18, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (p.shipTier === 1) {
        // Wooden Sail Mast
        ctx.beginPath();
        ctx.moveTo(-2, -2);
        ctx.lineTo(-2, -32);
        ctx.stroke();
        ctx.fillStyle = '#EFE3C8';
        ctx.beginPath();
        ctx.moveTo(-2, -31);
        ctx.quadraticCurveTo(16, -20, -2, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.shipTier === 2) {
        // Steam Ironclad Smokestack
        ctx.fillStyle = '#B84B3C';
        ctx.fillRect(-16, -20, 8, 18);
        ctx.strokeRect(-16, -20, 8, 18);
      } else {
        // Modern Destroyer Bridge & Turret
        ctx.fillStyle = '#64748B';
        ctx.fillRect(-18, -14, 14, 12);
        ctx.strokeRect(-18, -14, 14, 12);
        ctx.fillStyle = '#F6C445';
        ctx.fillRect(10, -7, 12, 4);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(0, (p.isSailing ? -8 : 0) - bob);

    if (isFeudalEmperor) {
      // Golden Imperial Halo under the Emperor
      const haloGrad = ctx.createRadialGradient(0, 6, 4, 0, 6, 26);
      haloGrad.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
      haloGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(0, 6, 26, 0, Math.PI * 2);
      ctx.fill();

      const drawn = assetManager.draw(ctx, 'emperor', 0, -6, 46, 54);
      if (drawn) {
        ctx.restore();
        // Skip procedural Wilson head/body drawing
        ctx.save();
        ctx.translate(0, 18);
        ctx.fillStyle = 'rgba(20,16,14,0.78)';
        const label = `${p.name}（御駕）`;
        ctx.font = 'bold 10px "Noto Sans TC", sans-serif';
        const lw = this.measureCached(ctx, label);
        ctx.fillRect(-lw / 2 - 5, -42, lw + 10, 15);
        ctx.fillStyle = '#FDE047';
        ctx.textAlign = 'center';
        ctx.fillText(label, 0, -31);
        ctx.restore();
        ctx.restore();
        return;
      }
    }

    // Don't Starve style Gothic tunic & collar (Primitive era Wilson look)
    const bodyColor = isBaby
      ? p.gender === 'female'
        ? '#E996B2'
        : '#7EAED9'
      : p.gender === 'female'
        ? '#B84B3C'
        : '#355E72';
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-9, -6);
    ctx.lineTo(9, -6);
    ctx.lineTo(11, 12);
    ctx.lineTo(-11, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Carried Spear / Torch in hand
    if (p.hasTorch && p.torchFuel > 0) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(10, 4);
      ctx.lineTo(17, -10);
      ctx.stroke();
      ctx.strokeStyle = '#6E472B';
      ctx.lineWidth = 2;
      ctx.stroke();

      const tf = Math.sin(timeSec * 18) * 1.5;
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(17, -13 + tf * 0.4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(17, -13 + tf * 0.4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.hasSpear || p.hasGoldenGear) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(11, 10);
      ctx.lineTo(17, -18);
      ctx.stroke();
      if (p.hasGoldenGear) {
        ctx.strokeStyle = '#F6C445';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.fillStyle = p.hasGoldenGear ? '#F6C445' : '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(17, -24);
      ctx.lineTo(13.5, -15);
      ctx.lineTo(20.5, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Pale storybook head
    ctx.fillStyle = '#E8CFB2';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -16, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Expressive Don't Starve hair silhouettes!
    if (isBaby) {
      ctx.fillStyle = p.gender === 'female' ? '#E87A90' : '#60A5FA';
      ctx.beginPath();
      ctx.arc(0, -19, 10.5, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, -12, 2.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.gender === 'female') {
      // Twin buns / sweeping dark locks
      ctx.fillStyle = '#2B1B17';
      ctx.beginPath();
      ctx.arc(0, -19, 11.5, Math.PI * 0.88, Math.PI * 2.12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-11, -16, 5, 0, Math.PI * 2);
      ctx.arc(11, -16, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Wilson-inspired spiky hair crest
      ctx.fillStyle = '#1E1A18';
      ctx.beginPath();
      ctx.moveTo(-11, -18);
      ctx.lineTo(-9, -28);
      ctx.lineTo(-3, -24);
      ctx.lineTo(0, -31);
      ctx.lineTo(4, -24);
      ctx.lineTo(10, -28);
      ctx.lineTo(11, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Flower Garland crown
    if (p.hasGarland) {
      for (const [fx, col] of [
        [-7, '#E87A90'],
        [0, '#FDE047'],
        [7, '#E87A90'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(fx, -25, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Large hollow storybook eyes
    ctx.fillStyle = '#F8F6F0';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-4, -15.5, 2.8, 3.4, 0, 0, Math.PI * 2);
    ctx.ellipse(4, -15.5, 2.8, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-3.6, -15.5, 1.3, 0, Math.PI * 2);
    ctx.arc(4.4, -15.5, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (p.spouseId) {
      ctx.fillStyle = '#F43F5E';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♥', 0, -34);
    }

    ctx.restore();

    // Nameplate (with Feudal Profession badge & Ship status if present)
    const profTag =
      p.profession && p.profession !== 'none'
        ? `[${PROFESSION_DEFINITIONS[p.profession].badge}] `
        : '';
    const sailTag = p.isSailing ? ' ⛵' : '';
    const label = `${profTag}${p.name} · ${isBaby ? 'BB' : p.gender === 'male' ? '男' : '女'}${sailTag}`;
    ctx.font = '600 11px "Noto Sans TC", sans-serif';
    const textW = this.measureCached(ctx, label);
    const yOff = (p.isSailing ? 24 : 17) * scale;
    ctx.fillStyle = 'rgba(20, 16, 14, 0.85)';
    ctx.strokeStyle = 'rgba(217, 199, 163, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-textW / 2 - 7, yOff, textW + 14, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isLocal ? '#F6C445' : '#EFE3C8';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, yOff + 13);

    // Floating Chat Bubble
    if (p.chatBubble) {
      ctx.font = '500 12px "Noto Sans TC", sans-serif';
      const clipped = p.chatBubble.length > 18 ? p.chatBubble.slice(0, 17) + '…' : p.chatBubble;
      const bw = Math.min(200, this.measureCached(ctx, clipped) + 18);
      const bx = -bw / 2;
      const by = -62 * scale;
      ctx.fillStyle = '#EFE3C8';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 24, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.fillText(clipped, 0, by + 16);
    }

    ctx.restore();
  }
}
