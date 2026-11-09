import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarHeart, Package } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { AbasDasSecoes } from '@/adm/secao-de-configuracao';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { DialogFooter } from '@/componentes/ui/dialog';
import { Label } from '@/componentes/ui/label';
import { criarNossosModelos, type NossosModelos as Modelos, type ProdutoDosModelos } from '@/dados/nossos-modelos';
import { emFrase } from '@/lib/titulo';
import { AVISO_DE_ENCOMENDAS_EM_ABERTO, AVISO_DE_EXCLUIR } from './produtos-festasalva';

type Aba = 'produtos' | 'receitas' | 'eventos';
const ABAS: { id: Aba; titulo: string; icone: typeof Package }[] = [
  { id: 'produtos', titulo: 'Produtos', icone: Package },
  { id: 'receitas', titulo: 'Receitas', icone: BookOpen },
  { id: 'eventos', titulo: 'Eventos', icone: CalendarHeart },
];

/** Um item da lista: o id no Regra 3, o texto da caixinha e se o buffet já tem. */
interface Item {
  id: string;
  texto: string;
  noBuffet: boolean;
}
const doProduto = (p: ProdutoDosModelos): Item => ({ id: p.id, texto: `${emFrase(p.nome)} (${p.categoria})`, noBuffet: p.noBuffet });

const mensagemDo = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/**
 * `/adm/nossos-modelos` (desenho de 09/11/2026): o catálogo do Regra 3 que o buffet copia quando quiser, em três abas:
 * Produtos (cada um vem com a receita), Receitas (só a receita) e Eventos › Natal ("Pegar tudo do Natal" ou "Escolher
 * itens"). O que o buffet já tem aparece como "Já está no seu buffet" e não duplica; o produto copiado pode sair do
 * buffet ("Excluir", com o aviso de sempre). No Regra 3 a página mostra o catálogo, a marca do Natal de cada produto, o
 * "Oferecer" de cada receita e, em cada produto e receita, "Avisar os buffets" (desenho de 09/11/2026, item 4: o aviso vai
 * só aos buffets que têm a cópia, com um recado opcional).
 */
