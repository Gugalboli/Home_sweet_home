// Acabamento visual da imagem (pós-processamento), no espírito das visualizações de arquitetura:
//  - oclusão de ambiente em tempo real (GTAO): escurece de leve cantos, rodapés, encontros de parede e o chão
//    embaixo dos móveis, o "contato" que a luz assada por vértice não consegue desenhar;
//  - brilho suave (bloom) só no que passa muito do branco: janelas de dia e lâmpadas à noite;
//  - antisserrilhado por multiamostragem (MSAA) no próprio quadro HDR;
//  - mapeamento de tons e sRGB no fim (OutputPass), e uma "revelação" leve, como na foto de celular:
//    curva de contraste suave, branco levemente quente e vinheta discreta.
// Também cria o ambiente de reflexos (ambienteSuave): um céu de estúdio difuso, sem as luzes fortes do
// RoomEnvironment, para que paredes brancas viradas para lados diferentes não fiquem com tons muito diferentes.
//
// Qualidade (botão Visual no painel de Luz): alta (tudo), equilibrada (sem oclusão) e leve (sem pós-processamento).
// O modo automático começa em alta no computador e equilibrada no celular, e baixa sozinho se ficar lento.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// ---------------------------------------------------------------- ambiente de reflexos (difuso)
/** Céu de estúdio: claro em cima, quase igual nos lados, chão greige embaixo, e uma "janela" larga e
 *  suave no horizonte, para os reflexos de azulejo, vidro e metal terem de onde vir. */
