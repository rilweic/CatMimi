import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = join(__dirname, '..', 'public', 'packs');

const W = 420;
const H = 300;
const SHIFT_X = 30; // centers the cat cleanly in 420x300 so two cats fit side-by-side during High-Five!

const CAT_SPECS = [
  {
    id: 'siamese',
    name: '煤球（暹罗）',
    description: '蓝眼睛软萌小暹罗，戳一下会害羞冒爱心',
    outline: '#3B2F2A',
    furBody: '#EFE1CE',
    furBodyShadow: '#E3D1BA',
    furBelly: '#F6ECE0',
    pointDark: '#47342B',
    pointMid: '#7D6050',
    earOuter: '#44322A',
    earInner: '#8F6A62',
    tailColor: '#44322A',
    pawTip: '#47342B',
    pawUpper: '#EFE1CE',
    noseColor: '#F6D6CE',
    blush: '#FF9AA8',
    eyeSclera: '#66D0FF',
    pupilColor: '#1C1715',
    eyelidColor: '#5B4338',
    kbAccent: '#F0AE4A',
    style: 'siamese',
  },
  {
    id: 'orange-tabby',
    name: '橘座（橘白）',
    description: '圆滚滚的元气大橘猫，戳一下会眯眼吐舌大笑',
    outline: '#3F2D22',
    furBody: '#F4A657',
    furBodyShadow: '#E48D3C',
    furBelly: '#FFF6EA',
    pointDark: '#D1702A',
    pointMid: '#E89143',
    earOuter: '#F4A657',
    earInner: '#F9B7B2',
    tailColor: '#EB9645',
    pawTip: '#FFF7EE',
    pawUpper: '#F4A657',
    noseColor: '#F48B9D',
    blush: '#FF8FA0',
    eyeSclera: '#FFFDF5',
    pupilColor: '#2B1F19',
    eyelidColor: '#E59446',
    kbAccent: '#F08A5D',
    style: 'tabby',
  },
  {
    id: 'tuxedo',
    name: '黑煤（小黑猫）',
    description: '顶着金黄大眼珠的小黑猫，戳一下会呆萌懵圈',
    outline: '#1D1E24',
    furBody: '#32343D',
    furBodyShadow: '#25272F',
    furBelly: '#3C3F4A',
    pointDark: '#1E2027',
    pointMid: '#2D2F38',
    earOuter: '#2A2C35',
    earInner: '#8C6878',
    tailColor: '#2A2C35',
    pawTip: '#F7F7FA',
    pawUpper: '#32343D',
    noseColor: '#F39BAE',
    blush: '#FF8AA8',
    eyeSclera: '#FFD65A',
    pupilColor: '#17171B',
    eyelidColor: '#2B2D36',
    kbAccent: '#6EC5B8',
    style: 'black',
  },
];

function svgWrap(inner, width = W, height = H, shift = true) {
  const body =
    shift && width === W && height === H
      ? `<g transform="translate(${SHIFT_X}, 0)">\n${inner}\n</g>`
      : inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">\n${body}\n</svg>\n`;
}

function buildBodyDefs(c) {
  return `
  <defs>
    <linearGradient id="bodyGrad" x1="192" y1="115" x2="192" y2="236" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.furBody}"/>
      <stop offset="82%" stop-color="${c.furBody}"/>
      <stop offset="100%" stop-color="${c.furBodyShadow}"/>
    </linearGradient>
    <linearGradient id="hindPawGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c.furBody}"/>
      <stop offset="55%" stop-color="${c.pointMid}"/>
      <stop offset="100%" stop-color="${c.pawTip}"/>
    </linearGradient>
  </defs>`;
}

function buildBodyDetails(c) {
  if (c.style === 'tabby') {
    return `
  <!-- Soft cream tummy patch & side tabby stripes -->
  <path d="M168 134 C162 162 158 196 164 232 L220 232 C226 196 222 162 216 134 C202 140 182 140 168 134 Z" fill="${c.furBelly}"/>
  <path d="M144 168 Q154 170 160 167 M139 186 Q151 188 158 184 M240 168 Q230 170 224 167 M245 186 Q233 188 226 184"
        stroke="${c.pointDark}" stroke-width="3.6" stroke-linecap="round" opacity="0.65"/>`;
  }
  if (c.style === 'black') {
    return `
  <!-- Cute tiny white tuxedo chest diamond -->
  <path d="M192 134 C183 145 180 156 192 164 C204 156 201 145 192 134 Z" fill="#F4F5F8" opacity="0.95"/>`;
  }
  // siamese subtle belly warmth
  return `<ellipse cx="192" cy="186" rx="34" ry="38" fill="${c.furBelly}" opacity="0.55"/>`;
}

