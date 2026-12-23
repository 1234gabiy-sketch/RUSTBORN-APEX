# RUSTBORN: APEX

Protótipo 3D FPS/sandbox pós-apocalíptico com Three.js, Vite, Node.js, Express e Socket.IO.

## Requisitos
- Node.js 20.19+
- npm

## Instalação e execução
```bash
npm install
npm run dev
``
Abre o endereço mostrado pelo Vite (por omissão http://localhost:5173). O servidor Socket.IO arranca em http://localhost:3001.

## Controlos
- PC: WASD mover, Espaço saltar, rato olhar/atacar, Q trocar arma, R atacar, V alternar câmara, E interagir, B construir, F conduzir.
- Construção: 1 parede, 2 piso, 3 porta, 4 janela.
- Mobile: joystick virtual esquerdo, arrastar no lado direito para olhar, botões no HUD para atacar, trocar arma, interagir, construir e conduzir.

## Fase 1 — Base FPS e multiplayer
- Menus, configurações persistentes, mundo 3D explorável e avatar robótico.
- Vista FPS e terceira pessoa.
- Controlos PC/mobile.
- Salas Socket.IO com códigos, até 10 pilotos.

## Fase 2 — Sandbox
- Zonas ambientais, recursos de ferro/cobre/sucata/cristal e robôs neutros.
- Mineração, construção de paredes/pisos/portas/janelas e mobília funcional.
- Upgrades de vida, blindagem, velocidade e arsenal partilhado.
- Moto e buggy condu zíveis.

## Fase 3 — Arsenal e combate
- Dez loadouts atribuídos por ordem de entrada: Facão/Vermelho, Martelo Pesado/Azul, Pistola/Verde, Tridente/Amarelo, Sabre de Luz/Roxo, Espada Longa/Laranja, Katana/Branco, Mão de Titânio/Cinza, Motosserra/Preto e Lança-chamas/Ciano.
- Todas as armas partilham o mesmo nível de arsenal e a mesma potência de dano por segundo; diferem no alcance e estilo de ataque.
- Inimigos hostis e cinco bosses: TITAN, ARACHNEX, IRONFANG, SKYREAPER e APEX PRIME.
- Dificuldade ajusta vida e dano dos inimigos.
- PvP validado no servidor e condicionado à opção da sala.
- Depois do boss final, a campanha termina e o mundo continua em ondas infinitas.

## Dependências
Não foram adicionadas dependências na Fase 3. São reutilizados Three.js, Vite, Express, Socket.IO e socket.io-client.

## Estado de validação
Os ficheiros JavaScript foram verificados quanto à sintaxe. A instalação npm, build Vite e testes em browser/telemóvel ainda precisam de ser executados no ambiente de desenvolvimento.
