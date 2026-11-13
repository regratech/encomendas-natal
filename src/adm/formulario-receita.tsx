import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Plus, Search, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Label } from '@/componentes/ui/label';
import { useCaminhoDasReceitas } from './na-biblioteca';
import { Seletor } from '@/componentes/ui/seletor';
import { Voltar } from '@/componentes/voltar';
import { invalidarCustos, useCategorias } from '@/dados/consultas';
import { invalidarEstoque, useCadastro } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { categoriasDaTela } from '@/dominio/categorias';
import { normalizarNome } from '@/dominio/custos';
import { formatarReais, lerNumero } from '@/dominio/dinheiro';
import { ErroDeAcesso } from '@/dominio/erros';
import { calcularFicha, ehReceitaNova, medidaDoPesoDaUnidade, pedePesoDaUnidade, validarCategoriaDaReceita, validarReceita, type Cadastro } from '@/dominio/fichas';
import { buscarInsumos, mesmaGrandeza, UNIDADES, type Unidade } from '@/dominio/insumos';
import type { ComponenteDaReceita, Receita } from '@/dominio/produtos';
import { separarPassos } from '@/dominio/passos';
import { emFrase } from '@/lib/titulo';
import { reaisPorUnidade } from './ficha-da-receita-nova';
import { NumeroDoPasso } from './passo-a-passo';

/** Um componente enquanto a dona digita: a quantidade ainda é texto. */
interface Linha {
  chave: number;
  tipo: ComponenteDaReceita['tipo'];
  id: string;
  quantidade: string;
  unidade: Unidade;
  /** O peso (g) ou volume (ml) de 1 unidade, pedido só na linha em "und" de um insumo comprado por peso ou volume. */
  peso: string;
}

/** Quantos itens a busca mostra de cada vez. */
const MAXIMO_DA_BUSCA = 8;

const numeroNoCampo = (n: number) => String(n).replace('.', ',');
const lerQuantidade = (texto: string) => lerNumero(texto) ?? 0;

/** `/adm/receitas/nova` e `/adm/receitas/:id/editar`: a receita criada pela dona, com insumos e preparos prontos. */
export function FormularioDaReceita() {
  const { id } = useParams();
  const caminho = useCaminhoDasReceitas();
  const { cadastro, carregando, erro } = useCadastro();
  // as categorias da lista do buffet (04/11/2026)
  const lista = useCategorias();
  if (carregando || lista.isPending) return <Carregando />;
  if (erro || !cadastro || !lista.data) return <Alerta className="mt-8">Não foi possível carregar a receita.</Alerta>;
  if (id === undefined) return <Formulario cadastro={cadastro} listaDeCategorias={lista.data} />;
  const receita = cadastro.receitas.find((r) => r.id === id);
  if (!receita) return <Alerta className="mt-8">Receita não encontrada.</Alerta>;
  // as receitas da planilha são editadas na própria página delas
  if (!ehReceitaNova(receita)) return <Navigate to={`${caminho}/${receita.id}`} replace />;
  return <Formulario cadastro={cadastro} listaDeCategorias={lista.data} receita={receita} />;
}

