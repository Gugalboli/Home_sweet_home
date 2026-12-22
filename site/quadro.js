// Desenho sob demanda: a cena só é redesenhada quando alguma coisa muda.
//
// Antes, o site redesenhava a imagem inteira (com oclusão, brilho e revelação, ponto por ponto da tela) 60 vezes
// por segundo, mesmo com tudo parado. Em computador sem placa de vídeo isso travava a máquina. Agora o laço do
// app.js pergunta a este módulo se precisa desenhar; se nada mudou, ele não desenha nada.
//
// O que pede um quadro novo:
//  - qualquer gesto na página (mouse, toque, teclado, roda, campos dos painéis, mudança de tamanho da janela);
//  - a câmera se mexer, a exposição do "olho" ainda estar se adaptando ou as sombras precisarem ser refeitas
//    (conferido no próprio laço do app.js);
//  - algo entrar ou sair da cena (objetos que terminam de baixar, por exemplo), uma resposta da rede (fetch)
//    ou um temporizador (setTimeout / setInterval) disparar: cobre as mudanças que chegam sem gesto;
//  - quem anima alguma coisa (portas, rede de dormir, destaque da pintura, vento) chama pedirQuadro()
//    a cada passo ou se registra com animar(chave, true) enquanto durar a animação.
import * as THREE from 'three';

let ate = 0;  // desenha até este instante (performance.now)
const ativos = new Set();

/** Pede quadros novos durante `seg` segundos (o padrão cobre o fim de um gesto). */
export function pedirQuadro(seg = 0.3) {
  const t = performance.now() + seg * 1000;
  if (t > ate) ate = t;
}
/** Animação contínua: enquanto a chave estiver ligada, a cena é redesenhada a cada quadro. */
export function animar(chave, ligado) {
  if (ligado) ativos.add(chave); else ativos.delete(chave);
}
export function precisaDesenhar(agora = performance.now()) {
  return ativos.size > 0 || agora <= ate;
}
export const animacoesAtivas = () => [...ativos];

// ---- gestos
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend', 'input', 'change', 'click', 'resize', 'focus', 'visibilitychange', 'pointerlockchange']) {
  addEventListener(ev, () => pedirQuadro(0.6), { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => pedirQuadro(0.6));

// ---- mudanças que chegam sem gesto
const add0 = THREE.Object3D.prototype.add, remove0 = THREE.Object3D.prototype.remove;
THREE.Object3D.prototype.add = function (...a) { pedirQuadro(0.3); return add0.apply(this, a); };
THREE.Object3D.prototype.remove = function (...a) { pedirQuadro(0.3); return remove0.apply(this, a); };
const fetch0 = globalThis.fetch.bind(globalThis);
globalThis.fetch = (...a) => {
  const p = fetch0(...a);
  p.then(() => pedirQuadro(0.6), () => pedirQuadro(0.3));
  return p;
};
for (const nome of ['setTimeout', 'setInterval']) {
  const orig = globalThis[nome].bind(globalThis);
  globalThis[nome] = (fn, ms, ...r) => orig(typeof fn === 'function' ? (...x) => { pedirQuadro(0.3); return fn(...x); } : fn, ms, ...r);
}
