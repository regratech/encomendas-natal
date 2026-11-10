import { ImageUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTema } from '@/componentes/botao-do-tema';
import { useLogosDoBuffet } from '@/componentes/identidade-visual';
import { buttonVariants } from '@/componentes/ui/button';
import { comAbaNoEndereco } from '@/autenticacao/aba';
import { useEhORegra3, usePodeLerOBuffet, useSessaoAdm } from '@/autenticacao/sessao';
import { useNomeDoBuffet } from '@/cliente/nome-do-buffet';
import { areaDoCaminho } from '@/dominio/destinos';
import { enderecoDoLogo, logoParaOFundo } from '@/dominio/identidade-visual';
import { medidasDoLogo } from '@/dominio/medidas-do-logo';
import type { Tema } from '@/lib/tema';
import { cn } from '@/lib/utils';

export interface PropsDoLogo {
  altura?: number;
  className?: string;
  /** Quando o nome já aparece perto (ex.: no topo), a imagem fica escondida de leitores de tela. */
  decorativa?: boolean;
  /**
   * Num quadro de tamanho fixo (o cartão quadrado da capa, 10/11/2026): o logo do buffet ocupa a caixa inteira, com
   * `object-contain`, em vez do tamanho equilibrado pelo formato.
   */
  preencher?: boolean;
}

/**
 * Logo da Regra 3: letras escuras no Modo Claro e a versão clara (contorno branco) no Modo Escuro. `fundo` força a
 * versão de um fundo (as prévias de Configurações); sem ele, vale o tema da tela. Proporção do arquivo: 2900×550.
 */
export function LogoDoSistema({ altura = 24, className, decorativa = false, fundo }: PropsDoLogo & { fundo?: Tema }) {
  const tema = useTema();
  const escuro = (fundo ?? tema) === 'escuro';
  return (
    <img
      src={escuro ? '/logo-regra3-claro.png' : '/logo-regra3-escuro.png'}
      alt={decorativa ? '' : 'Regra 3'}
      aria-hidden={decorativa || undefined}
      data-logo-do-sistema={escuro ? 'escuro' : 'claro'}
      height={altura}
      width={Math.round((altura * 2900) / 550)}
      style={{ height: altura, width: 'auto' }}
      // cn: uma largura máxima de fora (o cartão da capa) vence o max-w-none
      className={cn('block max-w-none', className)}
    />
  );
}

/**
 * O logo do sistema vale na tela? No Regra 3 e nas páginas que não são de buffet nenhum (a raiz do endereço principal
 * sem ninguém dentro de um buffet: o entrar geral, as páginas de senha, Privacidade e Termos), como sempre foi
 * (05/11/2026). Fora disso, sem logo próprio, nunca o logo do Regra 3.
 */
export function useLogoDoSistemaNaTela(): boolean {
  const ehRegra3 = useEhORegra3();
  const comBuffet = usePodeLerOBuffet();
  return ehRegra3 || !comBuffet;
}

/** A dica da Identidade visual fora do Regra 3, no lugar de "aparece o logo do sistema" (05/11/2026). */
export const DICA_SEM_LOGO_DOS_OUTROS = 'Sem logo próprio, aparece o nome do buffet.';

/**
 * Na vitrine, o administrador DESTE buffet entrado e o buffet sem logo próprio (09/11/2026): o quadro "Importar logo"
 * no lugar do logo (o topo, a capa e o rodapé). Os clientes continuam vendo o nome escrito (ou nada), como sempre; no
 * Regra 3, nada muda.
 */
export function useImportarLogoNaVitrine(): boolean {
  const { logado, perfil } = useSessaoAdm();
  const comLogoDoSistema = useLogoDoSistemaNaTela();
  const { logo, logoEscuro } = useLogosDoBuffet();
  const tema = useTema();
  const semLogoProprio = !logoParaOFundo(tema, logo ? 'claro' : undefined, logoEscuro ? 'escuro' : undefined);
  return logado && perfil === 'adm' && !comLogoDoSistema && semLogoProprio && areaDoCaminho(globalThis.location?.pathname ?? '/') === 'cliente';
}

/** Na vitrine de outro buffet, o administrador dele entrado (09/11/2026): os quadros de enviar no lugar do que falta. */
export function useAdmNaVitrine(): boolean {
  const { logado, perfil } = useSessaoAdm();
  const doRegra3 = useEhORegra3();
  return logado && perfil === 'adm' && !doRegra3 && areaDoCaminho(globalThis.location?.pathname ?? '/') === 'cliente';
}

/**
 * Na vitrine, o administrador entrado e a capa sem foto (09/11/2026): no lugar do fundo liso, um quadro tracejado com o
 * ícone e "Enviar foto" (o mesmo do ADM), que leva à Identidade visual, onde a capa se envia.
 */
