export const canvas = document.createElement('canvas');
const attributes = {
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
};

function openContext() {
  try {
    return canvas.getContext('webgl2', attributes);
  } catch {
    return null;
  }
}

export const context = openContext();
