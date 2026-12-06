/**
 * TEXT PRESET: 3D Extrude
 * Crisp zero-bevel Advance 3D white typography with sleek thin slate extrusion walls.
 */
(function () {
  'use strict';

  if (!window.FishTextEngine) return;

  window.FishTextEngine.registerPreset({
    id: 'bevel_round',
    name: '3D Extrude',
    desc: 'Crisp Advance 3D white text with clean thin extrusion',
    advance3D: true,
    props: {
      text: '3D TEXT',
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
      bevelCopies: 1,
      extrudeDepth: 14,
      bevelSize: 0,
      bevelSegments: 3,
      bevelProfile: 'round',
      bevelSide: 'both',
      bevels: [
        { extrude: 14, bevelSize: 0, expand: 0, zOffset: 0, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' }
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
        { id: 'front', name: 'Front', surfaceMode: 'inherit', color: null, mediaId: null, acceptsLights: true, glossy: 25, metallic: 0, roughness: 35, diffuse: 100, specular: 60, envReflection: 100 },
        { id: 'bevel', name: 'Bevel', surfaceMode: 'solid', color: '#94a3b8', mediaId: null, acceptsLights: true, glossy: 50, metallic: 15, roughness: 28, diffuse: 95, specular: 75, envReflection: 100 },
        { id: 'side', name: 'Side', surfaceMode: 'solid', color: '#64748b', mediaId: null, acceptsLights: true, glossy: 45, metallic: 15, roughness: 30, diffuse: 95, specular: 75, envReflection: 100 },
        { id: 'back', name: 'Back', surfaceMode: 'solid', color: '#475569', mediaId: null, acceptsLights: true, glossy: 25, metallic: 10, roughness: 45, diffuse: 85, specular: 50, envReflection: 100 }
      ]
    }
  });
})();
