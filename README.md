# S.D.A. (Sem Direito Autoral)

Estante 3D para ler livros, HQs e mangás no Windows, com anotações, capas editáveis, estágio de leitura e nuvem no seu próprio GitHub.

[![Demonstração da S.D.A.](demonstracao/sda.webp)](demonstracao/sda.mp4)

Clique na imagem para ver o vídeo com som (45 segundos).

## Instalar

Baixe o `SDA-Instalador.exe` em [Releases](https://github.com/Renan-Nunes/SemDireitoAutoral/releases/latest) e abra. Não precisa de mais nada: nem Node, nem Git, nem senha de administrador.

- O instalador ainda não tem assinatura digital paga. O Windows pode avisar que o editor é desconhecido: clique em **Mais informações** e em **Executar assim mesmo**.
- Se o Windows bloquear sem dar essa opção, é o Controle Inteligente de Aplicativos. Use o `SDA-portatil.zip`: extraia a pasta e abra `SDA.exe`.
- Os livros ficam em `Documentos\SDA`, ou na pasta `biblioteca` ao lado do programa, se ela existir. Desinstalar não apaga nenhum livro.

## O que faz

- **Formatos:** PDF, CBZ, CBR, EPUB, TXT e imagens. O livro vira um objeto 3D com lombada própria para livro, HQ, mangá ou caderno.
- **Leitura:** caneta, marca-texto, borracha, post-its, textos, lupa e marca-páginas coloridos na lateral ou no topo. Clicar na folha passa a página; na beirada esquerda, volta.
- **Capas:** editor com modelos, textos, logo e separação automática das camadas da capa.
- **Estante:** capas, lombadas, pilhas, carrossel e leitura (uma prateleira por estágio). Segure e arraste um livro para mudar de lugar ou de estágio.
- **Estágios:** alfinete para os que vai ler, lesminha para em andamento, pausa para pausado, V para concluído. Os mesmos ícones no cabeçalho filtram a estante.
- **Resumos:** o `+` ao lado do livro abre uma nota em Markdown. Depois de escrita, ela fica flutuando ao lado do livro. `[[Título]]` leva a outro livro da estante, e `Ctrl+E` alterna entre escrever e ler.
- **Calendário de leitura:** páginas lidas por dia, tiradas do histórico de sincronizações. Aparece no seu perfil, no dos amigos e no README do repositório da estante, com uma cobrinha que come os dias lidos.

## Nuvem

O botão redondo no canto abre a entrada, em três passos: a conta do GitHub, a estante e pronto. O app mostra as contas que já entraram neste computador e procura a sua estante no GitHub. Se não achar, cria uma. O login fica guardado no Windows, e a estante lembra qual conta é a dela.

Depois, o painel da nuvem prepara, registra, envia e baixa as alterações. “Guardar sozinha” começa desligado.

Ao criar, escolha quem pode ver:

- **Só eu (privada):** guarda tudo, inclusive os livros inteiros, as anotações e os resumos.
- **Meus amigos também (pública):** guarda capas, títulos, marcadores e o ponto da leitura. Livros, anotações e resumos ficam só no computador.

Dá para trocar depois, no perfil. O repositório é o mesmo e só muda a visibilidade: ao tornar pública uma estante privada, tudo o que já está nela fica aberto, inclusive livros, anotações e histórico.

- **Compactação sem perda:** PDFs acima de 4 MB sobem como `livro.sda`. As imagens JPEG viram JPEG XL reversível e o resto vai em Brotli. Em outro computador o PDF volta idêntico, conferido por SHA-256. O que passar de 90 MB sobe em partes.
- **Dois computadores:** se os dois mudarem o mesmo livro, os campos são juntados. O que for descartado vai para `biblioteca\_lixeira`.
- **Amigos:** o app mostra a estante das pessoas que você segue e que seguem você, só se ela for pública. A busca é pela etiqueta `sda-estante` do repositório.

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

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo, no Windows.

```
npm install          # baixa também o Git portátil e o JPEG XL, conferidos por SHA-256
npm run programa     # abre sem gerar nada
npm run exe          # gera a pasta SDA com o SDA.exe
npm run instalador   # gera pronto\SDA-Instalador.exe e pronto\SDA-portatil.zip
```

```
public/      a tela: estante 3D, leitor, editor de capa, notas, nuvem
servidor/    servidor local, só atende a própria página
  servidor.mjs   arquivos e livros
  nuvem.mjs      Git, GitHub, perfil e amigos
  pacote.mjs     formato .sda
programa/    a janela do programa (Electron) e o ícone
montagem/    o que gera o programa
  baixar.mjs     ferramentas oficiais (Git, JPEG XL, NSIS)
  montar.mjs     pasta com o SDA.exe
  instalador.mjs um arquivo só para compartilhar
```

O instalador leva junto, sem alterações, o Git for Windows (GPLv2) e o libjxl (BSD), com as licenças de cada um.
