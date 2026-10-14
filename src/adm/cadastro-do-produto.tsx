import { Film, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState, type ChangeEvent, type ReactNode } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { buttonVariants } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { useCadastro } from '@/dados/consultas-estoque';
import { custoDaReceitaLigada, erroDaFoto, erroDoVideo, MENSAGEM_MAXIMO_DE_FOTOS, MENSAGEM_MAXIMO_DE_VIDEOS, MENSAGEM_PRECO_INFORMADO } from '@/dominio/cadastro-de-produto';
import { formatarReais, lerNumero, numeroBR } from '@/dominio/dinheiro';
import {
  CATEGORIAS,
  disponibilidadeDe,
  DISPONIBILIDADES,
  MAXIMO_DE_FOTOS,
  MAXIMO_DE_VIDEOS,
  modoDePrecoDe,
  TAMANHO_MAXIMO_DA_IMAGEM,
  TAMANHO_MAXIMO_DO_VIDEO,
  TIPOS_DA_IMAGEM,
  TIPOS_DO_VIDEO,
  videosDoProduto,
  type Categoria,
  type Disponibilidade,
  type Embalagem,
  type Midia,
  type ModoDePreco,
  type Produto,
} from '@/dominio/produtos';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { enderecoDaMidia } from '@/lib/midia';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { SeletorDeEmbalagem } from './campo-de-preco';

/** O que o ADM digita no cadastro de um produto (textos e escolhas, como estão na tela). */
export interface RascunhoDoCadastro {
  nome: string;
  descricao: string;
  categoria: Categoria;
  fotos: Midia[];
  videos: Midia[];
  pesoOuQuantidade: string;
  servePessoas: string;
  disponibilidade: Disponibilidade;
  receitaId: string;
  modoDePreco: ModoDePreco;
  precoInformado: string;
}

/** Os campos do produto que o cadastro grava. */
export type DadosDoCadastro = Pick<
  Produto,
  'nome' | 'descricao' | 'categoria' | 'fotos' | 'videos' | 'pesoOuQuantidade' | 'servePessoas' | 'disponibilidade' | 'receitaId' | 'modoDePreco' | 'precoInformado'
>;
export type ErrosDoCadastro = Partial<Record<'nome' | 'servePessoas' | 'precoInformado' | 'disponibilidade', string>>;

const emTexto = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));

/** O cadastro de um produto novo: em branco, Preço Informado e À Venda. */
export function cadastroEmBranco(): RascunhoDoCadastro {
  return { nome: '', descricao: '', categoria: CATEGORIAS[0], fotos: [], videos: [], pesoOuQuantidade: '', servePessoas: '', disponibilidade: 'a-venda', receitaId: '', modoDePreco: 'informado', precoInformado: '' };
}

export function cadastroDe(p: Produto): RascunhoDoCadastro {
  return {
    nome: p.nome,
    descricao: p.descricao ?? '',
    categoria: p.categoria,
    fotos: p.fotos ?? [],
    videos: videosDoProduto(p),
    pesoOuQuantidade: p.pesoOuQuantidade ?? '',
    servePessoas: emTexto(p.servePessoas),
    disponibilidade: disponibilidadeDe(p),
    receitaId: p.receitaId ?? '',
    modoDePreco: modoDePrecoDe(p),
    precoInformado: emTexto(p.precoInformado),
  };
}

/**
 * O rascunho lido: os campos prontos para gravar e o que está errado em cada um. `criadoNoAdm`: produto cadastrado à
 * mão, que no Preço Calculado ainda não tem fórmula (REGRA PENDENTE) e por isso só fica Fora Da Vitrine.
 */
