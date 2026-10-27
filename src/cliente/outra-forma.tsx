import { BotaoDoWhatsApp } from '@/componentes/botao-do-whatsapp';
import { linkDoWhatsApp, mensagemOutraForma } from '@/dominio/pagamentos';
import { cn } from '@/lib/utils';

/**
 * Link da conversa no WhatsApp do administrador (Configurações) para combinar outra forma de pagamento, com a mensagem
 * pronta (número do pedido, se já houver, e o valor). Sem WhatsApp válido, `null`: a opção não aparece.
 */
export function linkDeOutraForma(whatsapp: string, total: number, numeroPedido = ''): string | null {
  return linkDoWhatsApp(whatsapp, mensagemOutraForma(numeroPedido, total));
}

/** "Entre em contato conosco": abre a conversa no WhatsApp, em outra aba. */
export function BotaoDeContato({ link, className }: { link: string; className?: string }) {
  return (
    <BotaoDoWhatsApp link={link} rel="noopener" className={cn('w-full sm:w-auto', className)}>
      Entre em contato conosco
    </BotaoDoWhatsApp>
  );
}

/**
 * Bloco "Outras formas de pagamento": explica que se combina pelo WhatsApp e traz o botão de contato. Uma opção como o
 * PIX, sem cara de erro.
 */
export function OutrasFormas({ link, titulo = 'Outras formas de pagamento', className }: { link: string; titulo?: string; className?: string }) {
  return (
    <div className={cn('grid gap-3', className)}>
      <div>
        <p className="font-semibold">{titulo}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">Combine com a gente pelo WhatsApp.</p>
      </div>
      <BotaoDeContato link={link} className="sm:justify-self-start" />
    </div>
  );
}
