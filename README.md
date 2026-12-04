# 🔥 Comanda — Cardápio digital com pedidos em tempo real

O cliente escaneia o **QR Code da mesa**, monta o pedido no celular e a **cozinha recebe na hora**, com alerta sonoro. O cliente acompanha o status do pedido ao vivo, e o dono gerencia cardápio, mesas e equipe e vê o faturamento por um painel administrativo.

> Projeto de portfólio — Gabriel Furlani · ADS Fatec Taquaritinga

## Funcionalidades

**Cliente (celular)**
- Cardápio por categorias, com navegação fixa e destaques
- Observação por item ("sem cebola") e observação geral do pedido
- O carrinho fica salvo mesmo se a página for recarregada
- Acompanhamento em tempo real: Recebido → Em preparo → Pronto → Entregue

**Cozinha (KDS)**
- Quadro com três colunas que se atualiza sozinho via WebSocket
- Alerta sonoro e animação quando chega um pedido novo
- Cronômetro em cada ticket, que fica amarelo aos 10 min e vermelho aos 20 min
- Cancelamento com confirmação em dois toques
- Indicador de conexão, com ressincronização automática quando a internet volta

**Administração**
- Dashboard: faturamento, nº de pedidos, ticket médio, mais vendidos e pedidos por hora
- CRUD de produtos (preço, imagem, destaque, mostrar/ocultar) e de categorias
- Mesas com QR Code gerado automaticamente e impressão em folha A4
- "Novo QR": invalida o QR antigo de uma mesa
- Gestão de usuários com perfis `admin` e `cozinha`

## Tecnologias

| Camada | Stack |
|---|---|
| Back-end | Node.js, Express 5, Socket.io |
| Banco | SQLite (better-sqlite3), criado e populado automaticamente |
| Autenticação | express-session + bcrypt, sessão compartilhada com o Socket.io |
| Front-end | HTML, CSS e JavaScript puros (ES Modules), sem framework |
| Extras | `qrcode` para gerar os QR Codes |

## Como rodar

```bash
npm install
npm start
```

Acesse **http://localhost:3000**. A página inicial tem atalhos para o cardápio, a cozinha e o admin.

| Perfil | E-mail | Senha |
|---|---|---|
| Admin | admin@comanda.local | admin123 |
| Cozinha | cozinha@comanda.local | cozinha123 |

### Testar com o celular de verdade

1. Deixe o celular e o PC na mesma rede Wi-Fi.
2. Descubra o IP do PC (`ipconfig` no Windows), por exemplo `192.168.0.15`.
3. Abra o admin pelo IP: `http://192.168.0.15:3000/admin.html`. Os QR Codes usam o endereço de onde o admin foi aberto.
4. Vá em **Mesas e QR Codes** e escaneie um QR com o celular.

## Estrutura

```
server/
  index.js              Express, sessão, Socket.io e tratamento de erros
  db.js                 Schema SQLite + dados de exemplo
  middleware/auth.js    Proteção de rotas por perfil
  services/pedidos.js   Regras de negócio dos pedidos
  routes/
    publico.js          Cardápio, mesa e envio de pedido (cliente)
    auth.js             Login / logout / sessão
    equipe.js           Pedidos ativos e mudança de status (cozinha)
    admin.js            Relatório, produtos, categorias, mesas, usuários
public/
  index.html  mesa.html  cozinha.html  login.html  admin.html
  css/        base.css (design system) + um CSS por página
  js/         api.js, utils.js
  js/pages/   mesa.js, cozinha.js, login.js
  js/pages/admin/  main.js (rotas por #hash) + um módulo por seção
```

## Modelo de dados

```
categorias 1──N produtos
mesas      1──N pedidos 1──N itens_pedido N──1 produtos
usuarios (admin | cozinha)
```

`itens_pedido` guarda uma cópia do **nome e do preço** do produto no momento da compra. Assim, se o produto mudar de preço ou for excluído, o histórico e o faturamento continuam corretos.

## Decisões de segurança

- **O preço nunca vem do cliente.** O navegador manda só `produto_id` e `quantidade`, e o total é calculado no servidor. Alterar valores pelo DevTools não tem efeito.
- **A mesa é identificada por um token aleatório no QR Code**, não pelo número. Ninguém consegue trocar `?mesa=3` por `?mesa=4` na URL e fazer pedido em nome de outra mesa.
- **O status segue uma máquina de estados.** Um pedido entregue não volta para "em preparo", e a API devolve 409 para transições inválidas.
- Senhas com hash bcrypt, sessão regenerada no login, cookie `httpOnly` e `sameSite`.
- Limite de tentativas de login por IP.
- Todo texto renderizado no front passa por `esc()`, para evitar XSS.
- Queries com parâmetros (`?`), para evitar SQL injection.
- O redirecionamento pós-login só aceita caminhos internos (evita *open redirect*).

## Deploy (Render / Railway)

1. Suba o projeto para o GitHub.
2. Crie um *Web Service* com Build `npm install` e Start `npm start`.
3. Configure as variáveis `SESSION_SECRET` (texto longo e aleatório), `NODE_ENV=production` e `BASE_URL` (URL pública, usada nos QR Codes).
4. Para o banco não ser apagado a cada deploy, monte um disco persistente e aponte `DB_FILE` para ele (ex.: `/data/comanda.db`).

> O GitHub Pages hospeda só sites estáticos, então este projeto, que precisa de servidor Node, não roda lá. No portfólio, coloque o link do deploy e alguns prints.

## Próximos passos

- Botão "chamar garçom" e "pedir a conta"
- Fechamento de conta por mesa, com divisão entre pessoas
- Pagamento via Pix (QR dinâmico)
- Upload de imagem dos produtos
- Testes automatizados (Jest + Supertest)