export function lerCadastro(r: RascunhoDoCadastro, criadoNoAdm: boolean): { dados: DadosDoCadastro; erros: ErrosDoCadastro } {
  const erros: ErrosDoCadastro = {};
  const nome = r.nome.trim();
  if (!nome) erros.nome = 'Informe o Nome do Produto.';
  const pessoas = r.servePessoas.trim() ? lerNumero(r.servePessoas) : undefined;
  if (pessoas === null || (pessoas !== undefined && !(Number.isInteger(pessoas) && pessoas > 0))) erros.servePessoas = 'Use um Número Inteiro Maior que Zero.';
  const preco = r.precoInformado.trim() ? lerNumero(r.precoInformado) : undefined;
  if (r.modoDePreco === 'informado' && !(typeof preco === 'number' && preco > 0)) erros.precoInformado = emTitulo(MENSAGEM_PRECO_INFORMADO);
  if (r.modoDePreco === 'calculado' && criadoNoAdm && r.disponibilidade !== 'oculto') erros.disponibilidade = 'Sem Preço de Venda, o Produto Só Pode Ficar Fora da Vitrine.';
  return {
    dados: {
      nome,
      descricao: r.descricao.trim() || undefined,
      categoria: r.categoria,
      fotos: r.fotos.length ? r.fotos : undefined,
      // sempre a lista (vazia também): é ela que manda sobre o vídeo único dos dados antigos
      videos: r.videos,
      pesoOuQuantidade: r.pesoOuQuantidade.trim() || undefined,
      servePessoas: typeof pessoas === 'number' ? pessoas : undefined,
      disponibilidade: r.disponibilidade,
      receitaId: r.receitaId || undefined,
      modoDePreco: r.modoDePreco,
      // o preço digitado fica guardado mesmo no modo calculado: voltar ao informado não o perde
      precoInformado: typeof preco === 'number' && preco > 0 ? preco : undefined,
    },
    erros,
  };
}

const CAIXA_DE_TEXTO = 'campo-caixa h-auto min-h-[5.5rem] resize-y py-2.5 text-[15px] leading-snug';

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="sobretitulo mb-2">{titulo}</legend>
      {children}
    </fieldset>
  );
}

interface Props {
  rascunho: RascunhoDoCadastro;
  aoMudar(mudanca: Partial<RascunhoDoCadastro>): void;
  erros: ErrosDoCadastro;
  /** Os erros só aparecem depois de tentar salvar. */
  mostrarErros: boolean;
  /** Produto cadastrado à mão (novo ou já guardado): escolhe a receita aqui e, no Preço Calculado, vê só o custo. */
  criadoNoAdm: boolean;
  /** Com a lista, o cadastro mostra a escolha da embalagem (nos produtos da planilha ela fica na seção Venda). */
  embalagem?: { embalagens: Embalagem[]; valor: string; aoMudar(id: string): void };
  /** O preço que a conta da planilha dá hoje (só nos produtos da planilha). */
  precoDaPlanilha?: number;
  /** Avisa enquanto um arquivo está sendo lido (para o Salvar esperar). */
  aoLer?(lendo: boolean): void;
}

/**
 * Os campos do cadastro de um produto, iguais em "Novo Produto" e na janela do produto: nome, descrição, categoria,
 * peso ou quantidade, pessoas que serve, disponibilidade, fotos, vídeo, embalagem, receita e o preço de venda.
 */
