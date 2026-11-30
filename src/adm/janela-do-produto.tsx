import { BookOpen, Calculator, Check, ClipboardList, Pencil, Scale, Tag, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { PAX_BASE_DA_PLANILHA } from '@/dados/semente';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { linhaDaPlanilha } from '@/dominio/precificacao';
import type { ProdutoComCusto } from '@/dados/consultas';
import type { Embalagem } from '@/dominio/produtos';
import { cn } from '@/lib/utils';
import { emFrase } from '@/lib/titulo';
import { CamposDoCadastro } from './cadastro-do-produto';
import { CAMPOS_DE_PRECO, CampoDePreco, type CampoEditavel } from './campo-de-preco';
import { EscolhaDaEmbalagem } from './escolha-da-embalagem';
import { useAvisoDeSair, useRascunhoDoProduto } from './rascunho-do-produto';
import { useCaminhoDasReceitas } from './na-biblioteca';

/**
 * O desenho da janela de detalhes dos Adicionais do Gerador de Cardápio (a preferida da dona): fundo creme, seções em
 * cartões brancos com ícone num círculo, tabelas limpas e rodapé fixo. No celular ocupa quase a tela toda, com uma
 * rolagem só (a do conteúdo) e o rodapé sempre à vista.
 */
export const ESTILO = {
  janela: cn(
    'flex h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden border-border bg-muted p-0 sm:h-auto sm:max-h-[92vh] sm:w-[calc(100%-2rem)]',
    // o X de fechar, redondo e branco, como no Gerador
    '[&>button:last-child]:right-4 [&>button:last-child]:top-4 [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-border [&>button:last-child]:bg-card [&>button:last-child]:p-1.5 [&>button:last-child]:text-foreground [&>button:last-child]:shadow-sm',
  ),
  conteudo: 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5',
  rodape: 'flex-row items-center justify-between gap-2 border-t border-border bg-muted px-4 py-3 sm:justify-between sm:px-5',
  bloco: 'rounded-xl border border-border bg-card p-4 sm:p-5',
  tituloDoBloco: 'mb-3 flex items-center gap-2.5 font-titulo text-lg font-semibold',
  icone: 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-primary [&_svg]:h-[18px] [&_svg]:w-[18px]',
  cabecalho: 'sobretitulo border-b border-border text-left',
  linha: 'border-b border-border/60 last:border-b-0',
  rotulo: 'py-2 pr-3 text-left align-middle font-normal text-muted-foreground',
  valor: 'numeros py-2 text-right align-middle',
  // o total se destaca só pelo negrito: a borda de cima mais grossa, logo abaixo da Embalagem, parecia um risco quebrado
  total: 'border-b border-border/60 font-semibold text-foreground last:border-b-0',
};

/** Uma seção da janela: o ícone no círculo, o título e a tabela de duas colunas (item · valor). */
function Secao({ titulo, icone: Icone, children }: { titulo: string; icone: LucideIcon; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={ESTILO.tituloDoBloco}>
        <span className={ESTILO.icone}>
          <Icone aria-hidden />
        </span>
        {titulo}
      </h3>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={ESTILO.cabecalho}>
            <th scope="col" className="pb-2 pr-3 font-semibold">
              Item
            </th>
            <th scope="col" className="pb-2 text-right font-semibold">
              Valor
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

/** Linha só de leitura. `total`: a linha de total, em negrito (com a mesma linha fina das outras). */
function Linha({ rotulo, children, total }: { rotulo: ReactNode; children: ReactNode; total?: boolean }) {
  return (
    <tr className={total ? ESTILO.total : ESTILO.linha}>
      <th scope="row" className={cn(ESTILO.rotulo, total && 'font-semibold text-foreground')}>
        {rotulo}
      </th>
      <td className={ESTILO.valor}>{children}</td>
    </tr>
  );
}

/** Rótulo de linha editável: o nome ligado ao campo e o lápis. */
function RotuloEditavel({ para, children }: { para: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <label htmlFor={para} className="font-medium text-foreground">
        {children}
      </label>
      <Pencil className="h-3 w-3 text-primary" aria-hidden />
    </span>
  );
}

/** Linha com campo (✎): compacto, à direita; o valor fica no rascunho até Salvar. */
function LinhaEditavel({ campo, rascunho: r }: { campo: CampoEditavel; rascunho: ReturnType<typeof useRascunhoDoProduto> }) {
  const id = useId();
  return (
    <tr className={ESTILO.linha}>
      <th scope="row" className={ESTILO.rotulo}>
        <RotuloEditavel para={id}>{CAMPOS_DE_PRECO[campo].nome}</RotuloEditavel>
      </th>
      <td className="py-1.5 text-right align-middle">
        <span className="inline-flex flex-col items-end">
          <CampoDePreco id={id} compacto campo={campo} texto={r.textos[campo]} aoMudar={r.mudar(campo)} erro={r.erros[campo]} mostrarErro={r.mostrarErros} />
        </span>
      </td>
    </tr>
  );
}

/**
 * A janela de um produto na aba Produtos: primeiro o cadastro (nome, descrição, fotos, vídeo, disponibilidade, preço de
 * venda…) e, nos produtos da planilha, as informações da planilha em três seções (Por Pax, Peso Unitário, % De Venda e
 * embalagem editáveis). Tudo fica num rascunho (os valores calculados acompanham) e só se grava em Salvar. Fechar com
 * mudanças pergunta. Um produto cadastrado à mão não tem as seções da planilha.
 */
export function JanelaDoProduto({ produto: guardado, embalagens, aoFechar }: { produto: ProdutoComCusto; embalagens: Embalagem[]; aoFechar(): void }) {
  const r = useRascunhoDoProduto(guardado);
  const { pedirParaSair, aviso } = useAvisoDeSair(r.mudou);
  const p = r.produto;
  const idDaEmbalagem = useId();
  const idDoCadastro = useId();
  const daPlanilha = !guardado.criadoNoAdm;
  const caminhoDasReceitas = useCaminhoDasReceitas();
  const l = linhaDaPlanilha(p, embalagens.find((e) => e.id === p.embalagemId));
  const qtdeTotal = PAX_BASE_DA_PLANILHA * p.porPax;
  const fechar = () => pedirParaSair(aoFechar);
  // Por peso o preço é o do kg: custo, margem e valor sugerido são números por unidade e não se aplicam.
  const porPeso = r.cadastro.porPeso;

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && fechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <div className={ESTILO.conteudo}>
          <DialogHeader className="gap-1 pr-10 text-left">
            <p className="sobretitulo">{guardado.categoria}</p>
            <DialogTitle className="text-2xl leading-tight">{emFrase(p.nome)}</DialogTitle>
            {r.erroAoSalvar && (
              <p role="alert" className="text-[12px] text-destructive">
                {r.erroAoSalvar}
              </p>
            )}
          </DialogHeader>

          <section aria-labelledby={idDoCadastro} className={ESTILO.bloco}>
            <h3 id={idDoCadastro} className={ESTILO.tituloDoBloco}>
              <span className={ESTILO.icone}>
                <ClipboardList aria-hidden />
              </span>
              Cadastro
            </h3>
            <CamposDoCadastro
              rascunho={r.cadastro}
              aoMudar={r.mudarCadastro}
              erros={r.errosDoCadastro}
              mostrarErros={r.mostrarErros}
              criadoNoAdm={!daPlanilha}
              embalagem={daPlanilha ? undefined : { embalagens, valor: r.embalagemId, aoMudar: r.mudarEmbalagem }}
              precoDaPlanilha={daPlanilha ? l.valorTotalUnitario : undefined}
              aoLer={r.aoLerArquivo}
            />
          </section>

          {daPlanilha && (
            <>
          <Secao titulo="Quantidades" icone={Scale}>
            <Linha rotulo="UND">{p.unidade}</Linha>
            <LinhaEditavel campo="porPax" rascunho={r} />
            <Linha rotulo={`Qtde total (PAX ${PAX_BASE_DA_PLANILHA})`}>{numeroBR(qtdeTotal, 2)}</Linha>
            <LinhaEditavel campo="pesoUnitario" rascunho={r} />
            <Linha rotulo="Total">{numeroBR(qtdeTotal * p.pesoUnitario, 0)} g</Linha>
            <Linha rotulo="FC">1</Linha>
            <Linha rotulo="Peso da receita">{numeroBR(p.pesoReceita, 0)} g</Linha>
            <Linha rotulo="Rendimento por pessoas">{numeroBR(l.rendimento, 1)}</Linha>
          </Secao>

          {!porPeso && (
          <Secao titulo="Custo e margem" icone={Calculator}>
            <Linha
              rotulo={
                <>
                  Custo <span className="ml-1 rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">{p.origemDoCusto === 'receita' ? 'da receita' : 'da planilha'}</span>
                </>
              }
            >
              {formatarReais(l.custo)}
            </Linha>
            <Linha rotulo="Mark up">{l.markup === null ? 'Sem valor' : numeroBR(l.markup, 2, 2)}</Linha>
            <LinhaEditavel campo="percentualVenda" rascunho={r} />
            <Linha rotulo="Lucro por item">{formatarReais(l.lucro)}</Linha>
          </Secao>
          )}

          <Secao titulo="Venda" icone={Tag}>
            <Linha rotulo="Custo sem embalagem">{formatarReais(l.custoSemEmbalagem)}</Linha>
            <tr className={ESTILO.linha}>
              <th scope="row" className={ESTILO.rotulo}>
                <RotuloEditavel para={idDaEmbalagem}>Embalagem</RotuloEditavel>
              </th>
              <td className="py-1.5 text-right align-middle">
                <EscolhaDaEmbalagem id={idDaEmbalagem} compacto embalagens={embalagens} valor={r.embalagemId} aoMudar={r.mudarEmbalagem} />
              </td>
            </tr>
            <Linha rotulo="Valor total unitário" total>
              {formatarReais(l.valorTotalUnitario)}
            </Linha>
            <Linha rotulo={`Valor por pessoa (PAX ${PAX_BASE_DA_PLANILHA})`}>{formatarReais(l.valorPorPessoa)}</Linha>
            {!porPeso && <Linha rotulo="Valor sugerido de venda">{formatarReais(l.valorSugerido)}</Linha>}
          </Secao>
            </>
          )}
        </div>

        <DialogFooter className={ESTILO.rodape}>
          {p.receitaId ? (
            <Button asChild variant="ghost">
              <Link to={`${caminhoDasReceitas}/${p.receitaId}`}>
                <BookOpen aria-hidden /> Abrir receita
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="flex items-center gap-2">
            {/* o aviso de que gravou fica ao lado do Salvar, à vista (pedido da dona de 16/10/2026: com a foto, o botão só apagava) */}
            <span role="status" className="inline-flex items-center gap-1 text-[13px] font-semibold text-success">
              {r.salvo && (
                <>
                  <Check aria-hidden className="h-4 w-4" />
                  Salvo
                </>
              )}
            </span>
            <Button variant="outline" onClick={fechar}>
              Fechar
            </Button>
            <Button onClick={r.salvar} disabled={!r.mudou || r.salvando}>
              {r.salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          </span>
        </DialogFooter>
        {aviso}
      </DialogContent>
    </Dialog>
  );
}
