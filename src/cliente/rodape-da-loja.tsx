import { createContext, useContext, type SVGProps } from 'react';
import { createPortal } from 'react-dom';
import { Facebook, Globe, Instagram, Mail, MapPin, Phone, Store, Truck, type LucideIcon } from 'lucide-react';
import { IconeDoWhatsApp } from '@/componentes/icone-whatsapp';
import { useIdentidadeVisual } from '@/componentes/identidade-visual';
import { Logo } from '@/componentes/logo';
import { useConfiguracao } from '@/dados/consultas';
import { itensDoRodape, type ItemDoRodape } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';
import { useNomeDoBuffet } from './nome-do-buffet';

/** O símbolo do TikTok (o pacote de ícones não tem): a nota musical, no traço dos outros ícones. */
function IconeDoTiktok(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" />
      <path d="M14 3c.4 2.6 2.3 4.6 5 5" />
    </svg>
  );
}

const ICONES: Record<ItemDoRodape['tipo'], LucideIcon | typeof IconeDoTiktok | typeof IconeDoWhatsApp> = {
  whatsapp: IconeDoWhatsApp, // a logo oficial, como nos outros botões do WhatsApp
  telefone: Phone,
  email: Mail,
  endereco: MapPin,
  instagram: Instagram,
  facebook: Facebook,
  tiktok: IconeDoTiktok,
  site: Globe,
};

const GRUPOS: { titulo: string; tipos: ItemDoRodape['tipo'][] }[] = [
  { titulo: 'Contato', tipos: ['whatsapp', 'telefone', 'email'] },
  { titulo: 'Redes sociais', tipos: ['instagram', 'facebook', 'tiktok', 'site'] },
];

function Item({ item }: { item: ItemDoRodape }) {
  const Icone = ICONES[item.tipo];
  return (
    <li className="min-w-0">
      <a
        href={item.href}
        data-item-do-rodape={item.tipo}
        aria-label={`${item.rotulo}: ${item.texto.replace(/\s+/g, ' ')}`}
        {...(item.externo && { target: '_blank', rel: 'noopener noreferrer' })}
        className="group inline-flex max-w-full items-start gap-2.5 rounded-sm py-1 text-foreground/85 transition-colors hover:text-primary-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icone className="mt-0.5 h-4 w-4 shrink-0 text-fraca transition-colors group-hover:text-primary-forte" aria-hidden />
        <span className={cn('min-w-0 break-words', item.tipo === 'endereco' && 'whitespace-pre-line')}>{item.texto}</span>
      </a>
    </li>
  );
}

/**
 * Onde o rodapé é desenhado: o layout do cliente guarda aqui um lugar fora da largura do conteúdo (o `<main>`), para a faixa
 * ocupar a tela de ponta a ponta. Sem esse lugar, o rodapé fica onde a loja o põe.
 */
export const LugarDoRodape = createContext<HTMLElement | null>(null);

/**
 * O rodapé da loja (pedido da dona de 03/11/2026): uma faixa de ponta a ponta, no fundo do tema (claro e escuro), com a
 * borda de cima. À esquerda, o logo, o nome do buffet, a frase da vitrine (se houver) e as formas de receber ("Entrega"
 * sempre e "Retirada" quando há endereço de retirada, como na capa) e, logo embaixo delas, o endereço (04/11/2026), com o mapa; ao lado, os contatos públicos de Configurações ›
 * Informações do buffet (WhatsApp, telefone, e-mail, Instagram, Facebook, TikTok e site), só o que estiver
 * preenchido (grupo sem nada não aparece). Na última linha, centralizada, o ano e o nome. Sem nenhum contato, o rodapé continua e
 * fecha a página. As redes, o site, o WhatsApp e o mapa abrem em outra aba. O espaço de baixo (`pb-28`) deixa a barra da
 * sacola, presa embaixo, sem cobrir o rodapé.
 */
export function RodapeDaLoja() {
  const configuracao = useConfiguracao();
  const identidade = useIdentidadeVisual();
  const nome = useNomeDoBuffet();
  const lugar = useContext(LugarDoRodape);
  const c = configuracao.data;
  if (!c) return null;
  const frase = identidade.data?.fraseDaVitrine?.trim();
  const retirada = !!c.enderecoRetirada?.trim();
  const itens = itensDoRodape(c.contatoPublico, c.whatsapp, c.enderecoRetirada);
  const endereco = itens.find((i) => i.tipo === 'endereco');
  const grupos = GRUPOS.map((g) => ({ ...g, itens: itens.filter((i) => g.tipos.includes(i.tipo)) })).filter((g) => g.itens.length > 0);

  const rodape = (
    <footer aria-label="Contatos do buffet" className="mt-14 border-t border-border bg-card pb-28 pt-10 text-[14px]">
      <div className="mx-auto flex max-w-5xl xl:max-w-7xl flex-col gap-8 px-4 sm:px-6 lg:flex-row lg:justify-between lg:gap-12">
        <div className="flex min-w-0 flex-col gap-3 lg:max-w-xs">
          <Logo altura={40} decorativa className="max-w-[160px] object-contain" />
          <p className="font-titulo text-[18px] font-semibold leading-snug text-foreground">{nome}</p>
          {frase && (
            <p data-frase-do-rodape className="break-words text-muted-foreground">
              {frase}
            </p>
          )}
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4" aria-hidden />
              Entrega
            </li>
            {retirada && (
              <li className="inline-flex items-center gap-1.5">
                <Store className="h-4 w-4" aria-hidden />
                Retirada
              </li>
            )}
          </ul>
          {endereco && (
            <ul>
              <Item item={endereco} />
            </ul>
          )}
        </div>
        {grupos.length > 0 && (
          <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:gap-12">
            {grupos.map((g) => (
              <section key={g.titulo} aria-label={g.titulo} className="min-w-0">
                <h2 className="sobretitulo mb-2">{g.titulo}</h2>
                <ul className="grid gap-0.5">
                  {g.itens.map((i) => (
                    <Item key={i.tipo} item={i} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      <p className="mx-auto mt-8 max-w-5xl xl:max-w-7xl border-t border-border px-4 pt-4 text-center text-[12px] text-muted-foreground sm:px-6">
        © {new Date().getFullYear()} {nome}
      </p>
    </footer>
  );
  return lugar ? createPortal(rodape, lugar) : rodape;
}
