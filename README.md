# RUSTBORN: APEX

Protótipo 3D FPS/sandbox pós-apocalíptico com Three.js, Vite, Node.js, Express e Socket.IO.

## Requisitos
- Node.js 20.19+ (Node 22 recomendado)
- npm

## Desenvolvimento local
```bash
npm install
cp .env.example .env
npm run dev
```

O cliente Vite fica disponível em `http://localhost:5173` e o servidor HTTP/Socket.IO em `http://localhost:3001`. No Windows, cria o ficheiro `.env` manualmente a partir de `.env.example`.

## Build e verificação
```bash
npm run check
npm run build
npm start
```

O comando `npm start` serve o build de `dist/` e o Socket.IO no mesmo processo/porta. Depois do build, abre `http://localhost:3001`. Para testar apenas o build do Vite localmente, usa `npm run preview`.

## Deploy no Render
O repositório inclui `render.yaml` para criar um único Web Service.

1. No Render, escolhe **New → Blueprint** e liga o repositório `1234gabiy-sketch/RUSTBORN-APEX`.
2. O Render lê `render.yaml`, instala as dependências e executa `npm run build`.
3. O comando de arranque é `npm start`; o Express serve o cliente e o Socket.IO pela mesma origem.
4. O health check é `/health`. Confirma que responde com JSON contendo `ok: true`.
5. Após o deploy, abre o URL público atribuído pelo Render.

### Variáveis de ambiente
- `NODE_ENV=production`: ativa o ambiente de produção.
- `NODE_VERSION=22.14.0`: versão de Node usada pelo blueprint.
- `PORT`: atribuída automaticamente pelo Render; localmente usa 3001.
- `CLIENT_ORIGIN`: opcional, lista de origens permitidas separadas por vírgulas. Não é necessária no deploy de origem única.

Não coloques segredos no repositório. O ficheiro `.env` é ignorado pelo Git; usa o painel Environment do Render para variáveis privadas.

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
- Moto e buggy conduzíveis.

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

## Fase de melhoria — apresentação, dano e condução
- Piloto e avatares remotos com articulações e animações de movimento.
- Robôs hostis com animações de braços, pernas e cabeça.
- Efeitos de impacto por arma: cortes, perfurações, marcas de bala, amolgadelas, queimaduras e energia.
- Golpes cortantes podem separar membros dos modelos humanoides procedurais; os fragmentos caem e desaparecem após alguns segundos.
- Moto e buggy com aceleração, travagem, marcha-atrás, direção, inclinação, rodas animadas e velocímetro.
- Melhor gestão de cor e tone mapping no renderer Three.js.
- Eventos de impacto replicados aos restantes jogadores da sala.

### Testes automatizados
```bash
npm run check
npm run build
npm run test:vehicle
npm run test:multiplayer
``
O teste de física verifica aceleração, travagem/marcha-atrás, direção, colisões e limites do mapa. O teste multiplayer inicia dois clientes Socket.IO contra um servidor temporário e verifica criação/entrada de sala, PvP, dano dos dez loadouts, construção partilhada, ocupação exclusiva, movimento sincronizado e libertação de veículo. O workflow GitHub Actions executa verificações, build e ambos os testes em cada push às branches de desenvolvimento e em pull requests.

Nota: os cortes, amolgadelas e queimaduras são efeitos visuais e separação de membros nos modelos humanoides procedurais atuais; não são ainda simulação de corte físico arbitrário de qualquer malha 3D importada.

## Fase 5 — Preparação de produção
- Scripts separados para desenvolvimento, build, verificação e arranque de produção.
- Express serve o cliente compilado e Socket.IO na mesma origem.
- Blueprint Render com build, start e health check.
- Modelo de variáveis de ambiente e exclusão de ficheiros locais/sensíveis do Git.

## Limites e validação
O estado das salas continua em memória no processo Node.js. As salas, inventários, construções e progresso perdem-se se o servidor reiniciar; ainda não existe base de dados nem persistência entre reinícios.

A configuração de produção foi preparada no repositório, mas o deploy externo depende de ligar o GitHub ao Render. Não foi possível executar `npm install`, o build Vite nem testes reais de browser/telemóvel neste ambiente; executa `npm run check` e `npm run build` antes de considerar a publicação validada.