function buildKeyboardSvg(c) {
  // Authentic 5-row perspective mechanical keyboard facing the cat (legends rotated 180° to face the cat!):
  // Row 0 (top, closest to cat): Spacebar + ctrl/⌥/⌘
  // Row 1: ⇧ / . , M N B V C X Z ⇧
  // Row 2: ⏎ ' ; L K J H G F D S A ⇪
  // Row 3: ] [ P O I U Y T R E W Q ⇥
  // Row 4 (bottom, closest to viewer): ⌫ 0 9 8 7 6 5 4 3 2 1 Esc
  const rows = [
    {
      y: 239,
      h: 8.5,
      xStart: 103,
      xEnd: 309,
      keys: [
        { label: 'ctrl', u: 1.5 },
        { label: '⌥', u: 1.2 },
        { label: '⌘', u: 1.3 },
        { label: '', u: 5.5 }, // Spacebar!
        { label: '⌘', u: 1.3 },
        { label: '⌥', u: 1.2 },
        { label: 'ctrl', u: 1.5 },
      ],
    },
    {
      y: 249.5,
      h: 8.5,
      xStart: 100,
      xEnd: 312,
      keys: [
        { label: '⇧', u: 1.9 },
        { label: '/', u: 1 },
        { label: '.', u: 1 },
        { label: ',', u: 1 },
        { label: 'M', u: 1 },
        { label: 'N', u: 1 },
        { label: 'B', u: 1 },
        { label: 'V', u: 1 },
        { label: 'C', u: 1 },
        { label: 'X', u: 1 },
        { label: 'Z', u: 1 },
        { label: '⇧', u: 1.9 },
      ],
    },
    {
      y: 260,
      h: 8.5,
      xStart: 97,
      xEnd: 315,
      keys: [
        { label: '⏎', u: 2.0, accent: true },
        { label: ';', u: 1 },
        { label: 'L', u: 1 },
        { label: 'K', u: 1 },
        { label: 'J', u: 1 },
        { label: 'H', u: 1 },
        { label: 'G', u: 1 },
        { label: 'F', u: 1 },
        { label: 'D', u: 1 },
        { label: 'S', u: 1 },
        { label: 'A', u: 1 },
        { label: '⇪', u: 1.7 },
      ],
    },
    {
      y: 270.5,
      h: 8.5,
      xStart: 94,
      xEnd: 318,
      keys: [
        { label: ']', u: 1.1 },
        { label: '[', u: 1.0 },
        { label: 'P', u: 1 },
        { label: 'O', u: 1 },
        { label: 'I', u: 1 },
        { label: 'U', u: 1 },
        { label: 'Y', u: 1 },
        { label: 'T', u: 1 },
        { label: 'R', u: 1 },
        { label: 'E', u: 1 },
        { label: 'W', u: 1 },
        { label: 'Q', u: 1 },
        { label: '⇥', u: 1.5 },
      ],
    },
    {
      y: 281,
      h: 8.5,
      xStart: 91,
      xEnd: 321,
      keys: [
        { label: '⌫', u: 1.7 },
        { label: '0', u: 1 },
        { label: '9', u: 1 },
        { label: '8', u: 1 },
        { label: '7', u: 1 },
        { label: '6', u: 1 },
        { label: '5', u: 1 },
        { label: '4', u: 1 },
        { label: '3', u: 1 },
        { label: '2', u: 1 },
        { label: '1', u: 1 },
        { label: 'esc', u: 1.5, accent: true },
      ],
    },
  ];

  const gap = 2.2;
  const renderedKeys = [];

  for (const row of rows) {
    const totalU = row.keys.reduce((sum, k) => sum + k.u, 0);
    const availW = row.xEnd - row.xStart - gap * (row.keys.length - 1);
    let cursorX = row.xStart;

    for (const key of row.keys) {
      const kw = (key.u / totalU) * availW;
      const cx = cursorX + kw / 2;
      const cy = row.y + row.h / 2;
      const fill = key.accent ? c.kbAccent : '#F8F6F1';
      const stroke = key.accent ? '#C68532' : '#B9B2A7';
      const fontSize = key.label.length > 1 ? 4.8 : 6.0;

      renderedKeys.push(
        `<rect x="${cursorX.toFixed(1)}" y="${row.y}" width="${kw.toFixed(1)}" height="${row.h}" rx="2.2" fill="${fill}" stroke="${stroke}" stroke-width="0.85"/>`,
      );
      if (key.label) {
        renderedKeys.push(
          `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" transform="rotate(180 ${cx.toFixed(1)} ${cy.toFixed(1)})" fill="${
            key.accent ? '#4A3114' : '#5E5750'
          }" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="${fontSize}" font-weight="700" text-anchor="middle" dominant-baseline="central">${key.label}</text>`,
        );
      }
      cursorX += kw + gap;
    }
  }

  return `
  <!-- Sleek 5-row perspective mechanical keyboard facing the cat with QWERTY legends -->
  <g>
    <ellipse cx="206" cy="295" rx="124" ry="5.5" fill="#1D1917" opacity="0.16"/>
    <path d="M101 235 L311 235 C315 235 318 238 319 242 L327 286 C328 290.5 324.5 294 320 294 L92 294 C87.5 294 84 290.5 85 286 L93 242 C94 238 97 235 101 235 Z"
          fill="#2D2E34" stroke="#1E1F24" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M103 238 L309 238 L322 290 L90 290 Z" fill="#3B3D45"/>
    ${renderedKeys.join('\n    ')}
  </g>`;
}

function buildBaseSvg(c) {
  return svgWrap(`
  ${buildBodyDefs(c)}

  <!-- Subtle shadow under sitting cat -->
  <ellipse cx="192" cy="238" rx="64" ry="8" fill="#2A201B" opacity="0.11"/>

  <!-- Pear-shaped squatting cat body (tail is rendered dynamically via tailAnchor so it can help type!) -->
  <path d="M161 104
           L223 104
           C231 136 250 180 249 210
           C248 227 236 236 192 236
           C148 236 136 227 135 210
           C134 180 153 136 161 104 Z"
        fill="url(#bodyGrad)"/>

  ${buildBodyDetails(c)}

  <!-- Open-top body outline (only left, bottom, right edges — zero neck seam!) -->
  <path d="M162 114
           C153 142 134 182 135 210
           C136 227 148 236 192 236
           C236 236 248 227 249 210
           C250 182 231 142 222 114"
        stroke="${c.outline}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- Two cute little hind paws peeking out on left & right of bottom -->
  <ellipse cx="152" cy="233" rx="13" ry="7.5" fill="url(#hindPawGrad)" stroke="${c.outline}" stroke-width="1.8"/>
  <ellipse cx="232" cy="233" rx="13" ry="7.5" fill="url(#hindPawGrad)" stroke="${c.outline}" stroke-width="1.8"/>
`);
}

function buildStandaloneKeyboardSvg(c) {
  return svgWrap(`
  <!-- Subtle shadow under resting mouse -->
  <ellipse cx="64" cy="279" rx="22" ry="6" fill="#2A201B" opacity="0.12"/>
  ${buildKeyboardSvg(c)}
`);
}

