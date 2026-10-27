import { Facebook, Globe, Instagram, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { IconeDoWhatsApp } from '@/componentes/icone-whatsapp';
import type { SVGProps } from 'react';
import { useConfiguracao } from '@/dados/consultas';
import { itensDoRodape, type ItemDoRodape } from '@/dominio/vitrine-publica';
import { cn } from '@/lib/utils';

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
  { titulo: 'Endereço', tipos: ['endereco'] },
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
 * O rodapé da loja (pedido da dona de 26/10/2026): o nome do buffet e os contatos públicos de Configurações ›
 * Informações do buffet (WhatsApp, telefone, e-mail, endereço, Instagram, Facebook, TikTok e site), só o que estiver
 * preenchido; grupo sem nada não aparece e, sem nada preenchido, o rodapé inteiro não aparece. As cores são as do tema
 * (claro e escuro). As redes, o site, o WhatsApp e o mapa abrem em outra aba.
 */
export function RodapeDaLoja() {
  const configuracao = useConfiguracao();
  const c = configuracao.data;
  if (!c) return null;
  const nome = c.nomeDoBuffet?.trim() ?? '';
  const itens = itensDoRodape(c.contatoPublico, c.whatsapp);
  const grupos = GRUPOS.map((g) => ({ ...g, itens: itens.filter((i) => g.tipos.includes(i.tipo)) })).filter((g) => g.itens.length > 0);
  if (!nome && grupos.length === 0) return null;

  return (
    <footer aria-label="Contatos do buffet" className="mt-14 border-t border-border pb-4 pt-8 text-[14px]">
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {nome && (
          <div className="min-w-0">
            <p className="font-titulo text-[18px] font-semibold leading-snug text-foreground">{nome}</p>
          </div>
        )}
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
    </footer>
  );
}
