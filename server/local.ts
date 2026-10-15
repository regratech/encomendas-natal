/** O app da API sobre a pasta `dados/` do projeto (uma só instância por processo: `npm run dev` e `npm start`). */
import { join } from 'node:path';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';
import { resumoDoResultado, semearInsumos } from './semear-insumos';
import { criarSessoes } from './sessoes';

let app: ReturnType<typeof criarApp> | undefined;

export function criarAppLocal(raiz: string) {
  if (!app) {
    const armazenamento = criarArmazenamento(join(raiz, 'dados'));
    // Ao ligar: os insumos da planilha da dona e os preços de base (`dados-origem/`) entram no cadastro. Pode repetir a
    // cada vez que liga: não duplica nem troca preço da dona. As gravações do repositório local são feitas na hora
    // (antes de a promessa voltar), então terminam antes do primeiro pedido das telas.
    semearInsumos(armazenamento, join(raiz, 'dados-origem'))
      .then((resultado) => console.log(resumoDoResultado(resultado)))
      .catch((erro: unknown) => console.error('Não foi possível registrar os insumos da planilha.', erro));
    // as sessões ficam numa subpasta (o armazenamento lê só os .json da pasta `dados/`): religar não tira ninguém
    app = criarApp(armazenamento, { sessoes: criarSessoes({ arquivo: join(raiz, 'dados', 'sessoes', 'sessoes.json') }) });
  }
  return app;
}
