// src/posting/platforms.js

export const SUPPORTED_PLATFORMS = {
  x: {
    id: 'x',
    name: 'X (Twitter)',
    composeUrl: 'https://x.com/compose/post',
    charLimit: 280,
    supportsMedia: true,
    color: '#000000',
    icon: 'share',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    composeUrl: 'https://www.linkedin.com/feed/',
    charLimit: 3000,
    supportsMedia: true,
    color: '#0077b5',
    icon: 'share',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    composeUrl: 'https://www.facebook.com/',
    charLimit: 63206,
    supportsMedia: true,
    color: '#1877f2',
    icon: 'share',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    composeUrl: 'https://www.instagram.com/',
    charLimit: 2200,
    supportsMedia: true,
    requiresMedia: true,
    color: '#e4405f',
    icon: 'image',
  },
  threads: {
    id: 'threads',
    name: 'Threads',
    composeUrl: 'https://www.threads.net/',
    charLimit: 500,
    supportsMedia: true,
    color: '#000000',
    icon: 'share',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube Community',
    composeUrl: 'https://studio.youtube.com/',
    charLimit: 5000,
    supportsMedia: true,
    color: '#ff0000',
    icon: 'video',
  },
  fed: {
    id: 'fed',
    name: 'Fediverse / Mastodon',
    composeUrl: 'https://mastodon.social/publish',
    charLimit: 500,
    supportsMedia: true,
    color: '#6364ff',
    icon: 'spark',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    composeUrl: 'https://www.pinterest.com/pin-creation-tool/',
    charLimit: 500,
    supportsMedia: true,
    requiresMedia: true,
    color: '#e60023',
    icon: 'image',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    composeUrl: 'https://www.tiktok.com/creator-center/upload',
    charLimit: 2200,
    supportsMedia: true,
    color: '#000000',
    icon: 'video',
  },
  telegram: {
    id: 'telegram', name: 'Telegram', composeUrl: 'https://web.telegram.org/',
    charLimit: 4096, supportsMedia: true, color: '#229ED9', icon: 'share',
  },
  whatsapp: { id: 'whatsapp', name: 'WhatsApp', composeUrl: 'https://web.whatsapp.com/', charLimit: 5000, supportsMedia: true, color: '#128c7e', icon: 'share' },

};

export function getPlatformMeta(platformId) {
  if (!platformId) return SUPPORTED_PLATFORMS.x;
  const key = String(platformId).toLowerCase().trim();
  return SUPPORTED_PLATFORMS[key] || {
    id: key,
    name: key.toUpperCase(),
    composeUrl: 'https://' + key + '.com',
    charLimit: 5000,
    supportsMedia: true,
    color: '#4f46e5',
    icon: 'share',
  };
}
