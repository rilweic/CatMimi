import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = join(__dirname, '..', 'public', 'packs');

const INK = '#3B2C28';

const CAT_SPECS = [
  {
    id: 'orange-tabby',
    name: '橘座',
    description: '暖呼呼的大橘猫，爱抢回车键的打字搭子',
    furMain: '#F8A95B',
    furLight: '#FFE7C7',
    furStripe: '#D97834',
    earInner: '#F9B4B4',
    pawColor: '#FFE7C7',
    toeBean: '#F497A1',
    blush: '#FF8D8D',
    deskTop: '#FFF4E4',
    deskEdge: '#E8CFAF',
    kbBody: '#F4EDE4',
    kbKey: '#FFFFFF',
    kbAccent: '#FF9E6D',
    kbAccent2: '#89C9B8',
    mousePad: '#F4D8B4',
    mouseBody: '#FFFDF9',
    eyeSclera: '#FFFDF9',
    irisColor: '#5B3D2E',
    pattern: 'tabby',
  },
  {
    id: 'calico',
    name: '团子',
    description: '软糯三花小猫，敲起键盘节奏感满分',
    furMain: '#FFF8F0',
    furLight: '#FFFFFF',
    furPatchA: '#F49D52',
    furPatchB: '#4E4140',
    earInner: '#F9B8C2',
    pawColor: '#FFFFFF',
    toeBean: '#F79FB0',
    blush: '#FF99AA',
    deskTop: '#F7F1FF',
    deskEdge: '#DDD0F4',
    kbBody: '#EFE9F8',
    kbKey: '#FFFFFF',
    kbAccent: '#B596F2',
    kbAccent2: '#FFB3C1',
    mousePad: '#E6DCFA',
    mouseBody: '#FFFFFF',
    eyeSclera: '#FFFFFF',
    irisColor: '#483530',
    pattern: 'calico',
  },
  {
    id: 'tuxedo',
    name: '奥利奥',
    description: '穿着白衬衫的小奶牛猫，专注写代码的冷静派',
    furMain: '#3E424D',
    furLight: '#FFFFFF',
    furStripe: '#2B2E36',
    earInner: '#E9A7B2',
    pawColor: '#FFFFFF',
    toeBean: '#F29CA8',
    blush: '#FF94A8',
    deskTop: '#ECF8F5',
    deskEdge: '#C4E4DC',
    kbBody: '#E2ECEB',
    kbKey: '#FFFFFF',
    kbAccent: '#6EC5B8',
    kbAccent2: '#FFD166',
    mousePad: '#CEEBE4',
    mouseBody: '#F9FCFB',
    eyeSclera: '#FFF5C2',
    irisColor: '#3B2C28',
    pattern: 'tuxedo',
  },
];

function svgWrap(inner, width = 320, height = 240) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">\n${inner}\n</svg>\n`;
}

function buildHeadMarkings(c) {
  if (c.pattern === 'tabby') {
    return `
  <path d="M135 58 Q138 72 135 80" stroke="${c.furStripe}" stroke-width="5" stroke-linecap="round"/>
  <path d="M146 54 Q146 70 146 82" stroke="${c.furStripe}" stroke-width="5.5" stroke-linecap="round"/>
  <path d="M157 58 Q154 72 157 80" stroke="${c.furStripe}" stroke-width="5" stroke-linecap="round"/>
  <path d="M84 102 Q96 105 103 103" stroke="${c.furStripe}" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M86 114 Q97 115 104 113" stroke="${c.furStripe}" stroke-width="4" stroke-linecap="round"/>
  <path d="M208 102 Q196 105 189 103" stroke="${c.furStripe}" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M206 114 Q195 115 188 113" stroke="${c.furStripe}" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="146" cy="123" rx="26" ry="14" fill="${c.furLight}" opacity="0.9"/>`;
  }
  if (c.pattern === 'calico') {
    return `
  <path d="M88 68 C94 52 126 52 132 70 C136 86 114 96 96 92 C86 90 83 80 88 68 Z" fill="${c.furPatchA}"/>
  <path d="M164 56 C188 56 206 72 208 94 C196 102 178 96 172 82 C166 70 160 62 164 56 Z" fill="${c.furPatchB}"/>`;
  }
  return `
  <path d="M146 103 C133 114 118 117 104 126 C113 139 129 144 146 144 C163 144 179 139 188 126 C174 117 159 114 146 103 Z" fill="${c.furLight}"/>`;
}

