import './ui/style.css';
import { BUILD } from './build.js';
import { Game } from './core/Game.js';

// One line of a bug report has to be enough to know which version it is about.
const where = () => `[Gravity Issues ${BUILD}] ${game?.state ?? 'loading'}${game?.match ? `, ${game.match.online ? 'online' : 'bots'}, seed ${game.match.sim.seed}, tick ${game.match.sim.tick}` : ''}`;
addEventListener('error', (e) => console.error(where(), e.message)); addEventListener('unhandledrejection', (e) => console.error(where(), e.reason));
console.info(`Gravity Issues ${BUILD}`);

const bar = document.querySelector('#load i'), tip = document.querySelector('#load p');
let game = null;
game = new Game(document.getElementById('game'));
if (import.meta.env.DEV) window.__game = game; // test hook, stripped from production builds

game.init((k, text) => { bar.style.width = `${k * 100}%`; tip.textContent = `${text}…`; })
  .then(() => { const l = document.getElementById('load'); l.classList.add('done'); setTimeout(() => l.remove(), 500); })
  .catch((err) => { console.error(where(), err); tip.textContent = 'This browser could not start WebGL 2 / WebAssembly. Please try a current desktop browser.'; });
