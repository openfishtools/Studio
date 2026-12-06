/**
 * TEXT PRESET: 3D Gold
 * Sharp zero-bevel Advance 3D white front backed by a thin sleek gold 3D plate.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'bevel_double',
    name: '3D Gold',
    desc: 'Sharp Advance 3D white text with sleek thin gold rim',
    advance3D: true,
    props: {
      text: 'GOLD 3D',
      fontSize: 64,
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
      badgeEnabled: false,
      shadowEnabled: false,
      bevelCopies: 2,
      extrudeDepth: 10,
      bevelSize: 0,
      bevelSegments: 3,
      bevelProfile: 'round',
      bevelSide: 'both',
      bevels: [
        { extrude: 10, bevelSize: 0, expand: 0, zOffset: 0, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' },
        { extrude: 10, bevelSize: 0, expand: 2.2, zOffset: -4, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' }
      ],
      animIn: 'none',
      animMid: 'none',
      animOut: 'none'
    },
    layerProps: {
      is3D: true,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      materialSlots: [
        { id: 'bevel_copy_1', name: 'Bevel 1', surfaceMode: 'inherit', color: null, mediaId: null, acceptsLights: true, glossy: 30, metallic: 0, roughness: 30, diffuse: 100, specular: 65, envReflection: 100 },
        { id: 'bevel_copy_2', name: 'Bevel 2', surfaceMode: 'solid', color: '#f59e0b', mediaId: null, acceptsLights: true, glossy: 80, metallic: 55, roughness: 20, diffuse: 95, specular: 90, envReflection: 100 }
      ]
    }
  });
})();
