/**
 * Entrar geral na raiz (04/11/2026): um e-mail administra um buffet só. Este script SÓ CONFERE (nada muda no banco):
 * mostra os e-mails que já são administradores de mais de um buffet (os de antes da regra), com os nomes dos buffets,
 * para a dona decidir à mão. Na entrada geral, esses e-mails são recusados até ficarem em um buffet só.
 *
 *   npm run conferir:administradores
 *   npx tsx scripts/administradores-em-dois-buffets.ts --ambiente .env.outro    outro arquivo com SUPABASE_URL e SUPABASE_SECRET_KEY
 */
import { fileURLToPath } from 'node:url';
import { configuracaoDoSupabase, criarClienteDoServidor, lerArquivoDeAmbiente } from '../server/armazenamento-supabase';
import { administradoresEmVariosBuffets, type Membro } from '../server/membros';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const indice = process.argv.indexOf('--ambiente');
lerArquivoDeAmbiente(raiz, indice >= 0 ? process.argv[indice + 1] : '.env');
const supabase = configuracaoDoSupabase();
if (!supabase) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SECRET_KEY.');
  process.exit(1);
}
const cliente = criarClienteDoServidor(supabase.url, supabase.chaveSecreta);

// as participações de administrador, de 1000 em 1000 (o limite de linhas por resposta do Supabase); só leitura
const administradores: Membro[] = [];
for (let inicio = 0; ; inicio += 1000) {
  const { data, error } = await cliente.from('membros_dos_buffets').select('buffet_id, email, papel').eq('papel', 'adm').order('buffet_id').order('email').range(inicio, inicio + 999);
  if (error) throw new Error(`Participações de administrador: ${error.message}`);
  const linhas = (data ?? []) as { buffet_id: string; email: string; papel: string }[];
  for (const l of linhas) administradores.push({ buffetId: l.buffet_id, usuarioId: '', email: l.email, papel: 'adm', ativo: true });
  if (linhas.length < 1000) break;
}

const { data: buffets, error } = await cliente.from('buffets').select('id, nome');
if (error) throw new Error(`Buffets: ${error.message}`);
const nomes = new Map(((buffets ?? []) as { id: string; nome: string }[]).map((b) => [b.id, b.nome]));

const repetidos = administradoresEmVariosBuffets(administradores);
if (!repetidos.length) console.log('Nenhum e-mail é administrador de mais de um buffet.');
else {
  console.log('E-mails administradores em mais de um buffet:');
  for (const r of repetidos) console.log(`${r.email}: ${r.buffets.map((id) => nomes.get(id) ?? id).join(', ')}`);
}
