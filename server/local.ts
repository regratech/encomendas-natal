/** O app da API sobre a pasta `dados/` do projeto (uma só instância por processo: `npm run dev` e `npm start`). */
import { join } from 'node:path';
import { criarApp } from './app';
import { criarArmazenamento } from './armazenamento';

let app: ReturnType<typeof criarApp> | undefined;

export function criarAppLocal(raiz: string) {
  app ??= criarApp(criarArmazenamento(join(raiz, 'dados')));
  return app;
}