export function ambienteSuave(renderer) {
  const cena = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD;
      void main(){
        float h = vD.y;
        vec3 alto = vec3(1.0, 0.995, 0.985), lado = vec3(0.86, 0.855, 0.845), chao = vec3(0.47, 0.455, 0.43);
        vec3 c = h > 0.0 ? mix(lado, alto, smoothstep(0.0, 0.9, h)) : mix(lado, chao, smoothstep(0.0, 0.5, -h));
        // janela: faixa clara e larga, um pouco acima do horizonte, de um lado só (como a fachada)
        float jan = smoothstep(0.55, 0.85, -vD.z) * smoothstep(-0.05, 0.10, h) * (1.0 - smoothstep(0.35, 0.6, h));
        c += vec3(1.25, 1.27, 1.30) * jan;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(cena, 0.02).texture;
  pm.dispose(); mat.dispose();
  return tex;
}

// ---------------------------------------------------------------- revelação (depois do mapeamento de tons, em sRGB)
const Revelacao = {
  uniforms: {
    tDiffuse: { value: null },
    contraste: { value: 0.05 },   // curva S bem suave (0 = nada)
    saturacao: { value: 1.04 },
    calor: { value: 0.0 },      // + vermelho / − azul, bem pouco: o branco da tinta é levemente quente
    vinheta: { value: 0.16 },
    resolucao: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contraste, saturacao, calor, vinheta; uniform vec2 resolucao;
    varying vec2 vUv;
    void main(){
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = t.rgb;
      // curva S centrada em 0,5: tira o "lavado" sem estourar o branco nem esmagar a sombra
      c = mix(c, c * c * (3.0 - 2.0 * c), contraste);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturacao);
      c += vec3(calor, calor * 0.3, -calor) * (1.0 - l) * 2.0;  // aquece mais as sombras que os brancos
      vec2 d = (vUv - 0.5) * vec2(resolucao.x / resolucao.y, 1.0);
      c *= 1.0 - vinheta * smoothstep(0.35, 1.05, length(d));
      // pontilhado (dither) contra faixas nos degradês das paredes
      float r = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      c += (r - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), t.a);
    }`,
};

const QUALIDADES = ['alta', 'equilibrada', 'leve'];
const NOMES_Q = { auto: 'Automática', alta: 'Alta', equilibrada: 'Equilibrada', leve: 'Leve' };
const CHAVE = 'hsw-visual';

// coresDeTela: materiais (ShaderMaterial com uniform "escala") que pintam cor de tela, não luz, como o céu:
// no quadro HDR eles precisam vir divididos pela exposição, senão saem pretos (bug do céu no PR 18)
export function iniciarVisual({ renderer, scene, camera, getFalsa = () => false, coresDeTela = [] }) {
  const celular = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
  let escolha = localStorage.getItem(CHAVE) || 'auto';
  if (escolha !== 'auto' && !QUALIDADES.includes(escolha)) escolha = 'auto';
  let qualidade = escolha === 'auto' ? (celular ? 'equilibrada' : 'alta') : escolha;

  const tamanho = new THREE.Vector2();
  renderer.getDrawingBufferSize(tamanho);
  const alvo = new THREE.WebGLRenderTarget(tamanho.x, tamanho.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, alvo);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);

  composer.addPass(new RenderPass(scene, camera));
  // oclusão na resolução da tela: em meia resolução o GTAOPass do three.js deixa um halo granulado nas bordas
  // (testado em 22/12/2026); quem precisar de velocidade usa a qualidade Equilibrada, sem oclusão
  const ao = new GTAOPass(scene, camera, tamanho.x, tamanho.y);
  ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 16, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = 0.6;
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.14, 0.45, 0.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const revelacao = new ShaderPass(Revelacao);
  composer.addPass(revelacao);

  // o bloom trabalha antes da exposição (em lux): o limiar acompanha a exposição atual da câmera,
  // para "passar do branco" querer dizer a mesma coisa de dia e de noite
  const LIMIAR = 1.35;
  const fundo = new THREE.Color();  // múltiplos do branco da tela
  function aplicarQualidade() {
    ao.enabled = qualidade === 'alta';
    bloom.enabled = qualidade !== 'leve';
    atualizarBotoes();
  }
  function setSize(w, h) {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    revelacao.uniforms.resolucao.value.set(w, h);
  }
  setSize(innerWidth, innerHeight);

  // modo automático: se a média ficar abaixo de ~24 quadros/s por 4 s, desce um degrau (uma vez por degrau)
  let acum = 0, quadros = 0, lento = 0;
  function vigiar(dt) {
    if (escolha !== 'auto' || qualidade === 'leve' || document.hidden) return;
    acum += dt; quadros++;
    if (acum < 1) return;
    const fps = quadros / acum; acum = 0; quadros = 0;
    lento = fps < 24 ? lento + 1 : 0;
    if (lento >= 4) { qualidade = QUALIDADES[QUALIDADES.indexOf(qualidade) + 1]; lento = 0; aplicarQualidade(); }
  }

  function render(dt = 0) {
    if (dt > 0) vigiar(dt);
    const direto = qualidade === 'leve' || getFalsa();  // mapa de lux: cores exatas
    for (const m of coresDeTela) m.uniforms.escala.value = direto ? 1 : 1 / Math.max(1e-6, renderer.toneMappingExposure);
    if (direto) { renderer.render(scene, camera); return; }
    const exp = Math.max(1e-6, renderer.toneMappingExposure);
    bloom.threshold = LIMIAR / exp;
    // a cor de fundo (maquete) é cor de tela, não luz: no quadro HDR ela precisa vir dividida pela exposição
    const bg = scene.background?.isColor ? scene.background : null;
    if (bg) { fundo.copy(bg); bg.multiplyScalar(1 / exp); }
    composer.render(dt);
    if (bg) bg.copy(fundo);
  }

  // ---- botões (no painel de Luz)
  const caixa = document.getElementById('visual-qualidade');
  function atualizarBotoes() {
    if (!caixa) return;
    for (const b of caixa.querySelectorAll('button')) b.classList.toggle('ativo', b.dataset.q === escolha);
    const txt = document.getElementById('visual-atual');
    if (txt) txt.textContent = escolha === 'auto' ? `agora: ${NOMES_Q[qualidade].toLowerCase()}` : '';
  }
  if (caixa) {
    caixa.innerHTML = ['auto', ...QUALIDADES].map((q) => `<button data-q="${q}">${NOMES_Q[q]}</button>`).join('');
    caixa.onclick = (e) => {
      const q = e.target.closest('button')?.dataset.q; if (!q) return;
      escolha = q; localStorage.setItem(CHAVE, q);
      qualidade = q === 'auto' ? (celular ? 'equilibrada' : 'alta') : q; lento = 0;
      aplicarQualidade();
    };
  }
  aplicarQualidade();

  // foto (site/foto.js): um quadro em qualidade alta, sem mexer na escolha do usuário nem no modo automático
  function renderFoto() {
    const q = qualidade;
    qualidade = 'alta'; ao.enabled = true; bloom.enabled = true;
    try { render(0); } finally { qualidade = q; aplicarQualidade(); }
  }

  return {
    render, renderFoto, setSize, composer, ao, bloom, revelacao,
    get qualidade() { return qualidade; },
    definirQualidade(q) { escolha = q; qualidade = q === 'auto' ? (celular ? 'equilibrada' : 'alta') : q; aplicarQualidade(); },
  };
}
