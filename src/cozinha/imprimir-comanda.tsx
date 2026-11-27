import { Printer } from 'lucide-react';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { quantidadeDaEtapa, rotuloDasUnidades } from '@/adm/tarefas-comum';
import { Button } from '@/componentes/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/componentes/ui/dialog';
import { Seletor } from '@/componentes/ui/seletor';
import type { ComandaDaCozinha } from '@/dados/repositorios-cozinha';
import { formatarDataCurta, NOME_DO_TIPO } from '@/dominio/agenda';
import { pesosDoPedidoNaComanda } from '@/dominio/comandas';
import { numeroDoPedido } from '@/dominio/pedidos';
import { rotuloDoHorario } from '@/dominio/recebimento';
import { emFrase } from '@/lib/titulo';
import { cn } from '@/lib/utils';

/**
 * "Imprimir comanda" na tela da cozinha (pedido da dona de 26/10/2026). A comanda impressa é só o que a produção usa:
 * o número do pedido, entrega ou retirada, quando sai (e a preferência de horário), os produtos com as quantidades, o
 * passo a passo de cada um (as etapas e quanto fazer) e as observações do cliente. Nada de preço, pagamento, telefone,
 * e-mail ou endereço; nem o nome do cliente (o número identifica o pedido; a comanda do ADM mostra o nome completo e o
 * telefone, que não servem à cozinha).
 *
 * Impressora: o navegador não diz qual é, então a pessoa escolhe a largura (80 mm, 58 mm ou A4), guardada neste
 * aparelho. A comanda é uma coluna estreita, que serve na bobina e fica bem no A4. Na impressão só a comanda aparece
 * (o resto da página some), em preto no branco, também no Modo Escuro.
 */

export const LARGURAS_DA_COMANDA = ['80', '58', 'A4'] as const;
export type LarguraDaComanda = (typeof LARGURAS_DA_COMANDA)[number];
const NOME_DA_LARGURA: Record<LarguraDaComanda, string> = { '80': '80 mm', '58': '58 mm', A4: 'A4' };
export const CHAVE_DA_LARGURA_DA_COMANDA = 'encomendas:largura-da-comanda';

/** A largura do papel, a fonte e a margem da página de cada escolha (a bobina imprime ~72 mm em 80 e ~48 mm em 58). */
const MEDIDAS: Record<LarguraDaComanda, { largura: string; fonte: string; margem: string }> = {
  '80': { largura: '72mm', fonte: '10pt', margem: '2mm' },
  '58': { largura: '48mm', fonte: '9pt', margem: '1mm' },
  A4: { largura: '100mm', fonte: '12pt', margem: '15mm' },
};

/** A largura guardada neste aparelho (sem nada guardado ou sem acesso ao navegador: 80 mm). */
export function larguraGuardada(): LarguraDaComanda {
  try {
    const v = localStorage.getItem(CHAVE_DA_LARGURA_DA_COMANDA);
    return (LARGURAS_DA_COMANDA as readonly string[]).includes(v ?? '') ? (v as LarguraDaComanda) : '80';
  } catch {
    return '80';
  }
}

function guardarLargura(l: LarguraDaComanda) {
  try {
    localStorage.setItem(CHAVE_DA_LARGURA_DA_COMANDA, l);
  } catch {
    // sem acesso ao navegador (modo privado, por exemplo): vale só agora
  }
}

const dataEHora = (d: Date) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(d);

/** "Entrega" ou "Retirada", com o dia e o horário dos pedidos antigos. */
const quandoSai = (c: ComandaDaCozinha) => emFrase([c.tipo && NOME_DO_TIPO[c.tipo], c.data && formatarDataCurta(c.data), c.horario].filter(Boolean).join(' · '));

