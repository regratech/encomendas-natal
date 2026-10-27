import type { ReactNode } from 'react';
import { IconeDoWhatsApp } from '@/componentes/icone-whatsapp';
import { buttonVariants } from '@/componentes/ui/button';
import { cn } from '@/lib/utils';

/** O verde do WhatsApp (o da marca), no logo dos botões. */
export const VERDE_DO_WHATSAPP = '#25D366';

/**
 * O botão de todo lugar que abre uma conversa no WhatsApp (26/10/2026): o mesmo desenho em todo o sistema, com o logo
 * oficial no verde da marca, ao lado do texto na cor de tinta do tema (o texto, não o verde, carrega o contraste nos dois
 * modos; branco sobre o verde da marca fica abaixo de 3:1, por isso o botão não é cheio de verde). O link abre em outra
 * aba, como antes; `rel` fica o que cada lugar já usava.
 */
export function BotaoDoWhatsApp(props: {
  /** O endereço do wa.me. */
  link: string;
  children?: ReactNode;
  tamanho?: 'default' | 'sm';
  rel?: string;
  'aria-label'?: string;
  className?: string;
}) {
  const { link, children = 'WhatsApp', tamanho = 'default', rel = 'noreferrer', className } = props;
  return (
    <a
      href={link}
      target="_blank"
      rel={rel}
      aria-label={props['aria-label']}
      className={cn(buttonVariants({ variant: 'outline', size: tamanho }), 'hover:border-[#25D366]', className)}
    >
      <IconeDoWhatsApp className="text-[#25D366]" />
      {children}
    </a>
  );
}
