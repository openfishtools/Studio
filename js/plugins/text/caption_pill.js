/**
 * TEXT PRESET: Badge Pill
 * Clean 2D caption text inside a rounded dark badge pill.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'caption_pill',
    name: 'Badge Pill',
    desc: 'Clean 2D caption text with rounded pill background',
    props: {
      text: 'CAPTION',
      fontSize: 54,
      fontFamily: 'Cal Sans, Inter, sans-serif',
      fontWeight: '700',
      fontStyle: 'normal',
      textAlign: 'center',
      letterSpacing: 2,
      lineHeight: 1.2,
      fillColor: '#ffffff',
      strokeEnabled: false,
      strokeWidth: 0,
      longShadow: false,
      neonGlow: false,
      badgeEnabled: true,
      badgeColor: '#18191f',
      badgePaddingX: 28,
      badgePaddingY: 14,
      badgeRadius: 999,
      shadowEnabled: false,
      animIn: 'none',
      animMid: 'none',
      animOut: 'none'
    }
  });
})();
