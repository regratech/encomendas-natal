/**
 * `npm run semear`: registra os insumos da planilha da dona e os preços de base (`dados-origem/`) NAS TABELAS DO
 * SUPABASE, pela API sem estado (a mesma conferência de versões: pode rodar com o sistema no ar). Na Vercel o servidor
 * não faz isso ao ligar; rode este comando quando a planilha ou os preços mudarem. Pode repetir: não duplica, não mexe
 * em saldo e nunca troca um preço digitado pela dona.
 *
 * Usa as chaves do `.env` (SUPABASE_URL e SUPABASE_SECRET_KEY) ou outro arquivo: `npm run semear -- --ambiente .env.supabase`.
 * Sem as chaves do Supabase, use `npm run insumos` (arquivos da pasta `dados/biblioteca`). Desde 12/11/2026 (decisão 6.7
 * da dona) semeia a biblioteca dos modelos (Modelos festa salva), não mais a loja Regra 3.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configuracaoDoSupabase, criarClienteDoServidor, lerArquivoDeAmbiente } from '../server/armazenamento-supabase';
import { criarBancoSupabase } from '../server/banco-de-chaves';
import { BIBLIOTECA } from '../server/buffets';
import { CHAVES_DE_QUEM_PEDE, chavesPrevistas } from '../server/chaves-dos-metodos';
import { criarFonteSemEstado } from '../server/fonte-de-dados';
import { semearInsumos, textoDoResultado } from '../server/semear-insumos';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const indice = process.argv.indexOf('--ambiente');
lerArquivoDeAmbiente(raiz, indice >= 0 ? process.argv[indice + 1] : '.env');
const supabase = configuracaoDoSupabase();
if (!supabase) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SECRET_KEY. Sem o Supabase, use npm run insumos.');
  process.exit(1);
}
const fonte = criarFonteSemEstado(criarBancoSupabase(criarClienteDoServidor(supabase.url, supabase.chaveSecreta)));
const exec = fonte.abrir(BIBLIOTECA);
exec.rotulo = 'semear';
await exec.precarregar([...CHAVES_DE_QUEM_PEDE, ...chavesPrevistas('insumos', 'registrarDaPlanilha', []), ...chavesPrevistas('insumos', 'aplicarPrecosDeBase', [])]);
const resultado = await exec.executar((_repos, armazenamento) => semearInsumos(armazenamento, join(raiz, 'dados-origem')));
console.log(textoDoResultado(resultado));