export function NossosModelos() {
  const api = useMemo(() => criarNossosModelos(), []);
  const consultas = useQueryClient();
  const lista = useQuery({ queryKey: ['nossos-modelos'], queryFn: () => api.listar() });
  const [aba, setAba] = useState<Aba>('produtos');
  const [comEncomenda, setComEncomenda] = useState(false);

  const mudar = useMutation({
    // devolve os que ficaram por ter encomenda em aberto (só ao excluir)
    mutationFn: async ({ acao, ids }: { acao: 'copiar-produtos' | 'excluir-produtos' | 'copiar-receitas'; ids: string[] }): Promise<string[]> => {
      if (acao === 'excluir-produtos') return (await api.excluirProdutos(ids)).mantidos;
      if (acao === 'copiar-produtos') await api.copiarProdutos(ids);
      else await api.copiarReceitas(ids);
      return [];
    },
    onSuccess: async (mantidos) => {
      setComEncomenda(mantidos.length > 0);
      // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
      await consultas.invalidateQueries();
    },
  });
  const natal = useMutation({
    mutationFn: ({ id, valor }: { id: string; valor: boolean }) => api.marcarNatal(id, valor),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });
  // as receitas oferecidas (só no Regra 3; decisão da dona de 09/11/2026)
  const oferecer = useMutation({
    mutationFn: ({ id, valor }: { id: string; valor: boolean }) => api.oferecerReceita(id, valor),
    onSuccess: () => consultas.invalidateQueries({ queryKey: ['nossos-modelos'] }),
  });

  const dados = lista.data;
  const ocupado = mudar.isPending;
  const copiarProdutos = (ids: string[]) => mudar.mutateAsync({ acao: 'copiar-produtos', ids });
  const excluirProdutos = (ids: string[]) => mudar.mutateAsync({ acao: 'excluir-produtos', ids });

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo="Nossos modelos" />
      <div className="mb-4">
        <AbasDasSecoes rotulo="Nossos modelos" deitadas ativa={aba} aoEscolher={(id) => setAba(id as Aba)} partes={ABAS} />
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`} className="cartao grid gap-3 p-4">
        {lista.isLoading ? (
          <Carregando />
        ) : lista.isError || !dados ? (
          <Alerta>{lista.error instanceof Error ? lista.error.message : 'Não foi possível carregar.'}</Alerta>
        ) : dados.regra3 ? (
          <NoRegra3
            aba={aba}
            dados={dados}
            aoMarcar={(id, valor) => natal.mutate({ id, valor })}
            aoOferecer={(id, valor) => oferecer.mutate({ id, valor })}
            aoAvisar={(item, id, recado) => api.avisar(item, id, recado)}
            ocupado={natal.isPending || oferecer.isPending}
          />
        ) : aba === 'produtos' ? (
          <ListaParaCopiar key="produtos" rotulo="Produtos" itens={dados.produtos.map(doProduto)} ocupado={ocupado} aoCopiar={copiarProdutos} aoExcluir={excluirProdutos} />
        ) : aba === 'receitas' ? (
          <ListaParaCopiar
            key="receitas"
            rotulo="Receitas"
            itens={dados.receitas.map((r) => ({ id: r.id, texto: `${emFrase(r.titulo)} (${r.categoria})`, noBuffet: r.noBuffet }))}
            ocupado={ocupado}
            aoCopiar={(ids) => mudar.mutateAsync({ acao: 'copiar-receitas', ids })}
          />
        ) : (
          <Natal produtos={dados.produtos.filter((p) => p.natal)} ocupado={ocupado} aoCopiar={copiarProdutos} aoExcluir={excluirProdutos} />
        )}
        {comEncomenda && <p role="status" className="text-sm text-muted-foreground">{AVISO_DE_ENCOMENDAS_EM_ABERTO}</p>}
        {mudar.isError && <Alerta className="mb-0">{mensagemDo(mudar.error)}</Alerta>}
        {natal.isError && <Alerta className="mb-0">{mensagemDo(natal.error)}</Alerta>}
        {oferecer.isError && <Alerta className="mb-0">{mensagemDo(oferecer.error)}</Alerta>}
      </div>
    </div>
  );
}

/** Eventos › Natal: copiar todos os do Natal que faltam de uma vez, ou escolher na lista. */
function Natal({
  produtos,
  ocupado,
  aoCopiar,
  aoExcluir,
}: {
  produtos: ProdutoDosModelos[];
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir(ids: string[]): Promise<unknown>;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const faltam = produtos.filter((p) => !p.noBuffet).map((p) => p.id);
  return (
    <section aria-labelledby="titulo-do-natal" className="grid gap-3">
      <h2 id="titulo-do-natal" className="sobretitulo">
        Natal
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button disabled={ocupado || faltam.length === 0} onClick={() => void aoCopiar(faltam).catch(() => undefined)}>
          Pegar tudo do Natal
        </Button>
        <Button variant="outline" aria-pressed={escolhendo} onClick={() => setEscolhendo((e) => !e)}>
          Escolher itens
        </Button>
      </div>
      {escolhendo && <ListaParaCopiar rotulo="Natal" itens={produtos.map(doProduto)} ocupado={ocupado} aoCopiar={aoCopiar} aoExcluir={aoExcluir} />}
    </section>
  );
}

/**
 * A lista com uma caixinha por item, "Marcar todos" e a marca "Já está no seu buffet". "Copiar para o meu buffet" leva os
 * marcados que o buffet ainda não tem; "Excluir" (só nos produtos, com o aviso antes) tira os marcados que ele já tem.
 */
function ListaParaCopiar({
  rotulo,
  itens,
  ocupado,
  aoCopiar,
  aoExcluir,
}: {
  rotulo: string;
  itens: Item[];
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir?(ids: string[]): Promise<unknown>;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const paraCopiar = itens.filter((i) => marcados.has(i.id) && !i.noBuffet).map((i) => i.id);
  const paraExcluir = itens.filter((i) => marcados.has(i.id) && i.noBuffet).map((i) => i.id);

  async function fazer(acao: (ids: string[]) => Promise<unknown>, ids: string[]) {
    try {
      await acao(ids);
      setMarcados(new Set());
      setConfirmando(false);
    } catch {
      // o erro aparece embaixo da lista (o estado da mudança)
    }
  }
  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <>
      {itens.length > 0 && (
        <CaixaDeSelecao
          rotulo="Marcar todos"
          classeDoContorno="items-center font-medium"
          checked={marcados.size === itens.length}
          indeterminado={marcados.size > 0 && marcados.size < itens.length}
          disabled={ocupado}
          onChange={(e) => setMarcados(e.target.checked ? new Set(itens.map((i) => i.id)) : new Set())}
        />
      )}
      <ul className="grid gap-2" aria-label={rotulo}>
        {itens.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <CaixaDeSelecao checked={marcados.has(i.id)} onChange={() => alternar(i.id)} disabled={ocupado} rotulo={i.texto} />
            {i.noBuffet && <span className="text-[13px] font-medium text-success">Já está no seu buffet</span>}
          </li>
        ))}
      </ul>
      {confirmando && aoExcluir ? (
        <div className="grid gap-3" role="alertdialog" aria-label="Excluir">
          <p className="text-sm">{AVISO_DE_EXCLUIR}</p>
          <DialogFooter>
            <Button variant="outline" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={ocupado} onClick={() => void fazer(aoExcluir, paraExcluir)}>
              Excluir
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <DialogFooter>
          {aoExcluir && (
            <Button variant="outline" disabled={ocupado || paraExcluir.length === 0} onClick={() => setConfirmando(true)}>
              Excluir
            </Button>
          )}
          <Button disabled={ocupado || paraCopiar.length === 0} onClick={() => void fazer(aoCopiar, paraCopiar)}>
            Copiar para o meu buffet
          </Button>
        </DialogFooter>
      )}
    </>
  );
}

/**
 * No Regra 3: o catálogo; em Produtos, a marca do Natal de cada um; em Receitas, "Oferecer" (a receita aparece para os
 * buffets copiarem). As duas marcas mudam na hora.
 */
function NoRegra3({
  aba,
  dados,
  aoMarcar,
  aoOferecer,
  aoAvisar,
  ocupado,
}: {
  aba: Aba;
  dados: Modelos;
  aoMarcar(id: string, natal: boolean): void;
  aoOferecer(id: string, oferecida: boolean): void;
  aoAvisar: AoAvisar;
  ocupado: boolean;
}) {
  if (aba === 'receitas')
    return (
      <ul className="grid gap-2" aria-label="Receitas">
        {dados.receitas.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-sm">{`${emFrase(r.titulo)} (${r.categoria})`}</span>
            <CaixaDeSelecao
              rotulo="Oferecer"
              aria-label={`${emFrase(r.titulo)}: oferecer`}
              checked={r.oferecida === true}
              disabled={ocupado}
              onChange={(e) => aoOferecer(r.id, e.target.checked)}
            />
            <AvisarOsBuffets aoAvisar={(recado) => aoAvisar('receita', r.id, recado)} />
          </li>
        ))}
      </ul>
    );
  if (aba === 'eventos')
    return (
      <section aria-labelledby="titulo-do-natal" className="grid gap-3">
        <h2 id="titulo-do-natal" className="sobretitulo">
          Natal
        </h2>
        <ListaSimples rotulo="Natal" textos={dados.produtos.filter((p) => p.natal).map(doProduto)} />
      </section>
    );
  return (
    <ul className="grid gap-2" aria-label="Produtos">
      {dados.produtos.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-sm">{doProduto(p).texto}</span>
          <CaixaDeSelecao rotulo="Natal" aria-label={`${emFrase(p.nome)}: Natal`} checked={p.natal} disabled={ocupado} onChange={(e) => aoMarcar(p.id, e.target.checked)} />
          <AvisarOsBuffets aoAvisar={(recado) => aoAvisar('produto', p.id, recado)} />
        </li>
      ))}
    </ul>
  );
}

type AoAvisar = (item: 'produto' | 'receita', id: string, recado: string) => Promise<number>;

/** O recado opcional do ADM do Regra 3 (o servidor corta no mesmo tamanho). */
const MAXIMO_DO_RECADO = 500;

/** A quantos buffets o aviso foi. */
const resultadoDoAviso = (buffets: number) =>
  buffets === 0 ? 'Nenhum buffet tem uma cópia deste item.' : `Aviso enviado para ${buffets} ${buffets === 1 ? 'buffet' : 'buffets'}.`;

/**
 * "Avisar os buffets" numa linha do Regra 3: abre o "Recado (opcional)" e "Enviar aviso"; o aviso vai só aos buffets que
 * têm a cópia do item (o servidor escolhe). Depois mostra a quantos foi.
 */
function AvisarOsBuffets({ aoAvisar }: { aoAvisar(recado: string): Promise<number> }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [recado, setRecado] = useState('');
  const enviar = useMutation({
    mutationFn: () => aoAvisar(recado.trim()),
    onSuccess: () => {
      setAberto(false);
      setRecado('');
    },
  });
  return (
    <div className="basis-full">
      {aberto ? (
        <div className="grid gap-2 rounded-md border border-border p-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-recado`}>Recado (opcional)</Label>
            <textarea
              id={`${id}-recado`}
              className="campo-caixa h-auto min-h-[4rem] resize-y py-2 text-[15px] leading-snug"
              value={recado}
              maxLength={MAXIMO_DO_RECADO}
              onChange={(e) => setRecado(e.target.value)}
            />
          </div>
          {enviar.isError && <Alerta className="mb-0">{mensagemDo(enviar.error)}</Alerta>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" disabled={enviar.isPending} onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button size="sm" disabled={enviar.isPending} onClick={() => enviar.mutate()}>
              Enviar aviso
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              enviar.reset();
              setAberto(true);
            }}
          >
            Avisar os buffets
          </Button>
          {enviar.isSuccess && (
            <span role="status" className="text-[13px] text-muted-foreground">
              {resultadoDoAviso(enviar.data)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function ListaSimples({ rotulo, textos }: { rotulo: string; textos: { id: string; texto: string }[] }) {
  return (
    <ul className="grid gap-2" aria-label={rotulo}>
      {textos.map((t) => (
        <li key={t.id} className="text-sm">
          {t.texto}
        </li>
      ))}
    </ul>
  );
}
