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

## Controlos sandbox (Fase 2)\n- E: interagir com bancada, baú, estação, robôs neutros e veículos próximos.\n- Clique esquerdo: minerar nós de recursos; em modo de construção, colocar peças no terreno.\n- B: ativar/desativar construção; 1 parede, 2 piso, 3 porta, 4 janela.\n- F: entrar/sair de uma moto ou buggy próximo.\n- Mobile: os botões no HUD permitem interagir, minerar, construir, colocar peças e conduzir.\n\n## Fase 1
Inclui menus, configurações persistentes no browser, arena 3D explorável, avatar robótico em terceira pessoa, vista FPS com mão direita livre e arma energética na esquerda, controlos PC/mobile e salas Socket.IO com códigos.

As funcionalidades de combate avançado, dez loadouts, bosses e sincronização integral do estado sandbox entre jogadores pertencem às fases seguintes.
\n## Fase 2 — Sandbox\nInclui zonas ambientais, nós de ferro/cobre/sucata/cristal, sucata recolhível, robôs neutros errantes, construção de paredes/pisos/portas/janelas, bancada de melhoria de arma, baú de armazenamento, estação de upgrades e moto/buggy conduzíveis. Não foram adicionadas dependências.\n