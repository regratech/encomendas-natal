import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, ClipboardList, Images, type LucideIcon } from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { comAbaNoEndereco } from '@/autenticacao/aba';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { enderecoDaApi } from '@/dados/base-da-api';
import { useEmbalagens, useProdutos, useReceitas } from '@/dados/consultas';
import { criarNossosModelos } from '@/dados/nossos-modelos';
import type { ProdutoParaVer, ReceitaParaVer } from '@/dominio/modelos-para-ver';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import { passosParaMostrar } from '@/dominio/passos';
import type { Produto, Receita } from '@/dominio/produtos';
import { linkDoVideoExterno, nomeDoProvedor } from '@/dominio/video-externo';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { ESTILO, JanelaDoProduto } from './janela-do-produto';

/**
 * Abrir um produto ou uma receita de Modelos festa salva (pedido da dona de 11/11/2026: "abrir produtos e receitas ao
 * clicar", com a informação inteira). O que a loja já tem abre a cópia dela, como em Produtos e Receitas (a janela do
 * produto, com a edição de sempre, e a página da receita); no próprio Regra 3, o item é dele. O que a loja ainda não
 * copiou abre a janela só de leitura do Festa salva (`JanelaDoModelo`), com "Copiar para a minha loja". Cada item é lido
 * pelo próprio id: nada de um item passa para outro.
 */
export interface ItemParaAbrir {
  item: 'produto' | 'receita';
  /** O id no Regra 3. */
  id: string;
  /** A loja já tem a cópia. */
  noBuffet: boolean;
}

/** A cópia da loja de um produto do Regra 3: pela marca `origemNoRegra3` ou, nas cópias antigas, pelo mesmo id. */
export const copiaDoProduto = <T extends Pick<Produto, 'id' | 'origemNoRegra3' | 'criadoNoAdm'>>(produtos: readonly T[], id: string) =>
  produtos.find((p) => p.origemNoRegra3 === id) ?? produtos.find((p) => p.origemNoRegra3 === undefined && !p.criadoNoAdm && p.id === id);
/** A cópia da loja de uma receita do Regra 3: pela marca `origemNoRegra3` ou, nas cópias antigas, pelo mesmo id. */
export const copiaDaReceita = <T extends Pick<Receita, 'id' | 'origemNoRegra3'>>(receitas: readonly T[], id: string) =>
  receitas.find((r) => r.origemNoRegra3 === id) ?? receitas.find((r) => r.origemNoRegra3 === undefined && r.id === id);

/** Abre o item escolhido: a cópia da loja (ou o do Regra 3, nele mesmo) ou a janela só de leitura do Festa salva. */
export function AbrirModelo({ aberto, regra3, aoFechar }: { aberto: ItemParaAbrir; regra3: boolean; aoFechar(): void }) {
  const daLoja = regra3 || aberto.noBuffet;
  if (!daLoja) return <JanelaDoModelo key={`${aberto.item}:${aberto.id}`} item={aberto.item} id={aberto.id} aoFechar={aoFechar} />;
  return aberto.item === 'produto' ? (
    <ProdutoDaLoja key={aberto.id} id={aberto.id} regra3={regra3} aoFechar={aoFechar} />
  ) : (
    <ReceitaDaLoja id={aberto.id} regra3={regra3} aoFechar={aoFechar} />
  );
}

function ProdutoDaLoja({ id, regra3, aoFechar }: { id: string; regra3: boolean; aoFechar(): void }) {
  const produtos = useProdutos();
  const embalagens = useEmbalagens();
  if (!produtos.data || !embalagens.data) return produtos.isError || embalagens.isError ? <JanelaDoModelo item="produto" id={id} aoFechar={aoFechar} /> : null;
  const produto = regra3 ? produtos.data.find((p) => p.id === id) : copiaDoProduto(produtos.data, id);
  // sem a cópia na lista (saiu agora há pouco), o do Festa salva
  if (!produto) return regra3 ? null : <JanelaDoModelo item="produto" id={id} aoFechar={aoFechar} />;
  return <JanelaDoProduto key={produto.id} produto={produto} embalagens={embalagens.data} aoFechar={aoFechar} />;
}

