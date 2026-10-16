import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShoppingCart, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { CaixaDeSelecao } from '@/componentes/ui/caixa-de-selecao';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { invalidarCompras } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { lerNumero, numeroBR } from '@/dominio/dinheiro';
import { calcularPlanoDeEvento, comprasDoPlano, consumoSugerido, unidadesParaConvidados, type ConsumoPorPessoa, type LinhaDoPlano, type PlanoCalculado } from '@/dominio/evento';
import type { Cadastro } from '@/dominio/fichas';
import type { Produto } from '@/dominio/produtos';
import { emTitulo } from '@/lib/titulo';
import { AvisoDeSucesso, mensagemDoErro, quantidadeComUnidade } from './estoque-comum';

/**
 * O PAX da lista de Produtos (pedido da dona de 16/10/2026): é a ferramenta de planejar um evento. Com o PAX (pessoas)
 * preenchido, cada produto mostra o Consumo por Pessoa (editável ali mesmo, guardado no produto) e a Quantidade para N
 * Pessoas (a conta de `dominio/evento.ts`: convidados × consumo ÷ peso de 1 unidade, para cima só no fim; dá para
 * editar). As caixas escolhem os produtos do plano; "Ingredientes para N Pessoas" abre o que é preciso, o que tem no
 * estoque e o que comprar (pelas fichas técnicas, preparos contados uma vez, insumos somados), com "Gerar Lista de
 * Compras" (origem "PAX: N Pessoas", sem duplicar). Planejar nunca baixa o estoque.
 */

type TipoDoConsumo = 'g' | 'ml' | 'und' | 'pessoas';
const TIPOS_DO_CONSUMO: { id: TipoDoConsumo; nome: string }[] = [
  { id: 'g', nome: 'g por Pessoa' },
  { id: 'ml', nome: 'ml por Pessoa' },
  { id: 'und', nome: 'und por Pessoa' },
  { id: 'pessoas', nome: 'Pessoas por Unidade' },
];
const tipoDe = (c: ConsumoPorPessoa | null | undefined): TipoDoConsumo => (!c ? 'g' : c.tipo === 'pessoas-por-unidade' ? 'pessoas' : c.unidade);
const valorDe = (c: ConsumoPorPessoa | null | undefined) => (!c ? '' : String(c.tipo === 'pessoas-por-unidade' ? c.pessoas : c.quantidade).replace('.', ','));
const consumoDe = (tipo: TipoDoConsumo, valor: number): ConsumoPorPessoa =>
  tipo === 'pessoas' ? { tipo: 'pessoas-por-unidade', pessoas: valor } : { tipo: 'quantidade', quantidade: valor, unidade: tipo };
const mesmoConsumo = (a: ConsumoPorPessoa | null | undefined, b: ConsumoPorPessoa | null | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const pessoasTexto = (n: number) => `${n} ${n === 1 ? 'Pessoa' : 'Pessoas'}`;

/** O estado do planejamento pelo PAX: as pessoas, os produtos escolhidos e o que foi editado à mão. */
export function usePlanoDoPax() {
  const [texto, setTexto] = useState('');
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [unidades, setUnidades] = useState<Record<string, number>>({});
  const [compras, setCompras] = useState<Record<string, number>>({});
  const n = Number(texto);
  const pessoas = texto !== '' && Number.isInteger(n) && n > 0 ? n : null;
  return {
    texto,
    pessoas,
    mudarTexto: (t: string) => {
      setTexto(t.replace(/\D/g, '').slice(0, 5));
      setCompras({}); // outro PAX: o que comprar é calculado de novo
    },
    escolhidos,
    alternar: (id: string) => setEscolhidos((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id])),
    unidades,
    mudarUnidades: (id: string, u: number | undefined) =>
      setUnidades((x) => {
        const novo = { ...x };
        if (u === undefined) delete novo[id];
        else novo[id] = u;
        return novo;
      }),
    compras,
    mudarCompra: (chave: string, q: number | undefined) =>
      setCompras((x) => {
        const novo = { ...x };
        if (q === undefined) delete novo[chave];
        else novo[chave] = q;
        return novo;
      }),
  };
}
export type PlanoDoPax = ReturnType<typeof usePlanoDoPax>;

