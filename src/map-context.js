import { mapQuality } from './map-performance.js';

export const quality = mapQuality(navigator, matchMedia('(pointer: coarse)').matches);
export const canvas = document.createElement('canvas');
export const attributes = {
  alpha: true,
  depth: true,
  stencil: false,
  antialias: !quality.low,
  powerPreference: quality.low ? 'low-power' : 'default',
};

function openContext() {
  try {
    return canvas.getContext('webgl2', attributes);
  } catch {
    return null;
  }
}

export const context = openContext();
