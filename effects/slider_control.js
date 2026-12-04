(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  reg.register({
    id: 'slider-control',
    name: 'Slider Control',
    category: 'expression',
    icon: 'assets/effects/thumbs/slider-control.png',
    description: 'After Effects Slider Control for expressions',
    params: [
      { id: 'slider', label: 'Slider', type: 'number', min: -100, max: 100, default: 0, step: 1, unit: '' }
    ]
  });
})(typeof window !== 'undefined' ? window : this);
