import './styles.css';
import { Game } from './core/Game.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);
game.start();

// A handle for the bench and the playthrough script (?bench=, scripts/qa).
if (typeof window !== 'undefined') window.__overtime = game;

if (import.meta.hot) import.meta.hot.accept();
