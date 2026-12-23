import './style.css';
import { Game } from './world/Game.js';
import { Interface } from './ui/Interface.js';

const game = new Game(document.querySelector('#game'));
const ui = new Interface({
  onStart: (options) => game.start(options),
  onExit: () => game.stop(),
  onSettings: (settings) => game.applySettings(settings),
  onToggleView: () => game.toggleView(),
});
game.onStatus = (status) => ui.setStatus(status);
game.onPlayers = (players) => ui.setPlayers(players);
ui.mount();
game.animate();