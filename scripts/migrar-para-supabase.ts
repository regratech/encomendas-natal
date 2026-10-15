/**
 * `npm run migrar:supabase`: copia a pasta `dados/` para o projeto do Supabase do `.env` (SUPABASE_URL e
 * SUPABASE_SECRET_KEY). Rode com o servidor desligado. Pode repetir: o que já está igual não é enviado de novo, e nada
 * é apagado (nem na pasta, nem no Supabase).
 *
 *   npm run migrar:supabase -- --ensaio            só compara e mostra as contagens (não envia nada)
 *   npm run migrar:supabase -- --dados <pasta>     outra pasta de dados
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configuracaoDoSupabase, criarClienteDoServidor, criarPersistenciaSupabase, lerArquivoDeAmbiente } from '../server/armazenamento-supabase';
import { migrarParaSupabase, textoDaMigracao } from '../server/migrar-para-supabase';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const indice = process.argv.indexOf('--dados');
const pasta = resolve(raiz, indice >= 0 && process.argv[indice + 1] ? process.argv[indice + 1] : 'dados');
const ensaio = process.argv.includes('--ensaio');

lerArquivoDeAmbiente(raiz);
const supabase = configuracaoDoSupabase();
if (!supabase) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SECRET_KEY (no ambiente ou no arquivo .env).');
  process.exit(1);
}
if (!existsSync(pasta)) {
  console.error(`A pasta ${pasta} não existe.`);
  process.exit(1);
}
console.log(`Pasta: ${pasta}`);
console.log(`Projeto: ${new URL(supabase.url).host}`);
const persistencia = criarPersistenciaSupabase(criarClienteDoServidor(supabase.url, supabase.chaveSecreta));
const resultado = await migrarParaSupabase(pasta, persistencia, { ensaio });
console.log(textoDaMigracao(resultado, ensaio));