export function CamposDoCadastro({ rascunho: r, aoMudar, erros, mostrarErros, criadoNoAdm, embalagem, precoDaPlanilha, aoLer }: Props) {
  const id = useId();
  const { cadastro } = useCadastro();
  const erro = (campo: keyof ErrosDoCadastro) => (mostrarErros ? erros[campo] : undefined);
  const receita = cadastro?.receitas.find((x) => x.id === r.receitaId);
  const custo = cadastro && receita ? custoDaReceitaLigada(receita, cadastro) : null;

  return (
    <div className="grid gap-6">
      <Grupo titulo="Dados do Produto">
        <Campo rotulo="Nome" value={r.nome} onChange={(e) => aoMudar({ nome: e.target.value })} erro={erro('nome')} maxLength={120} />
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-descricao`}>Descrição</Label>
          <textarea id={`${id}-descricao`} className={CAIXA_DE_TEXTO} value={r.descricao} onChange={(e) => aoMudar({ descricao: e.target.value })} maxLength={1200} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-categoria`}>Categoria</Label>
          <Seletor id={`${id}-categoria`} value={r.categoria} onChange={(e) => aoMudar({ categoria: e.target.value as Categoria })}>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Seletor>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Peso ou Quantidade" placeholder="Ex.: 1,2 kg" value={r.pesoOuQuantidade} onChange={(e) => aoMudar({ pesoOuQuantidade: e.target.value })} maxLength={60} />
          <Campo
            rotulo="Serve Quantas Pessoas"
            inputMode="numeric"
            value={r.servePessoas}
            onChange={(e) => aoMudar({ servePessoas: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            erro={erro('servePessoas')}
          />
        </div>
      </Grupo>

      <Grupo titulo="Fotos e Vídeos">
        <Fotos fotos={r.fotos} nome={r.nome} aoMudar={(fotos) => aoMudar({ fotos })} aoLer={aoLer} />
        <Videos videos={r.videos} aoMudar={(videos) => aoMudar({ videos })} aoLer={aoLer} />
      </Grupo>

      <Grupo titulo="Preço de Venda">
        <div role="radiogroup" aria-label="Como o Preço É Definido" className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['informado', 'Preço Informado', 'Você Digita o Preço'],
              ['calculado', 'Preço Calculado', 'Sai da Receita e dos Custos'],
            ] as const
          ).map(([modo, titulo, texto]) => (
            <label
              key={modo}
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-md border bg-card px-3 py-2.5 transition-colors',
                r.modoDePreco === modo ? 'border-primary ring-[3px] ring-accent' : 'border-input hover:border-primary/50',
              )}
            >
              <input type="radio" name={`${id}-modo`} className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={r.modoDePreco === modo} onChange={() => aoMudar({ modoDePreco: modo })} />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-snug">{titulo}</span>
                <span className="block text-[13px] leading-snug text-muted-foreground">{texto}</span>
              </span>
            </label>
          ))}
        </div>
        {r.modoDePreco === 'informado' ? (
          <div className="sm:max-w-[14rem]">
            <Campo
              rotulo="Preço de Venda (R$)"
              inputMode="decimal"
              placeholder="0,00"
              className="numeros"
              value={r.precoInformado}
              onChange={(e) => aoMudar({ precoInformado: e.target.value.replace(/[^\d.,]/g, '').slice(0, 10) })}
              erro={erro('precoInformado')}
            />
          </div>
        ) : criadoNoAdm ? (
          <Alerta tipo="aviso" className="mb-0">
            <p className="font-semibold">A Fórmula do Preço de Venda Calculado Ainda Não Foi Definida.</p>
            <p className="mt-1">Para Vender Este Produto, Use o Preço Informado. Até Lá, Ele Fica Fora da Vitrine.</p>
            <p className="numeros mt-2">
              {custo ? (
                <>
                  Custo da Receita: <b className="font-semibold">{formatarReais(custo.total)}</b>
                  {custo.rendimento && ` (Rende ${numeroBR(custo.rendimento.quantidade, 3)} ${custo.rendimento.unidade})`}
                </>
              ) : receita ? (
                'Não Foi Possível Calcular o Custo Desta Receita.'
              ) : (
                'Escolha uma Receita para Ver o Custo.'
              )}
            </p>
          </Alerta>
        ) : (
          precoDaPlanilha !== undefined && (
            <p className="numeros text-sm text-muted-foreground">
              Pela Conta da Planilha: <b className="font-semibold text-foreground">{formatarReais(precoDaPlanilha)}</b>
            </p>
          )
        )}
      </Grupo>

      <Grupo titulo="Venda e Produção">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-disponibilidade`}>Disponibilidade</Label>
          <Seletor
            id={`${id}-disponibilidade`}
            value={r.disponibilidade}
            onChange={(e) => aoMudar({ disponibilidade: e.target.value as Disponibilidade })}
            aria-invalid={erro('disponibilidade') ? true : undefined}
            aria-describedby={erro('disponibilidade') ? `${id}-disponibilidade-erro` : undefined}
          >
            {DISPONIBILIDADES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </Seletor>
          {erro('disponibilidade') && (
            <p id={`${id}-disponibilidade-erro`} className="text-[13px] text-destructive">
              {erro('disponibilidade')}
            </p>
          )}
        </div>
        {embalagem && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-embalagem`}>Embalagem</Label>
            <SeletorDeEmbalagem id={`${id}-embalagem`} embalagens={embalagem.embalagens} valor={embalagem.valor} aoMudar={embalagem.aoMudar} />
          </div>
        )}
        {criadoNoAdm && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-receita`}>Receita</Label>
            <Seletor id={`${id}-receita`} value={r.receitaId} onChange={(e) => aoMudar({ receitaId: e.target.value })}>
              <option value="">Sem Receita</option>
              {(cadastro?.receitas ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.titulo}
                </option>
              ))}
            </Seletor>
          </div>
        )}
      </Grupo>
    </div>
  );
}

const BOTAO_DE_ARQUIVO = cn(buttonVariants({ variant: 'outline' }), 'cursor-pointer focus-within:ring-2 focus-within:ring-ring');

/** As fotos do produto: miniaturas com Remover e o botão que acrescenta (várias de uma vez). */
function Fotos({ fotos, nome, aoMudar, aoLer }: { fotos: Midia[]; nome: string; aoMudar(fotos: Midia[]): void; aoLer?(lendo: boolean): void }) {
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivos.length) return;
    setErro('');
    const recusado = arquivos.map((a) => erroDaFoto(a.type, a.size)).find(Boolean);
    if (recusado) return setErro(emTitulo(recusado));
    if (fotos.length + arquivos.length > MAXIMO_DE_FOTOS) return setErro(emTitulo(MENSAGEM_MAXIMO_DE_FOTOS));
    setLendo(true);
    aoLer?.(true);
    try {
      const novas = await Promise.all(arquivos.map(async (a): Promise<Midia> => ({ id: globalThis.crypto.randomUUID(), tipo: a.type, conteudo: await lerComoDataUrl(a) })));
      aoMudar([...fotos, ...novas]);
    } catch {
      setErro('Não Foi Possível Ler a Foto.');
    } finally {
      setLendo(false);
      aoLer?.(false);
    }
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Fotos</p>
      {fotos.length > 0 && (
        <ul aria-label="Fotos do Produto" className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
          {fotos.map((f, i) => (
            <li key={f.id} className="relative aspect-square overflow-hidden rounded-md border border-border bg-muted">
              <img src={enderecoDaMidia(f)} alt={`Foto ${i + 1}${nome.trim() ? ` de ${nome.trim()}` : ''}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <button
                type="button"
                aria-label={`Remover Foto ${i + 1}`}
                onClick={() => aoMudar(fotos.filter((x) => x.id !== f.id))}
                className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full border border-border bg-card/95 text-destructive shadow-sm hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={BOTAO_DE_ARQUIVO}>
          <ImagePlus aria-hidden />
          {lendo ? 'Lendo…' : 'Adicionar Fotos'}
          <input type="file" multiple accept={TIPOS_DA_IMAGEM.join(',')} className="sr-only" aria-label="Adicionar Fotos" disabled={lendo} onChange={(e) => void escolher(e)} />
        </label>
        <span className="text-[12px] text-muted-foreground">
          JPG, PNG ou WEBP, até {Math.round(TAMANHO_MAXIMO_DA_IMAGEM / 1024 / 1024)} MB Cada, no Máximo {MAXIMO_DE_FOTOS}
        </span>
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

/** Os vídeos do produto (vários, até `MAXIMO_DE_VIDEOS`): a lista com Remover em cada um e o botão que acrescenta. */
function Videos({ videos, aoMudar, aoLer }: { videos: Midia[]; aoMudar(videos: Midia[]): void; aoLer?(lendo: boolean): void }) {
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivos.length) return;
    setErro('');
    const recusado = arquivos.map((a) => erroDoVideo(a.type, a.size)).find(Boolean);
    if (recusado) return setErro(emTitulo(recusado));
    if (videos.length + arquivos.length > MAXIMO_DE_VIDEOS) return setErro(emTitulo(MENSAGEM_MAXIMO_DE_VIDEOS));
    setLendo(true);
    aoLer?.(true);
    try {
      const novos = await Promise.all(arquivos.map(async (a): Promise<Midia> => ({ id: globalThis.crypto.randomUUID(), tipo: a.type, conteudo: await lerComoDataUrl(a) })));
      aoMudar([...videos, ...novos]);
    } catch {
      setErro('Não Foi Possível Ler o Vídeo.');
    } finally {
      setLendo(false);
      aoLer?.(false);
    }
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Vídeos</p>
      {videos.length > 0 && (
        <ul aria-label="Vídeos do Produto" className="grid gap-1.5">
          {videos.map((v, i) => (
            <li key={v.id} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm">
              <Film className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="font-medium">Vídeo {i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{v.conteudo ? 'Novo, Pronto para Salvar' : 'Guardado'}</span>
              <button
                type="button"
                aria-label={`Remover Vídeo ${i + 1}`}
                onClick={() => aoMudar(videos.filter((x) => x.id !== v.id))}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={BOTAO_DE_ARQUIVO}>
          <Film aria-hidden />
          {lendo ? 'Lendo…' : 'Adicionar Vídeos'}
          <input type="file" multiple accept={TIPOS_DO_VIDEO.join(',')} className="sr-only" aria-label="Adicionar Vídeos" disabled={lendo} onChange={(e) => void escolher(e)} />
        </label>
        <span className="text-[12px] text-muted-foreground">
          MP4 ou WEBM, até {Math.round(TAMANHO_MAXIMO_DO_VIDEO / 1024 / 1024)} MB Cada, no Máximo {MAXIMO_DE_VIDEOS}
        </span>
      </div>
      {erro && (
        <p role="alert" className="text-[13px] text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
