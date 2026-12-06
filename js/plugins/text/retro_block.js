/**
 * TEXT PRESET: Retro Block
 * Bold 2D warm yellow headline with dark stroke and block long shadow.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'retro_block',
    name: 'Retro Block',
    desc: 'Bold 2D block title with outline and long shadow',
    props: {
      text: 'RETRO',
      fontSize: 76,
      fontFamily: 'Cal Sans, Inter, sans-serif',
      fontWeight: '700',
      fontStyle: 'normal',
      textAlign: 'center',
      letterSpacing: 3,
      lineHeight: 1.15,
      fillColor: '#ffd166',
      strokeEnabled: true,
      strokeColor: '#16161d',
      strokeWidth: 5,
      strokeJoin: 'round',
      longShadow: true,
      longShadowColor: 'rgba(20, 20, 28, 0.85)',
      longShadowLength: 10,
      longShadowAngle: 45,
      neonGlow: false,
      badgeEnabled: false,
      shadowEnabled: false,
      animIn: 'none',
      animMid: 'none',
      animOut: 'none'
    }
  });
})();
