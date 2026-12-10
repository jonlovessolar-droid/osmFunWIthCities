import { BubbleNode, BubblePalette, CityRecord } from '../models/osm.models';

export const NEON_BLUE_PALETTE: BubblePalette[] = [
  { hi: '#e0fbff', mid: '#00e5ff', lo: '#035388', border: '#67f3ff', glow: 'rgba(0, 229, 255, 0.58)' },
  { hi: '#d8f3ff', mid: '#00b8ff', lo: '#0b3b8c', border: '#5cd6ff', glow: 'rgba(0, 184, 255, 0.56)' },
  { hi: '#ccfbf1', mid: '#14f1d9', lo: '#0b5269', border: '#5eead4', glow: 'rgba(20, 241, 217, 0.52)' },
  { hi: '#dbeafe', mid: '#3b82f6', lo: '#172554', border: '#93c5fd', glow: 'rgba(59, 130, 246, 0.58)' },
  { hi: '#e0f2fe', mid: '#38bdf8', lo: '#0c4a6e', border: '#7dd3fc', glow: 'rgba(56, 189, 248, 0.55)' },
  { hi: '#e0e7ff', mid: '#6366f1', lo: '#1e1b4b', border: '#a5b4fc', glow: 'rgba(99, 102, 241, 0.55)' },
  { hi: '#cffafe', mid: '#06b6d4', lo: '#164e63', border: '#67e8f9', glow: 'rgba(6, 182, 212, 0.54)' },
  { hi: '#dbeafe', mid: '#1d7bff', lo: '#0a2a6e', border: '#60a5fa', glow: 'rgba(29, 123, 255, 0.6)' },
  { hi: '#f0f9ff', mid: '#0ea5e9', lo: '#082f49', border: '#7dd3fc', glow: 'rgba(14, 165, 233, 0.55)' },
  { hi: '#e0e7ff', mid: '#4f7cff', lo: '#162456', border: '#8fb0ff', glow: 'rgba(79, 124, 255, 0.55)' },
  { hi: '#ecfeff', mid: '#22d3ee', lo: '#0e4f68', border: '#a5f3fc', glow: 'rgba(34, 211, 238, 0.56)' },
  { hi: '#dbeafe', mid: '#2563eb', lo: '#0f1e4f', border: '#93c5fd', glow: 'rgba(37, 99, 235, 0.56)' },
];

export function computeBubbleLayout(
  cities: CityRecord[],
  containerWidth: number
): { nodes: BubbleNode[]; height: number } {
  const count = cities.length;
  if (!count) return { nodes: [], height: 420 };

  const isCompact = containerWidth < 680;
  const minPop = cities[cities.length - 1].population || 1;
  const maxPop = cities[0].population || 1;

  let minR: number;
  let maxR: number;
  let pad: number;
  let spiralStep: number;

  if (count <= 25) {
    minR = isCompact ? 34 : 44;
    maxR = isCompact ? 62 : 80;
    pad = 6;
    spiralStep = 46;
  } else if (count <= 50) {
    minR = isCompact ? 27 : 34;
    maxR = isCompact ? 54 : 68;
    pad = 6;
    spiralStep = 38;
  } else if (count <= 100) {
    minR = isCompact ? 22 : 27;
    maxR = isCompact ? 46 : 58;
    pad = 5;
    spiralStep = 31;
  } else {
    minR = isCompact ? 17 : 21;
    maxR = isCompact ? 40 : 52;
    pad = 4;
    spiralStep = 25;
  }

  const rawNodes = cities.map((city, idx) => {
    const ratio =
      maxPop === minPop
        ? 0.5
        : (Math.sqrt(city.population) - Math.sqrt(minPop)) /
          (Math.sqrt(maxPop) - Math.sqrt(minPop));
    const r = minR + ratio * (maxR - minR);

    const goldenAngle = 2.399963229728653;
    const angle = idx * goldenAngle;
    const dist = idx === 0 ? 0 : Math.sqrt(idx) * spiralStep;
    return {
      city,
      idx,
      r,
      x: Math.cos(angle) * dist * 1.48,
      y: Math.sin(angle) * dist * 0.72,
    };
  });

  const aspectX = isCompact ? 1.05 : 1.85;
  const iterations = count > 100 ? 90 : count > 50 ? 110 : 135;

  for (let iter = 0; iter < iterations; iter++) {
    const pull = 0.036;
    for (let i = 0; i < rawNodes.length; i++) {
      rawNodes[i].x -= (rawNodes[i].x / aspectX) * pull;
      rawNodes[i].y -= rawNodes[i].y * pull * 1.4;
    }

    for (let i = 0; i < rawNodes.length; i++) {
      const a = rawNodes[i];
      for (let j = i + 1; j < rawNodes.length; j++) {
        const b = rawNodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r + pad;

        if (dist < minDist) {
          if (dist < 0.001) {
            dx = 1;
            dy = 0;
            dist = 1;
          }
          const overlap = (minDist - dist) * 0.52;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * overlap;
          a.y -= uy * overlap;
          b.x += ux * overlap;
          b.y += uy * overlap;
        }
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of rawNodes) {
    minX = Math.min(minX, n.x - n.r);
    maxX = Math.max(maxX, n.x + n.r);
    minY = Math.min(minY, n.y - n.r);
    maxY = Math.max(maxY, n.y + n.r);
  }

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);
  const margin = 22;
  const availW = Math.max(280, containerWidth - margin * 2);
  const scale = rawW > availW ? availW / rawW : 1;

  const scaledW = rawW * scale;
  const scaledH = rawH * scale;
  const offsetX = (containerWidth - scaledW) / 2 - minX * scale;
  const offsetY = margin - minY * scale;

  const nodes: BubbleNode[] = rawNodes.map((n) => {
    const x = n.x * scale + offsetX;
    const y = n.y * scale + offsetY;
    const r = n.r * scale;
    return {
      city: n.city,
      idx: n.idx,
      x,
      y,
      r,
      diameter: Math.round(r * 2),
      nameSize: Math.max(8.5, Math.min(15.5, r * 0.27)),
      popSize: Math.max(8.5, Math.min(12, r * 0.19)),
      palette: NEON_BLUE_PALETTE[n.idx % NEON_BLUE_PALETTE.length],
    };
  });

  return {
    nodes,
    height: Math.max(380, Math.ceil(scaledH + margin * 2)),
  };
}
