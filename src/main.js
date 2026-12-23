import './style.css';
import { Game } from './world/Game.js';
import { Interface } from './ui/Interface.js';

const game = new Game(document.querySelector('#game'));
const ui = new Interface({
  onStart: (options) => game.start(options),
  onExit: () => game.stop(),
  onSettings: (settings) => game.applySettings(settings),
  onToggleView: () => game.toggleView(),
  onInteract: () => game.interact(),
  onBuild: () => game.toggleBuild(),
  onRide: () => game.toggleVehicle(),
  onMine: () => game.primaryAction(),
  onPlace: () => game.placeBuild(),
  onAttack: () => game.attack(),
  onWeaponCycle: () => game.cycleWeapon(),
});
game.onStatus = (status) => ui.setStatus(status);
game.onPlayers = (players) => ui.setPlayers(players);
game.onHUD = (state) => ui.setGameState(state);
game.onToast = (message) => ui.toast(message);
ui.mount();
game.animate();