function buildHeadSvg(c) {
  let markings = '';
  if (c.style === 'siamese') {
    markings = `
  <defs>
    <radialGradient id="siameseMask" cx="192" cy="95" r="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.pointDark}"/>
      <stop offset="56%" stop-color="${c.pointDark}" stop-opacity="0.92"/>
      <stop offset="82%" stop-color="${c.pointMid}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${c.furBody}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Iconic soft smoky Siamese face mask -->
  <ellipse cx="192" cy="94" rx="44" ry="30" fill="url(#siameseMask)"/>`;
  } else if (c.style === 'tabby') {
    markings = `
  <!-- Forehead M tabby stripes & cheeky cream muzzle -->
  <path d="M180 61 Q183 71 180 78 M192 58 Q192 70 192 79 M204 61 Q201 71 204 78"
        stroke="${c.pointDark}" stroke-width="4" stroke-linecap="round"/>
  <path d="M144 88 Q154 90 160 88 M145 97 Q154 98 159 96 M240 88 Q230 90 224 88 M239 97 Q230 98 225 96"
        stroke="${c.pointDark}" stroke-width="3.2" stroke-linecap="round" opacity="0.8"/>
  <ellipse cx="192" cy="108" rx="26" ry="15" fill="${c.furBelly}"/>`;
  } else {
    markings = `
  <!-- Subtle silky head sheen & tiny white chin spot -->
  <path d="M168 66 Q192 58 214 66" stroke="#505463" stroke-width="4" stroke-linecap="round" opacity="0.5"/>
  <ellipse cx="192" cy="116" rx="13" ry="6.5" fill="#F2F3F7" opacity="0.9"/>`;
  }

  return svgWrap(`
  <!-- Pointy expressive cat ears -->
  <path d="M149 77 L153 40 C153.5 36.5 157.5 35.5 160 38 L180 59 Z"
        fill="${c.earOuter}" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M235 77 L231 40 C230.5 36.5 226.5 35.5 224 38 L204 59 Z"
        fill="${c.earOuter}" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  <!-- Inner ear tint -->
  <path d="M155 70 L157 47 L172 62 Z" fill="${c.earInner}" opacity="0.7"/>
  <path d="M229 70 L227 47 L212 62 Z" fill="${c.earInner}" opacity="0.7"/>

  <!-- Sleek rounded cat head -->
  <path d="M144 92
           C144 69 162 56 192 56
           C222 56 240 69 240 92
           C240 112 222 124 192 124
           C162 124 144 112 144 92 Z"
        fill="${c.furBody}"/>

  ${markings}

  <!-- Refined head outline (soft neck join at bottom) -->
  <path d="M144 92
           C144 69 162 56 192 56
           C222 56 240 69 240 92
           C240 109 229 119 216 122"
        stroke="${c.outline}" stroke-width="2" stroke-linecap="round"/>
  <path d="M144 92 C144 109 155 119 168 122"
        stroke="${c.outline}" stroke-width="2" stroke-linecap="round"/>
`);
}

function buildWhiskersAndNose(c) {
  const whiskerColor = c.style === 'black' ? '#707484' : c.outline;
  return `
  <!-- Whiskers -->
  <path d="M139 101 L156 102 M138 108 L156 107 M141 115 L157 112"
        stroke="${whiskerColor}" stroke-width="1.7" stroke-linecap="round"/>
  <path d="M245 101 L228 102 M246 108 L228 107 M243 115 L227 112"
        stroke="${whiskerColor}" stroke-width="1.7" stroke-linecap="round"/>
  <!-- Tiny cute nose -->
  <path d="M188.5 98.5 Q192 97 195.5 98.5 L192 102.5 Z" fill="${c.noseColor}"/>`;
}

