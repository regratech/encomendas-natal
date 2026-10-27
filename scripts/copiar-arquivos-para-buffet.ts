/**
 * Vários buffets, F0 (27/10/2026): copia os arquivos de hoje do bucket `arquivos` (fotos, vídeos, imagens das
 * embalagens, comprovantes e logos, todos do Regra 3) para o caminho do Regra 3, `b/<id do Regra 3>/…`. COPIA, não
 * move: o caminho antigo fica até o passo M2 (o servidor novo ainda lê de lá o que faltar). Nunca troca um arquivo que
 * já existe no caminho novo (o servidor novo pode ter gravado uma versão mais nova). Pode rodar de novo quantas vezes
 * quiser.
 *
 *   npx tsx scripts/copiar-arquivos-para-buffet.ts                 só mostra o que faria (nada muda)
 *   npx tsx scripts/copiar-arquivos-para-buffet.ts --executar      copia
 *   ... --ambiente .env.outro                                       outro arquivo com SUPABASE_URL e SUPABASE_SECRET_KEY
 *   ... --voltar [--executar]                                       DESFAZER (o código antigo voltou): copia o que só existe
 *                                                                   no caminho novo de volta para o caminho antigo
 *
 * No fim mostra também os arquivos que existem SÓ no caminho novo (o que foi gravado pelo servidor novo, ou o que o
 * servidor antigo apagou depois da cópia): confira esses à mão.
 */
import { fileURLToPath } from 'node:url';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BUCKET, configuracaoDoSupabase, criarClienteDoServidor, lerArquivoDeAmbiente } from '../server/armazenamento-supabase';
import { PREFIXO_DOS_BUFFETS_NO_BUCKET } from '../server/banco-de-chaves';
import { REGRA_3 } from '../server/buffets';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const indice = process.argv.indexOf('--ambiente');
lerArquivoDeAmbiente(raiz, indice >= 0 ? process.argv[indice + 1] : '.env');
const executar = process.argv.includes('--executar');
const voltar = process.argv.includes('--voltar');
const supabase = configuracaoDoSupabase();
if (!supabase) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SECRET_KEY.');
  process.exit(1);
}
const cliente: SupabaseClient = criarClienteDoServidor(supabase.url, supabase.chaveSecreta);
const bucket = cliente.storage.from(BUCKET);
const destinoDoRegra3 = `${PREFIXO_DOS_BUFFETS_NO_BUCKET}${REGRA_3}`;

/** Todos os arquivos debaixo de `pasta` (caminhos completos), página por página. */
async function listarTudo(pasta: string, pular?: (caminho: string) => boolean): Promise<string[]> {
  const achados: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(pasta, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`Lista de ${pasta || '(raiz)'}: ${error.message}`);
    for (const item of data ?? []) {
      const caminho = pasta ? `${pasta}/${item.name}` : item.name;
      if (pular?.(caminho)) continue;
      // pasta: sem id
      if (item.id === null) achados.push(...(await listarTudo(caminho, pular)));
      else achados.push(caminho);
    }
    if (!data || data.length < 1000) break;
  }
  return achados;
}

const antigos = await listarTudo('', (caminho) => caminho === PREFIXO_DOS_BUFFETS_NO_BUCKET.slice(0, -1));
const novos = new Set((await listarTudo(destinoDoRegra3)).map((c) => c.slice(destinoDoRegra3.length + 1)));
const antigosJuntos = new Set(antigos);
const soNovos = [...novos].filter((c) => !antigosJuntos.has(c));
// para a frente: o que falta no caminho novo; para trás (--voltar): o que falta no caminho antigo
const faltam = voltar ? soNovos : antigos.filter((c) => !novos.has(c));
const origem = (c: string) => (voltar ? `${destinoDoRegra3}/${c}` : c);
const destino = (c: string) => (voltar ? c : `${destinoDoRegra3}/${c}`);

console.log(`Arquivos no caminho antigo: ${antigos.length}`);
console.log(`Já no caminho do Regra 3 (${destinoDoRegra3}/): ${novos.size}`);
console.log(`A copiar: ${faltam.length}${executar ? '' : ' (só mostrando; use --executar para copiar)'}`);

let copiados = 0;
const falhas: string[] = [];
for (const caminho of faltam) {
  if (!executar) {
    console.log(`  ${origem(caminho)} → ${destino(caminho)}`);
    continue;
  }
  const { error } = await bucket.copy(origem(caminho), destino(caminho));
  if (error) falhas.push(`${caminho}: ${error.message}`);
  else copiados++;
}
if (executar) console.log(`Copiados: ${copiados}. Falhas: ${falhas.length}.`);
for (const f of falhas) console.error(`  ${f}`);
if (soNovos.length && !voltar) {
  console.log(`Só no caminho novo (confira): ${soNovos.length}`);
  for (const c of soNovos) console.log(`  ${destinoDoRegra3}/${c}`);
}
if (falhas.length) process.exit(1);
