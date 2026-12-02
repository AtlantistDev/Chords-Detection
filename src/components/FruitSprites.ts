export interface FruitSpriteSet {
  name: string;
  juiceColor: string;
  radius: number;
  whole: HTMLImageElement;
  leftHalf: HTMLImageElement;
  rightHalf: HTMLImageElement;
}

interface RawFruitSvg {
  name: string;
  juiceColor: string;
  radius: number;
  wholeSvg: string;
  leftHalfSvg: string;
  rightHalfSvg: string;
}

function wrapSvg(inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">${inner}</svg>`;
}

function createHalfClippedSvg(innerHalf: string, side: "left" | "right"): string {
  const clipX = side === "left" ? 0 : 60;
  return wrapSvg(`
    <defs>
      <clipPath id="halfClip">
        <rect x="${clipX}" y="0" width="60" height="120" />
      </clipPath>
    </defs>
    <g clip-path="url(#halfClip)">
      ${innerHalf}
    </g>
  `);
}

const RAW_FRUIT_SVGS: RawFruitSvg[] = [
  // 1. Semangka
  {
    name: "Semangka",
    juiceColor: "#EF4444",
    radius: 44,
    wholeSvg: wrapSvg(`
      <circle cx="60" cy="60" r="46" fill="#166534" stroke="#052E16" stroke-width="3"/>
      <path d="M36 20 Q46 60 36 100" fill="none" stroke="#4ADE80" stroke-width="6" stroke-linecap="round" opacity="0.65"/>
      <path d="M60 15 Q68 60 60 105" fill="none" stroke="#4ADE80" stroke-width="7" stroke-linecap="round" opacity="0.7"/>
      <path d="M84 20 Q76 60 84 100" fill="none" stroke="#4ADE80" stroke-width="6" stroke-linecap="round" opacity="0.65"/>
      <ellipse cx="44" cy="36" rx="14" ry="7" transform="rotate(-25 44 36)" fill="rgba(255,255,255,0.28)"/>
      <path d="M58 14 C60 6 66 5 70 9" fill="none" stroke="#3F6212" stroke-width="4" stroke-linecap="round"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="46" fill="#166534" stroke="#052E16" stroke-width="3"/>
      <circle cx="60" cy="60" r="40" fill="#DCFCE7"/>
      <circle cx="60" cy="60" r="35" fill="#EF4444"/>
      <ellipse cx="42" cy="46" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="38" cy="66" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="50" cy="78" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="50" cy="38" rx="2.5" ry="4" fill="#1C1917"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="46" fill="#166534" stroke="#052E16" stroke-width="3"/>
      <circle cx="60" cy="60" r="40" fill="#DCFCE7"/>
      <circle cx="60" cy="60" r="35" fill="#EF4444"/>
      <ellipse cx="78" cy="46" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="82" cy="66" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="70" cy="78" rx="2.5" ry="4" fill="#1C1917"/>
      <ellipse cx="70" cy="38" rx="2.5" ry="4" fill="#1C1917"/>
    `,
      "right"
    ),
  },

  // 2. Jeruk
  {
    name: "Jeruk",
    juiceColor: "#FB923C",
    radius: 39,
    wholeSvg: wrapSvg(`
      <circle cx="60" cy="62" r="42" fill="#EA580C" stroke="#9A3412" stroke-width="3"/>
      <circle cx="60" cy="62" r="38" fill="#F97316"/>
      <ellipse cx="44" cy="42" rx="13" ry="6" transform="rotate(-28 44 42)" fill="rgba(255,255,255,0.34)"/>
      <circle cx="72" cy="48" r="1.8" fill="#C2410C" opacity="0.5"/>
      <circle cx="78" cy="66" r="1.8" fill="#C2410C" opacity="0.5"/>
      <circle cx="46" cy="78" r="1.8" fill="#C2410C" opacity="0.5"/>
      <path d="M60 20 C62 12 72 10 78 16 C72 22 65 22 60 20 Z" fill="#16A34A" stroke="#14532D" stroke-width="1.5"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="42" fill="#EA580C" stroke="#9A3412" stroke-width="3"/>
      <circle cx="60" cy="60" r="37" fill="#FFF7ED"/>
      <circle cx="60" cy="60" r="33" fill="#FB923C"/>
      <line x1="60" y1="26" x2="60" y2="94" stroke="#FFF7ED" stroke-width="3"/>
      <line x1="26" y1="60" x2="94" y2="60" stroke="#FFF7ED" stroke-width="3"/>
      <line x1="36" y1="36" x2="84" y2="84" stroke="#FFF7ED" stroke-width="2.6"/>
      <line x1="36" y1="84" x2="84" y2="36" stroke="#FFF7ED" stroke-width="2.6"/>
      <circle cx="60" cy="60" r="5" fill="#FFF7ED"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="42" fill="#EA580C" stroke="#9A3412" stroke-width="3"/>
      <circle cx="60" cy="60" r="37" fill="#FFF7ED"/>
      <circle cx="60" cy="60" r="33" fill="#FB923C"/>
      <line x1="60" y1="26" x2="60" y2="94" stroke="#FFF7ED" stroke-width="3"/>
      <line x1="26" y1="60" x2="94" y2="60" stroke="#FFF7ED" stroke-width="3"/>
      <line x1="36" y1="36" x2="84" y2="84" stroke="#FFF7ED" stroke-width="2.6"/>
      <line x1="36" y1="84" x2="84" y2="36" stroke="#FFF7ED" stroke-width="2.6"/>
      <circle cx="60" cy="60" r="5" fill="#FFF7ED"/>
    `,
      "right"
    ),
  },

  // 3. Apel Merah
  {
    name: "Apel",
    juiceColor: "#FCA5A5",
    radius: 38,
    wholeSvg: wrapSvg(`
      <path d="M60 30 C44 20 20 30 22 60 C24 88 42 104 56 100 C60 99 60 99 64 100 C78 104 96 88 98 60 C100 30 76 20 60 30 Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="3"/>
      <ellipse cx="41" cy="46" rx="10" ry="18" transform="rotate(-18 41 46)" fill="rgba(255,255,255,0.24)"/>
      <path d="M60 30 C60 18 65 12 70 11" fill="none" stroke="#5C3A21" stroke-width="4" stroke-linecap="round"/>
      <path d="M62 22 C70 12 84 14 86 24 C76 28 68 26 62 22 Z" fill="#22C55E" stroke="#14532D" stroke-width="1.5"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <path d="M60 30 C44 20 20 30 22 60 C24 88 42 104 56 100 L60 98 L64 100 C78 104 96 88 98 60 C100 30 76 20 60 30 Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="3"/>
      <path d="M60 35 C46 27 28 35 29 60 C30 82 44 95 57 93 L60 91 L63 93 C76 95 90 82 91 60 C92 35 74 27 60 35 Z" fill="#FEF3C7"/>
      <ellipse cx="53" cy="61" rx="3" ry="5" fill="#451A03"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <path d="M60 30 C44 20 20 30 22 60 C24 88 42 104 56 100 L60 98 L64 100 C78 104 96 88 98 60 C100 30 76 20 60 30 Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="3"/>
      <path d="M60 35 C46 27 28 35 29 60 C30 82 44 95 57 93 L60 91 L63 93 C76 95 90 82 91 60 C92 35 74 27 60 35 Z" fill="#FEF3C7"/>
      <ellipse cx="67" cy="61" rx="3" ry="5" fill="#451A03"/>
    `,
      "right"
    ),
  },

  // 4. Kiwi
  {
    name: "Kiwi",
    juiceColor: "#84CC16",
    radius: 36,
    wholeSvg: wrapSvg(`
      <ellipse cx="60" cy="60" rx="41" ry="37" fill="#784B2A" stroke="#451A03" stroke-width="3"/>
      <ellipse cx="60" cy="60" rx="36" ry="32" fill="#92582F"/>
      <ellipse cx="44" cy="44" rx="12" ry="6" transform="rotate(-20 44 44)" fill="rgba(255,255,255,0.2)"/>
      <circle cx="72" cy="52" r="1.5" fill="#451A03" opacity="0.45"/>
      <circle cx="48" cy="72" r="1.5" fill="#451A03" opacity="0.45"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="39" fill="#784B2A" stroke="#451A03" stroke-width="3"/>
      <circle cx="60" cy="60" r="34" fill="#84CC16"/>
      <circle cx="60" cy="60" r="13" fill="#ECFCCB"/>
      <circle cx="42" cy="48" r="2" fill="#1C1917"/>
      <circle cx="39" cy="60" r="2" fill="#1C1917"/>
      <circle cx="42" cy="72" r="2" fill="#1C1917"/>
      <circle cx="51" cy="79" r="2" fill="#1C1917"/>
      <circle cx="51" cy="41" r="2" fill="#1C1917"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="39" fill="#784B2A" stroke="#451A03" stroke-width="3"/>
      <circle cx="60" cy="60" r="34" fill="#84CC16"/>
      <circle cx="60" cy="60" r="13" fill="#ECFCCB"/>
      <circle cx="78" cy="48" r="2" fill="#1C1917"/>
      <circle cx="81" cy="60" r="2" fill="#1C1917"/>
      <circle cx="78" cy="72" r="2" fill="#1C1917"/>
      <circle cx="69" cy="79" r="2" fill="#1C1917"/>
      <circle cx="69" cy="41" r="2" fill="#1C1917"/>
    `,
      "right"
    ),
  },

  // 5. Stroberi
  {
    name: "Stroberi",
    juiceColor: "#F43F5E",
    radius: 37,
    wholeSvg: wrapSvg(`
      <path d="M60 102 C38 96 22 66 26 44 C29 28 45 24 60 28 C75 24 91 28 94 44 C98 66 82 96 60 102 Z" fill="#E11D48" stroke="#881337" stroke-width="3"/>
      <path d="M40 28 L52 16 L60 26 L68 16 L80 28 L66 32 L60 28 L54 32 Z" fill="#16A34A" stroke="#14532D" stroke-width="1.5"/>
      <circle cx="44" cy="52" r="2" fill="#FDE047"/>
      <circle cx="60" cy="48" r="2" fill="#FDE047"/>
      <circle cx="76" cy="52" r="2" fill="#FDE047"/>
      <circle cx="50" cy="70" r="2" fill="#FDE047"/>
      <circle cx="70" cy="70" r="2" fill="#FDE047"/>
      <circle cx="60" cy="86" r="2" fill="#FDE047"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <path d="M60 102 C38 96 22 66 26 44 C29 28 45 24 60 28 C75 24 91 28 94 44 C98 66 82 96 60 102 Z" fill="#E11D48" stroke="#881337" stroke-width="3"/>
      <path d="M60 93 C44 88 32 65 35 47 C37 36 48 33 60 36 C72 33 83 36 85 47 C88 65 76 88 60 93 Z" fill="#FDA4AF"/>
      <path d="M60 80 C54 76 49 62 51 50 C53 43 67 43 69 50 C71 62 66 76 60 80 Z" fill="#FFF1F2"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <path d="M60 102 C38 96 22 66 26 44 C29 28 45 24 60 28 C75 24 91 28 94 44 C98 66 82 96 60 102 Z" fill="#E11D48" stroke="#881337" stroke-width="3"/>
      <path d="M60 93 C44 88 32 65 35 47 C37 36 48 33 60 36 C72 33 83 36 85 47 C88 65 76 88 60 93 Z" fill="#FDA4AF"/>
      <path d="M60 80 C54 76 49 62 51 50 C53 43 67 43 69 50 C71 62 66 76 60 80 Z" fill="#FFF1F2"/>
    `,
      "right"
    ),
  },

  // 6. Lemon
  {
    name: "Lemon",
    juiceColor: "#FACC15",
    radius: 37,
    wholeSvg: wrapSvg(`
      <path d="M18 60 C24 34 46 24 60 24 C74 24 96 34 102 60 C96 86 74 96 60 96 C46 96 24 86 18 60 Z" fill="#EAB308" stroke="#854D0E" stroke-width="3"/>
      <ellipse cx="46" cy="44" rx="14" ry="6" transform="rotate(-18 46 44)" fill="rgba(255,255,255,0.4)"/>
    `),
    leftHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="39" fill="#EAB308" stroke="#854D0E" stroke-width="3"/>
      <circle cx="60" cy="60" r="34" fill="#FEFCE8"/>
      <circle cx="60" cy="60" r="30" fill="#FDE047"/>
      <line x1="60" y1="28" x2="60" y2="92" stroke="#FEFCE8" stroke-width="3"/>
      <line x1="28" y1="60" x2="92" y2="60" stroke="#FEFCE8" stroke-width="3"/>
      <line x1="38" y1="38" x2="82" y2="82" stroke="#FEFCE8" stroke-width="2.4"/>
      <line x1="38" y1="82" x2="82" y2="38" stroke="#FEFCE8" stroke-width="2.4"/>
    `,
      "left"
    ),
    rightHalfSvg: createHalfClippedSvg(
      `
      <circle cx="60" cy="60" r="39" fill="#EAB308" stroke="#854D0E" stroke-width="3"/>
      <circle cx="60" cy="60" r="34" fill="#FEFCE8"/>
      <circle cx="60" cy="60" r="30" fill="#FDE047"/>
      <line x1="60" y1="28" x2="60" y2="92" stroke="#FEFCE8" stroke-width="3"/>
      <line x1="28" y1="60" x2="92" y2="60" stroke="#FEFCE8" stroke-width="3"/>
      <line x1="38" y1="38" x2="82" y2="82" stroke="#FEFCE8" stroke-width="2.4"/>
      <line x1="38" y1="82" x2="82" y2="38" stroke="#FEFCE8" stroke-width="2.4"/>
    `,
      "right"
    ),
  },
];

function svgToImage(svg: string): HTMLImageElement {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return img;
}

export function createFruitSpriteLibrary(): FruitSpriteSet[] {
  if (typeof window === "undefined") return [];
  return RAW_FRUIT_SVGS.map((item) => ({
    name: item.name,
    juiceColor: item.juiceColor,
    radius: item.radius,
    whole: svgToImage(item.wholeSvg),
    leftHalf: svgToImage(item.leftHalfSvg),
    rightHalf: svgToImage(item.rightHalfSvg),
  }));
}