function Formulario({ cadastro, listaDeCategorias, receita }: { cadastro: Cadastro; listaDeCategorias: readonly string[]; receita?: Receita }) {
  const caminho = useCaminhoDasReceitas();
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const navegar = useNavigate();
  const proxima = useRef(0);
  const [titulo, setTitulo] = useState(receita?.titulo ?? '');
  const [categoria, setCategoria] = useState(receita?.categoria ?? '');
  // a categoria é obrigatória na receita nova (21/10/2026); a salva antes sem ela continua podendo ser salva assim
  const exigeCategoria = !receita || !!receita.categoria;
  // uma categoria guardada fora da lista continua aparecendo como opção (os dados não mudam)
  const categorias = categoriasDaTela(listaDeCategorias, receita?.categoria ? [receita.categoria] : []);
  const [descricao, setDescricao] = useState(receita?.descricao ?? '');
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    (receita?.componentes ?? []).map((c) => ({
      chave: proxima.current++,
      tipo: c.tipo,
      id: c.id,
      quantidade: numeroNoCampo(c.quantidade),
      unidade: c.unidade,
      peso: c.pesoDaUnidade ? numeroNoCampo(c.pesoDaUnidade) : '',
    })),
  );
  // o passo a passo (opcional, 21/10/2026): um campo por passo; o número é o da posição, nunca digitado
  const [passos, setPassos] = useState<{ chave: number; texto: string }[]>(() =>
    // os passos juntos num só (14/11/2026) já abrem separados, um campo por passo
    separarPassos(receita?.passos ?? []).map((texto) => ({ chave: proxima.current++, texto })),
  );
  const [rende, setRende] = useState(receita?.rendimento ? numeroNoCampo(receita.rendimento.quantidade) : '');
  const [unidadeDoRendimento, setUnidadeDoRendimento] = useState<Unidade | ''>(receita?.rendimento?.unidade ?? '');
  const [busca, setBusca] = useState('');
  const [erros, setErros] = useState<string[]>([]);

  const itens = [
    ...cadastro.insumos.map((i) => ({ tipo: 'insumo' as const, id: i.id, nome: i.nome, unidade: i.unidade, ativo: i.ativo !== false })),
    ...cadastro.preparos.map((p) => ({ tipo: 'preparo' as const, id: p.id, nome: p.nome, unidade: p.unidade, ativo: p.ativo !== false })),
  ];
  const itemDe = (l: Pick<Linha, 'tipo' | 'id'>) => itens.find((i) => i.tipo === l.tipo && i.id === l.id);
  // o preparo ou o insumo desativado continua nas linhas que já o usam, mas não é oferecido na busca
  const oferecidos = itens.filter((i) => i.ativo);
  const nomes = itens.map((i) => i.nome);
  const insumoDa = (l: Pick<Linha, 'tipo' | 'id'>) => (l.tipo === 'insumo' ? cadastro.insumos.find((i) => i.id === l.id) : undefined);
  /** "3 tomates" com o tomate por kg: a linha pede o peso de 1 unidade. */
  const pedePeso = (l: Pick<Linha, 'tipo' | 'id' | 'unidade'>) => {
    const insumo = insumoDa(l);
    return !!insumo && pedePesoDaUnidade(l, insumo);
  };
  const termo = normalizarNome(busca);
  // a mesma ordem da busca de Insumos (21/10/2026): o nome igual primeiro, depois os que começam pelo termo, depois
  // os que o têm no meio; antes, só a ordem alfabética, e o "Mel" ficava fora dos 8 primeiros (atrás de "Blister de Mel"…)
  const achados = termo ? buscarInsumos(oferecidos, busca) : [];

  /** A receita como está na tela, para as contas e para a conferência das regras. */
  const rascunho = {
    ...(receita ? { id: receita.id } : {}),
    titulo: titulo.trim(),
    categoria,
    blocos: receita?.blocos ?? [],
    ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
    componentes: linhas.map((l): ComponenteDaReceita => {
      const peso = pedePeso(l) && l.peso.trim() ? { pesoDaUnidade: lerNumero(l.peso) ?? Number.NaN } : {};
      return { tipo: l.tipo, id: l.id, quantidade: lerQuantidade(l.quantidade), unidade: l.unidade, ...peso };
    }),
    rendimento: { quantidade: lerQuantidade(rende), unidade: unidadeDoRendimento as Unidade },
    passos: passos.map((p) => p.texto),
  };
  const ficha = calcularFicha(rascunho as Receita, cadastro);

  const salvar = useMutation({
    mutationFn: async (): Promise<string> => {
      if (!receita) return (await repos.receitas.criar(rascunho)).id;
      await repos.receitas.salvar({ ...receita, ...rascunho, id: receita.id, descricao: rascunho.descricao });
      return receita.id;
    },
    onSuccess: async (idSalvo) => {
      invalidarCustos(consultas);
      void invalidarEstoque(consultas);
      // abre a receita só com a lista já relida (na internet a resposta demora; antes, aparecia "Receita não encontrada")
      await consultas.refetchQueries({ queryKey: ['receitas'] });
      navegar(`${caminho}/${idSalvo}`, { replace: true, state: { salva: true } });
    },
    onError: (e) => setErros([e instanceof ErroDeAcesso ? emFrase(e.message, nomes) : 'Não foi possível salvar.']),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const encontrados = [...(exigeCategoria ? validarCategoriaDaReceita(categoria) : []), ...validarReceita(rascunho, cadastro)].map((m) => emFrase(m, nomes));
    setErros(encontrados);
    if (!encontrados.length) salvar.mutate();
  }

  /** Troca o passo `i` de lugar com o vizinho (−1 sobe, +1 desce). */
  const moverPasso = (i: number, para: -1 | 1) =>
    setPassos((ps) => {
      const novos = [...ps];
      [novos[i], novos[i + para]] = [novos[i + para], novos[i]];
      return novos;
    });
  const mudarLinha = (chave: number, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campos } : l)));

  return (
    <form onSubmit={enviar} noValidate className="mx-auto mt-8 grid max-w-3xl gap-6">
      <Voltar destino={receita ? `${caminho}/${receita.id}` : caminho} />
      <h1 className="-mt-2 text-[26px] font-semibold leading-tight sm:text-[30px]">{receita ? 'Editar receita' : 'Nova receita'}</h1>

      <section className="cartao grid gap-4 p-5 sm:p-7">
        <div className="grid gap-1.5">
          <Label htmlFor="receita-nome">Nome</Label>
          <Input id="receita-nome" value={titulo} onChange={(e) => setTitulo(e.target.value)} autoComplete="off" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="receita-categoria">Categoria</Label>
          <Seletor id="receita-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Escolha a categoria</option>
            {categorias.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Seletor>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="receita-descricao">Descrição (opcional)</Label>
          <textarea
            id="receita-descricao"
            className="campo-caixa h-auto min-h-[5rem] resize-y py-2.5 leading-relaxed"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>
      </section>

      <section aria-label="Ingredientes" className="cartao grid gap-5 p-5 sm:p-7">
        <h2 className="text-[19px] font-semibold leading-snug">Ingredientes</h2>
        <div className="grid gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fraca" aria-hidden />
            <Input
              type="search"
              aria-label="Buscar insumo ou preparo pronto"
              placeholder="Buscar insumo ou preparo pronto"
              className="pl-10"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              // Enter na busca não salva a receita
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
          </div>
          {termo &&
            (achados.length === 0 ? (
              <p className="px-1 text-sm text-muted-foreground">Nenhum item encontrado.</p>
            ) : (
              <ul aria-label="Resultado da busca" className="overflow-hidden rounded-md border border-border">
                {achados.slice(0, MAXIMO_DA_BUSCA).map((i) => (
                  <li key={`${i.tipo}-${i.id}`} className="border-t border-border/60 first:border-t-0">
                    <button
                      type="button"
                      aria-label={`Adicionar ${i.nome}`}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      onClick={() => {
                        setLinhas((ls) => [...ls, { chave: proxima.current++, tipo: i.tipo, id: i.id, quantidade: '', unidade: i.unidade, peso: '' }]);
                        setBusca('');
                      }}
                    >
                      <Plus className="h-4 w-4 shrink-0 text-primary-forte" aria-hidden />
                      <span className="min-w-0 flex-1 leading-snug">{emFrase(i.nome)}</span>
                      <span className="shrink-0 text-[12px] text-muted-foreground">
                        {i.tipo === 'insumo' ? 'Insumo' : 'Preparo pronto'} · {i.unidade}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>

        {linhas.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-3 text-[14px] text-muted-foreground">Nenhum ingrediente escolhido.</p>
        ) : (
          <ul aria-label="Ingredientes da receita" className="grid">
            {linhas.map((l, n) => {
              const item = itemDe(l);
              const nome = item?.nome ?? l.id;
              const calculado = ficha.componentes[n];
              // insumo comprado por peso ou volume também aceita "und" (3 tomates), com o peso de 1 unidade
              const unidades = item
                ? UNIDADES.filter((u) => u === l.unidade || mesmaGrandeza(u, item.unidade) || (u === 'und' && l.tipo === 'insumo'))
                : UNIDADES;
              const insumo = insumoDa(l);
              const comPeso = pedePeso(l) && insumo;
              const medida = insumo ? medidaDoPesoDaUnidade(insumo) : 'g';
              const rotuloDoPeso = medida === 'ml' ? 'Volume de 1 unidade (ml)' : 'Peso de 1 unidade (g)';
              return (
                <li key={l.chave} aria-label={nome} className="grid gap-2.5 border-b border-border/60 py-4 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-medium leading-snug">
                      {nome}
                      {l.tipo === 'preparo' && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Preparo pronto</span>}
                    </p>
                    <Button variant="ghost" size="icon" className="-my-1 shrink-0" aria-label={`Remover ${nome}`} title="Remover" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-2.5">
                    <div className="grid w-28 gap-1">
                      <Label htmlFor={`qtd-${l.chave}`}>Quantidade</Label>
                      <Input
                        id={`qtd-${l.chave}`}
                        aria-label={`Quantidade de ${nome}`}
                        inputMode="decimal"
                        autoComplete="off"
                        className="numeros"
                        value={l.quantidade}
                        onChange={(e) => mudarLinha(l.chave, { quantidade: e.target.value })}
                      />
                    </div>
                    <div className="grid w-24 gap-1">
                      <Label htmlFor={`un-${l.chave}`}>Unidade</Label>
                      <Seletor id={`un-${l.chave}`} aria-label={`Unidade de ${nome}`} value={l.unidade} onChange={(e) => mudarLinha(l.chave, { unidade: e.target.value as Unidade })}>
                        {unidades.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </Seletor>
                    </div>
                    {comPeso && (
                      <div className="grid w-44 gap-1">
                        <Label htmlFor={`peso-${l.chave}`}>{rotuloDoPeso}</Label>
                        <Input
                          id={`peso-${l.chave}`}
                          aria-label={`${rotuloDoPeso}: ${nome}`}
                          inputMode="decimal"
                          autoComplete="off"
                          className="numeros"
                          value={l.peso}
                          onChange={(e) => mudarLinha(l.chave, { peso: e.target.value })}
                        />
                      </div>
                    )}
                    <dl className="ml-auto flex gap-5 text-right">
                      <div>
                        <dt className="sobretitulo">Custo por unidade</dt>
                        <dd className="numeros mt-0.5 text-muted-foreground">{calculado.custoUnitario === null ? '' : reaisPorUnidade(calculado.custoUnitario, l.unidade)}</dd>
                      </div>
                      <div>
                        <dt className="sobretitulo">Custo</dt>
                        <dd className="numeros mt-0.5 font-semibold">{calculado.custo === null ? '' : formatarReais(calculado.custo)}</dd>
                      </div>
                    </dl>
                  </div>
                  {/* antes de digitar o peso, é só a dica do que falta (sem o vermelho de erro) */}
                  {calculado.erro && comPeso && !l.peso.trim() ? (
                    <p className="text-[13px] text-muted-foreground">Informe o {medida === 'ml' ? 'volume' : 'peso'} de 1 unidade para ver o custo.</p>
                  ) : calculado.erro && (
                    <p role="alert" className="text-[13px] text-destructive">
                      {emFrase(calculado.erro, nomes)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Passo a passo" className="cartao grid gap-4 p-5 sm:p-7">
        <h2 className="text-[19px] font-semibold leading-snug">Passo a passo (opcional)</h2>
        {passos.length > 0 && (
          <ol aria-label="Passos da receita" className="grid gap-3">
            {passos.map((p, i) => {
              const n = i + 1;
              return (
                <li key={p.chave} className="flex items-start gap-3">
                  <NumeroDoPasso numero={n} />
                  <textarea
                    aria-label={`Passo ${n}`}
                    className="campo-caixa h-auto min-h-[3rem] flex-1 resize-y py-2 leading-relaxed [field-sizing:content]"
                    value={p.texto}
                    onChange={(e) => setPassos((ps) => ps.map((x) => (x.chave === p.chave ? { ...x, texto: e.target.value } : x)))}
                  />
                  <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row">
                    <Button variant="ghost" size="icon" aria-label={`Subir passo ${n}`} title="Subir" disabled={i === 0} onClick={() => moverPasso(i, -1)}>
                      <ChevronUp aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Descer passo ${n}`} title="Descer" disabled={i === passos.length - 1} onClick={() => moverPasso(i, 1)}>
                      <ChevronDown aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Remover passo ${n}`} title="Remover" onClick={() => setPassos((ps) => ps.filter((x) => x.chave !== p.chave))}>
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div>
          <Button variant="outline" size="sm" onClick={() => setPassos((ps) => [...ps, { chave: proxima.current++, texto: '' }])}>
            <Plus aria-hidden />
            Adicionar passo
          </Button>
        </div>
      </section>

      <section aria-label="Rendimento e custo" className="cartao grid gap-5 p-5 sm:p-7">
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-muted-foreground">Rendimento total</legend>
          <div className="flex gap-3">
            <Input aria-label="Quantidade do rendimento" inputMode="decimal" autoComplete="off" className="numeros w-28" value={rende} onChange={(e) => setRende(e.target.value)} />
            <Seletor aria-label="Unidade do rendimento" classeDoContorno="w-28" value={unidadeDoRendimento} onChange={(e) => setUnidadeDoRendimento(e.target.value as Unidade | '')}>
              <option value="">Unidade</option>
              {UNIDADES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Seletor>
          </div>
        </fieldset>
        <dl className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-md bg-accent/60 px-4 py-3">
          <div>
            <dt className="sobretitulo">Custo por unidade</dt>
            <dd className="numeros mt-0.5 text-muted-foreground">
              {ficha.custoPorRendimento === null || !unidadeDoRendimento ? '' : reaisPorUnidade(ficha.custoPorRendimento, unidadeDoRendimento)}
            </dd>
          </div>
          <div className="text-right">
            <dt className="sobretitulo">Custo total</dt>
            <dd className="numeros font-titulo text-xl font-semibold text-primary-forte">{ficha.total === null ? '' : formatarReais(ficha.total)}</dd>
          </div>
        </dl>
      </section>

      {erros.length > 0 && (
        <Alerta className="mb-0">
          <ul className="grid gap-1">
            {erros.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Alerta>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={salvar.isPending}>
          Salvar receita
        </Button>
        <Button asChild variant="ghost">
          <Link to={receita ? `${caminho}/${receita.id}` : caminho}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
