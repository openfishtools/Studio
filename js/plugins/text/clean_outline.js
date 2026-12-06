/**
 * TEXT PRESET: Clean Outline
 * Crisp 2D bold white typography with clean rounded dark stroke.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'clean_outline',
    name: 'Outline',
    desc: 'Bold 2D white text with clean dark outline',
    props: {
      text: 'OUTLINE',
      fontSize: 72,
      fontFamily: 'Cal Sans, Inter, sans-serif',
      fontWeight: '700',
      fontStyle: 'normal',
      textAlign: 'center',
      letterSpacing: 3,
      lineHeight: 1.2,
      fillColor: '#ffffff',
      strokeEnabled: true,
      strokeColor: '#121316',
      strokeWidth: 7,
      strokeJoin: 'round',
      longShadow: false,
      neonGlow: false,
      badgeEnabled: false,
      shadowEnabled: false,
      animIn: 'none',
      animMid: 'none',
      animOut: 'none'
    }
  });
})();
