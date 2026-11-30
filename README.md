# Cifra Studio

App para cifrar músicas clicando na palavra. Roda no navegador, sem instalar nada.

## Como abrir

```
node server.cjs
```

Depois acesse http://localhost:5197 (também funciona abrindo o `index.html` direto).

## Recursos

- **Cifrar clicando**: clique numa letra para digitar o acorde em cima dela (Tab pula para a próxima palavra), ou use o **carimbo**: escolhe o acorde e vai clicando nas palavras. Arraste para mover, botão direito para apagar.
- **Colar cifra pronta**: em "Editar letra", se colar texto com acordes numa linha e letra embaixo, os acordes são convertidos automaticamente.
- **Acordes no topo** com diagrama gerado automaticamente (violão, guitarra, ukulele, cavaquinho e piano). ‹ › troca a digitação, ✎ edita manualmente (inversões, baixos diferentes) e detecta o nome do acorde.
- **Ritmo** com setas ↓ ↑, abafado, baixo/polegar; ritmos prontos (pop, balada, samba, bossa, valsa, 6/8…), BPM, tap tempo, metrônomo e play que toca a progressão no instrumento.
- **Capotraste**, **transpor** ±½ tom, tom com sugestões do campo harmônico.
- **Tablatura** para dedilhados e solos, com play.
- **Pastas infinitas** (subpastas), arrastar e soltar, busca.
- **Exportar**: PDF, Word (.doc), texto, ChordPro e JSON. **Backup** completo pelo botão no rodapé.

- **Rolagem automática**: botão “Rolar” embaixo. *Da música* (o autor define pela duração ou gravando a rolagem enquanto toca) ou *Personalizada* (barrinha com − e ＋).
- **Modo palco**: esconde a edição e deixa só a cifra para tocar.
- **Imprimir** com opções: colorida ou preto e branco, 1 ou 2 colunas, tamanho da letra, folha em pé/deitada, com ou sem desenhos/ritmo/tablaturas.
- **Contas de usuário** (Supabase): cada pessoa entra com e-mail e senha e vê só as próprias cifras, sincronizadas entre PC e celular em tempo real.

## Nuvem (contas) — Vercel + Neon

O site roda no Vercel. As funções em `api/` cuidam do login (senha com scrypt, sessão em cookie assinado) e da sincronização; os dados ficam num banco Postgres Neon criado pela aba **Storage** do Vercel. As tabelas são criadas sozinhas no primeiro acesso.

Variáveis de ambiente: `DATABASE_URL` (o Vercel coloca ao ligar o Neon). Opcional: `SESSION_SECRET`.

Sem servidor (abrindo o arquivo direto ou no GitHub Pages), o app funciona só no aparelho.
