/**
 * `npm run migrar:tabelas`: copia a tabela `documentos` do Supabase para as tabelas de cada coleção (fase B2). A tabela
 * `documentos` e o bucket `arquivos` só são LIDOS. Rode a cópia com o servidor desligado.
 *
 *   npm run migrar:tabelas -- --ensaio       só lê e mostra o que iria para cada tabela (não grava nada)
 *   npm run migrar:tabelas -- --copiar       grava nas tabelas (pode repetir), acerta o contador e confere
 *   npm run migrar:tabelas -- --verificar    compara, chave por chave, as tabelas com `documentos`
 *   --ambiente <arquivo>                     de onde ler SUPABASE_URL e SUPABASE_SECRET_KEY (padrão: .env)
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configuracaoDoSupabase, criarClienteDoServidor, criarPersistenciaSupabase } from '../server/armazenamento-supabase';
import { criarPersistenciaEmTabelas } from '../server/armazenamento-em-tabelas';
import { conferenciaOk, copiarParaTabelas, textoDaConferencia, textoDoPlano, verificarTabelas } from '../server/migrar-para-tabelas';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const argumento = (nome: string) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const modos = (['--ensaio', '--copiar', '--verificar'] as const).filter((m) => process.argv.includes(m));
if (modos.length !== 1) {
  console.error('Escolha um: --ensaio, --copiar ou --verificar.');
  process.exit(1);
}
const modo = modos[0];

try {
  process.loadEnvFile(resolve(raiz, argumento('--ambiente') ?? '.env'));
} catch {
  // sem o arquivo: usa só o ambiente
}
const supabase = configuracaoDoSupabase();
if (!supabase) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SECRET_KEY (no ambiente ou no arquivo de --ambiente).');
  process.exit(1);
}
console.log(`Projeto: ${new URL(supabase.url).host}`);
const cliente = criarClienteDoServidor(supabase.url, supabase.chaveSecreta);
const documentos = criarPersistenciaSupabase(cliente);
const tabelas = criarPersistenciaEmTabelas(cliente, documentos);

// a única leitura de `documentos`; nada é gravado nela
const origem = await documentos.lerDocumentos();
console.log(`Lidas ${origem.length} chave(s) de documentos.`);

if (modo === '--verificar') {
  const conferencia = await verificarTabelas(origem, tabelas);
  console.log(textoDaConferencia(conferencia).join('\n'));
  process.exit(conferenciaOk(conferencia) ? 0 : 1);
}

const ensaio = modo === '--ensaio';
const resultado = await copiarParaTabelas(origem, tabelas, { ensaio });
console.log(ensaio ? 'Ensaio: nada foi gravado.' : 'Cópia para as tabelas.');
console.log(textoDoPlano(resultado.plano).join('\n'));
if (ensaio) {
  // o que as tabelas têm agora (só leitura)
  const agora = await verificarTabelas(origem, tabelas);
  console.log(`Nas tabelas agora: ${agora.iguais.length} chave(s) iguais, ${agora.diferentes.length} diferente(s), ${agora.faltando.length} faltando, ${agora.sobrando.length} sobrando.`);
  process.exit(resultado.plano.problemas.length ? 1 : 0);
}
if (resultado.plano.problemas.length) {
  console.error('Nada foi gravado: resolva os problemas acima.');
  process.exit(1);
}
console.log(`Contador dos pedidos no banco: último ${resultado.contador}.`);
console.log(textoDaConferencia(resultado.conferencia!).join('\n'));
process.exit(conferenciaOk(resultado.conferencia!) ? 0 : 1);