export function QuadroEnviarCapa({ className }: { className?: string }) {
  return (
    <Link
      to="/adm/configuracoes?aba=identidade-visual"
      data-enviar-capa
      className={cn(
        'flex flex-col items-center justify-center gap-1 border border-dashed border-input bg-muted text-[13px] font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground',
        className,
      )}
    >
      <ImageUp className="h-6 w-6" aria-hidden />
      Enviar foto
    </Link>
  );
}

/**
 * Fora do Regra 3, no ADM, sem logo próprio (05/11/2026): um quadro tracejado da altura do logo que leva à Identidade
 * visual. É um link: nunca vai dentro de outro link (no topo, ele fica no lugar do logo que leva ao início).
 */
export function QuadroImportarLogo({ altura = 24 }: { altura?: number }) {
  return (
    <Link
      to="/adm/configuracoes?aba=identidade-visual"
      data-importar-logo
      style={{ height: altura }}
      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0 border-dashed px-2.5 shadow-none')}
    >
      Importar logo
    </Link>
  );
}

/**
 * No ADM, onde falta uma foto que a dona pode enviar (09/11/2026): no lugar do espaço vazio, um quadro tracejado com o
 * ícone e "Enviar foto", como o `QuadroImportarLogo`. É um rótulo do mesmo campo de arquivo do botão de enviar (abre a
 * mesma escolha de arquivo). Nunca nas telas dos clientes.
 */
export function QuadroEnviarFoto({ htmlFor, className }: { htmlFor: string; className?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      data-enviar-foto
      className={cn(
        'flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-card px-2 text-center text-[12px] font-semibold leading-tight text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/60 hover:text-foreground',
        className,
      )}
    >
      <ImageUp className="h-5 w-5" aria-hidden />
      Enviar foto
    </label>
  );
}

/**
 * Fora do Regra 3, sem logo próprio, para os clientes, a comanda e o entregador (05/11/2026): o nome do buffet escrito
 * (`useNomeDoBuffet`). Sem nome, nada. `decorativa` (o link em volta já tem o nome para os leitores de tela): o nome
 * continua escrito, só escondido dos leitores de tela. Onde o nome já sai escrito perto (a capa e o rodapé da vitrine),
 * o `Logo` leva `semLogo="nada"`. Na raiz sem administrador não há buffet: nada é pedido nem escrito.
 */
export function NomeDoBuffetEscrito(props: PropsDoLogo) {
  return usePodeLerOBuffet() ? <NomeLido {...props} /> : null;
}
function NomeLido({ className, decorativa = false }: PropsDoLogo) {
  const nome = useNomeDoBuffet();
  if (!nome) return null;
  return (
    <span data-nome-do-buffet aria-hidden={decorativa || undefined} className={cn('block font-titulo text-[15px] font-semibold leading-tight', className)}>
      {nome}
    </span>
  );
}

/**
 * Um logo que o buffet enviou. Antes de o arquivo carregar, na altura do logo do sistema e sem passar da largura dele;
 * carregado, no tamanho equilibrado pela área (`medidasDoLogo`, 10/11/2026): um logo quadrado ou alto fica um pouco mais
 * alto e um muito largo um pouco mais baixo, para logos de formatos diferentes pesarem igual. Nunca esticado
 * (`object-contain`). Com `etiqueta` (o logo para fundo claro mostrado no Modo Escuro, quando não há o logo
 * para fundo escuro), fica sobre uma etiqueta clara, para um logo de letras escuras continuar legível.
 */
export function ImagemDoLogoDoBuffet({ src, etiqueta = false, altura = 24, className, decorativa = false, preencher = false, aoFalhar }: PropsDoLogo & { src: string; etiqueta?: boolean; aoFalhar?(): void }) {
  const imagem = useRef<HTMLImageElement>(null);
  const [arquivo, setArquivo] = useState<{ src: string; largura: number; altura: number }>();
  const lerMedidas = (img: HTMLImageElement | null, carregou = false) => {
    if (img && (carregou || img.complete) && img.naturalWidth > 0) setArquivo({ src, largura: img.naturalWidth, altura: img.naturalHeight });
  };
  // o arquivo já guardado pelo navegador pode carregar antes de a tela ouvir o "carregou"
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => lerMedidas(imagem.current), [src]);
  const medidas = !preencher && arquivo?.src === src ? medidasDoLogo(arquivo.largura, arquivo.altura, altura) : undefined;
  // o tamanho equilibrado vence a altura fixa de fora (o topo põe a dele no computador): em proporção à altura da vez,
  // `--altura-do-logo` (quem chama pode trocar por largura de tela), ou à pedida
  useLayoutEffect(() => {
    const img = imagem.current;
    if (!img || !medidas) return;
    const base = `var(--altura-do-logo, ${altura}px)`;
    img.style.setProperty('height', `calc(${base} * ${(medidas.altura / altura).toFixed(4)})`, 'important');
    img.style.setProperty('width', `calc(${base} * ${(medidas.largura / altura).toFixed(4)})`, 'important');
    // num quadro de altura fixa (o cartão da capa), nunca mais alto que ele
    img.style.setProperty('max-height', '100%');
    return () => ['height', 'width', 'max-height'].forEach((p) => img.style.removeProperty(p));
  }, [medidas?.altura, medidas?.largura, altura]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <img
      ref={imagem}
      onLoad={(e) => lerMedidas(e.currentTarget, true)}
      src={comAbaNoEndereco(src)}
      alt={decorativa ? '' : 'Logo do buffet'}
      aria-hidden={decorativa || undefined}
      data-logo-do-buffet
      data-etiqueta-clara={etiqueta || undefined}
      onError={aoFalhar}
      data-medidas-do-logo={medidas ? `${Math.round(medidas.largura)}x${Math.round(medidas.altura)}` : undefined}
      style={medidas || preencher ? undefined : { height: altura, width: 'auto', maxWidth: Math.round((altura * 2900) / 550) }}
      className={cn('block object-contain', etiqueta && 'rounded-sm bg-white px-1', className)}
    />
  );
}

