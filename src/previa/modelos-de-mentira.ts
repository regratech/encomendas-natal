/**
 * As respostas de mentira de `/api/nossos-modelos*` para a prévia local de Modelos festa salva (11/11/2026): a lista (os
 * produtos e as receitas do exemplo, alguns já na loja), a janela só de leitura de um produto e de uma receita (com as
 * fotos de exemplo de `src/previa/amostras/`) e copiar. Só na prévia: nada é gravado e nada vai para o build.
 */
import type { EventoDosModelosNaTela } from '@/dados/nossos-modelos';
import type { Repositorios } from '@/dados/repositorios';
import { ehReceitaNova } from '@/dominio/fichas';
import type { Receita } from '@/dominio/produtos';

const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json' } });

function paraVer(r: Receita) {
  if (ehReceitaNova(r))
    return {
      id: r.id,
      titulo: r.titulo,
      categoria: r.categoria,
      ...(r.descricao && { descricao: r.descricao }),
      ...(r.rendimento && { rendimento: r.rendimento }),
      ingredientes: (r.componentes ?? []).map((c) => ({ nome: c.id, quantidade: c.quantidade, unidade: c.unidade })),
      passos: r.passos ?? [],
    };
  return {
    id: r.id,
    titulo: r.titulo,
    categoria: r.categoria,
    preparos: r.blocos.map((b) => ({
      nome: b.nome,
      meta: Object.entries(b.meta ?? {})
        .filter(([, v]) => v?.trim())
        .map(([nome, valor]) => ({ nome, valor })),
      ingredientes: b.ingredientes.map(([nome, quantidade, unidade]) => ({ nome, quantidade, unidade })),
      passos: b.passos ?? [],
      observacoes: b.observacoes ?? [],
    })),
  };
}

/** Troca o `fetch` da página: `/api/nossos-modelos*` responde com os dados de exemplo; o resto segue como antes. */
export async function modelosDeMentira(repos: Repositorios, regra3: boolean) {
  const produtos = await repos.produtos.listar();
  const receitas = await repos.receitas.listar();
  // a cada quatro produtos e a cada três receitas, um já está na loja (os outros abrem a janela só de leitura)
  const naLoja = new Set<string>([...produtos.filter((_, i) => i % 4 === 0).map((p) => p.id), ...receitas.filter((_, i) => i % 3 === 0).map((r) => r.id)]);
  // os eventos de exemplo (11/11/2026): o Natal com quase todos, a Páscoa com datas e descrição e um sem nada
  const ids = produtos.map((p) => p.id);
  const eventos: EventoDosModelosNaTela[] = [
    { id: 'natal', nome: 'Natal', produtos: ids.slice(0, Math.max(1, ids.length - 2)) },
    { id: 'pascoa', nome: 'Páscoa', inicio: '2027-03-20', fim: '2027-03-28', descricao: 'Colombas, ovos recheados e tortas para o almoço de domingo.', produtos: ids.slice(0, 3) },
    { id: 'maes', nome: 'Dia das mães', inicio: '2027-05-01', produtos: [] },
  ];
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (entrada: RequestInfo | URL, opcoes: RequestInit = {}) => {
    const endereco = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.pathname + entrada.search : entrada.url;
    const caminho = endereco.split('?')[0];
    // a lista da gestão (12/11/2026) vem da biblioteca dos modelos: a mesma de exemplo
    const daGestao = caminho === '/api/plataforma/biblioteca/modelos';
    if (!daGestao && !caminho.startsWith('/api/nossos-modelos') && !caminho.startsWith('/api/produtos-festasalva')) return original(entrada, opcoes);
    const corpo = opcoes.body ? JSON.parse(String(opcoes.body)) : {};
    if (caminho === '/api/nossos-modelos' || daGestao)
      return json({
        regra3: regra3 || daGestao,
        produtos: produtos.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, natal: true, noBuffet: !regra3 && naLoja.has(p.id) })),
        receitas: receitas.map((r) => ({ id: r.id, titulo: r.titulo, categoria: r.categoria || 'Sem categoria', noBuffet: !regra3 && naLoja.has(r.id), ...(regra3 && { oferecida: true }) })),
        eventos,
      });
    const doProduto = /^\/api\/nossos-modelos\/produtos\/([^/]+)$/.exec(caminho);
    if (doProduto) {
      const p = produtos.find((x) => x.id === decodeURIComponent(doProduto[1]));
      if (!p) return json({ erro: 'Um dos produtos escolhidos não existe mais no Festa salva. Atualize a lista e escolha novamente.' }, 400);
      const receita = receitas.find((r) => r.id === p.receitaId);
      return json({
        produto: {
          id: p.id,
          nome: p.nome,
          categoria: p.categoria,
          descricao: p.descricao ?? 'Feito com ingredientes frescos, montado no dia da entrega.',
          pesoOuQuantidade: p.pesoOuQuantidade ?? '1,2 kg',
          servePessoas: p.servePessoas ?? 10,
          unidadeDeVenda: p.unidadeDeVenda ?? 'unidade',
          preco: 89.9,
          fotos: ['foto-1.svg', 'foto-2.svg', 'foto-3.svg'].map((id) => ({ id, tipo: 'image/svg+xml' })),
          videos: [],
          ...(receita && { receita: paraVer(receita) }),
        },
      });
    }
    const daReceita = /^\/api\/nossos-modelos\/receitas\/([^/]+)$/.exec(caminho);
    if (daReceita && !opcoes.body) {
      const r = receitas.find((x) => x.id === decodeURIComponent(daReceita[1]));
      return r ? json({ receita: paraVer(r) }) : json({ erro: 'Uma das receitas escolhidas não existe mais no Festa salva. Atualize a lista e escolha novamente.' }, 400);
    }
    if (caminho === '/api/produtos-festasalva/importar' || caminho === '/api/nossos-modelos/receitas/copiar') {
      (corpo.ids as string[]).forEach((id) => naLoja.add(id));
      return json({ ok: true });
    }
    // os eventos (11/11/2026): criar, mudar, excluir e pôr ou tirar itens, só na memória
    if (caminho === '/api/nossos-modelos/eventos') {
      const novo = { id: globalThis.crypto.randomUUID(), ...corpo, produtos: [] };
      eventos.push(novo);
      return json({ evento: novo });
    }
    const doEvento = /^\/api\/nossos-modelos\/eventos\/([^/]+)(?:\/(excluir|itens))?$/.exec(caminho);
    if (doEvento) {
      const i = eventos.findIndex((e) => e.id === decodeURIComponent(doEvento[1]));
      if (i < 0) return json({ erro: 'Este evento não existe mais. Atualize a página.' }, 400);
      const e = eventos[i];
      if (doEvento[2] === 'excluir') eventos.splice(i, 1);
      else if (doEvento[2] === 'itens') {
        const ids = corpo.ids as string[];
        eventos[i] = { ...e, produtos: corpo.dentro ? [...e.produtos, ...ids.filter((x) => !e.produtos.includes(x))] : e.produtos.filter((x) => !ids.includes(x)) };
      } else eventos[i] = { ...corpo, id: e.id, produtos: e.produtos };
      return json({ ok: true, evento: eventos[i] });
    }
    return json({ erro: 'Endereço não encontrado' }, 404);
  };
}
