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
  failedWarning: boolean; // turns red after a wrong collision tap
  // Runtime animation state
  exitDistancePx: number; // how far head has slithered out along exit ray
  bounceProgress: number;
  hitDistCells?: number;
  state: 'idle' | 'launching' | 'bouncing' | 'cleared';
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
  shapeMask: boolean[][];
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

function buildShapeMask(level: number, gridSize: number): boolean[][] {
  const mask: boolean[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(true));
  if (level <= 3 || gridSize < 6) return mask;

  const shapes = ['diamond', 'hourglass', 'cross', 'frame', 'butterfly', 'square'] as const;
  const shape = shapes[(level - 4) % shapes.length];
  if (shape === 'square') return mask;

  const mid = (gridSize - 1) / 2;
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const dr = Math.abs(r - mid);
      const dc = Math.abs(c - mid);
      if (shape === 'diamond') {
        mask[r][c] = dr + dc <= mid + 0.6;
      } else if (shape === 'hourglass') {
        mask[r][c] = dc <= dr + 1.1;
      } else if (shape === 'cross') {
        mask[r][c] = dr <= mid * 0.45 || dc <= mid * 0.45;
      } else if (shape === 'frame') {
        const inner = dr <= mid * 0.35 && dc <= mid * 0.35;
        mask[r][c] = !inner;
      } else if (shape === 'butterfly') {
        // Tapered center waist, wide wings
        mask[r][c] = dc >= 0.5 || dr <= mid * 0.45;
      }
    }
  }
  return mask;
}

export function generateLevel(level: number): LevelData {
  const isBoss = level % 5 === 0;
  // Aggressive grid scaling so players hit real brain-teasing density fast
  const gridSize =
    level <= 2 ? 4 :
    level <= 4 ? 6 :
    level <= 9 ? 8 :
    level <= 19 ? 10 :
    level <= 45 ? 12 : 14;

  const shapeMask = buildShapeMask(level, gridSize);
  const allColors: NodeColor[] = ['cyan', 'magenta', 'amber', 'emerald'];
  const rng = createRng(level * 9973 + 1337);

  const occupied = new Set<string>();
  const isCellValid = (r: number, c: number): boolean =>
    r >= 0 && r < gridSize && c >= 0 && c < gridSize && shapeMask[r][c];
  const nodes: EnergyNode[] = [];
  const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

  const getRayCells = (r: number, c: number, dir: Direction): Set<string> => {
    const ray = new Set<string>();
    const { dr, dc } = dirDelta(dir);
    let cr = r + dr;
    let cc = c + dc;
    while (cr >= 0 && cr < gridSize && cc >= 0 && cc < gridSize) {
      ray.add(`${cr},${cc}`);
      cr += dr;
      cc += dc;
    }
    return ray;
  };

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

  const maxSnakeLen = level <= 2 ? 3 : level <= 4 ? 6 : level <= 10 ? 9 : 13;
  const minSnakeLen = level <= 2 ? 2 : 3;

  // Track cells lying on already-placed nodes' exit rays so new tails actively block them!
  const existingExitRays = new Set<string>();

  let nextId = 1;
  // Multiple dense passes so almost every cell on the board is packed with interlocking arrows
  for (let pass = 0; pass < 5; pass++) {
    const allCells: GridCell[] = [];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        if (isCellValid(r, c) && !occupied.has(`${r},${c}`)) allCells.push({ row: r, col: c });
      }
    }
    // Prefer placing heads on cells that block existing rays for deeper dependency chains
    allCells.sort((a, b) => {
      const aBlock = existingExitRays.has(`${a.row},${a.col}`) ? 1 : 0;
      const bBlock = existingExitRays.has(`${b.row},${b.col}`) ? 1 : 0;
      if (aBlock !== bBlock && rng() < 0.75) return bBlock - aBlock;
      return rng() - 0.5;
    });

    for (const cell of allCells) {
      if (occupied.has(`${cell.row},${cell.col}`)) continue;

      const shuffledDirs = [...dirs].sort(() => rng() - 0.5);
      let chosenDir: Direction | null = null;
      for (const d of shuffledDirs) {
        if (!isRayClear(cell.row, cell.col, d)) continue;
        // Require the cell directly behind the head to be free so the arrow neck enters straight!
        const { dr, dc } = dirDelta(d);
        const neckR = cell.row - dr;
        const neckC = cell.col - dc;
        if (
          isCellValid(neckR, neckC) &&
          !occupied.has(`${neckR},${neckC}`)
        ) {
          chosenDir = d;
          break;
        }
      }
      if (!chosenDir) continue;

      // Never allow own tail to grow onto its own head's exit ray!
      const forbiddenRay = getRayCells(cell.row, cell.col, chosenDir);
      const { dr: hDr, dc: hDc } = dirDelta(chosenDir);
      const neckCell = { row: cell.row - hDr, col: cell.col - hDc };
      const segments: GridCell[] = [{ row: cell.row, col: cell.col }, neckCell];
      occupied.add(`${cell.row},${cell.col}`);
      occupied.add(`${neckCell.row},${neckCell.col}`);

      const desiredLen =
        pass >= 2
          ? 2
          : minSnakeLen + Math.floor(rng() * (maxSnakeLen - minSnakeLen + 1));

      let curR = neckCell.row;
      let curC = neckCell.col;
      let prevDir: Direction | null = chosenDir;

      for (let step = 2; step < desiredLen; step++) {
        const candidates = dirs
          .map((d) => {
            const { dr, dc } = dirDelta(d);
            return { row: curR + dr, col: curC + dc, d };
          })
          .filter(
            (pt) =>
              isCellValid(pt.row, pt.col) &&
              !occupied.has(`${pt.row},${pt.col}`) &&
              !forbiddenRay.has(`${pt.row},${pt.col}`)
          );

        if (candidates.length === 0) break;

        // Strongly favor cells that block earlier arrows' exit rays + turns for dense maze tangles
        candidates.sort((a, b) => {
          const aBlocks = existingExitRays.has(`${a.row},${a.col}`) ? 2 : 0;
          const bBlocks = existingExitRays.has(`${b.row},${b.col}`) ? 2 : 0;
          const aTurn = prevDir && a.d !== prevDir ? 1 : 0;
          const bTurn = prevDir && b.d !== prevDir ? 1 : 0;
          const scoreDiff = (bBlocks + bTurn) - (aBlocks + aTurn);
          if (scoreDiff !== 0 && rng() < 0.8) return scoreDiff;
          return rng() - 0.5;
        });

        const pick = candidates[0];
        segments.push({ row: pick.row, col: pick.col });
        occupied.add(`${pick.row},${pick.col}`);
        curR = pick.row;
        curC = pick.col;
        prevDir = pick.d;
      }

      // If we only got a 1-cell stub on early passes, undo unless late pass
      if (segments.length < 2) {
        occupied.delete(`${cell.row},${cell.col}`);
        continue;
      }

      for (const rayKey of forbiddenRay) {
        existingExitRays.add(rayKey);
      }

      nodes.push({
        id: nextId++,
        row: cell.row,
        col: cell.col,
        segments,
        dir: chosenDir,
        color: allColors[nextId % allColors.length],
        iceHits: 0,
        failedWarning: false,
        exitDistancePx: 0,
        bounceProgress: 0,
        state: 'idle',
      });
    }
  }

  return {
    level,
    gridSize,
    isBoss,
    shapeMask,
    nodes,
    ports: [],
    rotators: [],
  };
}