/** O plano calculado dos produtos escolhidos (ou `null` sem PAX, sem produto escolhido ou sem o cadastro). */
export function calcularDoPax(plano: PlanoDoPax, produtos: readonly Produto[] | undefined, cadastro: Cadastro | undefined): PlanoCalculado | null {
  if (!plano.pessoas || !produtos || !cadastro || !plano.escolhidos.length) return null;
  const itens = plano.escolhidos.filter((id) => produtos.some((p) => p.id === id)).map((id) => ({ produtoId: id, ...(plano.unidades[id] !== undefined ? { unidades: plano.unidades[id] } : {}) }));
  return calcularPlanoDeEvento({ convidados: plano.pessoas, itens, compras: plano.compras }, produtos, cadastro);
}

/** O campo PAX no alto da lista e, com ele preenchido, quantos produtos estão no plano e o botão dos ingredientes. */
export function BarraDoPax({ plano, aoVerIngredientes }: { plano: PlanoDoPax; aoVerIngredientes(): void }) {
  return (
    <section aria-label="PAX" className="cartao mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 p-4">
      <div className="w-36 space-y-1.5">
        <label htmlFor="pax-pessoas" className="text-sm font-medium">
          PAX (Pessoas)
        </label>
        <Input id="pax-pessoas" inputMode="numeric" placeholder="Ex.: 30" className="numeros" value={plano.texto} onChange={(e) => plano.mudarTexto(e.target.value)} />
      </div>
      {plano.pessoas ? (
        <>
          <p className="min-w-0 flex-1 text-[13.5px] text-muted-foreground">
            Marque os Produtos do Evento. O Consumo por Pessoa Fica Guardado em Cada Produto.{' '}
            <span className="numeros font-semibold text-foreground">
              {plano.escolhidos.length === 1 ? '1 Produto Escolhido' : `${plano.escolhidos.length} Produtos Escolhidos`}
            </span>
          </p>
          <Button type="button" disabled={!plano.escolhidos.length} onClick={aoVerIngredientes}>
            <Users aria-hidden />
            Ingredientes para {pessoasTexto(plano.pessoas)}
          </Button>
        </>
      ) : (
        <p className="min-w-0 flex-1 text-[13.5px] text-muted-foreground">Informe as Pessoas para Planejar um Evento: o Consumo, as Quantidades e os Ingredientes.</p>
      )}
    </section>
  );
}