function buildBodyMarkings(c) {
  if (c.pattern === 'tabby') {
    return `<ellipse cx="146" cy="156" rx="34" ry="20" fill="${c.furLight}"/>`;
  }
  if (c.pattern === 'calico') {
    return `<ellipse cx="136" cy="158" rx="20" ry="13" fill="${c.furPatchA}" opacity="0.85"/>`;
  }
  return `<ellipse cx="146" cy="158" rx="32" ry="20" fill="${c.furLight}"/>`;
}

function buildBaseSvg(c) {
  return svgWrap(`
  <!-- Soft ambient shadow under desk -->
  <ellipse cx="160" cy="222" rx="138" ry="12" fill="#2A1F1C" opacity="0.12"/>

  <!-- Cute peeking tail on left -->
  <path d="M74 162 C44 156 34 128 48 112 C56 103 68 110 64 121 C60 132 68 144 82 148"
        fill="${c.furMain}" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- Cat shoulders & torso anchored behind desk -->
  <path d="M76 178 C76 142 86 122 108 118 L184 118 C206 122 216 142 216 178 Z"
        fill="${c.furMain}" stroke="${INK}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
  ${buildBodyMarkings(c)}

  <!-- Slanted cozy desk surface -->
  <path d="M22 172 L298 156 C305 155.6 310 161 310 168 L306 208 C305.5 214 300 219 294 219.4 L28 226 C21 226.2 16 221 16 214 L16 180 C16 175.6 18.6 172.2 22 172 Z"
        fill="${c.deskTop}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M17 206 L306 198 L305 210 C304.5 215 300 219 294 219.4 L28 226 C21.5 226.2 17 221 17 215 Z"
        fill="${c.deskEdge}" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>

  <!-- Miniature mechanical keyboard -->
  <g transform="translate(52, 166) rotate(-3.2)">
    <rect x="0" y="0" width="146" height="44" rx="10" fill="${c.kbBody}" stroke="${INK}" stroke-width="3.6"/>
    <rect x="8" y="6" width="14" height="9" rx="3" fill="${c.kbAccent}" stroke="${INK}" stroke-width="2"/>
    <rect x="26" y="6" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="44" y="6" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="62" y="6" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="80" y="6" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="98" y="6" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="116" y="6" width="22" height="9" rx="3" fill="${c.kbAccent2}" stroke="${INK}" stroke-width="2"/>
    <rect x="8" y="18" width="18" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="30" y="18" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="48" y="18" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="66" y="18" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="84" y="18" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="102" y="18" width="14" height="9" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="120" y="18" width="18" height="9" rx="3" fill="${c.kbAccent}" stroke="${INK}" stroke-width="2"/>
    <rect x="8" y="30" width="22" height="8" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="34" y="30" width="66" height="8" rx="3" fill="${c.kbAccent2}" stroke="${INK}" stroke-width="2"/>
    <rect x="104" y="30" width="15" height="8" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
    <rect x="123" y="30" width="15" height="8" rx="3" fill="${c.kbKey}" stroke="${INK}" stroke-width="2"/>
  </g>
`);
}

