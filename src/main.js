import './ui/style.css';
import { Game } from './core/Game.js';

const bar = document.querySelector('#load i'), tip = document.querySelector('#load p');
const game = new Game(document.getElementById('game'));
if (import.meta.env.DEV) window.__game = game; // test hook, stripped from production builds

game.init((k, text) => { bar.style.width = `${k * 100}%`; tip.textContent = `${text}…`; })
  .then(() => { const l = document.getElementById('load'); l.classList.add('done'); setTimeout(() => l.remove(), 500); })
  .catch((err) => { console.error(err); tip.textContent = 'This browser could not start WebGL 2 / WebAssembly. Please try a current desktop browser.'; });
