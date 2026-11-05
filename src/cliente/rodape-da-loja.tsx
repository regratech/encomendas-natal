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

/** Embaixo do nome, quando a dona não preencheu a "Frase da vitrine". */
export const FRASE_DO_RODAPE = 'Faça a sua encomenda com a gente!';

/** Os buffets que não são o Regra 3 mostram só estes contatos (Facebook, TikTok e site ficam só no Regra 3). */
const TIPOS_DE_OUTRO_BUFFET: ItemDoRodape['tipo'][] = ['whatsapp', 'telefone', 'email', 'endereco', 'instagram'];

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
 * O rodapé da loja (pedido da dona de 05/11/2026, para todos os buffets): uma faixa de ponta a ponta, no fundo do tema.
 * À esquerda, o logo, o nome, a frase da vitrine (sem ela, "Faça a sua encomenda com a gente!") e as formas de receber
 * ("Entrega" sempre e "Retirada" com endereço de retirada) com o endereço embaixo. Uma linha vertical separa a coluna
 * "Fale conosco": WhatsApp, telefone, e-mail e Instagram (o Regra 3, também Facebook, TikTok e site), só o que estiver
 * preenchido. Sem nenhum contato, nem a coluna nem a linha aparecem. Embaixo, a faixa mais escura com o ano, o nome e os
 * direitos reservados. No celular as colunas ficam uma embaixo da outra. O espaço de baixo (`pb-28`) deixa a barra da
 * sacola, presa embaixo, sem cobrir o texto.
 */
export function RodapeDaLoja() {
  const configuracao = useConfiguracao();
  const identidade = useIdentidadeVisual();
  const nome = useNomeDoBuffet();
  const lugar = useContext(LugarDoRodape);
  const c = configuracao.data;
  if (!c) return null;
  const frase = identidade.data?.fraseDaVitrine?.trim() || FRASE_DO_RODAPE;
  const retirada = !!c.enderecoRetirada?.trim();
  const todos = itensDoRodape(c.contatoPublico, c.whatsapp, c.enderecoRetirada);
  const itens = c.outroBuffet ? todos.filter((i) => TIPOS_DE_OUTRO_BUFFET.includes(i.tipo)) : todos;
  const endereco = itens.find((i) => i.tipo === 'endereco');
  const contatos = itens.filter((i) => i.tipo !== 'endereco');

  const rodape = (
    <footer aria-label="Contatos do buffet" className="mt-14 border-t border-border bg-card text-[14px]">
      <div className="mx-auto flex max-w-5xl xl:max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6 lg:flex-row lg:gap-0">
        <div className="flex min-w-0 flex-col gap-3 lg:flex-1 lg:pr-12">
          <Logo altura={40} decorativa className="max-w-[160px] object-contain" />
          <p className="font-titulo text-[18px] font-semibold leading-snug text-foreground">{nome}</p>
          <p data-frase-do-rodape className="break-words text-muted-foreground">
            {frase}
          </p>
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
        {contatos.length > 0 && (
          <section aria-label="Fale conosco" data-coluna-fale-conosco className="min-w-0 lg:flex-1 lg:border-l lg:border-border lg:pl-12">
            <h2 className="sobretitulo mb-2">Fale conosco</h2>
            <ul className="grid gap-0.5">
              {contatos.map((i) => (
                <Item key={i.tipo} item={i} />
              ))}
            </ul>
          </section>
        )}
      </div>
      <p className="bg-muted px-4 pb-28 pt-4 text-center text-[12px] text-muted-foreground sm:px-6">
        © {new Date().getFullYear()} {nome}. Todos os direitos reservados.
      </p>
    </footer>
  );
  return lugar ? createPortal(rodape, lugar) : rodape;
}