function ReceitaDaLoja({ id, regra3, aoFechar }: { id: string; regra3: boolean; aoFechar(): void }) {
  const receitas = useReceitas();
  if (!receitas.data) return receitas.isError ? <JanelaDoModelo item="receita" id={id} aoFechar={aoFechar} /> : null;
  const receita = regra3 ? receitas.data.find((r) => r.id === id) : copiaDaReceita(receitas.data, id);
  if (!receita) return regra3 ? null : <JanelaDoModelo item="receita" id={id} aoFechar={aoFechar} />;
  return <Navigate to={`/adm/receitas/${encodeURIComponent(receita.id)}`} />;
}

/** O endereço de uma foto ou de um vídeo do produto do Festa salva (só o administrador; a rota confere o produto). */
const enderecoDoArquivo = (produtoId: string, midiaId: string) =>
  comAbaNoEndereco(enderecoDaApi(`/nossos-modelos/midia/${encodeURIComponent(produtoId)}/${encodeURIComponent(midiaId)}`));

/**
 * A janela só de leitura de um produto ou de uma receita do Festa salva que a loja ainda não copiou: tudo o que o item
 * tem (o cadastro, as fotos e os vídeos, o preço de venda, a receita com os ingredientes, as quantidades e o modo de
 * preparo) e "Copiar para a minha loja". Nada aqui muda o item.
 */
