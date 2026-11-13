/**
 * Administração geral › Modelos festa salva (pedido da dona de 12/11/2026, desenho `biblioteca-modelos-analise.md`): a
 * biblioteca dos modelos, independente da loja Regra 3. O início tem o título, uma frase curta e a lista das cinco partes
 * (Insumos, Produtos, Receitas, Embalagens, Eventos; pedido da dona de 13/11/2026: uma por linha, não cartões); cada linha
 * abre a página dela, com "Voltar a Modelos festa salva",
 * o botão de adicionar, a lista com busca e, em cada item, ver, editar e excluir. As páginas são as telas de sempre do ADM
 * em "modo biblioteca" (`ProvedorDaBiblioteca`): leem e gravam só na biblioteca, pela rota dela.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, ChevronRight, Box, CalendarHeart, Carrot, LibraryBig, ShoppingBag, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { useEmbalagens, useProdutos, useReceitas } from '@/dados/consultas';
import { useInsumos } from '@/dados/consultas-estoque';
import { criarNossosModelos } from '@/dados/nossos-modelos';
import { CAMINHO_DOS_MODELOS, CARTOES_DOS_MODELOS, caminhoDaBiblioteca, DESCRICAO_DOS_MODELOS, VOLTAR_AOS_MODELOS, type TipoDaBiblioteca } from '@/dominio/biblioteca';
import { NOME_DOS_MODELOS } from '@/dominio/nome-dos-modelos';
import { numeroBR } from '@/dominio/dinheiro';
import { Embalagens } from './embalagens';
import { Insumos } from './insumos';
import { AbrirModelo, type ItemParaAbrir } from './modelo-do-festa-salva';
import { ProvedorDaBiblioteca } from './na-biblioteca';
import { EventosNoRegra3 } from './nossos-modelos';
import { Produtos } from './produtos';
import { Receitas } from './receitas';

const ICONES: Record<TipoDaBiblioteca, LucideIcon> = { insumos: Carrot, produtos: ShoppingBag, receitas: BookOpen, embalagens: Box, eventos: CalendarHeart };

/** `/adm/geral/modelos/*`: tudo dentro da biblioteca (os repositórios, as consultas e as fotos dela). */
export function LayoutDosModelos() {
  return (
    <ProvedorDaBiblioteca>
      <Outlet />
    </ProvedorDaBiblioteca>
  );
}

/** A lista da gestão (os eventos e as oferecidas), lida na biblioteca. */
function useGestao() {
  const [api] = useState(() => criarNossosModelos(undefined, { gestao: true }));
  return { api, lista: useQuery({ queryKey: ['nossos-modelos'], queryFn: () => api.listar() }) };
}

/** Quantos itens cada cartão tem. */
function useContagens(): Partial<Record<TipoDaBiblioteca, number>> {
  const insumos = useInsumos();
  const produtos = useProdutos();
  const receitas = useReceitas();
  const embalagens = useEmbalagens();
  const { lista } = useGestao();
  return {
    insumos: insumos.data?.length,
    produtos: produtos.data?.length,
    receitas: receitas.data?.length,
    embalagens: embalagens.data?.length,
    eventos: lista.data?.eventos.length,
  };
}

/** `/adm/geral/modelos`: o título, a frase e a lista das cinco partes, uma por linha (a contagem à direita). */
export function InicioDosModelos() {
  const contagens = useContagens();
  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo={NOME_DOS_MODELOS} icone={LibraryBig} texto={DESCRICAO_DOS_MODELOS} />
      <ul aria-label={NOME_DOS_MODELOS} className="cartao overflow-hidden">
        {CARTOES_DOS_MODELOS.map((c) => {
          const Icone = ICONES[c.tipo];
          const n = contagens[c.tipo];
          return (
            <li key={c.tipo} className="border-t border-border/60 first:border-t-0">
              <Link
                to={caminhoDaBiblioteca(c.tipo)}
                className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-geral-suave text-geral-forte">
                  <Icone className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{c.nome}</span>
                  <span className="block text-[13px] leading-snug text-muted-foreground">{c.descricao}</span>
                </span>
                <span className="numeros shrink-0 text-[13px] font-medium text-fraca">{n === undefined ? '…' : `${numeroBR(n, 0)} ${n === 1 ? c.um : c.varios}`}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-fraca transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "← Voltar a Modelos festa salva", no alto de cada página. */
function VoltarAosModelos() {
  return (
    <Link
      to={CAMINHO_DOS_MODELOS}
      className="-ml-2 mt-6 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-primary-forte transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {VOLTAR_AOS_MODELOS}
    </Link>
  );
}

const pagina = (Tela: () => JSX.Element | null) =>
  function PaginaDaBiblioteca() {
    return (
      <>
        <VoltarAosModelos />
        <Tela />
      </>
    );
  };

export const ProdutosDosModelos = pagina(() => <Produtos />);
export const ReceitasDosModelos = pagina(() => <Receitas />);
export const InsumosDosModelos = pagina(() => <Insumos />);
export const EmbalagensDosModelos = pagina(() => <Embalagens />);

/** `/adm/geral/modelos/eventos`: os eventos (Novo evento, Editar, Excluir, Escolher itens), como na gestão de antes. */
export const EventosDosModelos = pagina(function Eventos() {
  const { api, lista } = useGestao();
  const [aberto, setAberto] = useState<ItemParaAbrir | null>(null);
  return (
    <>
      <Cabecalho titulo="Eventos" icone={CalendarHeart} />
      {lista.isLoading ? (
        <Carregando />
      ) : lista.isError || !lista.data ? (
        <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
      ) : (
        <EventosNoRegra3 api={api} dados={lista.data} aoAbrir={(id) => setAberto({ item: 'produto', id, noBuffet: true })} />
      )}
      {aberto && <AbrirModelo aberto={aberto} regra3 aoFechar={() => setAberto(null)} />}
    </>
  );
});
