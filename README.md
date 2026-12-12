# Termômetro

Jogo de mesa cooperativo, de 3 a 11 pessoas. Do jeito principal cada um joga no seu celular, numa sala
compartilhada (biblioteca de salas da Igoteca, em `vendor/salas.js`): o capitão escolhe o tema e
ordena pelo celular dele, cada um vê só o próprio número, e todo mundo vê a revelação. Fechou a aba?
Abre de novo e volta com o mesmo número.

Só tem um celular? Use `um-celular.html` (link na tela inicial): o aparelho passa de mão em mão.

Jogue em https://igorcruzf.github.io/termometro/ — faz parte da [Igoteca](https://igorcruzf.github.io/).

1. O capitão da rodada lê o tema, com o que vale 1 e o que vale 10.
2. Cada um vê um número secreto de 1 a 10 (todos diferentes).
3. Cada um fala uma resposta na "temperatura" do seu número.
4. O capitão toca nas pessoas do menor para o maior; o app revela os números.
5. Cada pessoa fora do lugar esquenta o termômetro 1 grau (no máximo 3 por rodada); acertar todo mundo esfria 1. Cada um é
   capitão uma vez; se chegar a 10°, estoura.

"Fora do lugar" é o mínimo de pessoas que precisariam mudar de posição para a fila ficar certa.

Os 500 temas (`temas.js`) foram escritos para este jogo. Os temas já usados ficam guardados no
celular e só voltam depois que todos saírem. A partida também fica salva: recarregar a página não perde
nada.

```
npm start        # http://localhost:3000
npm test
```
