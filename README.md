# RUSTBORN: APEX

Protótipo 3D FPS/sandbox pós-apocalíptico com Three.js, Vite, Node.js, Express e Socket.IO.

## Requisitos
- Node.js 20.19+
- npm

## Instalação e execução
```bash
npm install
npm run dev
```

O Vite apresenta o endereço do cliente (por omissão `http://localhost:5173`). O servidor Socket.IO arranca em `http://localhost:3001`.

## Controlos
- PC: WASD mover, Espaço saltar, rato olhar/atacar, Q trocar arma, R atacar, V alternar câmara, E interagir, B construir, F conduzir.
- Construção: 1 parede, 2 piso, 3 porta, 4 janela.
- Mobile: joystick virtual esquerdo, arrastar no lado direito para olhar, botões no HUD para atacar, trocar arma, interagir, construir e conduzir.

## Fase 1 — Base FPS e multiplayer
- Menus, configurações, mundo 3D explorável e avatar robótico.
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
- Depois do boss final, o mundo continua em ondas infinitas.

## Fase 4 — Multiplayer partilhado e otimização
- Estado de sala no servidor: construções, recursos recolhidos, inventário individual, armazenamento, melhorias e estado dos veículos.
- Mineração e recolha validadas pelo servidor; identificadores fixos dos nós impedem recolhas duplicadas.
- Construções pagas e publicadas pelo servidor para todos os jogadores da sala.
- Ocupação exclusiva de motos e buggies, movimento validado e replicado em tempo real.
- Simulação de inimigos/bosses coordenada pelo anfitrião da sala; vida, eliminações, bosses e ondas replicados para os restantes jogadores.
- Ataques PvP e dano de inimigos aplicados pelo servidor.
- Interpolação dos movimentos dos jogadores, sincronização periódica e migração do anfitrião quando este sai.
- Reconexão automática com recuperação da sessão durante 45 segundos.
- Limites de resolução, antialiasing e sombras reduzidos automaticamente em dispositivos móveis.

## Dependências
Não foram adicionadas dependências na Fase 4. O projeto continua a usar Three.js, Vite, Express, Socket.IO e socket.io-client.

## Limites atuais da persistência
O estado das salas é mantido em memória no processo Node.js. As salas, inventários, construções e progresso são perdidos se o servidor for reiniciado ou terminado; ainda não existe base de dados nem persistência entre reinícios.

## Estado de validação
Os ficheiros JavaScript alterados foram verificados quanto à sintaxe. A instalação npm, o build Vite e os testes reais com vários browsers/dispositivos ainda precisam de ser executados no ambiente de desenvolvimento.
