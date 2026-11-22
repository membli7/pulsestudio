export const ASPECT_RATIOS = [
  { id: 'original', label: 'Original', ratio: null, desc: 'Uncropped source' },
  { id: '1:1', label: '1:1 Square', ratio: 1, desc: 'Instagram post, profile, X' },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5, desc: 'Instagram vertical post' },
  { id: '16:9', label: '16:9 Landscape', ratio: 16 / 9, desc: 'X/Twitter, YouTube, LinkedIn' },
  { id: '9:16', label: '9:16 Story/Reel', ratio: 9 / 16, desc: 'Stories, Reels, TikTok' },
  { id: '4:3', label: '4:3 Standard', ratio: 4 / 3, desc: 'Standard photo landscape' },
];

export const FILTER_PRESETS = [
  {
    id: 'normal',
    label: 'Natural',
    desc: 'Unfiltered true colors',
    adjustments: { brightness: 100, contrast: 100, saturation: 100, warmth: 0, blur: 0, sepia: 0, grayscale: 0, invert: 0 },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    desc: 'Punchy saturation and crisp contrast',
    adjustments: { brightness: 105, contrast: 120, saturation: 140, warmth: 5, blur: 0, sepia: 0, grayscale: 0, invert: 0 },
  },
  {
    id: 'warm',
    label: 'Warm Sun',
    desc: 'Golden hour amber and gentle glow',
    adjustments: { brightness: 104, contrast: 105, saturation: 115, warmth: 28, blur: 0, sepia: 18, grayscale: 0, invert: 0 },
  },
  {
    id: 'cool',
    label: 'Cool Dawn',
    desc: 'Crisp morning tones and airy cyan',
    adjustments: { brightness: 102, contrast: 105, saturation: 90, warmth: -25, blur: 0, sepia: 0, grayscale: 0, invert: 0 },
  },
  {
    id: 'vintage',
    label: 'Vintage 90s',
    desc: 'Nostalgic film fade and subtle warmth',
    adjustments: { brightness: 96, contrast: 92, saturation: 85, warmth: 16, blur: 0, sepia: 35, grayscale: 0, invert: 0 },
  },
  {
    id: 'monochrome',
    label: 'B&W Classic',
    desc: 'High-contrast monochrome elegance',
    adjustments: { brightness: 100, contrast: 130, saturation: 0, warmth: 0, blur: 0, sepia: 0, grayscale: 100, invert: 0 },
  },
  {
    id: 'noir',
    label: 'Film Noir',
    desc: 'Deep shadows and dramatic black & white',
    adjustments: { brightness: 88, contrast: 155, saturation: 0, warmth: 0, blur: 0, sepia: 10, grayscale: 100, invert: 0 },
  },
  {
    id: 'muted',
    label: 'Muted Pastel',
    desc: 'Soft editorial highlights and gentle hues',
    adjustments: { brightness: 110, contrast: 86, saturation: 75, warmth: -4, blur: 0, sepia: 8, grayscale: 0, invert: 0 },
  },
];

// Pollinations' free tier caps images at 768 x 768 pixels of total area.
export const AI_IMAGE_SIZES = {
  original: { width: 768, height: 768 },
  '1:1': { width: 768, height: 768 },
  '4:5': { width: 640, height: 800 },
  '16:9': { width: 768, height: 432 },
  '9:16': { width: 432, height: 768 },
  '4:3': { width: 768, height: 576 },
};

export function aiImageSizeForRatio(ratioId) {
  return AI_IMAGE_SIZES[ratioId] || AI_IMAGE_SIZES['1:1'];
}

export const DEFAULT_ADJUSTMENTS = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  blur: 0,
  sepia: 0,
  grayscale: 0,
  invert: 0,
};

export function calculateCropDimensions(imageWidth, imageHeight, targetRatio) {
  if (!imageWidth || !imageHeight) return { x: 0, y: 0, width: 0, height: 0 };
  if (!targetRatio || targetRatio <= 0) {
    return { x: 0, y: 0, width: imageWidth, height: imageHeight };
  }
  const currentRatio = imageWidth / imageHeight;
  let cropWidth = imageWidth;
  let cropHeight = imageHeight;

  if (currentRatio > targetRatio) {
    cropWidth = Math.round(imageHeight * targetRatio);
  } else {
    cropHeight = Math.round(imageWidth / targetRatio);
  }

  const x = Math.max(0, Math.round((imageWidth - cropWidth) / 2));
  const y = Math.max(0, Math.round((imageHeight - cropHeight) / 2));
  return { x, y, width: cropWidth, height: cropHeight };
}

export function buildCssFilter({
  brightness = 100,
  contrast = 100,
  saturation = 100,
  blur = 0,
  sepia = 0,
  grayscale = 0,
  invert = 0,
  warmth = 0,
} = {}) {
  const parts = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturation !== 100) parts.push(`saturate(${saturation}%)`);
  if (blur > 0) parts.push(`blur(${blur}px)`);
  if (sepia > 0) parts.push(`sepia(${sepia}%)`);
  if (grayscale > 0) parts.push(`grayscale(${grayscale}%)`);
  if (invert > 0) parts.push(`invert(${invert}%)`);
  if (warmth !== 0) {
    if (warmth > 0) {
      parts.push(`sepia(${Math.round(warmth * 0.45)}%)`);
    } else {
      parts.push(`hue-rotate(${Math.round(warmth * 0.6)}deg)`);
    }
  }
  return parts.length ? parts.join(' ') : 'none';
}