function buildHeadSvg(c) {
  return svgWrap(`
  <path d="M84 104
           C82 78 84 44 96 34
           C104 28 118 44 126 56
           C138 52 154 52 166 56
           C174 44 188 28 196 34
           C208 44 210 78 208 104
           C206 130 182 145 146 145
           C110 145 86 130 84 104 Z"
        fill="${c.furMain}"/>
  <path d="M98 46 C94 56 96 68 104 72 C110 66 114 58 114 54 C109 49 103 45 98 46 Z" fill="${c.earInner}"/>
  <path d="M194 46 C198 56 196 68 188 72 C182 66 178 58 178 54 C183 49 189 45 194 46 Z" fill="${c.earInner}"/>
  ${buildHeadMarkings(c)}
  <path d="M84 104
           C82 78 84 44 96 34
           C104 28 118 44 126 56
           C138 52 154 52 166 56
           C174 44 188 28 196 34
           C208 44 210 78 208 104
           C206 124 192 137 172 142"
        stroke="${INK}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M84 104 C86 124 100 137 120 142"
        stroke="${INK}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildMousePadSvg(c) {
  return svgWrap(`
  <ellipse cx="256" cy="182" rx="36" ry="20" transform="rotate(-3.5 256 182)"
           fill="${c.mousePad}" stroke="${INK}" stroke-width="3.2"/>
`);
}

function buildCommonCheeksAndNose(c, blushOpacity = 0.65) {
  return `
  <ellipse cx="105" cy="118" rx="10.5" ry="6" fill="${c.blush}" opacity="${blushOpacity}"/>
  <ellipse cx="187" cy="118" rx="10.5" ry="6" fill="${c.blush}" opacity="${blushOpacity}"/>
  <path d="M142 111 Q146 109 150 111 L146 116 Z" fill="#F28C9F" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M72 108 L88 110 M71 118 L87 117" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>
  <path d="M220 108 L204 110 M221 118 L205 117" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/>`;
}

function buildFaceIdleSvg(c) {
  return svgWrap(`
  ${buildCommonCheeksAndNose(c, 0.65)}
  <ellipse cx="120" cy="101" rx="11" ry="12" fill="${c.eyeSclera}" stroke="${INK}" stroke-width="2.6"/>
  <ellipse cx="172" cy="101" rx="11" ry="12" fill="${c.eyeSclera}" stroke="${INK}" stroke-width="2.6"/>
  <path d="M137 120 Q141.5 126 146 119 Q150.5 126 155 120"
        stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildPupilsSvg(c) {
  return svgWrap(`
  <ellipse cx="120" cy="101" rx="6.6" ry="7.8" fill="${c.irisColor}"/>
  <ellipse cx="172" cy="101" rx="6.6" ry="7.8" fill="${c.irisColor}"/>
  <circle cx="117.5" cy="97.5" r="2.7" fill="#FFFFFF"/>
  <circle cx="122.2" cy="103.8" r="1.4" fill="#FFFFFF"/>
  <circle cx="169.5" cy="97.5" r="2.7" fill="#FFFFFF"/>
  <circle cx="174.2" cy="103.8" r="1.4" fill="#FFFFFF"/>
`);
}

function buildFaceBlinkSvg(c) {
  return svgWrap(`
  ${buildCommonCheeksAndNose(c, 0.72)}
  <path d="M110 103 Q120 94 130 103" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M162 103 Q172 94 182 103" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M137 120 Q141.5 126 146 119 Q150.5 126 155 120"
        stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildFaceSleepingSvg(c) {
  return svgWrap(`
  ${buildCommonCheeksAndNose(c, 0.55)}
  <path d="M110 103 Q120 111 130 103" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M162 103 Q172 111 182 103" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M141 121 Q146 124 151 121" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>
`);
}

function buildFacePokeSvg(c) {
  return svgWrap(`
  ${buildCommonCheeksAndNose(c, 0.9)}
  <path d="M111 97 L124 102 L111 107" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M181 97 L168 102 L181 107" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M136 119 Q141 125 146 119 Q151 125 156 119" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M142 122 Q146 130 150 122 Z" fill="#F48A9B" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M214 54 C214 48 222 45 225 51 C228 45 236 48 236 54 C236 62 225 69 225 69 C225 69 214 62 214 54 Z"
        fill="#FF7D9C" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
`);
}

/**
 * Connected arms & paws:
 * Each arm emerges organically from the shoulder (x=82..106 left, x=186..210 right, y=144..168)
 * with NO closing outline across the shoulder base so it blends seamlessly with the torso.
 */
function buildPawLeftUpSvg(c) {
  return svgWrap(`
  <!-- Connected left arm raised from left shoulder -->
  <path d="M84 166 C76 150 74 134 80 122 C86 111 100 112 104 125 C108 136 108 150 111 162 Z"
        fill="${c.furMain}"/>
  <!-- Cream/white mitten tip at top of raised paw -->
  <path d="M77 136 C76 124 81 114 91 114 C100 114 105 123 105 135 C98 138 85 139 77 136 Z"
        fill="${c.pawColor}"/>
  <!-- Cute pink toe beans -->
  <ellipse cx="91" cy="128" rx="4.6" ry="3.8" fill="${c.toeBean}"/>
  <circle cx="85" cy="122" r="2.2" fill="${c.toeBean}"/>
  <circle cx="91" cy="119.5" r="2.2" fill="${c.toeBean}"/>
  <circle cx="97" cy="122" r="2.2" fill="${c.toeBean}"/>
  <!-- Open-bottom arm outline (melts cleanly into torso at shoulder) -->
  <path d="M82 162 C76 148 75 132 80 122 C86 111 100 112 104 125 C107 136 107 148 110 158"
        stroke="${INK}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildPawLeftDownSvg(c) {
  return svgWrap(`
  <!-- Connected left arm arching smoothly from left shoulder onto keyboard -->
  <path d="M82 150 C78 164 80 184 94 192 C108 196 116 184 114 170 C112 158 109 150 106 144 Z"
        fill="${c.furMain}"/>
  <!-- Rounded mitten paw resting on keycaps -->
  <path d="M82 174 C82 186 88 193 99 193 C110 193 115 184 113 172 C104 169 91 170 82 174 Z"
        fill="${c.pawColor}"/>
  <!-- Open-top arm contour (joins seamlessly into left shoulder) -->
  <path d="M83 148 C78 164 80 186 95 192 C109 196 116 184 113 168 C111 159 109 152 107 147"
        stroke="${INK}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
  <!-- Paw toes -->
  <path d="M93 191 L93 184 M102 191 L102 184" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  <!-- Cute tap impact marks -->
  <path d="M70 182 L63 177 M72 192 L64 193" stroke="${c.kbAccent}" stroke-width="3" stroke-linecap="round"/>
`);
}

function buildPawRightUpSvg(c) {
  return svgWrap(`
  <!-- Connected right arm raised from right shoulder -->
  <path d="M208 164 C216 148 216 132 208 120 C200 109 186 112 182 125 C179 136 179 148 176 160 Z"
        fill="${c.furMain}"/>
  <!-- Cream/white mitten tip -->
  <path d="M213 135 C213 123 207 113 197 113 C188 113 183 122 182 134 C190 137 204 138 213 135 Z"
        fill="${c.pawColor}"/>
  <!-- Cute pink toe beans -->
  <ellipse cx="197" cy="127" rx="4.6" ry="3.8" fill="${c.toeBean}"/>
  <circle cx="191" cy="121" r="2.2" fill="${c.toeBean}"/>
  <circle cx="197" cy="118.5" r="2.2" fill="${c.toeBean}"/>
  <circle cx="203" cy="121" r="2.2" fill="${c.toeBean}"/>
  <!-- Open-bottom arm outline (melts cleanly into right shoulder) -->
  <path d="M208 160 C215 147 215 131 208 120 C200 109 186 112 182 125 C179 136 179 147 177 157"
        stroke="${INK}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
`);
}

function buildPawRightDownSvg(c) {
  return svgWrap(`
  <!-- Connected right arm arching smoothly from right shoulder onto keyboard -->
  <path d="M206 146 C206 164 196 184 180 189 C165 192 158 180 162 166 C166 156 174 148 182 142 Z"
        fill="${c.furMain}"/>
  <!-- Rounded mitten paw resting on right keycaps -->
  <path d="M192 169 C190 182 183 190 173 189 C163 188 159 179 162 168 C172 165 184 166 192 169 Z"
        fill="${c.pawColor}"/>
  <!-- Open-top arm contour (joins seamlessly into right shoulder) -->
  <path d="M205 146 C205 165 195 185 178 189 C164 192 158 180 162 166 C166 157 172 151 178 147"
        stroke="${INK}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
  <!-- Paw toes -->
  <path d="M170 188 L171 181 M179 188 L179 181" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  <!-- Cute tap impact marks -->
  <path d="M150 178 L143 173 M151 188 L143 189" stroke="${c.kbAccent2}" stroke-width="3" stroke-linecap="round"/>
`);
}

function buildMouseBodySvg(c, clicked = false) {
  const mouseY = clicked ? 2.5 : 0;
  return svgWrap(
    `
  <g transform="translate(0, ${mouseY})">
    <rect x="27" y="20" width="34" height="44" rx="17" fill="${c.mouseBody}" stroke="${INK}" stroke-width="3.4"/>
    <path d="M29 37 L59 37 M44 21 L44 37" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="41.5" y="26" width="5" height="8" rx="2.5" fill="${c.kbAccent}"/>
  </g>
`,
    88,
    84,
  );
}

function buildMousePawSvg(c, clicked = false) {
  const clickSpark = clicked
    ? `<path d="M31 12 L24 5 M39 8 L39 -1 M48 10 L54 4" stroke="${c.kbAccent}" stroke-width="3" stroke-linecap="round"/>`
    : '';
  const pawY = clicked ? 2.5 : 0;
  return svgWrap(
    `
  <!-- Cute rounded mitten paw resting on mouse; open wrist merges smoothly with dynamic arm -->
  <g transform="translate(0, ${pawY})">
    <path d="M22 20 C32 16 48 20 53 30 C57 39 48 47 36 44 C26 42 20 35 17 28 Z"
          fill="${c.pawColor}"/>
    <path d="M24 20 C35 17 48 20 53 30 C57 39 48 47 36 44 C28 42 23 38 19 32"
          stroke="${INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M40 41 L44 36 M46 37 L50 32" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
  </g>
  ${clickSpark}
`,
    88,
    84,
  );
}

function buildEnterBurstSvg(c) {
  return svgWrap(`
  <path d="M188 144 L196 134 M198 152 L209 148 M180 138 L182 127"
        stroke="${c.kbAccent}" stroke-width="3.6" stroke-linecap="round"/>
  <circle cx="204" cy="136" r="3.5" fill="${c.kbAccent2}"/>
`);
}

mkdirSync(PACKS_DIR, { recursive: true });

for (const spec of CAT_SPECS) {
  const dir = join(PACKS_DIR, spec.id);
  mkdirSync(dir, { recursive: true });

  const manifest = {
    schemaVersion: 1,
    id: spec.id,
    name: spec.name,
    description: spec.description,
    canvas: { width: 320, height: 240 },
    layers: {
      base: 'base.svg',
      head: 'head.svg',
      pupils: 'pupils.svg',
      mousePad: 'mouse-pad.svg',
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
    },
    headTrack: {
      pivotX: 146,
      pivotY: 138,
      shiftX: 7,
      shiftY: 4.5,
      maxTiltDeg: 7.5,
      eyeRangeX: 4.2,
      eyeRangeY: 3.4,
    },
    mouseTrack: {
      originX: 256,
      originY: 174,
      rangeX: 22,
      rangeY: 13,
      maxTiltDeg: 8,
      armAnchor: {
        shoulderX: 196,
        shoulderY: 148,
        furColor: spec.furMain,
        outlineColor: INK,
        armWidth: 20,
        wristOffsetX: -16,
        wristOffsetY: -12,
      },
    },
    keyBubbleAnchor: { x: 148, y: 20 },
    keyOverrides: {
      Enter: {
        pose: 'right_paw',
        layer: 'enter-burst.svg',
        durationMs: 220,
      },
    },
  };

  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(dir, 'base.svg'), buildBaseSvg(spec));
  writeFileSync(join(dir, 'head.svg'), buildHeadSvg(spec));
  writeFileSync(join(dir, 'pupils.svg'), buildPupilsSvg(spec));
  writeFileSync(join(dir, 'mouse-pad.svg'), buildMousePadSvg(spec));
  writeFileSync(join(dir, 'face-idle.svg'), buildFaceIdleSvg(spec));
  writeFileSync(join(dir, 'face-blink.svg'), buildFaceBlinkSvg(spec));
  writeFileSync(join(dir, 'face-sleeping.svg'), buildFaceSleepingSvg(spec));
  writeFileSync(join(dir, 'face-poke.svg'), buildFacePokeSvg(spec));
  writeFileSync(join(dir, 'paw-left-up.svg'), buildPawLeftUpSvg(spec));
  writeFileSync(join(dir, 'paw-left-down.svg'), buildPawLeftDownSvg(spec));
  writeFileSync(join(dir, 'paw-right-up.svg'), buildPawRightUpSvg(spec));
  writeFileSync(join(dir, 'paw-right-down.svg'), buildPawRightDownSvg(spec));
  writeFileSync(join(dir, 'mouse-body.svg'), buildMouseBodySvg(spec, false));
  writeFileSync(join(dir, 'mouse-body-click.svg'), buildMouseBodySvg(spec, true));
  writeFileSync(join(dir, 'mouse-paw.svg'), buildMousePawSvg(spec, false));
  writeFileSync(join(dir, 'mouse-paw-click.svg'), buildMousePawSvg(spec, true));
  writeFileSync(join(dir, 'enter-burst.svg'), buildEnterBurstSvg(spec));
}

writeFileSync(
  join(PACKS_DIR, 'index.json'),
  JSON.stringify({ packs: CAT_SPECS.map((c) => c.id) }, null, 2) + '\n',
);

console.log(`Generated ${CAT_SPECS.length} starter Cat Packs with connected arms in ${PACKS_DIR}`);
