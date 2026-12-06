/**
 * TEXT PRESET: 3D Chrome
 * Crisp zero-bevel metallic silver Advance 3D typography with sleek thin gunmetal sides.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'bevel_step',
    name: '3D Chrome',
    desc: 'Crisp metallic chrome Advance 3D text with thin gunmetal sides',
    advance3D: true,
    props: {
      text: 'CHROME',
      fontSize: 64,
      fontFamily: 'Cal Sans, Inter, sans-serif',
      fontWeight: '700',
      fontStyle: 'normal',
      textAlign: 'center',
      letterSpacing: 3,
      lineHeight: 1.2,
      fillColor: '#f1f5f9',
      strokeEnabled: false,
      strokeWidth: 0,
      longShadow: false,
      neonGlow: false,
      badgeEnabled: false,
      shadowEnabled: false,
      bevelCopies: 1,
      extrudeDepth: 16,
      bevelSize: 0,
      bevelSegments: 3,
      bevelProfile: 'round',
      bevelSide: 'both',
      bevels: [
        { extrude: 16, bevelSize: 0, expand: 0, zOffset: 0, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' }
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
        { id: 'front', name: 'Front', surfaceMode: 'solid', color: '#f1f5f9', mediaId: null, acceptsLights: true, glossy: 72, metallic: 50, roughness: 20, diffuse: 98, specular: 90, envReflection: 100 },
        { id: 'bevel', name: 'Bevel', surfaceMode: 'solid', color: '#cbd5e1', mediaId: null, acceptsLights: true, glossy: 85, metallic: 60, roughness: 16, diffuse: 95, specular: 95, envReflection: 100 },
        { id: 'side', name: 'Side', surfaceMode: 'solid', color: '#334155', mediaId: null, acceptsLights: true, glossy: 65, metallic: 50, roughness: 25, diffuse: 90, specular: 85, envReflection: 100 },
        { id: 'back', name: 'Back', surfaceMode: 'solid', color: '#1e293b', mediaId: null, acceptsLights: true, glossy: 35, metallic: 35, roughness: 40, diffuse: 80, specular: 60, envReflection: 100 }
      ]
    }
  });
})();
