import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { TrilhaDePassos } from '@/componentes/trilha-de-passos';
import { Button, buttonVariants } from '@/componentes/ui/button';
import { Input } from '@/componentes/ui/input';
import { Seletor } from '@/componentes/ui/seletor';
import { Voltar } from '@/componentes/voltar';
import { invalidarEstoque } from '@/dados/consultas-estoque';
import { useRepositorios } from '@/dados/contexto';
import { normalizarNome } from '@/dominio/custos';
import { formatarReais, numeroBR } from '@/dominio/dinheiro';
import {
  CAMPOS_DA_IMPORTACAO,
  CAMPOS_OBRIGATORIOS,
  ROTULOS_DA_IMPORTACAO as ROTULOS,
  type AcaoDaImportacao,
  type CampoDaImportacao,
  type Celula,
  type LinhaDaPrevia,
  type MapeamentoDeColunas,
  type PreviaDaImportacao,
  type RelatorioDaImportacao,
} from '@/dominio/importacao';
import { precoPorUnidade, temFC, UNIDADES } from '@/dominio/insumos';
import { lerPlanilha, MENSAGEM_ARQUIVO_ILEGIVEL, type AbaDaPlanilha } from '@/lib/ler-planilha';
import { emTitulo } from '@/lib/titulo';
import { cn } from '@/lib/utils';
import { CampoSeletor, Dado, mensagemDoErro } from './estoque-comum';

/** Quantas linhas da prévia a tela desenha de cada vez (uma planilha grande não monta milhares de linhas). */
const LINHAS_DA_PREVIA = 100;

const PASSOS = [
  { numero: 1, nome: 'Arquivo' },
  { numero: 2, nome: 'Colunas' },
  { numero: 3, nome: 'Prévia' },
  { numero: 4, nome: 'Resultado' },
] as const;

const OPCIONAIS = CAMPOS_DA_IMPORTACAO.filter((c) => !CAMPOS_OBRIGATORIOS.includes(c));
const FIXO = 'fixo';
/** A escolha de cada campo: `''` (nenhuma), o índice da coluna (como texto) ou `FIXO` (o mesmo valor em todas as linhas). */
type Escolhas = Record<CampoDaImportacao, string>;
const semEscolhas = () => Object.fromEntries(CAMPOS_DA_IMPORTACAO.map((c) => [c, ''])) as Escolhas;

/** "A", "B"… "Z", "AA": a letra da coluna, como na planilha. */
export function letraDaColuna(indice: number): string {
  let letra = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
  return letra;
}

const comoTexto = (c: Celula) => (c === null || c === undefined ? '' : String(c));

/** Só o que é certo: a coluna cujo título é igual ao nome do campo já vem escolhida (a dona pode trocar). */
function escolhasPeloCabecalho(cabecalho: readonly Celula[] | undefined): Escolhas {
  const escolhas = semEscolhas();
  if (!cabecalho) return escolhas;
  for (const campo of CAMPOS_DA_IMPORTACAO) {
    const coluna = cabecalho.findIndex((c) => normalizarNome(comoTexto(c)) === normalizarNome(ROTULOS[campo]));
    if (coluna >= 0) escolhas[campo] = String(coluna);
  }
  return escolhas;
}

const ROTULO_DA_ACAO: Record<AcaoDaImportacao, string> = { criar: 'Criar', atualizar: 'Atualizar', rejeitar: 'Rejeitar' };
const TOM_DA_ACAO: Record<AcaoDaImportacao, string> = {
  criar: 'bg-success-suave text-success',
  atualizar: 'bg-accent text-accent-foreground',
  rejeitar: 'bg-destructive/10 text-destructive',
};

/**
 * `/adm/insumos/importar`: importar a lista de itens de uma planilha, em passos. Nada é presumido sobre o arquivo: a
 * dona diz qual coluna é cada campo (ou um valor fixo para o que a planilha não traz) e em que linha os dados começam;
 * a prévia mostra o que será criado, atualizado ou rejeitado, e só a confirmação grava. Atualizar um item que já existe
 * exige marcar a linha.
 */