/** A linha do PAX embaixo de cada produto: entra no plano, o consumo por pessoa (guardado no produto) e a quantidade. */
export function LinhaDoPax({ produto, plano, cadastro }: { produto: Produto; plano: PlanoDoPax; cadastro: Cadastro | undefined }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const pessoas = plano.pessoas!;
  const sugerido = consumoSugerido(produto, cadastro?.receitas ?? []);
  const consumo = sugerido?.consumo ?? null;
  const [tipo, setTipo] = useState<TipoDoConsumo>(tipoDe(consumo));
  const [valor, setValor] = useState(valorDe(consumo));
  // o produto guardado mudou (salvo aqui ou em outra tela): os campos acompanham
  useEffect(() => {
    setTipo(tipoDe(consumo));
    setValor(valorDe(consumo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(consumo)]);
  const salvar = useMutation({
    mutationFn: async (novo: ConsumoPorPessoa | null) => {
      const guardado = (await repos.produtos.listar()).find((p) => p.id === produto.id) ?? produto;
      const { consumoPorPessoa: _antes, ...sem } = guardado;
      await repos.produtos.salvar(novo ? { ...sem, consumoPorPessoa: novo } : sem);
    },
    onSuccess: () => void consultas.invalidateQueries({ queryKey: ['produtos'] }),
  });
  function guardar(t: TipoDoConsumo, texto: string) {
    const n = lerNumero(texto);
    const novo = texto.trim() === '' ? null : n !== null && n > 0 ? consumoDe(t, n) : undefined;
    if (novo === undefined) return; // número inválido: não guarda
    const doProduto = produto.consumoPorPessoa ?? null;
    if (mesmoConsumo(novo, doProduto) || (novo === null && !doProduto)) return;
    // o sugerido (da planilha ou de Serve Pessoas) só vira do produto quando a pessoa muda
    if (!doProduto && mesmoConsumo(novo, consumo)) return;
    salvar.mutate(novo);
  }
  const conta = consumo ? unidadesParaConvidados(pessoas, consumo, produto) : null;
  const editadas = plano.unidades[produto.id];
  const calculadas = conta && 'unidades' in conta ? conta.unidades : null;
  const escolhido = plano.escolhidos.includes(produto.id);
  return (
    <div data-pax-do-produto className="flex w-full flex-wrap items-end gap-x-4 gap-y-2 border-t border-border/60 bg-muted/30 px-4 py-2.5">
      <CaixaDeSelecao aria-label={`Incluir no Plano: ${produto.nome}`} classeDoContorno="mb-2" checked={escolhido} onChange={() => plano.alternar(produto.id)} />
      <div className="grid gap-1">
        <span className="sobretitulo">Consumo por Pessoa</span>
        <span className="flex gap-1.5">
          <Input
            aria-label={`Consumo por Pessoa: ${produto.nome}`}
            inputMode="decimal"
            className="numeros h-9 w-20"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            onBlur={() => guardar(tipo, valor)}
            onKeyDown={(e) => e.key === 'Enter' && guardar(tipo, valor)}
          />
          <Seletor
            compacto
            aria-label={`Medida do Consumo: ${produto.nome}`}
            value={tipo}
            onChange={(e) => {
              const t = e.target.value as TipoDoConsumo;
              setTipo(t);
              guardar(t, valor);
            }}
          >
            {TIPOS_DO_CONSUMO.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </Seletor>
        </span>
      </div>
      <div className="grid gap-1">
        <span className="sobretitulo">Quantidade para {pessoasTexto(pessoas)}</span>
        <Input
          aria-label={`Quantidade para ${pessoasTexto(pessoas)}: ${produto.nome}`}
          inputMode="numeric"
          className="numeros h-9 w-24"
          placeholder={calculadas === null ? undefined : String(calculadas)}
          value={editadas === undefined ? '' : String(editadas)}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '').slice(0, 6);
            plano.mudarUnidades(produto.id, t === '' ? undefined : Number(t));
          }}
        />
      </div>
      <p className="numeros min-w-0 flex-1 pb-1 text-[12.5px] leading-snug text-muted-foreground">
        {!consumo
          ? 'Sem Consumo por Pessoa: Informe Quanto Cada Pessoa Come (ou Quantas Pessoas uma Unidade Serve).'
          : conta && 'erro' in conta
            ? emTitulo(conta.erro)
            : conta && (
                <>
                  Conta: {numeroBR(conta.exato, 2)} → <b className="text-foreground">{calculadas === 1 ? '1 Unidade' : `${calculadas} Unidades`}</b>
                  {editadas !== undefined && ' (Editado)'}
                  {!produto.consumoPorPessoa && sugerido && <span className="block">Consumo de: {sugerido.origem}</span>}
                </>
              )}
        {salvar.isError && <span className="block font-medium text-destructive">{mensagemDoErro(salvar.error, 'Não Foi Possível Salvar o Consumo.')}</span>}
      </p>
    </div>
  );
}

