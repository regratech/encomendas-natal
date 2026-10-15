import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FilePlus2, Save, ShoppingCart, Trash2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras, useProdutos } from '@/dados/consultas';
import { useCadastro } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { lerNumero, numeroBR } from '@/dominio/dinheiro';
import {
  calcularPlanoDeEvento,
  comprasDoPlano,
  consumoSugerido,
  textoDoConsumo,
  validarPlanoDeEvento,
  type ConsumoPorPessoa,
  type DadosDoPlanoDeEvento,
  type ItemDoPlanoDeEvento,
  type LinhaDoPlano,
  type PlanoDeEvento,
} from '@/dominio/evento';
import type { Produto } from '@/dominio/produtos';
import { emTitulo } from '@/lib/titulo';
import { AbasDaProducao } from './abas-da-producao';
import { AvisoDeSucesso, ListaDeErros, mensagemDoErro, quantidadeComUnidade } from './estoque-comum';

/** O formulário do plano: como os campos estão escritos. */
interface Rascunho {
  id?: string;
  nome: string;
  data: string;
  convidados: string;
  itens: ItemDoPlanoDeEvento[];
  compras: Record<string, number>;
}
const VAZIO: Rascunho = { nome: '', data: '', convidados: '', itens: [], compras: {} };
const doPlano = (p: PlanoDeEvento): Rascunho => ({ id: p.id, nome: p.nome, data: p.data ?? '', convidados: String(p.convidados), itens: p.itens, compras: p.compras ?? {} });

type TipoDoConsumo = 'g' | 'ml' | 'und' | 'pessoas';
const TIPOS_DO_CONSUMO: { id: TipoDoConsumo; nome: string }[] = [
  { id: 'g', nome: 'g por Pessoa' },
  { id: 'ml', nome: 'ml por Pessoa' },
  { id: 'und', nome: 'und por Pessoa' },
  { id: 'pessoas', nome: 'Pessoas por Unidade' },
];
const tipoDe = (c: ConsumoPorPessoa | null | undefined): TipoDoConsumo => (!c ? 'g' : c.tipo === 'pessoas-por-unidade' ? 'pessoas' : c.unidade);
const valorDe = (c: ConsumoPorPessoa | null | undefined) => (!c ? undefined : c.tipo === 'pessoas-por-unidade' ? c.pessoas : c.quantidade);
const consumoDe = (tipo: TipoDoConsumo, valor: number): ConsumoPorPessoa =>
  tipo === 'pessoas' ? { tipo: 'pessoas-por-unidade', pessoas: valor } : { tipo: 'quantidade', quantidade: valor, unidade: tipo };

/**
 * `/adm/producao/evento` — Planejar Evento (pedido da dona de 16/10/2026). A pessoa informa o evento (nome, data,
 * convidados) e escolhe os produtos. Para cada produto vale o consumo por pessoa (o do cadastro ou o sugerido pela
 * planilha, que dá para trocar); o sistema mostra as unidades (para cima só no fim, e dá para editar), os insumos e os
 * preparos que elas pedem, o estoque de agora e o que comprar (também editável). "Gerar Lista de Compras" põe os
 * insumos na lista com a origem "Evento: <nome>", sem duplicar. Planejar nunca baixa o estoque. O plano fica guardado.
 */
