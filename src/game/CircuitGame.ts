import { GAME_CONFIG, SkinTheme } from '../config/gameConfig';
import { sound } from '../services/audio';
import { haptics } from '../services/haptics';
import { BoosterType, monetization } from '../services/monetization';
import { dirDelta, EnergyNode, generateLevel, LevelData, rotateDirCW } from './levelGenerator';

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  color: string;
  w: number;
  h: number;
  life: number;
  maxLife: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface DotPulse {
  row: number;
  col: number;
  life: number;
}

export interface GameCallbacks {
  onHudUpdate: (info: {
    level: number;
    isBoss: boolean;
    shields: number;
    movesLeft: number;
    remaining: number;
    total: number;
    streak: number;
    overclock: boolean;
    activeBooster: BoosterType | null;
  }) => void;
  onLevelComplete: (coinsEarned: number, gemsEarned: number, overclockBonus: boolean, stars: number) => void;
  onOutOfShields: () => void;
  onNearMiss: (clearedPct: number) => void;
  onOutOfMoves: () => void;
}

export class CircuitGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;

  private levelData!: LevelData;
  private shields: number = GAME_CONFIG.maxShields;
  private movesLeft = 20;
  private streak = 0;
  private lastClearTime = 0;
  private lastInputTime = 0;
  private overclock = false;
  private activeBooster: BoosterType | null = null;

  private confetti: ConfettiPiece[] = [];
  private popups: FloatingPopup[] = [];
  private dotPulses: DotPulse[] = [];
  private victoryBanner: string | null = null;

  private hitStopUntil = 0;
  private shakeUntil = 0;
  private lastFrameTime = 0;
  private rafId = 0;
  private isEnded = false;

  private boardX = 0;
  private boardY = 0;
  private boardSize = 0;
  private cellSize = 0;

  // Zoom & Pan for large dense grids
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastPanX = 0;
  private lastPanY = 0;
  private isDragging = false;
  private pointerDownActive = false;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.resize();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = rect ? rect.width : 360;
    const h = rect ? rect.height : 480;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 22;
    const avail = Math.min(w, h) - pad * 2;
    this.boardSize = Math.max(220, avail);
    this.boardX = (w - this.boardSize) / 2;
    this.boardY = (h - this.boardSize) / 2;
    if (this.levelData) {
      this.cellSize = this.boardSize / this.levelData.gridSize;
    }
  }

  public startLevel(level: number): void {
    this.levelData = generateLevel(level);
    this.shields = GAME_CONFIG.maxShields;
    const spareMoves = level <= 2 ? 4 : this.levelData.isBoss ? 1 : 2;
    this.movesLeft = this.levelData.nodes.length + spareMoves;
    this.streak = 0;
    this.lastInputTime = performance.now();
    this.overclock = false;
    this.activeBooster = null;
    this.confetti = [];
    this.popups = [];
    this.dotPulses = [];
    this.victoryBanner = null;
    this.isEnded = false;
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.cellSize = this.boardSize / this.levelData.gridSize;
    this.emitHud();

    cancelAnimationFrame(this.rafId);
    this.lastFrameTime = performance.now();
    const loop = (now: number) => {
      this.update(now);
      this.render(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public setActiveBooster(booster: BoosterType | null): void {
    if (booster === 'shield') {
      if (this.shields < GAME_CONFIG.maxShields && monetization.consumeBooster('shield')) {
        this.shields = Math.min(GAME_CONFIG.maxShields, this.shields + 1);
        sound.playClear(2);
        this.activeBooster = null;
        this.emitHud();
      }
      return;
    }
    this.activeBooster = this.activeBooster === booster ? null : booster;
    this.emitHud();
  }

  public reviveWithShield(): void {
    this.shields = 1;
    this.isEnded = false;
    sound.playClear(1);
    this.emitHud();
  }

  public addExtraMoves(count: number): void {
    this.movesLeft += count;
    this.isEnded = false;
    sound.playClear(2);
    this.emitHud();
  }

  public continueFromSamePhase(makeEasier: boolean): void {
    this.shields = GAME_CONFIG.maxShields;
    this.isEnded = false;

    if (makeEasier) {
      const idleNodes = this.levelData.nodes.filter((n) => n.state === 'idle');
      const toClear = idleNodes.slice(0, GAME_CONFIG.continueEaseClearCount);
      for (const node of toClear) {
        node.state = 'cleared';
        this.pulseDotsForNode(node);
      }
    }

    sound.playClear(2);
    this.emitHud();

    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    if (remaining === 0 && !this.isEnded) {
      this.triggerVictory();
    }
  }

  private getHeadCenter(node: EnergyNode): { x: number; y: number } {
    const { dr, dc } = dirDelta(node.dir);
    return {
      x: this.boardX + (node.col + 0.5) * this.cellSize + dc * node.exitDistancePx,
      y: this.boardY + (node.row + 0.5) * this.cellSize + dr * node.exitDistancePx,
    };
  }

  private getNodeAtCell(row: number, col: number, ignoreId?: number): EnergyNode | undefined {
    return this.levelData.nodes.find(
      (n) =>
        n.state === 'idle' &&
        n.id !== ignoreId &&
        n.segments.some((s) => s.row === row && s.col === col)
    );
  }

  private emitHud(): void {
    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    this.callbacks.onHudUpdate({
      level: this.levelData.level,
      isBoss: this.levelData.isBoss,
      shields: this.shields,
      movesLeft: this.movesLeft,
      remaining,
      total: this.levelData.nodes.length,
      streak: this.streak,
      overclock: this.overclock,
      activeBooster: this.activeBooster,
    });
  }

  private getSkin(): SkinTheme {
    const activeId = monetization.getState().activeSkin;
    return GAME_CONFIG.skins.find((s) => s.id === activeId) ?? GAME_CONFIG.skins[0];
  }

  public toggleZoom(): number {
    this.zoom = this.zoom > 1.1 ? 1 : 1.85;
    if (this.zoom === 1) {
      this.panX = 0;
      this.panY = 0;
    }
    return this.zoom;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.isEnded) return;
    this.pointerDownActive = true;
    this.isDragging = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.lastPanX = this.panX;
    this.lastPanY = this.panY;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.pointerDownActive || this.isEnded) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (Math.hypot(dx, dy) > 8) {
      this.isDragging = true;
      if (this.zoom > 1) {
        const maxPan = this.boardSize * 0.45;
        this.panX = Math.max(-maxPan, Math.min(maxPan, this.lastPanX + dx));
        this.panY = Math.max(-maxPan, Math.min(maxPan, this.lastPanY + dy));
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.pointerDownActive) return;
    this.pointerDownActive = false;
    if (this.isDragging || this.isEnded) return;

    const rect = this.canvas.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    // Invert zoom + pan transform
    const px = (rawX - cx - this.panX) / this.zoom + cx;
    const py = (rawY - cy - this.panY) / this.zoom + cy;

    const col = Math.floor((px - this.boardX) / this.cellSize);
    const row = Math.floor((py - this.boardY) / this.cellSize);
    if (row < 0 || row >= this.levelData.gridSize || col < 0 || col >= this.levelData.gridSize) {
      return;
    }

    const node = this.getNodeAtCell(row, col);
    if (!node) return;

    if (this.activeBooster === 'emp') {
      if (monetization.consumeBooster('emp')) {
        node.state = 'cleared';
        this.pulseDotsForNode(node);
        sound.playClear(3);
        this.activeBooster = null;
        this.onNodeCleared(node);
      }
      return;
    }

    if (this.activeBooster === 'rotate') {
      if (monetization.consumeBooster('rotate')) {
        node.dir = rotateDirCW(node.dir);
        node.failedWarning = false;
        sound.playClick();
        this.activeBooster = null;
        this.emitHud();
      }
      return;
    }

    sound.playLaunch();
    haptics.light();
    this.lastInputTime = performance.now();
    this.movesLeft = Math.max(0, this.movesLeft - 1);
    this.emitHud();
    this.launchNode(node);
  }

  private launchNode(node: EnergyNode): void {
    const { dr, dc } = dirDelta(node.dir);
    let cr = node.row + dr;
    let cc = node.col + dc;
    let dist = 0;
    let blocker: EnergyNode | undefined;

    while (cr >= 0 && cr < this.levelData.gridSize && cc >= 0 && cc < this.levelData.gridSize) {
      blocker = this.getNodeAtCell(cr, cc, node.id);
      if (blocker) break;
      dist++;
      cr += dr;
      cc += dc;
    }

    if (blocker) {
      node.state = 'bouncing';
      node.bounceProgress = 0;
      node.failedWarning = true;
      node.hitDistCells = Math.max(0.28, dist + 0.28);
      this.hitStopUntil = performance.now() + GAME_CONFIG.hitStopMs;
      this.shakeUntil = performance.now() + GAME_CONFIG.screenShakeMs;
      sound.playImpact();
      haptics.heavy();

      this.streak = 0;
      this.overclock = false;
      this.shields = Math.max(0, this.shields - 1);
      this.emitHud();

      if (this.shields <= 0) {
        this.isEnded = true;
        setTimeout(() => this.callbacks.onOutOfShields(), 280);
      }
    } else {
      node.failedWarning = false;
      node.state = 'launching';
      node.exitDistancePx = 0;
    }
  }

  private pulseDotsForNode(node: EnergyNode): void {
    for (const seg of node.segments) {
      this.dotPulses.push({ row: seg.row, col: seg.col, life: 0 });
    }
  }

  private onNodeCleared(node: EnergyNode): void {
    const now = performance.now();
    if (now - this.lastClearTime <= GAME_CONFIG.overclockWindowMs) {
      this.streak += 1;
    } else {
      this.streak = 1;
    }
    this.lastClearTime = now;
    this.overclock = this.streak >= GAME_CONFIG.overclockThreshold;

    const headPos = this.getHeadCenter(node);
    const clampedX = Math.min(this.boardX + this.boardSize - 32, Math.max(this.boardX + 32, headPos.x));
    const clampedY = Math.min(this.boardY + this.boardSize - 24, Math.max(this.boardY + 24, headPos.y));
    if (this.overclock) {
      this.popups.push({
        x: clampedX,
        y: clampedY,
        text: `2x OVERCLOCK`,
        color: '#3b5bdb',
        life: 0,
        maxLife: 0.7,
      });
    }

    this.emitHud();

    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    if (remaining === 0 && !this.isEnded) {
      this.triggerVictory();
    } else if (this.movesLeft <= 0 && remaining > 0 && !this.isEnded) {
      this.isEnded = true;
      const clearedPct = Math.round(((this.levelData.nodes.length - remaining) / this.levelData.nodes.length) * 100);
      setTimeout(() => {
        if (clearedPct >= 85) {
          this.callbacks.onNearMiss(clearedPct);
        } else {
          this.callbacks.onOutOfMoves();
        }
      }, 280);
    }
  }

  private triggerVictory(): void {
    this.isEnded = true;
    sound.playVictory();
    haptics.success();
    const words = ['Superb!', 'Brilliant!', 'Flawless!', 'Awesome!'];
    this.victoryBanner = words[this.levelData.level % words.length];
    this.spawnConfetti();

    const stars = this.shields === GAME_CONFIG.maxShields && this.movesLeft >= 4 ? 3 : this.shields >= 2 ? 2 : 1;
    const cfg = GAME_CONFIG.economy;
    const baseCoins = cfg.baseLevelCoins + this.levelData.level * cfg.coinsPerLevelStep;
    const bossCoins = this.levelData.isBoss ? cfg.bossLevelBonusCoins : 0;
    const mult = this.overclock ? GAME_CONFIG.overclockMultiplier : 1;
    const coinsEarned = (baseCoins + bossCoins) * mult;
    const gemsEarned = this.levelData.level % 15 === 0 ? 5 : 0;

    setTimeout(() => this.callbacks.onLevelComplete(coinsEarned, gemsEarned, this.overclock, stars), 950);
  }

  private spawnConfetti(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const colors = ['#3b5bdb', '#111827', '#94a3b8', '#6366f1', '#cbd5e1'];
    for (let i = 0; i < 65; i++) {
      const fromLeft = i % 2 === 0;
      this.confetti.push({
        x: fromLeft ? 10 : w - 10,
        y: h * 0.72 + Math.random() * 60,
        vx: (fromLeft ? 1 : -1) * (90 + Math.random() * 240),
        vy: -(280 + Math.random() * 340),
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        color: colors[i % colors.length],
        w: 6 + Math.random() * 5,
        h: 4 + Math.random() * 4,
        life: 0,
        maxLife: 1.5,
      });
    }
  }

  private getPathLengthPx(node: EnergyNode): number {
    return Math.max(0, node.segments.length - 1) * this.cellSize;
  }

  private update(now: number): void {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (now < this.hitStopUntil) return;

    for (const node of this.levelData.nodes) {
      if (node.state === 'launching') {
        node.exitDistancePx += GAME_CONFIG.nodeLaunchSpeed * dt;
        const maxDist = this.getPathLengthPx(node) + this.boardSize + 60;
        if (node.exitDistancePx >= maxDist) {
          node.state = 'cleared';
          this.pulseDotsForNode(node);
          sound.playClear(this.streak + 1);
          this.onNodeCleared(node);
        }
      } else if (node.state === 'bouncing') {
        node.bounceProgress += (dt * 1000) / GAME_CONFIG.bounceBackMs;
        if (node.bounceProgress >= 1) {
          node.state = 'idle';
          node.bounceProgress = 0;
          node.exitDistancePx = 0;
        } else {
          const t = Math.sin(node.bounceProgress * Math.PI);
          node.exitDistancePx = (node.hitDistCells ?? 0.28) * this.cellSize * t;
        }
      }
    }

    for (let i = this.dotPulses.length - 1; i >= 0; i--) {
      this.dotPulses[i].life += dt;
      if (this.dotPulses[i].life >= 0.45) this.dotPulses.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life += dt;
      c.vy += 680 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vRot * dt;
      if (c.life >= c.maxLife) this.confetti.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      pop.y -= 34 * dt;
      if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
    }
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const skin = this.getSkin();
    const isLight = skin.id === 'cyber_slate';

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    if (now < this.shakeUntil) {
      const dx = (Math.random() - 0.5) * GAME_CONFIG.screenShakeIntensity * 2;
      const dy = (Math.random() - 0.5) * GAME_CONFIG.screenShakeIntensity * 2;
      ctx.translate(dx, dy);
    }

    // Apply zoom & pan centered on canvas
    ctx.translate(w / 2 + this.panX, h / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-w / 2, -h / 2);

    // Subtle Dot Grid (only on cells inside the level's shape mask)
    const g = this.levelData.gridSize;
    const baseDotRadius = Math.max(1.5, Math.min(3.2, this.cellSize * 0.08));
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        if (!this.levelData.shapeMask[r]?.[c]) continue;
        const cx = this.boardX + (c + 0.5) * this.cellSize;
        const cy = this.boardY + (r + 0.5) * this.cellSize;
        const pulse = this.dotPulses.find((dp) => dp.row === r && dp.col === c);
        const extraR = pulse ? Math.sin((pulse.life / 0.45) * Math.PI) * baseDotRadius * 1.4 : 0;
        ctx.fillStyle = pulse
          ? '#a5b4fc'
          : isLight
            ? '#d6dcf0'
            : 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.arc(cx, cy, baseDotRadius + extraR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Winding Arrows
    for (const node of this.levelData.nodes) {
      if (node.state === 'cleared') continue;
      this.drawArrowPath(ctx, node, isLight, now);
    }

    // 4-second Idle Hint Shimmer (tutorial Levels 1-2 only; L3+ requires thinking or Boosters)
    if (!this.isEnded && this.levelData.level <= 2 && now - this.lastInputTime >= 4000) {
      const hintNode = this.findHintNode();
      if (hintNode) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
        const headPos = this.getHeadCenter(hintNode);
        ctx.strokeStyle = `rgba(59, 91, 219, ${0.35 + pulse * 0.65})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(headPos.x, headPos.y, this.cellSize * (0.36 + pulse * 0.08), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Floating popups
    for (const pop of this.popups) {
      ctx.globalAlpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.fillStyle = pop.color;
      ctx.font = '800 14px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    // Victory Praise Banner + Confetti
    if (this.victoryBanner) {
      ctx.fillStyle = isLight ? '#1e293b' : '#f8fafc';
      ctx.font = '800 28px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.victoryBanner, w / 2, h * 0.44);
    }

    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.max(0, 1 - c.life / c.maxLife);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  private getSlitheredPoints(node: EnergyNode): Array<{ x: number; y: number }> {
    // Points ordered from tail -> ... -> head
    const basePts = [...node.segments].reverse().map((s) => ({
      x: this.boardX + (s.col + 0.5) * this.cellSize,
      y: this.boardY + (s.row + 0.5) * this.cellSize,
    }));

    const { dr, dc } = dirDelta(node.dir);
    const d = node.exitDistancePx;

    if (d <= 0) {
      return basePts;
    }

    // Extend head point forward along exit ray
    const headBase = basePts[basePts.length - 1];
    const extendedPts = [
      ...basePts,
      { x: headBase.x + dc * d, y: headBase.y + dr * d },
    ];

    // Trim `d` distance from the tail end so the whole arrow slithers along its own corners!
    let trim = d;
    while (trim > 0 && extendedPts.length >= 2) {
      const p0 = extendedPts[0];
      const p1 = extendedPts[1];
      const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (segLen <= trim + 0.01) {
        trim -= segLen;
        extendedPts.shift();
      } else {
        const ratio = trim / segLen;
        extendedPts[0] = {
          x: p0.x + (p1.x - p0.x) * ratio,
          y: p0.y + (p1.y - p0.y) * ratio,
        };
        trim = 0;
      }
    }

    return extendedPts;
  }

  private drawArrowPath(ctx: CanvasRenderingContext2D, node: EnergyNode, isLight: boolean, _now: number): void {
    const pts = this.getSlitheredPoints(node);
    if (pts.length === 0) return;

    const activeArrowId = monetization.getState().activeArrowColor;
    const arrowHex = GAME_CONFIG.arrowColors.find((c) => c.id === activeArrowId)?.hex ?? '#111827';
    let strokeColor = isLight ? arrowHex : '#e2e8f0';
    if (node.state === 'launching') {
      strokeColor = '#3b5bdb';
    } else if (node.failedWarning || node.state === 'bouncing') {
      strokeColor = '#ef4444';
    }

    const lineW = Math.max(2.4, Math.min(5, this.cellSize * 0.13));

    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const head = pts[pts.length - 1];
    const { dr, dc } = dirDelta(node.dir);
    const arrowLen = Math.max(7, Math.min(13, this.cellSize * 0.3));
    const arrowHalfW = Math.max(4.5, Math.min(8, this.cellSize * 0.19));

    // Draw full polyline cleanly through all corners to head center (zero diagonal kinks)
    if (pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }

    // Crisp triangular arrowhead extending cleanly from head center
    ctx.translate(head.x + dc * (arrowLen * 0.35), head.y + dr * (arrowLen * 0.35));
    if (node.dir === 'RIGHT') ctx.rotate(Math.PI / 2);
    else if (node.dir === 'DOWN') ctx.rotate(Math.PI);
    else if (node.dir === 'LEFT') ctx.rotate(-Math.PI / 2);

    ctx.beginPath();
    ctx.moveTo(0, -arrowLen * 0.55);
    ctx.lineTo(arrowHalfW, arrowLen * 0.45);
    ctx.lineTo(-arrowHalfW, arrowLen * 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private findHintNode(): EnergyNode | undefined {
    for (const node of this.levelData.nodes) {
      if (node.state !== 'idle') continue;
      const { dr, dc } = dirDelta(node.dir);
      let cr = node.row + dr;
      let cc = node.col + dc;
      let blocked = false;
      while (cr >= 0 && cr < this.levelData.gridSize && cc >= 0 && cc < this.levelData.gridSize) {
        if (this.getNodeAtCell(cr, cc, node.id)) {
          blocked = true;
          break;
        }
        cr += dr;
        cc += dc;
      }
      if (!blocked) return node;
    }
    return undefined;
  }
}