export function JanelaDoModelo({ item, id, aoFechar }: { item: 'produto' | 'receita'; id: string; aoFechar(): void }) {
  const api = useMemo(() => criarNossosModelos(), []);
  const consultas = useQueryClient();
  const dados = useQuery({
    queryKey: ['modelo-do-festa-salva', item, id],
    queryFn: (): Promise<ProdutoParaVer | ReceitaParaVer> => (item === 'produto' ? api.verProduto(id) : api.verReceita(id)),
    retry: false,
  });
  const copiar = useMutation({
    mutationFn: () => (item === 'produto' ? api.copiarProdutos([id]) : api.copiarReceitas([id])),
    // os produtos, as receitas, os insumos e as embalagens mudaram: tudo é lido de novo
    onSuccess: () => consultas.invalidateQueries(),
  });
  const lido = dados.data;
  const titulo = lido ? emFrase('nome' in lido ? lido.nome : lido.titulo) : item === 'produto' ? 'Produto' : 'Receita';

  return (
    <Dialog open onOpenChange={(aberta) => !aberta && aoFechar()}>
      <DialogContent aria-describedby={undefined} className={cn(ESTILO.janela, 'max-w-3xl')}>
        <div className={ESTILO.conteudo}>
          <DialogHeader className="gap-1 pr-10 text-left">
            {lido && <p className="sobretitulo">{emFrase(lido.categoria)}</p>}
            <DialogTitle className="text-2xl leading-tight">{titulo}</DialogTitle>
            <p className="text-[13px] text-muted-foreground">Do Festa salva, só para ver. Copie para a sua loja para editar.</p>
          </DialogHeader>
          {dados.isLoading ? (
            <Carregando />
          ) : dados.isError || !lido ? (
            <Alerta className="mb-0">{dados.error instanceof Error ? dados.error.message : 'Não foi possível carregar.'}</Alerta>
          ) : 'nome' in lido ? (
            <VistaDoProduto produto={lido} />
          ) : (
            <VistaDaReceita receita={lido} />
          )}
          {copiar.isError && <Alerta className="mb-0">{copiar.error instanceof Error ? copiar.error.message : 'Não foi possível copiar.'}</Alerta>}
        </div>
        <DialogFooter className={ESTILO.rodape}>
          <span role="status" className="inline-flex items-center gap-1 text-[13px] font-semibold text-success">
            {copiar.isSuccess && (
              <>
                <Check aria-hidden className="h-4 w-4" />
                Já está na sua loja
              </>
            )}
          </span>
          <span className="flex items-center gap-2">
            <Button variant="outline" onClick={aoFechar}>
              Fechar
            </Button>
            {!copiar.isSuccess && (
              <Button disabled={!lido || copiar.isPending} onClick={() => copiar.mutate()}>
                Copiar para a minha loja
              </Button>
            )}
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Um bloco da janela: o ícone no círculo e o título, como na janela do produto. */
function Bloco({ titulo, icone: Icone, children }: { titulo: string; icone: LucideIcon; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={ESTILO.bloco}>
      <h3 id={id} className={ESTILO.tituloDoBloco}>
        <span className={ESTILO.icone}>
          <Icone aria-hidden />
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Uma linha de dado (rótulo e valor), só de leitura. */
function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-b border-border/60 py-2 last:border-b-0 sm:grid-cols-[11rem_1fr] sm:gap-3">
      <dt className="text-[13px] text-muted-foreground">{rotulo}</dt>
      <dd className="whitespace-pre-line break-words text-sm">{children}</dd>
    </div>
  );
}

function VistaDoProduto({ produto: p }: { produto: ProdutoParaVer }) {
  const temMidia = p.fotos.length > 0 || p.videos.length > 0 || !!p.videoExterno;
  return (
    <>
      {temMidia && (
        <Bloco titulo="Fotos e vídeos" icone={Images}>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Fotos e vídeos">
            {p.fotos.map((f, i) => (
              <li key={f.id} className="overflow-hidden rounded-lg border border-border bg-muted">
                <img src={enderecoDoArquivo(p.id, f.id)} alt={`${emFrase(p.nome)}: foto ${i + 1}`} loading="lazy" className="aspect-square w-full object-cover" />
              </li>
            ))}
            {p.videos.map((v, i) => (
              <li key={v.id} className="overflow-hidden rounded-lg border border-border bg-muted">
                <video controls preload="metadata" aria-label={`${emFrase(p.nome)}: vídeo ${i + 1}`} className="aspect-square w-full object-cover">
                  <source src={enderecoDoArquivo(p.id, v.id)} type={v.tipo} />
                </video>
              </li>
            ))}
          </ul>
          {p.videoExterno && (
            <p className="mt-3 text-sm">
              <a className="font-medium text-primary-forte underline underline-offset-2" href={linkDoVideoExterno(p.videoExterno)} target="_blank" rel="noreferrer">
                Ver o vídeo no {nomeDoProvedor(p.videoExterno)}
              </a>
            </p>
          )}
        </Bloco>
      )}
      <Bloco titulo="Cadastro" icone={ClipboardList}>
        <dl>
          <Dado rotulo="Nome">{emFrase(p.nome)}</Dado>
          <Dado rotulo="Categoria">{emFrase(p.categoria)}</Dado>
          <Dado rotulo="Descrição">{p.descricao?.trim() || 'Sem descrição'}</Dado>
          <Dado rotulo="Preço de venda">{p.preco === null ? 'Sem preço de venda' : `${formatarReais(p.preco)} / ${p.unidadeDeVenda}`}</Dado>
          {p.pesoOuQuantidade?.trim() && <Dado rotulo="Peso ou quantidade">{p.pesoOuQuantidade}</Dado>}
          {p.servePessoas !== undefined && <Dado rotulo="Serve">{p.servePessoas === 1 ? '1 pessoa' : `${numeroBR(p.servePessoas, 0)} pessoas`}</Dado>}
        </dl>
      </Bloco>
      {p.receita && (
        <Bloco titulo={`Receita: ${emFrase(p.receita.titulo)}`} icone={BookOpen}>
          <ConteudoDaReceita receita={p.receita} />
        </Bloco>
      )}
    </>
  );
}

function VistaDaReceita({ receita }: { receita: ReceitaParaVer }) {
  return (
    <Bloco titulo="Receita" icone={BookOpen}>
      <ConteudoDaReceita receita={receita} />
    </Bloco>
  );
}

const quantidade = (q: number | null, unidade: string) => (q === null ? 'Sem quantidade' : `${numeroBR(q, 3)} ${unidade}`.trim());

/** A tabela dos ingredientes: o nome e a quantidade com a unidade (e o detalhe, se houver). */
function Ingredientes({ linhas }: { linhas: { nome: string; quantidade: number | null; unidade: string; descricao?: string }[] }) {
  if (!linhas.length) return <p className="text-sm text-muted-foreground">Sem ingredientes.</p>;
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className={ESTILO.cabecalho}>
          <th scope="col" className="pb-2 pr-3 font-semibold">
            Ingrediente
          </th>
          <th scope="col" className="pb-2 text-right font-semibold">
            Quantidade
          </th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={`${l.nome}-${i}`} className={ESTILO.linha}>
            <th scope="row" className={cn(ESTILO.rotulo, 'text-foreground')}>
              {emFrase(l.nome)}
              {l.descricao?.trim() && <span className="block text-[12px] text-muted-foreground">{l.descricao}</span>}
            </th>
            <td className={ESTILO.valor}>{quantidade(l.quantidade, l.unidade)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Passos({ passos: guardados }: { passos: string[] }) {
  // os passos juntos num só (14/11/2026) aparecem separados, sem o número digitado
  const passos = passosParaMostrar(guardados).map((p) => p.texto);
  if (!passos.length) return null;
  return (
    <div className="grid gap-2">
      <h4 className="sobretitulo">Modo de preparo</h4>
      <ol className="grid list-decimal gap-1.5 pl-5 text-sm marker:font-semibold marker:text-muted-foreground">
        {passos.map((p, i) => (
          <li key={i} className="whitespace-pre-line break-words">
            {p}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A receita inteira: a descrição, o rendimento, os ingredientes com as quantidades e o modo de preparo de cada parte. */
function ConteudoDaReceita({ receita: r }: { receita: ReceitaParaVer }) {
  return (
    <div className="grid gap-5">
      {(r.descricao?.trim() || r.rendimento) && (
        <dl>
          {r.descricao?.trim() && <Dado rotulo="Descrição">{r.descricao}</Dado>}
          {r.rendimento && <Dado rotulo="Rendimento">{quantidade(r.rendimento.quantidade, r.rendimento.unidade)}</Dado>}
        </dl>
      )}
      {r.ingredientes && (
        <div className="grid gap-4">
          <Ingredientes linhas={r.ingredientes} />
          <Passos passos={r.passos ?? []} />
        </div>
      )}
      {r.preparos?.map((b, i) => (
        <section key={`${b.nome}-${i}`} aria-label={emFrase(b.nome)} className="grid gap-3 border-t border-border/70 pt-4 first:border-t-0 first:pt-0">
          <h4 className="font-semibold leading-snug">{emFrase(b.nome)}</h4>
          {b.meta.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {b.meta.map((m) => (
                <li key={m.nome} className="rounded-full border border-border/80 bg-muted/60 px-3 py-1 text-[12px] leading-snug">
                  <span className="font-semibold">{m.nome}</span> <span className="text-muted-foreground">{m.valor}</span>
                </li>
              ))}
            </ul>
          )}
          <Ingredientes linhas={b.ingredientes} />
          <Passos passos={b.passos} />
          {b.observacoes.length > 0 && (
            <div className="grid gap-2 rounded-md bg-muted/50 px-4 py-3.5">
              <h5 className="sobretitulo">Observações</h5>
              <ul className="grid list-disc gap-1 pl-4 text-[13.5px] text-muted-foreground marker:text-fraca">
                {b.observacoes.map((o, j) => (
                  <li key={j}>{o}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