/**
 * O logo certo para um fundo, com os arquivos do buffet (endereços ou dataURL): no claro, o logo para fundo claro; no
 * escuro, o logo para fundo escuro ou, sem ele, o de fundo claro sobre a etiqueta clara; sem nenhum, o do sistema (ou,
 * fora do Regra 3, `semLogo`). `fundo` força um fundo (as prévias); sem ele, vale o tema da tela. Na cópia da
 * impressão do Modo Escuro, `semLogoNaImpressao` (nunca um link: o nome ou nada).
 */
export function LogoNoFundo({
  claro,
  escuro,
  fundo,
  aoFalhar,
  semLogo,
  semLogoNaImpressao = null,
  ...props
}: PropsDoLogo & { claro?: string; escuro?: string; fundo?: Tema; aoFalhar?(src: string): void; semLogo?: ReactNode; semLogoNaImpressao?: ReactNode }) {
  const tema = useTema();
  const naTela = fundo ?? tema;
  const escolhido = logoParaOFundo(naTela, claro, escuro);
  const noFundo = (p: PropsDoLogo) =>
    escolhido ? (
      <ImagemDoLogoDoBuffet {...p} src={escolhido.src} etiqueta={escolhido.etiqueta} aoFalhar={() => aoFalhar?.(escolhido.src)} />
    ) : semLogo !== undefined ? (
      semLogo
    ) : (
      <LogoDoSistema {...p} fundo={naTela} />
    );
  // sem logo nenhum, `semLogo` é o mesmo em qualquer fundo: aparece uma vez só (também na impressão)
  if (fundo || naTela === 'claro' || (!escolhido && semLogo !== undefined)) return noFundo(props);
  // no Modo Escuro, a impressão (papel branco, como a comanda) leva o logo do fundo claro
  return (
    <>
      {noFundo({ ...props, className: cn(props.className, 'print:hidden') })}
      <LogoNoFundo
        {...props}
        fundo="claro"
        claro={claro}
        decorativa
        className={cn(props.className, 'hidden print:block')}
        semLogo={semLogo === undefined ? undefined : <span className="hidden print:block">{semLogoNaImpressao}</span>}
      />
    </>
  );
}

/**
 * O logo das telas (topo da loja, topo e menu da administração, cozinha, telas de acesso): o do buffet, quando a dona
 * enviou em Configurações › Identidade Visual (o logo para fundo claro no Modo Claro e o logo para fundo escuro no Modo
 * Escuro); sem ele (ou se o arquivo não carregar), o logo do sistema, só no Regra 3 (05/11/2026). Fora dele, `semLogo`:
 * `'importar'` (o padrão na área do ADM) mostra o `QuadroImportarLogo`; `'nome'` (o padrão nas outras), o nome do buffet;
 * `'nada'` (a capa e o rodapé da vitrine, que já escrevem o nome ao lado), nada.
 */
export function Logo({ semLogo, ...props }: PropsDoLogo & { semLogo?: 'importar' | 'nome' | 'nada' }) {
  const { logo, logoEscuro } = useLogosDoBuffet();
  const comLogoDoSistema = useLogoDoSistemaNaTela();
  const [falharam, setFalharam] = useState<string[]>([]);
  const endereco = (src: string | undefined) => (src && !falharam.includes(src) ? src : undefined);
  const modo = semLogo ?? (areaDoCaminho(globalThis.location?.pathname ?? '/') === 'adm' ? 'importar' : 'nome');
  return (
    <LogoNoFundo
      {...props}
      claro={endereco(logo && enderecoDoLogo(logo))}
      escuro={endereco(logoEscuro && enderecoDoLogo(logoEscuro, 'escuro'))}
      aoFalhar={(src) => setFalharam((f) => [...f, src])}
      semLogo={
        comLogoDoSistema ? undefined : modo === 'importar' ? <QuadroImportarLogo altura={props.altura} /> : modo === 'nada' ? null : <NomeDoBuffetEscrito {...props} />
      }
      semLogoNaImpressao={modo === 'nada' ? null : <NomeDoBuffetEscrito {...props} />}
    />
  );
}