/** A comanda impressa: preto no branco, uma coluna, números alinhados e nomes longos quebrando a linha. */
export function ComandaImpressa({ comanda: c, largura, impressaEm }: { comanda: ComandaDaCozinha; largura: LarguraDaComanda; impressaEm?: Date }) {
  const m = MEDIDAS[largura];
  const linha = { borderTop: '1px dashed #000', paddingTop: '2mm', marginTop: '2mm' } as const;
  const titulo = { fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.85em' } as const;
  return (
    <article
      aria-label={`Comanda impressa do pedido ${numeroDoPedido(c.numero)}`}
      data-comanda-impressa={largura}
      style={{
        width: m.largura,
        maxWidth: '100%',
        fontSize: m.fonte,
        lineHeight: 1.35,
        color: '#000',
        background: '#fff',
        fontFamily: 'ui-sans-serif, system-ui, arial, sans-serif',
        fontVariantNumeric: 'tabular-nums',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        printColorAdjust: 'exact',
        WebkitPrintColorAdjust: 'exact',
      }}
    >
      <p style={{ fontSize: '1.6em', fontWeight: 700, margin: 0 }}>
        Comanda <span style={{ fontFamily: 'ui-monospace, menlo, consolas, monospace' }}>{numeroDoPedido(c.numero)}</span>
      </p>
      {quandoSai(c) && <p style={{ fontWeight: 700, fontSize: '1.15em', margin: 0 }}>{quandoSai(c)}</p>}
      {c.horarioDaRetirada && <p style={{ margin: 0 }}>Horário da retirada: {c.horarioDaRetirada}</p>}
      {c.horarioParaReceber && <p style={{ margin: 0 }}>Preferência de horário: {rotuloDoHorario(c.horarioParaReceber)}</p>}

      <div style={linha}>
        <p style={{ ...titulo, margin: 0 }}>Itens</p>
        {c.itens.map((i) => {
          const etapas = i.etapas.filter((e) => e.situacao !== 'Não Precisa');
          return (
            <div key={i.produtoId} style={{ marginTop: '1.5mm' }}>
              <p style={{ fontWeight: 700, margin: 0 }}>
                {i.unidades > 0 ? `${i.unidades} ×` : `${i.pessoas} pessoas ·`} {emFrase(i.nome)}
                {pesosDoPedidoNaComanda(i)}
              </p>
              {i.unidades > 0 && etapas.length > 0 && (
                <ol style={{ margin: '0.5mm 0 0', paddingLeft: '1.4em' }}>
                  {etapas.map((e) => (
                    <li key={e.bloco}>
                      {emFrase(e.nome)}: {quantidadeDaEtapa(e.quantidade, e.unidade)}
                      {i.unidades > 1 && ` (${quantidadeDaEtapa(e.quantidadePorUnidade, e.unidade)} por unidade)`}
                      {e.situacao === 'Pronto no Estoque' && ' · pronto no estoque'}
                    </li>
                  ))}
                </ol>
              )}
              {i.unidades > 0 && etapas.length === 0 && <p style={{ margin: 0 }}>{rotuloDasUnidades(i.unidades)}</p>}
            </div>
          );
        })}
      </div>

      {c.observacoes && (
        <div style={linha}>
          <p style={{ ...titulo, margin: 0 }}>Observação</p>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{c.observacoes}</p>
        </div>
      )}
      {c.situacao === 'cancelado' && <p style={{ ...linha, fontWeight: 700 }}>Pedido cancelado</p>}
      {impressaEm && <p style={{ ...linha, fontSize: '0.85em' }}>Impressa em {dataEHora(impressaEm)}</p>}
    </article>
  );
}

/**
 * O que vai para a impressora, fora da tela: enquanto a janela de imprimir está aberta, a impressão mostra só esta
 * comanda (o topo, os menus, os botões e a própria janela somem), com a margem da página da largura escolhida.
 */
function ParaAImpressora({ comanda, largura }: { comanda: ComandaDaCozinha; largura: LarguraDaComanda }) {
  const css = `
    [data-impressao-da-comanda] { display: none; }
    @media print {
      @page { margin: ${MEDIDAS[largura].margem}; }
      html, body { background: #fff !important; color: #000 !important; }
      body > *:not([data-impressao-da-comanda]) { display: none !important; }
      [data-impressao-da-comanda] { display: block !important; }
    }`;
  return createPortal(
    <div data-impressao-da-comanda="" aria-hidden="true">
      <style>{css}</style>
      <ComandaImpressa comanda={comanda} largura={largura} impressaEm={new Date()} />
    </div>,
    document.body,
  );
}

/** O botão "Imprimir comanda": abre a prévia, com a escolha da largura do papel, e manda imprimir. */
export function BotaoImprimirComanda({ comanda, className }: { comanda: ComandaDaCozinha; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const [largura, setLargura] = useState<LarguraDaComanda>(larguraGuardada);
  const id = useId();
  const numero = numeroDoPedido(comanda.numero);
  const imprimir = () => {
    try {
      window.print();
    } catch {
      // o navegador sem impressão (ou o teste): nada a fazer
    }
  };
  return (
    <>
      <Button variant="outline" className={cn('min-h-11', className)} aria-label={`Imprimir comanda ${numero}`} onClick={() => (setLargura(larguraGuardada()), setAberta(true))}>
        <Printer aria-hidden />
        Imprimir comanda
      </Button>
      <Dialog open={aberta} onOpenChange={setAberta}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader className="pr-6">
            <DialogTitle>Imprimir comanda {numero}</DialogTitle>
            <DialogDescription>Sem preços e sem dados do cliente. Escolha a largura do papel da impressora.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor={id} className="font-medium">
              Largura
            </label>
            <Seletor
              id={id}
              classeDoContorno="w-40"
              value={largura}
              onChange={(ev) => {
                const l = ev.target.value as LarguraDaComanda;
                setLargura(l);
                guardarLargura(l);
              }}
            >
              {LARGURAS_DA_COMANDA.map((l) => (
                <option key={l} value={l}>
                  {NOME_DA_LARGURA[l]}
                </option>
              ))}
            </Seletor>
          </div>
          {/* a prévia: o papel, branco, do tamanho escolhido */}
          <div className="overflow-x-auto rounded-md border border-border bg-muted/50 p-3">
            <div className="mx-auto w-fit max-w-full p-3 shadow-sm" style={{ background: '#fff' }}>
              <ComandaImpressa comanda={comanda} largura={largura} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberta(false)}>
              Cancelar
            </Button>
            <Button onClick={imprimir}>
              <Printer aria-hidden />
              Imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {aberta && <ParaAImpressora comanda={comanda} largura={largura} />}
    </>
  );
}
