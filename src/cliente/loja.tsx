import { useEffect } from 'react';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useAgenda, useEmbalagens, useProdutos } from '@/dados/consultas';
import { encomendasEncerradas } from '@/dominio/agenda';
import { CATEGORIAS, estaAVenda } from '@/dominio/produtos';
import { relogio } from '@/lib/relogio';
import { LinhaDoProduto } from './linha-do-produto';
import { AVISO_DE_ESGOTADOS, useSacola } from './sacola';

export function Loja() {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  const agenda = useAgenda();
  const encerradas = !!agenda.data && encomendasEncerradas(agenda.data, relogio.agora());
  const { saiuEsgotado, dispensarAviso } = useSacola();
  // O aviso de itens esgotados vale para esta visita à loja.
  useEffect(() => dispensarAviso, [dispensarAviso]);

  const erro = produtos.isError || embalagens.isError;
  const pronto = !!produtos.data && !!embalagens.data;
  // Esgotados não aparecem para o cliente; voltam quando ficam à venda de novo.
  const secoes = CATEGORIAS.map((categoria) => ({
    categoria,
    itens: (pronto ? produtos.data : []).filter((p) => p.categoria === categoria && estaAVenda(p)),
  })).filter((s) => s.itens.length > 0);

  return (
    <>
      <Cabecalho titulo="Encomendas de Natal" />
      <div className="mx-auto max-w-2xl">
        {encerradas && <Alerta tipo="aviso">Encomendas encerradas.</Alerta>}
        {saiuEsgotado && <Alerta tipo="aviso">{AVISO_DE_ESGOTADOS}</Alerta>}
        {pronto ? null : erro ? null : <Carregando />}
        {erro && <Alerta>Não foi possível carregar os produtos.</Alerta>}
        {secoes.length > 0 && (
          <nav aria-label="Categorias" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
            {secoes.map((s) => (
              <button
                key={s.categoria}
                type="button"
                onClick={() => document.getElementById(`categoria-${s.categoria}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
                className="shrink-0 whitespace-nowrap rounded-full border bg-card px-3.5 py-1.5 text-[13px] hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {s.categoria}
              </button>
            ))}
          </nav>
        )}
        {secoes.map((s) => (
          <section key={s.categoria} id={`categoria-${s.categoria}`} className="mb-7 scroll-mt-20">
            <h2 className="sobretitulo mb-2.5">{s.categoria}</h2>
            <ul className="cartao overflow-hidden">
              {s.itens.map((p) => (
                <li key={p.id} className="border-t border-border/60 first:border-t-0">
                  <LinhaDoProduto produto={p} embalagem={embalagens.data!.find((e) => e.id === p.embalagemId)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