function buildFaceIdleSvg(c) {
  const mouthColor =
    c.style === 'siamese'
      ? '#F2DDD0'
      : c.style === 'black'
        ? '#E6E9F2'
        : c.outline;
  const blushOpacity = c.style === 'siamese' ? 0.55 : 0.68;

  return svgWrap(`
  <!-- Soft rosy blush cheeks -->
  <ellipse cx="160" cy="102" rx="8.5" ry="4.8" fill="${c.blush}" opacity="${blushOpacity}"/>
  <ellipse cx="224" cy="102" rx="8.5" ry="4.8" fill="${c.blush}" opacity="${blushOpacity}"/>
  <!-- Big bright cute wide-open cat eyes -->
  <ellipse cx="173" cy="86" rx="13.5" ry="12.5" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.6"/>
  <ellipse cx="211" cy="86" rx="13.5" ry="12.5" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.6"/>
  ${buildWhiskersAndNose(c)}
  <!-- Adorable :3 cat smile -->
  <path d="M184 106 Q188 111 192 105 Q196 111 200 106"
        stroke="${mouthColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildFaceEyelidsSvg(c) {
  // Clean crisp eye rim framing the moving glossy pupils (no grumpy half-lids)
  return svgWrap(`
  <ellipse cx="173" cy="86" rx="13.5" ry="12.5" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="211" cy="86" rx="13.5" ry="12.5" stroke="${c.outline}" stroke-width="1.7"/>
`);
}

function buildFaceImpatientSvg(c) {
  // Grumpy-cute furrowed slanted eyebrows + bright red anime anger mark (💢) for furious fast typing!
  const browFill = c.style === 'siamese' ? c.pointDark : c.furBody;
  return svgWrap(`
  <defs>
    <clipPath id="impL"><ellipse cx="173" cy="86" rx="14" ry="13"/></clipPath>
    <clipPath id="impR"><ellipse cx="211" cy="86" rx="14" ry="13"/></clipPath>
  </defs>
  <g clip-path="url(#impL)">
    <path d="M156 71 L190 83 L190 68 L156 68 Z" fill="${browFill}"/>
    <path d="M158 72 L188 83" stroke="${c.outline}" stroke-width="2.6" stroke-linecap="round"/>
  </g>
  <g clip-path="url(#impR)">
    <path d="M228 71 L194 83 L194 68 L228 68 Z" fill="${browFill}"/>
    <path d="M226 72 L196 83" stroke="${c.outline}" stroke-width="2.6" stroke-linecap="round"/>
  </g>
  <ellipse cx="173" cy="86" rx="13.5" ry="12.5" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="211" cy="86" rx="13.5" ry="12.5" stroke="${c.outline}" stroke-width="1.7"/>
  <!-- Cute red anime anger mark (💢) near upper-left forehead/ear -->
  <g transform="translate(141, 56)">
    <path d="M-9 -3 Q-4 -2 -3 -9 M3 -9 Q4 -2 9 -3 M9 3 Q4 2 3 9 M-3 9 Q-4 2 -9 3"
          stroke="${c.outline}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-9 -3 Q-4 -2 -3 -9 M3 -9 Q4 -2 9 -3 M9 3 Q4 2 3 9 M-3 9 Q-4 2 -9 3"
          stroke="#EF4D44" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
`);
}

function buildPupilsSvg(c) {
  return svgWrap(`
  <!-- Glossy watery cute pupils with twin sparkles (tracks cursor smoothly!) -->
  <ellipse cx="173" cy="86.5" rx="6.8" ry="8.4" fill="${c.pupilColor}"/>
  <ellipse cx="211" cy="86.5" rx="6.8" ry="8.4" fill="${c.pupilColor}"/>
  <circle cx="170.2" cy="82.5" r="2.8" fill="#FFFFFF"/>
  <circle cx="175.4" cy="89.5" r="1.4" fill="#FFFFFF"/>
  <circle cx="208.2" cy="82.5" r="2.8" fill="#FFFFFF"/>
  <circle cx="213.4" cy="89.5" r="1.4" fill="#FFFFFF"/>
`);
}

function buildFaceBlinkSvg(c) {
  const strokeMouth =
    c.style === 'siamese'
      ? '#F2DDD0'
      : c.style === 'black'
        ? '#E6E9F2'
        : c.outline;
  const eyeStroke = c.style === 'black' ? '#FFD65A' : c.outline;
  return svgWrap(`
  <ellipse cx="160" cy="102" rx="8.5" ry="4.8" fill="${c.blush}" opacity="0.68"/>
  <ellipse cx="224" cy="102" rx="8.5" ry="4.8" fill="${c.blush}" opacity="0.68"/>
  <!-- Sweet happy curved blink -->
  <path d="M161 87 Q173 78 185 87" stroke="${eyeStroke}" stroke-width="2.7" stroke-linecap="round"/>
  <path d="M199 87 Q211 78 223 87" stroke="${eyeStroke}" stroke-width="2.7" stroke-linecap="round"/>
  ${buildWhiskersAndNose(c)}
  <path d="M184 106 Q188 111 192 105 Q196 111 200 106"
        stroke="${strokeMouth}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildFaceSleepingSvg(c) {
  const strokeMouth =
    c.style === 'siamese'
      ? '#F2DDD0'
      : c.style === 'black'
        ? '#E6E9F2'
        : c.outline;
  const eyeStroke = c.style === 'black' ? '#D6B860' : c.outline;
  return svgWrap(`
  <ellipse cx="160" cy="102" rx="8.5" ry="4.5" fill="${c.blush}" opacity="0.5"/>
  <ellipse cx="224" cy="102" rx="8.5" ry="4.5" fill="${c.blush}" opacity="0.5"/>
  <!-- Peaceful snoozing downward eyes -->
  <path d="M161 88 Q173 95 185 88" stroke="${eyeStroke}" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M199 88 Q211 95 223 88" stroke="${eyeStroke}" stroke-width="2.5" stroke-linecap="round"/>
  ${buildWhiskersAndNose(c)}
  <ellipse cx="192" cy="108" rx="3.2" ry="2.4" fill="none" stroke="${strokeMouth}" stroke-width="1.8"/>
`);
}

function buildFacePokeSvg(c) {
  if (c.style === 'siamese') {
    // 煤球（暹罗）：害羞撒娇星星眼 + 飘浮小爱心
    return svgWrap(`
  <ellipse cx="159" cy="102" rx="10" ry="5.6" fill="${c.blush}" opacity="0.88"/>
  <ellipse cx="225" cy="102" rx="10" ry="5.6" fill="${c.blush}" opacity="0.88"/>
  <ellipse cx="173" cy="86" rx="13.5" ry="12.5" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="211" cy="86" rx="13.5" ry="12.5" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="173" cy="86.5" rx="7.6" ry="9" fill="${c.pupilColor}"/>
  <ellipse cx="211" cy="86.5" rx="7.6" ry="9" fill="${c.pupilColor}"/>
  <!-- Twinkling 4-point star highlights -->
  <path d="M173 79 L174.6 84.4 L180 86 L174.6 87.6 L173 93 L171.4 87.6 L166 86 L171.4 84.4 Z" fill="#FFFFFF"/>
  <path d="M211 79 L212.6 84.4 L218 86 L212.6 87.6 L211 93 L209.4 87.6 L204 86 L209.4 84.4 Z" fill="#FFFFFF"/>
  ${buildWhiskersAndNose(c)}
  <path d="M184 106 Q188 111 192 105 Q196 111 200 106"
        stroke="#F6E2D6" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  <!-- Floating pink hearts -->
  <path d="M244 54 C244 49 251 47 254 52 C257 47 264 49 264 54 C264 61 254 67 254 67 C254 67 244 61 244 54 Z"
        fill="#FF7D9C" stroke="${c.outline}" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M126 60 C126 57 130.5 55.5 132.5 58.5 C134.5 55.5 139 57 139 60 C139 64.5 132.5 68 132.5 68 C132.5 68 126 64.5 126 60 Z"
        fill="#FFA3B8" stroke="${c.outline}" stroke-width="1.3" stroke-linejoin="round"/>
`);
  }

  if (c.style === 'tabby') {
    // 橘座（橘白）：元气弯弯月牙笑眼 ^ ^ + 开心张嘴吐小粉舌 + 小音符
    return svgWrap(`
  <ellipse cx="159" cy="102" rx="10" ry="5.6" fill="${c.blush}" opacity="0.9"/>
  <ellipse cx="225" cy="102" rx="10" ry="5.6" fill="${c.blush}" opacity="0.9"/>
  <!-- Big joyful ^ ^ crescent eyes -->
  <path d="M160 89 Q173 74 186 89" stroke="${c.outline}" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M198 89 Q211 74 224 89" stroke="${c.outline}" stroke-width="3.2" stroke-linecap="round"/>
  ${buildWhiskersAndNose(c)}
  <!-- Happy open smile with cute little pink tongue -->
  <path d="M183 105 Q187.5 110 192 105 Q196.5 110 201 105" stroke="${c.outline}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M187 107.5 Q192 117 197 107.5 Z" fill="#FF8AA0" stroke="${c.outline}" stroke-width="1.6" stroke-linejoin="round"/>
  <!-- Cute cheerful music note -->
  <path d="M248 64 L248 48 L260 45 L260 60" stroke="${c.outline}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="245" cy="64" rx="4.2" ry="3.2" fill="#FF8E6E" stroke="${c.outline}" stroke-width="1.5"/>
  <ellipse cx="257" cy="60" rx="4.2" ry="3.2" fill="#FF8E6E" stroke="${c.outline}" stroke-width="1.5"/>
`);
  }

  // 黑煤（小黑猫）：呆萌懵圈圆圆眼 + 波浪小嘴 + 头顶小问号 ?
  return svgWrap(`
  <ellipse cx="159" cy="102" rx="9.5" ry="5.2" fill="${c.blush}" opacity="0.85"/>
  <ellipse cx="225" cy="102" rx="9.5" ry="5.2" fill="${c.blush}" opacity="0.85"/>
  <!-- Wide surprised golden eyes with tiny cute pupils -->
  <ellipse cx="173" cy="86" rx="14" ry="13" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="211" cy="86" rx="14" ry="13" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <circle cx="173" cy="86" r="4.2" fill="${c.pupilColor}"/>
  <circle cx="211" cy="86" r="4.2" fill="${c.pupilColor}"/>
  <circle cx="171.5" cy="84.2" r="1.5" fill="#FFFFFF"/>
  <circle cx="209.5" cy="84.2" r="1.5" fill="#FFFFFF"/>
  ${buildWhiskersAndNose(c)}
  <!-- Cute puzzled little "o" mouth -->
  <ellipse cx="192" cy="108.5" rx="4.4" ry="3.8" fill="#F39BAE" stroke="#F4F5F8" stroke-width="1.6"/>
  <!-- Cute floating "?" bubble above ear -->
  <path d="M246 53 C246 47 256 47 256 52.5 C256 56 251 57 251 60.5" stroke="#FFD65A" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="251" cy="66" r="2" fill="#FFD65A"/>
`);
}

function buildPawGradientDef(c, id, y1, y2) {
  return `
  <defs>
    <linearGradient id="${id}" x1="0" y1="${y1}" x2="0" y2="${y2}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.pawUpper}" stop-opacity="0"/>
      <stop offset="22%" stop-color="${c.pawUpper}"/>
      <stop offset="68%" stop-color="${c.style === 'siamese' ? c.pointMid : c.pawUpper}"/>
      <stop offset="100%" stop-color="${c.pawTip}"/>
    </linearGradient>
    <linearGradient id="${id}Stroke" x1="0" y1="${y1}" x2="0" y2="${y2}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.outline}" stop-opacity="0"/>
      <stop offset="28%" stop-color="${c.outline}" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="${c.outline}" stop-opacity="1"/>
    </linearGradient>
  </defs>`;
}

/**
 * Squatting upright front legs (like the reference!):
 * Both legs hang naturally from the chest with a soft fade at the top so they
 * ALWAYS stay seamlessly connected to the torso.
 */
function buildPawLeftUpSvg(c) {
  return svgWrap(`
  ${buildPawGradientDef(c, 'lUp', 162, 242)}
  <!-- Plump left front leg resting cleanly in front of tummy with cute paw mitten & toe clefts -->
  <path d="M156 164 L158 225 C156 234 162 241 171 241 C180 241 186 234 184 225 L182 164 Z"
        fill="url(#lUp)"/>
  <path d="M156 168 L158 225 C156 234 162 241 171 241 C180 241 186 234 184 225 L182 168"
        stroke="url(#lUpStroke)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M167 240 L167 234 M175 240 L175 234" stroke="${c.outline}" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
`);
}

function buildPawLeftDownSvg(c) {
  return svgWrap(`
  ${buildPawGradientDef(c, 'lDown', 162, 262)}
  <!-- Left front leg reaching down onto left keys with rounded kitten paw -->
  <path d="M156 164 C153 192 146 225 144 246 C141.5 255 148 262 157 262 C166 262 173 255 171 246 C174 225 178 192 182 164 Z"
        fill="url(#lDown)"/>
  <path d="M156 168 C153 194 146 225 144 246 C141.5 255 148 262 157 262 C166 262 173 255 171 246 C174 225 178 194 182 168"
        stroke="url(#lDownStroke)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M153 261 L153.5 255 M161 261 L160.5 255" stroke="${c.outline}" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
  <path d="M135 253 L128 249 M136 261 L128 262" stroke="${c.kbAccent}" stroke-width="2.6" stroke-linecap="round"/>
`);
}

function buildPawRightUpSvg(c) {
  return svgWrap(`
  ${buildPawGradientDef(c, 'rUp', 162, 242)}
  <!-- Plump right front leg resting cleanly in front of tummy with cute paw mitten & toe clefts -->
  <path d="M202 164 L200 225 C198 234 204 241 213 241 C222 241 228 234 226 225 L228 164 Z"
        fill="url(#rUp)"/>
  <path d="M202 168 L200 225 C198 234 204 241 213 241 C222 241 228 234 226 225 L228 168"
        stroke="url(#rUpStroke)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M209 240 L209 234 M217 240 L217 234" stroke="${c.outline}" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
`);
}

function buildPawRightDownSvg(c) {
  return svgWrap(`
  ${buildPawGradientDef(c, 'rDown', 162, 262)}
  <!-- Right front leg reaching down onto right keys with rounded kitten paw -->
  <path d="M202 164 C206 192 210 225 213 246 C211 255 218 262 227 262 C236 262 242.5 255 240 246 C238 225 231 192 228 164 Z"
        fill="url(#rDown)"/>
  <path d="M202 168 C206 194 210 225 213 246 C211 255 218 262 227 262 C236 262 242.5 255 240 246 C238 225 231 194 228 168"
        stroke="url(#rDownStroke)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M223 261 L223.5 255 M231 261 L230.5 255" stroke="${c.outline}" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
  <path d="M249 253 L256 249 M248 261 L256 262" stroke="${c.kbAccent}" stroke-width="2.6" stroke-linecap="round"/>
`);
}

function buildMouseBodySvg(c, clicked = false) {
  const dy = clicked ? 2 : 0;
  return svgWrap(
    `
  <!-- Sleek tilted pebble mouse facing forward away from the cat (buttons & wheel at BOTTOM!) -->
  <g transform="translate(0, ${dy}) rotate(14 44 42)">
    <rect x="27" y="18" width="34" height="48" rx="17" fill="#F8F6F1" stroke="#6E6660" stroke-width="2"/>
    <!-- Left/right button split & scroll wheel at bottom (forward end away from cat's palm) -->
    <path d="M29 47 L59 47 M44 47 L44 65" stroke="#A69D95" stroke-width="1.4" stroke-linecap="round"/>
    <rect x="41.5" y="50" width="5" height="9" rx="2.5" fill="${c.kbAccent}" stroke="#6E6660" stroke-width="1"/>
  </g>
`,
    88,
    84,
    false,
  );
}

function buildMousePawSvg(c, clicked = false) {
  const clickSpark = clicked
    ? `<path d="M26 14 L18 8 M35 10 L35 2 M45 12 L52 6" stroke="${c.kbAccent}" stroke-width="2.6" stroke-linecap="round"/>`
    : '';
  const dy = clicked ? 2 : 0;
  return svgWrap(
    `
  <!-- Rounded cat paw tip resting on the mouse (wrist opens toward upper-right chest arm) -->
  <g transform="translate(0, ${dy})">
    <path d="M62 24 C50 20 33 24 29 34 C26 42 35 49 47 46 C56 44 63 38 66 31 Z"
          fill="${c.pawTip}"/>
    <path d="M59 23 C48 21 33 24 29 34 C26 42 35 49 47 46 C54 44 60 40 63 35"
          stroke="${c.outline}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  ${clickSpark}
`,
    88,
    84,
  );
}

function buildEnterBurstSvg(c) {
  return svgWrap(`
  <path d="M110 250 L100 242 M105 262 L94 261 M116 244 L112 234"
        stroke="${c.kbAccent}" stroke-width="3" stroke-linecap="round"/>
`);
}

/**
 * Full-scale side-profile walking cat facing RIGHT (2 alternating 4-leg stride frames).
 * Drawn at the EXACT same scale as the sitting cat (head at y=60..126, feet at y=236)
 * with ONE continuous seamless body + near-legs silhouette (zero cut line across thighs!).
 */
function buildSideWalkSvg(c, stride = 0) {
  const legGrad = `
  <defs>
    <linearGradient id="walkBodyLegGrad" x1="0" y1="114" x2="0" y2="238" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.furBody}"/>
      <stop offset="56%" stop-color="${c.furBody}"/>
      <stop offset="76%" stop-color="${c.style === 'siamese' ? c.pointMid : c.furBody}"/>
      <stop offset="100%" stop-color="${c.pawTip}"/>
    </linearGradient>
    <linearGradient id="walkFarLegGrad" x1="0" y1="158" x2="0" y2="238" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.furBodyShadow}"/>
      <stop offset="52%" stop-color="${c.style === 'siamese' ? c.pointMid : c.furBodyShadow}"/>
      <stop offset="100%" stop-color="${c.pawTip}"/>
    </linearGradient>
    <radialGradient id="walkSiameseMask" cx="256" cy="100" r="36" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${c.pointDark}"/>
      <stop offset="54%" stop-color="${c.pointDark}" stop-opacity="0.92"/>
      <stop offset="84%" stop-color="${c.pointMid}" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="${c.furBody}" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

  // Far-side legs (drawn behind main seamless body+near-legs silhouette)
  const farBackLeg =
    stride === 0
      ? 'M140 166 C146 188 158 206 168 221 C172 227 167 235 158 235 L150 235 C144 235 141 230 141 224 C136 208 128 190 124 168 Z'
      : 'M144 166 C134 188 122 208 116 222 C113 228 118 236 127 236 L135 236 C141 236 144 231 144 225 C148 208 156 188 160 166 Z';
  const farFrontLeg =
    stride === 0
      ? 'M222 160 C230 182 242 200 254 214 C259 220 254 228 245 229 L237 229 C231 229 227 224 224 217 C216 202 208 184 204 162 Z'
      : 'M216 162 C214 188 214 210 214 224 C214 231 219 236 227 236 L235 236 C241 236 244 231 242 225 C239 208 236 186 234 162 Z';

  // ONE continuous seamless silhouette: arched back -> near back leg -> soft tummy -> near front leg -> chest!
  const seamlessBodyAndNearLegs =
    stride === 0
      ? `M122 150
         C124 118 154 108 194 114
         C210 116 222 116 232 110
         L246 138
         C244 156 238 168 234 176
         C232 194 232 214 236 225
         C239 231 235 236 227 236
         L216 236
         C209 236 205 231 205 224
         C205 208 205 188 204 172
         C186 174 166 174 152 172
         C148 192 142 212 142 224
         C142 231 138 236 131 236
         L121 236
         C114 236 111 230 113 224
         C117 206 121 180 122 150 Z`
      : `M122 150
         C124 118 154 108 194 114
         C210 116 222 116 232 110
         L246 138
         C244 156 238 168 236 176
         C242 192 250 206 258 214
         C263 220 258 228 249 228
         L239 228
         C232 228 228 223 224 216
         C218 202 212 186 208 172
         C188 174 168 174 154 172
         C158 190 166 206 174 218
         C178 224 173 231 164 231
         L154 231
         C147 231 143 226 140 219
         C132 202 122 178 122 150 Z`;

  const bodyMarkings =
    c.style === 'tabby'
      ? `<path d="M150 116 Q155 132 151 146 M170 114 Q174 132 170 146 M190 116 Q193 132 190 146"
               stroke="${c.pointDark}" stroke-width="4.5" stroke-linecap="round" opacity="0.72"/>
         <ellipse cx="182" cy="166" rx="28" ry="8" fill="${c.furBelly}" opacity="0.85"/>`
      : '';

  const headMask =
    c.style === 'siamese'
      ? `<ellipse cx="254" cy="100" rx="28" ry="23" fill="url(#walkSiameseMask)"/>`
      : c.style === 'tabby'
        ? `<path d="M226 66 Q230 76 228 84 M239 64 Q242 75 241 83" stroke="${c.pointDark}" stroke-width="4" stroke-linecap="round"/>
           <ellipse cx="252" cy="112" rx="18" ry="11" fill="${c.furBelly}" opacity="0.92"/>`
        : '';

  const whiskerColor = c.style === 'black' ? '#7D8294' : c.outline;
  const tailLift = stride === 0 ? 0 : -4;

  return svgWrap(`
  ${legGrad}

  <!-- Soft ground shadow under walking paws -->
  <ellipse cx="184" cy="238" rx="74" ry="7" fill="#2A201B" opacity="0.11"/>

  <!-- Tall proud high-curving question-mark tail (matches sitting cat height!) -->
  <g transform="translate(0, ${tailLift})">
    <path d="M126 154 C92 138 86 84 106 58 C118 42 135 48 129 62 C119 84 114 118 136 136 Z"
          fill="${c.tailColor}" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  </g>

  <!-- Far legs behind body -->
  <path d="${farBackLeg}" fill="url(#walkFarLegGrad)" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  <path d="${farFrontLeg}" fill="url(#walkFarLegGrad)" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>

  <!-- ONE continuous seamless torso + near legs silhouette -->
  <path d="${seamlessBodyAndNearLegs}" fill="url(#walkBodyLegGrad)" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  ${bodyMarkings}

  <!-- Full-scale 3/4 side-profile head facing right (matches sitting head size!) -->
  <path d="M214 82 L215 44 C215 40 220 39 223 43 L238 66 Z"
        fill="${c.earOuter}" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M254 80 L259 44 C259.5 40 255 39 252 43 L235 66 Z"
        fill="${c.earOuter}" stroke="${c.outline}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M219 74 L220 52 L231 67 Z" fill="${c.earInner}" opacity="0.65"/>

  <path d="M204 98
           C204 72 222 60 245 60
           C267 60 280 74 280 96
           C280 118 265 130 242 130
           C220 130 204 118 204 98 Z"
        fill="${c.furBody}"/>
  ${headMask}
  <!-- Open-neck head outline so head flows smoothly into shoulders -->
  <path d="M206 106
           C202 92 206 74 220 65
           C230 59 248 58 262 65
           C274 72 280 84 280 96
           C280 116 266 128 244 130"
        stroke="${c.outline}" stroke-width="2" stroke-linecap="round"/>

  <!-- Full-size big cute 3/4 eyes looking right -->
  <ellipse cx="247" cy="95" rx="12.5" ry="13" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="270" cy="95" rx="8.2" ry="12.5" fill="${c.eyeSclera}" stroke="${c.outline}" stroke-width="1.7"/>
  <ellipse cx="250.5" cy="95.5" rx="6.2" ry="8.4" fill="${c.pupilColor}"/>
  <ellipse cx="272.2" cy="95.5" rx="4.2" ry="8" fill="${c.pupilColor}"/>
  <circle cx="248" cy="91" r="2.6" fill="#FFFFFF"/>
  <circle cx="252.5" cy="98" r="1.3" fill="#FFFFFF"/>
  <circle cx="270.8" cy="91" r="2" fill="#FFFFFF"/>

  <!-- Soft blush, tiny side nose & whiskers -->
  <ellipse cx="234" cy="110" rx="8" ry="4.5" fill="${c.blush}" opacity="0.68"/>
  <path d="M273 106 L279 108 L274 111 Z" fill="${c.noseColor}"/>
  <path d="M214 107 L235 109 M213 114 L234 114 M216 121 L235 119"
        stroke="${whiskerColor}" stroke-width="1.8" stroke-linecap="round"/>
`);
}

// Preserve any user-added custom packs in public/packs — only regenerate built-in starter pack folders!
mkdirSync(PACKS_DIR, { recursive: true });
const starterIds = new Set(CAT_SPECS.map((c) => c.id));
let existingCustomIds = [];
const indexPath = join(PACKS_DIR, 'index.json');
if (existsSync(indexPath)) {
  try {
    const prev = JSON.parse(readFileSync(indexPath, 'utf8'));
    if (Array.isArray(prev.packs)) {
      existingCustomIds = prev.packs.filter(
        (id) => typeof id === 'string' && !starterIds.has(id) && existsSync(join(PACKS_DIR, id)),
      );
    }
  } catch {
    existingCustomIds = [];
  }
}

const LAYER_BUILDERS = {
  base: (c) => buildBaseSvg(c),
  keyboard: (c) => buildStandaloneKeyboardSvg(c),
  head: (c) => buildHeadSvg(c),
  pupils: (c) => buildPupilsSvg(c),
  faceOverlay: (c) => buildFaceEyelidsSvg(c),
  faceImpatientOverlay: (c) => buildFaceImpatientSvg(c),
  faceIdle: (c) => buildFaceIdleSvg(c),
  faceBlink: (c) => buildFaceBlinkSvg(c),
  faceSleeping: (c) => buildFaceSleepingSvg(c),
  facePoke: (c) => buildFacePokeSvg(c),
  pawLeftUp: (c) => buildPawLeftUpSvg(c),
  pawLeftDown: (c) => buildPawLeftDownSvg(c),
  pawRightUp: (c) => buildPawRightUpSvg(c),
  pawRightDown: (c) => buildPawRightDownSvg(c),
  mouseBody: (c) => buildMouseBodySvg(c, false),
  mouseBodyClick: (c) => buildMouseBodySvg(c, true),
  mousePaw: (c) => buildMousePawSvg(c, false),
  mousePawClick: (c) => buildMousePawSvg(c, true),
  walk1: (c) => buildSideWalkSvg(c, 0),
  walk2: (c) => buildSideWalkSvg(c, 1),
};

for (const spec of CAT_SPECS) {
  const dir = join(PACKS_DIR, spec.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const manifest = {
    schemaVersion: 1,
    id: spec.id,
    name: spec.name,
    description: spec.description,
    canvas: { width: W, height: H },
    layers: {
      base: 'base.svg',
      keyboard: 'keyboard.svg',
      head: 'head.svg',
      pupils: 'pupils.svg',
      faceOverlay: 'face-eyelids.svg',
      faceImpatientOverlay: 'face-impatient.svg',
      faceIdle: 'face-idle.svg',
      faceBlink: 'face-blink.svg',
      faceSleeping: 'face-sleeping.svg',
      facePoke: 'face-poke.svg',
      pawLeftUp: 'paw-left-up.svg',
      pawLeftDown: 'paw-left-down.svg',
      pawRightUp: 'paw-right-up.svg',
      pawRightDown: 'paw-right-down.svg',
      mouseBody: 'mouse-body.svg',
      mouseBodyClick: 'mouse-body-click.svg',
      mousePaw: 'mouse-paw.svg',
      mousePawClick: 'mouse-paw-click.svg',
      walk1: 'walk-1.svg',
      walk2: 'walk-2.svg',
    },
    bodyLean: {
      hipY: 232,
      mouseLeanSkew: 0.16,
      typingLeanSkew: 0.025,
    },
    headTrack: {
      pivotX: 192 + SHIFT_X,
      pivotY: 118,
      shiftX: 4,
      shiftY: 3,
      maxTiltDeg: 5.5,
      eyeRangeX: 5.5,
      eyeRangeY: 3.6,
    },
    keyboardArea: {
      facing: 'cat',
      topLeftX: 103 + SHIFT_X,
      topRightX: 309 + SHIFT_X,
      topY: 243,
      bottomLeftX: 91 + SHIFT_X,
      bottomRightX: 321 + SHIFT_X,
      bottomY: 285,
      viewerLeftShoulderX: 170 + SHIFT_X,
      viewerLeftShoulderY: 168,
      viewerRightShoulderX: 214 + SHIFT_X,
      viewerRightShoulderY: 168,
      highlightColor: spec.kbAccent,
    },
    tailAnchor: {
      baseX: 240 + SHIFT_X,
      baseY: 221,
      restTipX: 316 + SHIFT_X,
      restTipY: 185,
      strikeTipX: 294 + SHIFT_X,
      strikeTipY: 233,
      furColor: spec.tailColor,
      outlineColor: spec.outline,
      width: 13,
      hasTabbyStripes: spec.style === 'tabby',
      stripeColor: spec.pointDark,
    },
    mouseTrack: {
      side: 'left',
      originX: 64 + SHIFT_X,
      originY: 256,
      rangeX: 15,
      rangeY: 11,
      maxTiltDeg: 8,
      layerWidth: 88,
      layerHeight: 84,
      armAnchor: {
        shoulderX: 162 + SHIFT_X,
        shoulderY: 162,
        furColor: spec.pawUpper,
        tipColor: spec.pawTip,
        outlineColor: spec.outline,
        armWidth: 25,
        wristOffsetX: 2,
        wristOffsetY: -6,
      },
    },
    keyBubbleAnchor: { x: 192 + SHIFT_X, y: 24 },
    keyOverrides: {
      Enter: {
        // On the cat-facing keyboard, Enter sits on viewer-left = cat's anatomical right paw
        pose: 'right_paw',
        layer: 'enter-burst.svg',
        durationMs: 220,
      },
    },
    // Petting / Poke hit zones (normalized 0..1 of the canvas): head + torso ellipses
    petArea: {
      head: { cx: 0.5286, cy: 0.285, rx: 0.115, ry: 0.145 },
      body: { cx: 0.5286, cy: 0.5833, rx: 0.1405, ry: 0.2133 },
    },
  };

  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const [layerKey, fileName] of Object.entries(manifest.layers)) {
    const build = LAYER_BUILDERS[layerKey];
    if (!build) throw new Error(`No SVG builder for layer "${layerKey}"`);
    writeFileSync(join(dir, fileName), build(spec));
  }
  writeFileSync(join(dir, 'enter-burst.svg'), buildEnterBurstSvg(spec));
}

writeFileSync(
  indexPath,
  JSON.stringify(
    { packs: [...CAT_SPECS.map((c) => c.id), ...existingCustomIds] },
    null,
    2,
  ) + '\n',
);

console.log(`Generated ${CAT_SPECS.length} squatting cheeky Cat Packs in ${PACKS_DIR}`);
