# S.D.A. (Sem Direito Autoral)

Estante 3D para ler livros, HQs e mangás no Windows, com anotações, capas editáveis, estágio de leitura e nuvem no seu próprio GitHub.

[![Demonstração da S.D.A.](demonstracao/sda.webp)](demonstracao/sda.mp4)

Clique na imagem para ver o vídeo em alta (54 segundos).

## Rodar

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo e do [Git](https://git-scm.com) (para a nuvem).

```
npm install
npm run exe
```

O programa fica em `SDA\SDA.exe`. Para usar sem gerar o `.exe`: `npm run programa`.

Os livros ficam na pasta `biblioteca`, ao lado de `SDA`. Se ela não existir, o programa cria `Documentos\SDA`. Essa pasta nunca entra neste repositório.

## O que faz

- **Formatos:** PDF, CBZ, CBR, EPUB, TXT e imagens. O livro vira um objeto 3D com lombada própria para livro, HQ, mangá ou caderno.
- **Leitura:** caneta, marca-texto, borracha, post-its, textos, lupa e marca-páginas coloridos na lateral ou no topo. Clicar na folha passa a página; na beirada esquerda, volta.
- **Capas:** editor com modelos, textos, logo e separação automática das camadas da capa.
- **Estante:** capas, lombadas, pilhas, carrossel e leitura (uma prateleira por estágio). Segure e arraste um livro para mudar de lugar ou de estágio.
- **Estágios:** alfinete para os que vai ler, lesminha para em andamento, pausa para pausado, V para concluído. Os mesmos ícones no cabeçalho filtram a estante.
- **Calendário de leitura:** páginas lidas por dia, tiradas do histórico de sincronizações. Aparece no seu perfil, no dos amigos e no README do repositório da estante, com uma cobrinha que come os dias lidos.

## Nuvem

O botão redondo no canto conecta ao GitHub com o login do Git instalado. A partir daí o painel da nuvem prepara, registra, envia e baixa as alterações de `biblioteca` num repositório **privado**. “Sincronizar sozinho” começa desligado.

- **Compactação sem perda:** PDFs acima de 4 MB sobem como `livro.sda`. As imagens JPEG viram JPEG XL reversível e o resto vai em Brotli. Em outro computador o PDF volta idêntico, conferido por SHA-256. O que passar de 90 MB sobe em partes.
- **Dois computadores:** se os dois mudarem o mesmo livro, os campos são juntados. O que for descartado vai para `biblioteca\_lixeira`.
- **Amigos:** quem quiser pode publicar uma vitrine num repositório público, `sda-perfil`, só com títulos, autores, capas pequenas e o ponto da leitura. O app mostra a vitrine das pessoas que você segue e que seguem você. Os livros e as anotações nunca são publicados.

## Atalhos

| Tecla | Ação |
|---|---|
| V, Z, C, M, B, P, T | Ler, lupa, caneta, marca-texto, borracha, post-it, texto |
| K | Colar ou editar o marca-página |
| ← → / PgUp PgDn | Virar página ou girar o carrossel |
| Shift ao riscar | Linha reta |
| Ctrl+Z / Ctrl+Y | Desfazer / refazer |
| Ctrl + roda, 0 | Zoom / ajustar à tela |
| F11 / Esc | Tela cheia / voltar |

## Código

| Arquivo | Papel |
|---|---|
| `programa.mjs` | janela do programa (Electron) |
| `server.mjs` | servidor local, só atende a própria página |
| `nuvem.mjs` | Git, perfil e amigos |
| `pacote.mjs` | formato `.sda` |
| `baixar-jxl.mjs` | baixa o codificador oficial JPEG XL (libjxl) e confere o arquivo |
| `montar.mjs` | gera o `.exe` |
| `public/js` | estante 3D, leitor, editor de capa e painéis |
