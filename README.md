# RUSTBORN: APEX — Fase 1

Protótipo jogável 3D FPS com Three.js, Vite, Node.js, Express e Socket.IO.

## Requisitos
- Node.js 20.19+
- npm

## Instalação e execução
```bash
npm install
npm run dev
```
Abre o endereço mostrado pelo Vite (por omissão http://localhost:5173). O servidor Socket.IO arranca em http://localhost:3001.

## Controlos
- PC: WASD para mover, Espaço para saltar, rato para olhar, Esc para libertar o rato.
- Mobile: joystick virtual esquerdo para mover, arrastar no lado direito para olhar, botão JUMP para saltar.
- O menu permite iniciar uma sessão solo ou criar/entrar numa sala multiplayer com dificuldade e PvP configuráveis.

## Fase 1
Inclui menus, configurações persistentes no browser, arena 3D explorável, avatar robótico em terceira pessoa, vista FPS com mão direita livre e arma energética na esquerda, controlos PC/mobile e salas Socket.IO com códigos.

As funcionalidades sandbox avançadas, progressão, loadouts, bosses, veículos e sincronização completa pertencem às fases seguintes.