export function PlanejarEvento() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const produtos = useProdutos();
  const { cadastro, carregando, erro } = useCadastro();
  const planos = useQuery({ queryKey: ['planos-de-evento'], queryFn: () => repos.planosDeEvento.listar() });
  const [r, setR] = useState<Rascunho>(VAZIO);
  const [escolha, setEscolha] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');

  const convidados = lerNumero(r.convidados);
  const calculado = useMemo(
    () => (cadastro && produtos.data && convidados !== null && convidados > 0 ? calcularPlanoDeEvento({ convidados, itens: r.itens, compras: r.compras }, produtos.data, cadastro) : null),
    [cadastro, produtos.data, convidados, r.itens, r.compras],
  );
  const dados = (): DadosDoPlanoDeEvento => ({
    ...(r.id ? { id: r.id } : {}),
    nome: r.nome,
    ...(r.data ? { data: r.data } : {}),
    convidados: convidados !== null && Number.isInteger(convidados) ? convidados : Number.NaN,
    itens: r.itens,
    ...(Object.keys(r.compras).length ? { compras: r.compras } : {}),
  });
  const aoSalvar = async (p: PlanoDeEvento, mensagem: string) => {
    setR(doPlano(p));
    setErros([]);
    setAviso(mensagem);
    await consultas.invalidateQueries({ queryKey: ['planos-de-evento'] });
  };
  const salvar = useMutation({ mutationFn: () => repos.planosDeEvento.salvar(dados()), onSuccess: (p) => aoSalvar(p, 'Plano Salvo.') });
  const gerar = useMutation({
    mutationFn: async () => {
      const salvo = await repos.planosDeEvento.salvar(dados());
      return repos.planosDeEvento.gerarListaDeCompras(salvo.id, calculado ? comprasDoPlano(calculado) : []);
    },
    onSuccess: async (p) => {
      await invalidarCompras(consultas);
      await aoSalvar(p, `Lista de Compras Gerada: os Itens Entraram com a Origem "Evento: ${p.nome}".`);
    },
  });
  const excluir = useMutation({
    mutationFn: (id: string) => repos.planosDeEvento.excluir(id),
    onSuccess: async () => {
      setR(VAZIO);
      setAviso('Plano Excluído.');
      await consultas.invalidateQueries({ queryKey: ['planos-de-evento'] });
      await invalidarCompras(consultas);
    },
  });
  const salvarConsumo = useMutation({
    mutationFn: (p: Produto) => {
      const item = r.itens.find((i) => i.produtoId === p.id);
      return repos.produtos.salvar({ ...p, ...(item?.consumo ? { consumoPorPessoa: item.consumo } : {}) });
    },
    onSuccess: async (_v, p) => {
      setAviso(`Consumo por Pessoa Salvo no Produto ${p.nome}.`);
      await consultas.invalidateQueries({ queryKey: ['produtos'] });
    },
  });

  function conferir(): boolean {
    setAviso('');
    const recusas = validarPlanoDeEvento(dados()).map((m) => emTitulo(m));
    setErros(recusas);
    return recusas.length === 0;
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (conferir() && !salvar.isPending) salvar.mutate();
  }
  const mudarItem = (produtoId: string, mudar: (i: ItemDoPlanoDeEvento) => ItemDoPlanoDeEvento) =>
    setR((x) => ({ ...x, itens: x.itens.map((i) => (i.produtoId === produtoId ? mudar(i) : i)) }));

  const pronto = !!produtos.data && !!cadastro;
  const disponiveis = (produtos.data ?? []).filter((p) => !r.itens.some((i) => i.produtoId === p.id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const falha = [salvar, gerar, excluir, salvarConsumo].find((m) => m.isError)?.error;
  return (
    <>
      <AbasDaProducao />
      <Cabecalho titulo="Planejar Evento" texto="Quantos Convidados, Quais Produtos e Quanto Cada Pessoa Come: o Sistema Calcula o que Produzir e o que Comprar. Planejar Não Mexe no Estoque." />
      {erro && <Alerta>Não Foi Possível Carregar o Cadastro.</Alerta>}
      {(carregando || produtos.isLoading) && <Carregando />}
      {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
      {pronto && (
        <>
          <section aria-label="Plano Aberto" className="mb-5 flex flex-wrap items-end gap-2">
            <div className="min-w-[14rem] flex-1">
              <label className="sobretitulo mb-1 block" htmlFor="plano-salvo">
                Planos Salvos
              </label>
              <Seletor
                id="plano-salvo"
                value={r.id ?? ''}
                onChange={(e) => {
                  const p = planos.data?.find((x) => x.id === e.target.value);
                  setAviso('');
                  setErros([]);
                  setR(p ? doPlano(p) : VAZIO);
                }}
              >
                <option value="">Novo Plano</option>
                {(planos.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {p.data ? ` (${p.data.split('-').reverse().join('/')})` : ''}
                  </option>
                ))}
              </Seletor>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setR(VAZIO);
                setErros([]);
                setAviso('');
              }}
            >
              <FilePlus2 aria-hidden />
              Novo Plano
            </Button>
          </section>

          <form onSubmit={enviar} noValidate className="grid gap-5">
            <section aria-label="Evento" className="cartao grid gap-3 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:p-5">
              <Campo rotulo="Nome do Evento" autoComplete="off" value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} />
              <Campo rotulo="Data (Opcional)" type="date" value={r.data} onChange={(e) => setR({ ...r, data: e.target.value })} />
              <Campo rotulo="Convidados" inputMode="numeric" autoComplete="off" value={r.convidados} onChange={(e) => setR({ ...r, convidados: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
            </section>

            <section aria-label="Produtos do Evento" className="cartao p-4 sm:p-5">
              <h2 className="text-[17px] font-semibold">Produtos</h2>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <div className="min-w-[14rem] flex-1">
                  <Seletor aria-label="Escolher Produto" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
                    <option value="">Escolha um Produto</option>
                    {disponiveis.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </Seletor>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!escolha}
                  onClick={() => {
                    setR({ ...r, itens: [...r.itens, { produtoId: escolha }] });
                    setEscolha('');
                  }}
                >
                  Adicionar
                </Button>
              </div>
              {!r.itens.length ? (
                <p className="mt-3 text-sm text-muted-foreground">Nenhum Produto Escolhido.</p>
              ) : (
                <ul aria-label="Produtos Escolhidos" className="mt-3 grid">
                  {r.itens.map((item) => {
                    const produto = produtos.data!.find((p) => p.id === item.produtoId);
                    const linha = calculado?.produtos.find((p) => p.produtoId === item.produtoId);
                    const sugerido = produto ? consumoSugerido(produto, cadastro!.receitas) : null;
                    const consumo = item.consumo ?? sugerido?.consumo ?? null;
                    return (
                      <LinhaDoProduto
                        key={`${r.id ?? 'novo'}|${item.produtoId}`}
                        nome={produto?.nome ?? item.produtoId}
                        consumo={consumo}
                        origem={item.consumo ? 'Informado no Plano' : (sugerido?.origem ?? 'Sem Dados: Informe o Consumo')}
                        exato={linha?.exato ?? null}
                        unidades={linha?.unidades ?? null}
                        unidadesEditadas={item.unidades}
                        aviso={linha?.aviso}
                        aoMudarConsumo={(c) => mudarItem(item.produtoId, (i) => ({ ...i, ...(c ? { consumo: c } : { consumo: undefined }) }))}
                        aoMudarUnidades={(u) => mudarItem(item.produtoId, (i) => ({ ...i, unidades: u }))}
                        aoRemover={() => setR({ ...r, itens: r.itens.filter((i) => i.produtoId !== item.produtoId) })}
                        aoSalvarNoProduto={item.consumo && produto ? () => salvarConsumo.mutate(produto) : undefined}
                      />
                    );
                  })}
                </ul>
              )}
            </section>

            {calculado && r.itens.length > 0 && (
              <Resultado
                insumos={calculado.insumos}
                preparos={calculado.preparos}
                avisos={calculado.avisos}
                aoEditarCompra={(chave, q) => {
                  const compras = { ...r.compras };
                  if (q === undefined) delete compras[chave];
                  else compras[chave] = q;
                  setR({ ...r, compras });
                }}
              />
            )}

            <ListaDeErros erros={erros.length ? erros : falha ? [mensagemDoErro(falha, 'Não Foi Possível Salvar o Plano.')] : []} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {r.id && (
                <Button type="button" variant="ghost" disabled={excluir.isPending} onClick={() => excluir.mutate(r.id!)}>
                  <Trash2 aria-hidden />
                  Excluir Plano
                </Button>
              )}
              <Button type="submit" variant="outline" disabled={salvar.isPending}>
                <Save aria-hidden />
                {salvar.isPending ? 'Salvando…' : 'Salvar Plano'}
              </Button>
              <Button type="button" disabled={gerar.isPending || !calculado} onClick={() => conferir() && gerar.mutate()}>
                <ShoppingCart aria-hidden />
                {gerar.isPending ? 'Gerando…' : 'Gerar Lista de Compras'}
              </Button>
            </div>
          </form>
        </>
      )}
    </>
  );
}

function LinhaDoProduto(props: {
  nome: string;
  consumo: ConsumoPorPessoa | null;
  origem: string;
  exato: number | null;
  unidades: number | null;
  unidadesEditadas?: number;
  aviso?: string;
  aoMudarConsumo(c: ConsumoPorPessoa | null): void;
  aoMudarUnidades(u: number | undefined): void;
  aoRemover(): void;
  aoSalvarNoProduto?: () => void;
}) {
  const { nome, consumo } = props;
  const [tipo, setTipo] = useState<TipoDoConsumo>(tipoDe(consumo));
  const [valor, setValor] = useState(valorDe(consumo) === undefined ? '' : String(valorDe(consumo)).replace('.', ','));
  function mudar(t: TipoDoConsumo, texto: string) {
    setTipo(t);
    setValor(texto);
    const n = lerNumero(texto);
    props.aoMudarConsumo(n !== null && n > 0 ? consumoDe(t, n) : null);
  }
  return (
    <li aria-label={nome} className="grid gap-2 border-t border-border/60 py-3 first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words font-semibold">{nome}</p>
        <Button type="button" variant="ghost" size="sm" aria-label={`Tirar do Plano: ${nome}`} onClick={props.aoRemover}>
          <X aria-hidden />
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[8rem_minmax(0,12rem)_8rem_minmax(0,1fr)] sm:items-end">
        <div>
          <label className="sobretitulo mb-1 block">Consumo</label>
          <Input aria-label={`Consumo: ${nome}`} inputMode="decimal" className="numeros" value={valor} onChange={(e) => mudar(tipo, e.target.value)} />
        </div>
        <div>
          <label className="sobretitulo mb-1 block">Medida</label>
          <Seletor aria-label={`Medida do Consumo: ${nome}`} value={tipo} onChange={(e) => mudar(e.target.value as TipoDoConsumo, valor)}>
            {TIPOS_DO_CONSUMO.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </Seletor>
        </div>
        <div>
          <label className="sobretitulo mb-1 block">Unidades</label>
          <Input
            aria-label={`Unidades: ${nome}`}
            inputMode="numeric"
            className="numeros"
            placeholder={props.unidades !== null && props.unidadesEditadas === undefined ? String(props.unidades) : undefined}
            value={props.unidadesEditadas === undefined ? '' : String(props.unidadesEditadas)}
            onChange={(e) => {
              const t = e.target.value.replace(/\D/g, '').slice(0, 6);
              props.aoMudarUnidades(t === '' ? undefined : Number(t));
            }}
          />
        </div>
        <p className="numeros text-[13px] leading-snug text-muted-foreground">
          {consumo ? textoDoConsumo(consumo) : 'Sem Consumo'} · {props.origem}
          {props.exato !== null && (
            <span className="block">
              Conta: {numeroBR(props.exato, 2)} → <b className="text-foreground">{props.unidades} {props.unidades === 1 ? 'Unidade' : 'Unidades'}</b>
              {props.unidadesEditadas !== undefined && ' (Editado)'}
            </span>
          )}
        </p>
      </div>
      {props.aviso && <p className="text-[13px] font-medium text-destructive">{emTitulo(props.aviso)}</p>}
      {props.aoSalvarNoProduto && (
        <div>
          <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={props.aoSalvarNoProduto}>
            Usar Este Consumo Sempre Neste Produto
          </Button>
        </div>
      )}
    </li>
  );
}

function Resultado({ insumos, preparos, avisos, aoEditarCompra }: { insumos: LinhaDoPlano[]; preparos: LinhaDoPlano[]; avisos: string[]; aoEditarCompra(chave: string, q: number | undefined): void }) {
  return (
    <>
      {preparos.length > 0 && (
        <section aria-label="Preparos do Evento" className="cartao p-4 sm:p-5">
          <h2 className="text-[17px] font-semibold">Preparos Prontos</h2>
          <p className="text-[13px] text-muted-foreground">O que Já Está Pronto Entra como Preparo; Só o que Falta Produzir Conta os Insumos Dele.</p>
          <ul className="mt-2 grid">
            {preparos.map((l) => (
              <li key={l.chave} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-border/60 py-2 text-sm first:border-t-0">
                <span className="break-words font-medium">{l.nome}</span>
                <span className="numeros text-right">
                  Precisa {quantidadeComUnidade(l.quantidade, l.unidade)} · Tem {l.saldo === null ? '?' : quantidadeComUnidade(l.saldo, l.unidade)}
                  <span className="block font-semibold">{l.falta > 0 ? `Produzir ${quantidadeComUnidade(l.falta, l.unidade)}` : 'Tem o Suficiente'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Insumos do Evento" className="cartao p-4 sm:p-5">
        <h2 className="text-[17px] font-semibold">Insumos</h2>
        <p className="text-[13px] text-muted-foreground">Os Insumos Repetidos entre os Produtos Aparecem uma Vez, Somados. A Quantidade a Comprar Pode Ser Editada.</p>
        {!insumos.length ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum Insumo.</p>
        ) : (
          <ul aria-label="O que Comprar" className="mt-2 grid">
            {insumos.map((l) => (
              <li key={l.chave} aria-label={l.nome} className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-x-3 border-t border-border/60 py-2 text-sm first:border-t-0">
                <span className="min-w-0">
                  <span className="break-words font-medium">{l.nome}</span>
                  <span className="numeros block text-[12.5px] text-muted-foreground">
                    Precisa {quantidadeComUnidade(l.quantidade, l.unidade)} · Tem {l.saldo === null ? '?' : quantidadeComUnidade(l.saldo, l.unidade)}
                  </span>
                </span>
                <span className="grid gap-0.5">
                  <Input
                    aria-label={`Comprar: ${l.nome}`}
                    inputMode="decimal"
                    className="numeros h-9 text-right"
                    value={l.editado ? String(l.comprar).replace('.', ',') : ''}
                    placeholder={numeroBR(l.comprar, 3)}
                    onChange={(e) => {
                      const n = lerNumero(e.target.value);
                      aoEditarCompra(l.chave, e.target.value.trim() === '' ? undefined : n !== null && n >= 0 ? n : undefined);
                    }}
                  />
                  <span className="text-right text-[11.5px] text-muted-foreground">{l.unidade}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {avisos.length > 0 && (
        <Alerta tipo="aviso" className="mb-0">
          <ul className="grid gap-0.5">
            {avisos.map((a) => (
              <li key={a}>{emTitulo(a)}</li>
            ))}
          </ul>
        </Alerta>
      )}
    </>
  );
}
