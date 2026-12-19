import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Farbstimmung: warme Wüste, Kontrast, Vignette, Tod = entsättigt + rot, Treffer = roter Rand, Körnung
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, dead: { value: 0 }, hurt: { value: 0 }, scope: { value: 0 }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, dead, hurt, aspect; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time*7.) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec4 c = texture2D(tDiffuse, uv);
      // leichte chromatische Aberration am Rand
      vec2 d = uv - .5; float r2 = dot(d,d);
      c.r = texture2D(tDiffuse, uv + d * .004 * (1. + hurt*4.)).r;
      c.b = texture2D(tDiffuse, uv - d * .004 * (1. + hurt*4.)).b;
      vec3 col = c.rgb;
      // Farbstimmung
      col = mix(col, col * vec3(1.05, 1.0, .92), .6);
      col = (col - .5) * 1.08 + .5;
      float l = dot(col, vec3(.299,.587,.114));
      col = mix(vec3(l), col, 1.12 - dead * 0.8);
      col = mix(col, col * vec3(1.15,.8,.75), dead * .35);
      // Vignette & Treffer
      float vig = smoothstep(.85, .2, r2 * 2.2);
      col *= mix(.72, 1., vig);
      col = mix(col, vec3(.55,0.,0.), hurt * (1. - vig) * .8);
      col += (rnd(uv * 500.) - .5) * .03;
      gl_FragColor = vec4(col, c.a);
    }`,
};

export function createPost(renderer, scene, camera, vmScene, vmCam) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  const main = new RenderPass(scene, camera); composer.addPass(main);
  const vm = new RenderPass(vmScene, vmCam); vm.clear = false; vm.clearDepth = true; composer.addPass(vm);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.4, 1.05); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader); composer.addPass(grade);
  return {
    composer, vm, bloom, grade,
    setSize(w, h) { composer.setSize(w, h); },
    render(dt, showVm) { grade.uniforms.time.value += dt; vm.enabled = showVm; composer.render(dt); },
  };
}
