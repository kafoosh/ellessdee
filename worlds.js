// Each world is a set of strengths for the effects in shaders.js.
// Omitted effects are 0, so any two worlds can be crossfaded.
export const EFFECTS = ['breathe','melt','swirl','fold','tunnel','cells','paint','edges','hue','split','trail','pull'];

export const WORLDS = [
  { name:'The room breathes', breathe:1, melt:.35, hue:.15, split:.3, trail:.5, pull:.1 },
  { name:'Soft walls',        breathe:.3, melt:1, swirl:.2, paint:.15, hue:.3, split:.3, trail:.65, pull:.2 },
  { name:'Slow light',        breathe:.4, melt:.3, swirl:.15, hue:.4, split:.6, trail:1, pull:1 },
  { name:'Insect',            breathe:.4, melt:.2, cells:1, paint:.25, hue:.35, split:.5, trail:.4 },
  { name:'Down the hall',     breathe:.2, melt:.3, swirl:.35, tunnel:1, hue:.3, split:.3, trail:.6, pull:.4 },
  { name:'Heat ghosts',       breathe:.4, melt:.5, paint:1, edges:1, hue:.2, trail:.8, pull:.6 },
  { name:'Flower',            breathe:.5, melt:.35, swirl:.3, fold:1, paint:.2, hue:.4, split:.4, trail:.6, pull:.3 },
];
