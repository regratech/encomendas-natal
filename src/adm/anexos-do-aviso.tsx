/**
 * Os anexos dos avisos nas telas (pedido da dona de 11/11/2026; regras em `@/dominio/anexos-do-aviso`):
 *  - `EscolhaDosAnexos`: no "Novo aviso" e na janela "Compartilhar", a administradora da plataforma junta fotos e vídeos,
 *    arquivos PDF e links (até o máximo, com os limites à vista). A foto é reduzida antes, como as dos produtos;
 *  - `AnexosDoAviso`: no aviso aberto, as fotos em miniatura (abrem grandes), o vídeo para tocar ali mesmo, os links como
 *    botões e o PDF para baixar. Os arquivos saem por uma rota que confere que o aviso é para a loja.
 */
import { Download, ExternalLink, FileText, ImagePlus, Link2, Paperclip, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { enderecoDoAnexo } from '@/dados/caixa-de-entrada';
import {
  LIMITES_DOS_ANEXOS,
  linkConferido,
  MAXIMO_DE_ANEXOS,
  MAXIMO_DO_LINK,
  MAXIMO_DO_NOME_DO_ANEXO,
  MENSAGEM_LINK_INVALIDO,
  MENSAGEM_MAXIMO_DE_ANEXOS,
  MENSAGEM_TIPO_DO_ANEXO,
  recusaDoArquivoDoAnexo,
  rotuloDoLink,
  tipoDoAnexoPeloArquivo,
  type AnexoDoAviso,
  type AnexoPedido,
} from '@/dominio/anexos-do-aviso';
import { TIPOS_DA_IMAGEM, TIPOS_DO_VIDEO } from '@/dominio/produtos';
import { prepararFoto } from '@/lib/comprimir-imagem';
import { lerComoDataUrl } from '@/lib/ler-arquivo';
import { cn } from '@/lib/utils';

/** Um anexo escolhido na tela, antes de enviar: o pedido e o que a lista mostra. */
export interface AnexoEscolhido extends AnexoPedido {
  chave: string;
}

/** Os anexos como vão ao servidor (sem a chave da tela). */
export const anexosParaEnviar = (anexos: AnexoEscolhido[]): AnexoPedido[] => anexos.map(({ chave: _c, ...a }) => a);

const ROTULO_DO_TIPO = { foto: 'Foto', video: 'Vídeo', arquivo: 'PDF', link: 'Link' } as const;

/** A escolha dos anexos: o botão "Anexar" (foto ou vídeo, PDF, link), a lista com "Tirar" e os limites. */
export function EscolhaDosAnexos({ anexos, aoMudar, desligada }: { anexos: AnexoEscolhido[]; aoMudar(a: AnexoEscolhido[]): void; desligada?: boolean }) {
  const id = useId();
  const midia = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [comLink, setComLink] = useState(false);
  const [url, setUrl] = useState('');
  const [nomeDoLink, setNomeDoLink] = useState('');
  const cheio = anexos.length >= MAXIMO_DE_ANEXOS;
  const juntar = (novo: Omit<AnexoEscolhido, 'chave'>) => aoMudar([...anexos, { ...novo, chave: globalThis.crypto.randomUUID() }]);

  async function aoEscolher(lista: FileList | null) {
    const arquivos = [...(lista ?? [])];
    if (!arquivos.length) return;
    setErro('');
    setLendo(true);
    const novos: AnexoEscolhido[] = [];
    try {
      for (const arquivo of arquivos) {
        if (anexos.length + novos.length >= MAXIMO_DE_ANEXOS) {
          setErro(MENSAGEM_MAXIMO_DE_ANEXOS);
          break;
        }
        const tipo = tipoDoAnexoPeloArquivo(arquivo.type);
        if (!tipo) {
          setErro(MENSAGEM_TIPO_DO_ANEXO);
          continue;
        }
        // a foto é reduzida antes (como as dos produtos); o limite vale para a reduzida
        const pronto = tipo === 'foto' ? await prepararFoto(arquivo) : { tipo: arquivo.type, conteudo: await lerComoDataUrl(arquivo), tamanho: arquivo.size };
        const recusa = recusaDoArquivoDoAnexo(tipo, pronto.tipo, pronto.tamanho);
        if (recusa) {
          setErro(recusa);
          continue;
        }
        novos.push({ chave: globalThis.crypto.randomUUID(), tipo, arquivo: pronto.conteudo, nome: arquivo.name.slice(0, MAXIMO_DO_NOME_DO_ANEXO) });
      }
    } catch {
      setErro('Não foi possível ler o arquivo.');
    } finally {
      setLendo(false);
    }
    if (novos.length) aoMudar([...anexos, ...novos]);
  }

  function juntarLink() {
    const conferido = linkConferido(url);
    if (!conferido) return setErro(MENSAGEM_LINK_INVALIDO);
    setErro('');
    juntar({ tipo: 'link', url: conferido, ...(nomeDoLink.trim() && { nome: nomeDoLink.trim() }) });
    setUrl('');
    setNomeDoLink('');
    setComLink(false);
  }

  return (
    <fieldset className="grid gap-2.5" aria-describedby={`${id}-limites`}>
      <legend className="mb-1 text-sm font-medium">Anexos</legend>
      <p id={`${id}-limites`} className="text-[13px] text-muted-foreground">
        {LIMITES_DOS_ANEXOS}
      </p>
      {anexos.length > 0 && (
        <ul aria-label="Anexos escolhidos" className="grid gap-1.5">
          {anexos.map((a) => (
            <li key={a.chave} className="flex items-center gap-3 rounded-md border border-border bg-muted/30 px-3 py-2">
              {a.tipo === 'foto' && a.arquivo ? (
                <img src={a.arquivo} alt="" className="size-10 shrink-0 rounded object-cover" />
              ) : (
                <span className="grid size-10 shrink-0 place-items-center rounded bg-accent text-accent-foreground">
                  {a.tipo === 'link' ? <Link2 className="size-4" aria-hidden /> : a.tipo === 'video' ? <Paperclip className="size-4" aria-hidden /> : <FileText className="size-4" aria-hidden />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-semibold text-muted-foreground">{ROTULO_DO_TIPO[a.tipo]}</span>
                <span className="block truncate text-sm">{a.tipo === 'link' ? rotuloDoLink(a) : (a.nome ?? ROTULO_DO_TIPO[a.tipo])}</span>
              </span>
              <Button type="button" variant="ghost" size="icon" aria-label={`Tirar ${a.tipo === 'link' ? rotuloDoLink(a) : (a.nome ?? ROTULO_DO_TIPO[a.tipo])}`} disabled={desligada} onClick={() => aoMudar(anexos.filter((x) => x.chave !== a.chave))}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <MenuDeAnexar
        desligado={desligada || cheio}
        opcoes={[
          { nome: 'Foto ou vídeo', icone: ImagePlus, desligada: lendo, aoEscolher: () => midia.current?.click() },
          { nome: 'Arquivo PDF', icone: FileText, desligada: lendo, aoEscolher: () => pdf.current?.click() },
          { nome: 'Link', icone: Link2, aoEscolher: () => setComLink(true) },
        ]}
      />
      <input
        ref={midia}
        type="file"
        multiple
        accept={[...TIPOS_DA_IMAGEM, ...TIPOS_DO_VIDEO].join(',')}
        aria-label="Escolher foto ou vídeo"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void aoEscolher(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={pdf}
        type="file"
        accept="application/pdf"
        aria-label="Escolher arquivo PDF"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void aoEscolher(e.target.files);
          e.target.value = '';
        }}
      />
      {comLink && (
        <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Campo rotulo="Endereço do link" type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={MAXIMO_DO_LINK} />
          <Campo rotulo="Texto do botão (opcional)" value={nomeDoLink} onChange={(e) => setNomeDoLink(e.target.value)} maxLength={MAXIMO_DO_NOME_DO_ANEXO} />
          <Button type="button" size="sm" className="h-10" disabled={!url.trim()} onClick={juntarLink}>
            Adicionar link
          </Button>
        </div>
      )}
      {lendo && (
        <p role="status" className="text-[13px] text-muted-foreground">
          Preparando o arquivo…
        </p>
      )}
      {erro && <Alerta className="mb-0">{erro}</Alerta>}
    </fieldset>
  );
}

/**
 * O botão do clipe, "Anexar" (pedido da dona de 11/11/2026: um botão só no lugar dos três), que abre um menu pequeno com
 * as opções. Fecha ao escolher, com Esc ou com um clique fora.
 */
function MenuDeAnexar({ opcoes, desligado }: { opcoes: { nome: string; icone: typeof Paperclip; desligada?: boolean; aoEscolher(): void }[]; desligado?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const idDoMenu = useId();
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    caixa.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);
  return (
    <div ref={caixa} className="relative w-fit">
      <Button ref={botao} type="button" variant="outline" size="sm" aria-haspopup="menu" aria-expanded={aberto} aria-controls={aberto ? idDoMenu : undefined} disabled={desligado} onClick={() => setAberto((v) => !v)}>
        <Paperclip aria-hidden />
        Anexar
      </Button>
      {aberto && (
        <div id={idDoMenu} role="menu" aria-label="Anexar" className="absolute left-0 top-[calc(100%+0.375rem)] z-30 grid min-w-48 gap-0.5 rounded-md border border-border bg-card p-1 shadow-elevado">
          {opcoes.map(({ nome, icone: Icone, desligada, aoEscolher }) => (
            <button
              key={nome}
              type="button"
              role="menuitem"
              disabled={desligada}
              onClick={() => {
                setAberto(false);
                aoEscolher();
              }}
              className="flex items-center gap-2.5 rounded-sm px-3 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-50"
            >
              <Icone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {nome}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Os anexos de um aviso aberto: fotos (abrem grandes), vídeos para tocar, links e PDF para baixar. */
export function AnexosDoAviso({ avisoId, anexos, className }: { avisoId: string; anexos: AnexoDoAviso[]; className?: string }) {
  const [foto, setFoto] = useState<AnexoDoAviso | null>(null);
  if (!anexos.length) return null;
  const fotos = anexos.filter((a) => a.tipo === 'foto');
  const videos = anexos.filter((a) => a.tipo === 'video');
  const outros = anexos.filter((a) => a.tipo === 'link' || a.tipo === 'arquivo');
  const nomeDaFoto = (a: AnexoDoAviso, i: number) => a.nome ?? `Foto ${i + 1}`;
  return (
    <div className={cn('grid gap-3', className)} aria-label="Anexos" role="group">
      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Fotos">
          {fotos.map((a, i) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => setFoto(a)}
                aria-label={`Ver ${nomeDaFoto(a, i)} maior`}
                className="block overflow-hidden rounded-md border border-border transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img src={enderecoDoAnexo(avisoId, a.id)} alt={nomeDaFoto(a, i)} loading="lazy" className="size-24 object-cover sm:size-28" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {videos.map((a) => (
        <video key={a.id} controls preload="metadata" playsInline className="w-full max-w-md rounded-md border border-border bg-black" aria-label={a.nome ?? 'Vídeo'}>
          <source src={enderecoDoAnexo(avisoId, a.id)} type={a.mime} />
        </video>
      ))}
      {outros.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {outros.map((a) =>
            a.tipo === 'link' ? (
              <Button key={a.id} asChild variant="outline" size="sm">
                <a href={a.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                  {rotuloDoLink(a)}
                </a>
              </Button>
            ) : (
              <Button key={a.id} asChild variant="outline" size="sm">
                <a href={enderecoDoAnexo(avisoId, a.id)} download={a.nome ?? 'arquivo.pdf'} target="_blank" rel="noopener">
                  <Download aria-hidden />
                  {`Baixar ${a.nome ?? 'PDF'}`}
                </a>
              </Button>
            ),
          )}
        </div>
      )}
      {foto && (
        <Dialog open onOpenChange={(abrir) => !abrir && setFoto(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader className="pr-6">
              <DialogTitle>{foto.nome ?? 'Foto'}</DialogTitle>
            </DialogHeader>
            <img src={enderecoDoAnexo(avisoId, foto.id)} alt={foto.nome ?? 'Foto'} className="max-h-[75vh] w-full rounded-md object-contain" />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
