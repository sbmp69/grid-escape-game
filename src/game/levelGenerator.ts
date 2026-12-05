import { Direction, NodeColor } from '../config/gameConfig';

export interface GridCell {
  row: number;
  col: number;
}

export interface EnergyNode {
  id: number;
  row: number; // head row
  col: number; // head col
  segments: GridCell[]; // segments[0] = head, segments[1..] = winding tail
  dir: Direction;
  color: NodeColor;
  iceHits: number; // 0 = unlocked, 1-2 = encased in ice
  // Runtime animation state
  offsetX: number;
  offsetY: number;
  vx: number;
  vy: number;
  state: 'idle' | 'launching' | 'bouncing' | 'cleared';
  bounceProgress: number;
  hitDistCells?: number;
}

export interface ExitPort {
  side: 'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT';
  index: number;
  color: NodeColor;
  pulse: number;
}

export interface RotatorTile {
  row: number;
  col: number;
}

export interface LevelData {
  level: number;
  gridSize: number;
  isBoss: boolean;
  nodes: EnergyNode[];
  ports: ExitPort[];
  rotators: RotatorTile[];
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rotateDirCW(dir: Direction): Direction {
  switch (dir) {
    case 'UP':
      return 'RIGHT';
    case 'RIGHT':
      return 'DOWN';
    case 'DOWN':
      return 'LEFT';
    case 'LEFT':
      return 'UP';
  }
}

export function dirDelta(dir: Direction): { dr: number; dc: number } {
  switch (dir) {
    case 'UP':
      return { dr: -1, dc: 0 };
    case 'DOWN':
      return { dr: 1, dc: 0 };
    case 'LEFT':
      return { dr: 0, dc: -1 };
    case 'RIGHT':
      return { dr: 0, dc: 1 };
  }
}

export function generateLevel(level: number): LevelData {
  const isBoss = level % 5 === 0;
  const gridSize =
    level <= 5 ? 5 :
    level <= 20 ? 6 :
    level <= 50 ? 7 :
    level <= 150 ? 8 :
    level <= 400 ? 9 : 10;
  const allColors: NodeColor[] = ['cyan', 'magenta', 'amber', 'emerald'];
  const colorCount = isBoss || level >= 8 ? 4 : level >= 3 ? 3 : 2;
  const activeColors = allColors.slice(0, colorCount);

  const rng = createRng(level * 9973 + 1337);

  // Assign Exit Ports along all 4 sides
  const ports: ExitPort[] = [];
  const sideColorMap: Record<string, NodeColor[]> = {
    TOP: [],
    BOTTOM: [],
    LEFT: [],
    RIGHT: [],
  };

  const sides: Array<'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT'> = ['TOP', 'BOTTOM', 'LEFT', 'RIGHT'];
  for (const side of sides) {
    for (let i = 0; i < gridSize; i++) {
      const color = activeColors[(i + sides.indexOf(side) + Math.floor(rng() * colorCount)) % colorCount];
      sideColorMap[side].push(color);
      ports.push({ side, index: i, color, pulse: 0 });
    }
  }

  const occupied = new Set<string>();
  const nodes: EnergyNode[] = [];
  const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

  const isRayClear = (r: number, c: number, dir: Direction): boolean => {
    const { dr, dc } = dirDelta(dir);
    let cr = r + dr;
    let cc = c + dc;
    while (cr >= 0 && cr < gridSize && cc >= 0 && cc < gridSize) {
      if (occupied.has(`${cr},${cc}`)) return false;
      cr += dr;
      cc += dc;
    }
    return true;
  };

  const getPortColor = (r: number, c: number, dir: Direction): NodeColor => {
    if (dir === 'UP') return sideColorMap.TOP[c];
    if (dir === 'DOWN') return sideColorMap.BOTTOM[c];
    if (dir === 'LEFT') return sideColorMap.LEFT[r];
    return sideColorMap.RIGHT[r];
  };

  const targetFillRatio = isBoss ? 0.72 : Math.min(0.7, 0.48 + level * 0.008);
  const targetCells = Math.floor(gridSize * gridSize * targetFillRatio);
  const maxSnakeLen = level <= 5 ? 3 : level <= 15 ? 4 : 6;

  let attempts = 0;
  let nextId = 1;
  while (occupied.size < targetCells && attempts < 500) {
    attempts++;
    const r = Math.floor(rng() * gridSize);
    const c = Math.floor(rng() * gridSize);
    if (occupied.has(`${r},${c}`)) continue;

    const shuffledDirs = [...dirs].sort(() => rng() - 0.5);
    let chosenDir: Direction | null = null;
    for (const d of shuffledDirs) {
      if (isRayClear(r, c, d)) {
        chosenDir = d;
        break;
      }
    }
    if (!chosenDir) continue;

    // Grow a winding tail from (r, c)
    const segments: GridCell[] = [{ row: r, col: c }];
    occupied.add(`${r},${c}`);
    const desiredLen = 2 + Math.floor(rng() * (maxSnakeLen - 1));

    let curR = r;
    let curC = c;
    for (let step = 1; step < desiredLen; step++) {
      const neighbors = dirs
        .map((d) => {
          const { dr, dc } = dirDelta(d);
          return { row: curR + dr, col: curC + dc };
        })
        .filter(
          (pt) =>
            pt.row >= 0 &&
            pt.row < gridSize &&
            pt.col >= 0 &&
            pt.col < gridSize &&
            !occupied.has(`${pt.row},${pt.col}`)
        );

      if (neighbors.length === 0) break;
      const pick = neighbors[Math.floor(rng() * neighbors.length)];
      segments.push(pick);
      occupied.add(`${pick.row},${pick.col}`);
      curR = pick.row;
      curC = pick.col;
    }

    nodes.push({
      id: nextId++,
      row: r,
      col: c,
      segments,
      dir: chosenDir,
      color: getPortColor(r, c, chosenDir),
      iceHits: 0,
      offsetX: 0,
      offsetY: 0,
      vx: 0,
      vy: 0,
      state: 'idle',
      bounceProgress: 0,
    });
  }

  // Add Ice/Locked nodes from Level 6+
  if (level >= 6 && nodes.length > 4) {
    const iceCount = Math.min(Math.floor(level / 4), 4);
    for (let i = 0; i < iceCount; i++) {
      const idx = Math.floor(rng() * Math.max(1, nodes.length - 2));
      if (nodes[idx].iceHits === 0) {
        nodes[idx].iceHits = 2;
      }
    }
  }

  // Add Splitter/Rotator floor tiles from Level 12+
  const rotators: RotatorTile[] = [];
  if (level >= 12) {
    const rotCount = Math.min(2 + Math.floor((level - 12) / 5), 4);
    for (let i = 0; i < rotCount; i++) {
      const r = Math.floor(rng() * gridSize);
      const c = Math.floor(rng() * gridSize);
      if (!rotators.some((rt) => rt.row === r && rt.col === c)) {
        rotators.push({ row: r, col: c });
      }
    }
  }

  return {
    level,
    gridSize,
    isBoss,
    nodes,
    ports,
    rotators,
  };
}
