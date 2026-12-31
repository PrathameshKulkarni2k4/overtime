import './styles.css';
import { Game } from './core/Game.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);
game.start();

if (import.meta.hot) import.meta.hot.accept();
