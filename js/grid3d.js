// Сетка-пол в 3D: шаг в мм, все линии одинаковые, без центра и крупных клеток. Лежит только вокруг изделия, к краям плавно исчезает.
import * as THREE from 'three';

export const GRID_STEPS = [50, 100, 500, 1000];
const KEY = 'bqr-grid-step';
const DEF = 500;
export const gridStep = () => { try { const v = +localStorage.getItem(KEY); return v >= 10 && v <= 10000 ? v : DEF; } catch { return DEF; } };
// Сетка включена сразу; выключили — запоминаем
const ON = 'bqr-grid-on';
export const gridOn = () => { try { return localStorage.getItem(ON) !== '0'; } catch { return true; } };
export const saveGridOn = v => { try { localStorage.setItem(ON, v ? '1' : '0'); } catch { /* приватный режим */ } };
export const saveGridStep = v => { const n = Math.round(Math.min(10000, Math.max(10, +v || DEF))); try { localStorage.setItem(KEY, String(n)); } catch { /* приватный режим */ } return n; };

// Одна плоскость, линии рисует видеокарта: число линий на скорость не влияет
export function makeGrid(radius, step) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.45 });
  const u = { gStep: { value: step }, gR: { value: radius } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGrid;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrid = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vGrid; uniform float gStep, gR;
      float gLine(float st, float w) {
        vec2 q = vGrid / st, d = max(fwidth(q), vec2(1e-6)), a = abs(fract(q - 0.5) - 0.5) / d;
        vec2 l = (1.0 - smoothstep(w - 0.5, w + 0.5, a)) * (1.0 - smoothstep(0.15, 0.45, d));   // вдали мелкие линии гаснут, а не рябят
        return max(l.x, l.y);
      }`).replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.a *= gLine(gStep, 0.6) * 0.6 * (1.0 - smoothstep(0.35, 1.0, length(vGrid) / gR));
      if (gl_FragColor.a < 0.004) discard;`);
  };
  mat.customProgramCacheKey = () => 'kontur-grid';
  const g = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  g.rotation.x = -Math.PI / 2; g.raycast = () => {};
  g.setStep = v => { u.gStep.value = v; };
  return g;
}