function createSampleSvg(content) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
}

export const SAMPLE_TEMPLATES = [
  {
    id: 'studio-mesh',
    title: 'Studio Mesh Gradient',
    desc: 'Modern aesthetic violet & emerald gradient with organic forms',
    url: createSampleSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <defs>
        <radialGradient id="g1" cx="20%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#10b981" />
          <stop offset="50%" stop-color="#047857" />
          <stop offset="100%" stop-color="#064e3b" />
        </radialGradient>
        <radialGradient id="g2" cx="80%" cy="80%" r="65%">
          <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.8" />
          <stop offset="60%" stop-color="#4c1d95" stop-opacity="0.5" />
          <stop offset="100%" stop-color="#0f172a" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="g3" cx="65%" cy="25%" r="50%">
          <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.6" />
          <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
        </radialGradient>
        <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="60" result="blur" />
        </filter>
      </defs>
      <rect width="1200" height="1200" fill="url(#g1)" />
      <circle cx="850" cy="850" r="500" fill="url(#g2)" filter="url(#softGlow)" />
      <circle cx="750" cy="300" r="380" fill="url(#g3)" filter="url(#softGlow)" />
      <g transform="translate(140, 480)">
        <rect width="920" height="260" rx="24" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.2)" stroke-width="2" />
        <text x="60" y="110" font-family="-apple-system, system-ui, sans-serif" font-size="56" font-weight="700" fill="#ffffff" letter-spacing="-1">Poppy Social Studio</text>
        <text x="60" y="175" font-family="-apple-system, system-ui, sans-serif" font-size="28" fill="#a7f3d0">Designed for intentional creator workflows</text>
      </g>
    </svg>`),
  },
  {
    id: 'coffee-minimal',
    title: 'Warm Editorial Note',
    desc: 'Warm cream paper, minimalist typography and subtle earth tones',
    url: createSampleSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <defs>
        <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fefcf8" />
          <stop offset="100%" stop-color="#f7f2ea" />
        </linearGradient>
      </defs>
      <rect width="1200" height="1200" fill="url(#paper)" />
      <rect x="80" y="80" width="1040" height="1040" rx="32" fill="#ffffff" stroke="#e5dfd3" stroke-width="3" />
      <circle cx="200" cy="220" r="48" fill="#b45309" opacity="0.12" />
      <text x="200" y="235" font-family="Georgia, serif" font-size="44" fill="#92400e" text-anchor="middle">”</text>
      <text x="200" y="420" font-family="Georgia, serif" font-size="64" font-weight="600" fill="#292524" line-height="1.3">
        <tspan x="200" dy="0">Consistency compounds</tspan>
        <tspan x="200" dy="80">faster than perfection.</tspan>
      </text>
      <line x1="200" y1="640" x2="400" y2="640" stroke="#d6cfc0" stroke-width="3" />
      <text x="200" y="740" font-family="-apple-system, system-ui, sans-serif" font-size="28" font-weight="500" fill="#78716c">Issue #42 · Creator Dispatch</text>
      <rect x="200" y="820" width="190" height="46" rx="23" fill="#1c1917" />
      <text x="295" y="852" font-family="-apple-system, system-ui, sans-serif" font-size="20" font-weight="600" fill="#fafaf9" text-anchor="middle">Read story</text>
    </svg>`),
  },
  {
    id: 'launch-dark',
    title: 'Cyber Announcement',
    desc: 'High contrast dark canvas with neon accents for feature drops',
    url: createSampleSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <defs>
        <radialGradient id="meshDark" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="#1e1b4b" />
          <stop offset="70%" stop-color="#09090b" />
          <stop offset="100%" stop-color="#020617" />
        </radialGradient>
      </defs>
      <rect width="1200" height="1200" fill="url(#meshDark)" />
      <g stroke="#27272a" stroke-width="1" opacity="0.35">
        <line x1="0" y1="300" x2="1200" y2="300" />
        <line x1="0" y1="600" x2="1200" y2="600" />
        <line x1="0" y1="900" x2="1200" y2="900" />
        <line x1="300" y1="0" x2="300" y2="1200" />
        <line x1="600" y1="0" x2="600" y2="1200" />
        <line x1="900" y1="0" x2="900" y2="1200" />
      </g>
      <circle cx="600" cy="500" r="260" fill="none" stroke="#6366f1" stroke-width="4" opacity="0.4" />
      <circle cx="600" cy="500" r="140" fill="#6366f1" opacity="0.15" />
      <rect x="470" y="320" width="260" height="42" rx="21" fill="#4338ca" />
      <text x="600" y="348" font-family="-apple-system, system-ui, sans-serif" font-size="18" font-weight="700" fill="#e0e7ff" text-anchor="middle" letter-spacing="2">NEW FEATURE</text>
      <text x="600" y="520" font-family="-apple-system, system-ui, sans-serif" font-size="76" font-weight="800" fill="#f8fafc" text-anchor="middle" letter-spacing="-2">Poppy 2.0</text>
      <text x="600" y="600" font-family="system-ui, -apple-system, sans-serif" font-size="30" fill="#94a3b8" text-anchor="middle">Poppy local-first creative studio</text>
    </svg>`),
  },
];