export function ImportarInsumos() {
  const repos = useRepositorios();
  const consultas = useQueryClient();
  const idDoArquivo = useId();
  const [passo, setPasso] = useState(1);
  const [nomeDoArquivo, setNomeDoArquivo] = useState('');
  const [abas, setAbas] = useState<AbaDaPlanilha[]>([]);
  const [aba, setAba] = useState(0);
  const [primeiraLinha, setPrimeiraLinha] = useState('2');
  const [escolhas, setEscolhas] = useState<Escolhas>(semEscolhas);
  const [fixos, setFixos] = useState<Partial<Record<CampoDaImportacao, string>>>({});
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [previa, setPrevia] = useState<PreviaDaImportacao | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [filtro, setFiltro] = useState<AcaoDaImportacao | ''>('');
  const [mostradas, setMostradas] = useState(LINHAS_DA_PREVIA);
  const [relatorio, setRelatorio] = useState<RelatorioDaImportacao | null>(null);

  const linhas = abas[aba]?.linhas ?? [];
  const inicio = Math.max(1, Math.floor(Number(primeiraLinha)) || 1);
  const cabecalho = inicio >= 2 ? linhas[inicio - 2] : undefined;
  const colunas = linhas.slice(0, 200).reduce((maior, l) => Math.max(maior, l.length), 0);
  const nomeDaColuna = (i: number) => {
    const titulo = comoTexto(cabecalho?.[i]).trim();
    return titulo ? `Coluna ${letraDaColuna(i)}: ${titulo}` : `Coluna ${letraDaColuna(i)}`;
  };

  function mapeamento(): MapeamentoDeColunas {
    const m: MapeamentoDeColunas = { colunas: {}, fixos: {}, primeiraLinha: inicio - 1 };
    for (const campo of CAMPOS_DA_IMPORTACAO) {
      const escolha = escolhas[campo];
      if (escolha === FIXO) m.fixos![campo] = fixos[campo] ?? '';
      else if (escolha !== '') m.colunas[campo] = Number(escolha);
    }
    return m;
  }

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setErro('');
    setLendo(true);
    try {
      const lidas = await lerPlanilha(arquivo);
      setAbas(lidas);
      setAba(0);
      setNomeDoArquivo(arquivo.name);
      setPrimeiraLinha('2');
      setEscolhas(escolhasPeloCabecalho(lidas[0].linhas[0]));
      setFixos({});
      setPrevia(null);
      setRelatorio(null);
      setPasso(2);
    } catch (falha) {
      setErro(mensagemDoErro(falha, MENSAGEM_ARQUIVO_ILEGIVEL));
    } finally {
      setLendo(false);
    }
  }

  const verPrevia = useMutation({
    mutationFn: () => repos.importacao.previa(linhas, mapeamento()),
    onSuccess: (resultado) => {
      setPrevia(resultado);
      setMarcadas(new Set());
      setFiltro('');
      setPasso(3);
    },
    onError: (falha) => setErro(mensagemDoErro(falha, 'Não Foi Possível Montar a Prévia.')),
  });
  const confirmar = useMutation({
    mutationFn: () => repos.importacao.confirmar(linhas, mapeamento(), [...marcadas]),
    onSuccess: async (resultado) => {
      await invalidarEstoque(consultas);
      setRelatorio(resultado);
      setPasso(4);
    },
    onError: (falha) => setErro(mensagemDoErro(falha, 'Não Foi Possível Importar.')),
  });

  function pedirPrevia() {
    setErro('');
    const faltam = CAMPOS_OBRIGATORIOS.filter((c) => escolhas[c] === '' || (escolhas[c] === FIXO && !(fixos[c] ?? '').trim()));
    if (faltam.length) return setErro(`Escolha a Coluna ou o Valor Fixo De: ${faltam.map((c) => ROTULOS[c]).join(', ')}.`);
    verPrevia.mutate();
  }

  function alternar(linha: number) {
    setMarcadas((atuais) => {
      const novas = new Set(atuais);
      if (novas.has(linha)) novas.delete(linha);
      else novas.add(linha);
      return novas;
    });
  }

  const paraAtualizar = previa?.linhas.filter((l) => l.acao === 'atualizar') ?? [];
  const daPrevia = previa?.linhas.filter((l) => !filtro || l.acao === filtro) ?? [];
  const nadaAGravar = !previa || (previa.criar === 0 && marcadas.size === 0);

  return (
    <div className="mx-auto max-w-3xl">
      <Voltar destino="/adm/insumos" className="mt-6" />
      <Cabecalho titulo="Importar Planilha" />
      <TrilhaDePassos
        rotulo="Passos da Importação"
        passos={PASSOS}
        atual={passo}
        aoEscolher={(n) => {
          // só para trás, e nunca depois de gravar
          if (n < passo && passo < 4 && !confirmar.isPending) {
            setErro('');
            setPasso(n);
          }
        }}
      />
      {erro && <Alerta>{erro}</Alerta>}

      {passo === 1 && (
        <section className="cartao grid gap-5 p-5">
          <div>
            <h2 className="sobretitulo mb-2">Colunas Necessárias</h2>
            <ul aria-label="Colunas Necessárias" className="flex flex-wrap gap-1.5">
              {CAMPOS_OBRIGATORIOS.map((c) => (
                <li key={c} className="rounded-full bg-accent px-3 py-1 text-[13px] font-semibold text-accent-foreground">
                  {ROTULOS[c]}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="sobretitulo mb-2">Colunas Opcionais</h2>
            <ul aria-label="Colunas Opcionais" className="flex flex-wrap gap-1.5">
              {OPCIONAIS.map((c) => (
                <li key={c} className="rounded-full bg-muted px-3 py-1 text-[13px] text-muted-foreground">
                  {ROTULOS[c]}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input id={idDoArquivo} type="file" accept=".xlsx,.csv" className="peer sr-only" onChange={escolherArquivo} disabled={lendo} />
            <label
              htmlFor={idDoArquivo}
              className={cn(buttonVariants(), 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2', lendo && 'pointer-events-none opacity-50')}
            >
              <Upload className="h-4 w-4" aria-hidden />
              Escolher Arquivo (.xlsx ou .csv)
            </label>
            {lendo && <Carregando texto="Lendo o Arquivo…" />}
          </div>
        </section>
      )}

      {passo === 2 && (
        <section className="grid gap-5">
          <div className="cartao grid gap-4 p-5">
            <dl>
              <Dado rotulo="Arquivo">{nomeDoArquivo}</Dado>
            </dl>
            <div className="grid gap-3 sm:grid-cols-2">
              {abas.length > 1 && (
                <CampoSeletor
                  rotulo="Aba da Planilha"
                  value={aba}
                  onChange={(e) => {
                    const nova = Number(e.target.value);
                    setAba(nova);
                    setEscolhas(escolhasPeloCabecalho(inicio >= 2 ? abas[nova].linhas[inicio - 2] : undefined));
                  }}
                >
                  {abas.map((a, i) => (
                    <option key={a.nome} value={i}>
                      {a.nome}
                    </option>
                  ))}
                </CampoSeletor>
              )}
              <div className="space-y-1.5">
                <label htmlFor={`${idDoArquivo}-linha`} className="text-[13px] font-medium text-muted-foreground">
                  Primeira Linha de Dados
                </label>
                <Input id={`${idDoArquivo}-linha`} inputMode="numeric" autoComplete="off" value={primeiraLinha} onChange={(e) => setPrimeiraLinha(e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>
            <Amostra linhas={linhas} colunas={colunas} inicio={inicio} />
          </div>

          <div className="cartao grid gap-4 p-5">
            {CAMPOS_DA_IMPORTACAO.map((campo) => {
              const exigido = CAMPOS_OBRIGATORIOS.includes(campo);
              const rotulo = exigido ? ROTULOS[campo] : `${ROTULOS[campo]} (Opcional)`;
              return (
                <div key={campo} className="grid gap-2 sm:grid-cols-2 sm:items-end">
                  <CampoSeletor rotulo={rotulo} value={escolhas[campo]} onChange={(e) => setEscolhas({ ...escolhas, [campo]: e.target.value })}>
                    <option value="">{exigido ? 'Escolha' : 'Não Importar'}</option>
                    {Array.from({ length: colunas }, (_, i) => (
                      <option key={i} value={i}>
                        {nomeDaColuna(i)}
                      </option>
                    ))}
                    <option value={FIXO}>Valor Fixo</option>
                  </CampoSeletor>
                  {escolhas[campo] === FIXO &&
                    (campo === 'unidade' ? (
                      <Seletor aria-label={`Valor Fixo: ${ROTULOS[campo]}`} value={fixos[campo] ?? ''} onChange={(e) => setFixos({ ...fixos, [campo]: e.target.value })}>
                        <option value="">Escolha</option>
                        {UNIDADES.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </Seletor>
                    ) : (
                      <Input aria-label={`Valor Fixo: ${ROTULOS[campo]}`} autoComplete="off" value={fixos[campo] ?? ''} onChange={(e) => setFixos({ ...fixos, [campo]: e.target.value })} />
                    ))}
                </div>
              );
            })}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setPasso(1)}>
              Trocar Arquivo
            </Button>
            <Button onClick={pedirPrevia} disabled={verPrevia.isPending}>
              {verPrevia.isPending ? 'Montando a Prévia…' : 'Ver Prévia'}
            </Button>
          </div>
        </section>
      )}

      {passo === 3 && previa && (
        <section className="grid gap-5">
          <div className="cartao grid gap-4 p-5">
            <dl className="grid grid-cols-3 gap-3">
              <Dado rotulo="Criar">{previa.criar}</Dado>
              <Dado rotulo="Atualizar">{previa.atualizar}</Dado>
              <Dado rotulo="Rejeitar">{previa.rejeitar}</Dado>
            </dl>
            <div className="grid gap-2 sm:grid-cols-[13rem_auto] sm:items-center sm:justify-between">
              <Seletor aria-label="Mostrar" value={filtro} onChange={(e) => setFiltro(e.target.value as AcaoDaImportacao | '')}>
                <option value="">Todas as Linhas</option>
                {(Object.keys(ROTULO_DA_ACAO) as AcaoDaImportacao[]).map((a) => (
                  <option key={a} value={a}>
                    {ROTULO_DA_ACAO[a]}
                  </option>
                ))}
              </Seletor>
              {paraAtualizar.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-primary"
                    checked={marcadas.size === paraAtualizar.length}
                    onChange={(e) => setMarcadas(new Set(e.target.checked ? paraAtualizar.map((l) => l.linha) : []))}
                  />
                  Atualizar Todos os que Já Existem
                </label>
              )}
            </div>
          </div>
          {!previa.linhas.length ? (
            <p className="cartao p-5 text-muted-foreground">Nenhuma Linha com Dados.</p>
          ) : (
            <>
              <ul aria-label="Prévia da Importação" className="cartao px-4 py-1 sm:px-5">
                {daPrevia.slice(0, mostradas).map((l) => (
                  <LinhaDaImportacao key={l.linha} linha={l} marcada={marcadas.has(l.linha)} aoAlternar={() => alternar(l.linha)} />
                ))}
              </ul>
              {daPrevia.length > mostradas && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="numeros text-[13px] text-muted-foreground">
                    Mostrando {mostradas} de {daPrevia.length} Linhas
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setMostradas(mostradas + LINHAS_DA_PREVIA)}>
                    Mostrar Mais
                  </Button>
                </div>
              )}
            </>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setPasso(2)} disabled={confirmar.isPending}>
              Voltar às Colunas
            </Button>
            <Button onClick={() => !confirmar.isPending && confirmar.mutate()} disabled={nadaAGravar || confirmar.isPending}>
              {confirmar.isPending ? 'Importando…' : 'Confirmar Importação'}
            </Button>
          </div>
        </section>
      )}

      {passo === 4 && relatorio && (
        <section className="grid gap-5">
          <p role="status" className="rounded-md border border-success/20 bg-success-suave px-4 py-2.5 text-sm font-medium text-success">
            Importação Concluída.
          </p>
          <div className="cartao grid gap-5 p-5">
            <dl className="grid grid-cols-3 gap-3">
              <Dado rotulo="Criados">{relatorio.criados.length}</Dado>
              <Dado rotulo="Atualizados">{relatorio.atualizados.length}</Dado>
              <Dado rotulo="Rejeitados">{relatorio.rejeitados.length}</Dado>
            </dl>
            <Relacao titulo="Criados" itens={relatorio.criados} />
            <Relacao titulo="Atualizados" itens={relatorio.atualizados} />
            <Relacao titulo="Rejeitados" itens={relatorio.rejeitados} />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="ghost"
              onClick={() => {
                setRelatorio(null);
                setPrevia(null);
                setPasso(1);
              }}
            >
              Importar Outro Arquivo
            </Button>
            <Button asChild>
              <Link to="/adm/insumos">Ver Insumos</Link>
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/** As primeiras linhas do arquivo, como estão (a tabela rola por dentro; a página não). */
function Amostra({ linhas, colunas, inicio }: { linhas: readonly (readonly Celula[])[]; colunas: number; inicio: number }) {
  const mostradas = linhas.slice(0, Math.max(inicio + 2, 4));
  return (
    <div className="max-w-full overflow-x-auto rounded-md border border-border/80">
      <table aria-label="Primeiras Linhas do Arquivo" className="w-max min-w-full text-[13px]">
        <thead>
          <tr>
            <th className="sobretitulo border-b border-border/80 px-2 py-1.5 text-left">Linha</th>
            {Array.from({ length: colunas }, (_, i) => (
              <th key={i} className="sobretitulo border-b border-border/80 px-2 py-1.5 text-left">
                {letraDaColuna(i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {mostradas.map((l, i) => (
            <tr key={i} className={cn(i + 1 < inicio && 'text-fraca')}>
              <td className="numeros border-b border-border/50 px-2 py-1.5 text-muted-foreground">{i + 1}</td>
              {Array.from({ length: colunas }, (_, c) => (
                <td key={c} className="max-w-[14rem] truncate border-b border-border/50 px-2 py-1.5">
                  {comoTexto(l[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinhaDaImportacao({ linha: l, marcada, aoAlternar }: { linha: LinhaDaPrevia; marcada: boolean; aoAlternar(): void }) {
  const d = l.dados;
  return (
    <li className="grid gap-1 border-t border-border/60 py-3 first:border-t-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="numeros text-[13px] text-muted-foreground">Linha {l.linha}</p>
          <p className="break-words font-semibold">{l.nome || 'Sem Nome'}</p>
        </div>
        <span className={cn('shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold', TOM_DA_ACAO[l.acao])}>{ROTULO_DA_ACAO[l.acao]}</span>
      </div>
      {d && (
        <p className="numeros break-words text-[13px] text-muted-foreground">
          {[
            d.codigo,
            d.categoria,
            d.semPreco ? `Sem Preço, por ${d.unidade}` : `${formatarReais(precoPorUnidade(d))} / ${d.unidade}`,
            temFC(d) ? `FC ${numeroBR(d.fc, 2, 2)}` : 'Sem FC',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {l.erros.map((e) => (
        <p key={e} className="break-words text-[13px] text-destructive">
          {emTitulo(e)}
        </p>
      ))}
      {l.acao === 'atualizar' && (
        <>
          <p className="break-words text-[13px] text-muted-foreground">
            Já Existe no Cadastro. {l.mudancas?.length ? `Muda: ${l.mudancas.map((c) => ROTULOS[c]).join(', ')}.` : 'Sem Mudanças.'}
          </p>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-primary" checked={marcada} onChange={aoAlternar} aria-label={`Atualizar: ${l.nome}`} />
            Atualizar Este Item
          </label>
        </>
      )}
    </li>
  );
}

function Relacao({ titulo, itens }: { titulo: string; itens: { linha: number; nome: string; motivos?: string[] }[] }) {
  if (!itens.length) return null;
  return (
    <div>
      <h2 className="sobretitulo mb-1">{titulo}</h2>
      <ul aria-label={titulo} className="grid">
        {itens.map((i) => (
          <li key={i.linha} className="border-t border-border/60 py-2 text-sm first:border-t-0">
            <span className="numeros text-muted-foreground">Linha {i.linha}</span> <span className="break-words font-semibold">{i.nome || 'Sem Nome'}</span>
            {i.motivos?.map((m) => (
              <span key={m} className="block break-words text-[13px] text-destructive">
                {emTitulo(m)}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