/** "Ingredientes para N Pessoas": o que é preciso, o que tem no estoque e o que comprar; e "Gerar Lista de Compras". */
export function JanelaDosIngredientes({ plano, calculado, aoFechar }: { plano: PlanoDoPax; calculado: PlanoCalculado | null; aoFechar(): void }) {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const pessoas = plano.pessoas ?? 0;
  const [aviso, setAviso] = useState('');
  const gerar = useMutation({
    mutationFn: () => repos.compras.gerarDoPax(pessoas, calculado ? comprasDoPlano(calculado) : []),
    onSuccess: async () => {
      setAviso(`Lista de Compras Gerada: os Itens Entraram com a Origem "PAX: ${pessoasTexto(pessoas)}".`);
      await invalidarCompras(consultas);
    },
  });
  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl gap-4 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ingredientes para {pessoasTexto(pessoas)}</DialogTitle>
          <DialogDescription>Pelas Fichas Técnicas dos Produtos Escolhidos, Comparado com o Estoque. Planejar Não Mexe no Estoque.</DialogDescription>
        </DialogHeader>
        {aviso && <AvisoDeSucesso>{aviso}</AvisoDeSucesso>}
        {!calculado ? (
          <p className="text-sm text-muted-foreground">Escolha pelo Menos um Produto.</p>
        ) : (
          <>
            <ul aria-label="Produtos do Plano" className="grid gap-1 text-sm">
              {calculado.produtos.map((p) => (
                <li key={p.produtoId} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words">{p.nome}</span>
                  <span className="numeros shrink-0 font-semibold">{p.unidades === 1 ? '1 Unidade' : `${p.unidades} Unidades`}</span>
                </li>
              ))}
            </ul>
            {calculado.preparos.length > 0 && <TabelaDoPlano titulo="Preparos Prontos" linhas={calculado.preparos} />}
            <TabelaDoPlano titulo="Insumos" linhas={calculado.insumos} aoEditar={plano.mudarCompra} />
            {calculado.avisos.length > 0 && (
              <Alerta tipo="aviso" className="mb-0">
                <ul className="grid gap-0.5">
                  {calculado.avisos.map((a) => (
                    <li key={a}>{emTitulo(a)}</li>
                  ))}
                </ul>
              </Alerta>
            )}
          </>
        )}
        {gerar.isError && <Alerta className="mb-0">{mensagemDoErro(gerar.error, 'Não Foi Possível Gerar a Lista de Compras.')}</Alerta>}
        <div className="flex justify-end">
          <Button type="button" disabled={!calculado || gerar.isPending} onClick={() => gerar.mutate()}>
            <ShoppingCart aria-hidden />
            {gerar.isPending ? 'Gerando…' : 'Gerar Lista de Compras'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Os insumos (ou os preparos) do plano: o necessário, o que tem no estoque e o que comprar (ou produzir). */
function TabelaDoPlano({ titulo, linhas, aoEditar }: { titulo: string; linhas: LinhaDoPlano[]; aoEditar?: (chave: string, q: number | undefined) => void }) {
  const insumos = !!aoEditar;
  return (
    <section aria-label={titulo} className="grid gap-2">
      <h3 className="sobretitulo">{titulo}</h3>
      {!linhas.length ? (
        <p className="text-sm text-muted-foreground">Nenhum.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] text-muted-foreground">
              <th className="py-1 pr-2 font-medium">{insumos ? 'Insumo' : 'Preparo'}</th>
              <th className="py-1 pr-2 text-right font-medium">Necessário</th>
              <th className="py-1 pr-2 text-right font-medium">Em Estoque</th>
              <th className="py-1 text-right font-medium">{insumos ? 'Comprar' : 'Produzir'}</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.chave} aria-label={l.nome} className="border-t border-border/60 align-middle">
                <td className="break-words py-1.5 pr-2 font-medium">{l.nome}</td>
                <td className="numeros py-1.5 pr-2 text-right">{quantidadeComUnidade(l.quantidade, l.unidade)}</td>
                <td className="numeros py-1.5 pr-2 text-right">{l.saldo === null ? '?' : quantidadeComUnidade(l.saldo, l.unidade)}</td>
                <td className="py-1.5 text-right">
                  {aoEditar ? (
                    <span className="inline-flex items-center gap-1">
                      <Input
                        aria-label={`Comprar: ${l.nome}`}
                        inputMode="decimal"
                        className="numeros h-8 w-24 text-right"
                        value={l.editado ? String(l.comprar).replace('.', ',') : ''}
                        placeholder={numeroBR(l.comprar, 3)}
                        onChange={(e) => {
                          const n = lerNumero(e.target.value);
                          aoEditar(l.chave, e.target.value.trim() === '' ? undefined : n !== null && n >= 0 ? n : undefined);
                        }}
                      />
                      <span className="text-[12px] text-muted-foreground">{l.unidade}</span>
                    </span>
                  ) : (
                    <span className="numeros font-semibold">{l.falta > 0 ? quantidadeComUnidade(l.falta, l.unidade) : 'Tem o Suficiente'}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
