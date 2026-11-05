import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * As páginas de privacidade e de termos (pedido da dona de 05/11/2026): o Google exige os dois links no domínio próprio
 * para liberar o "Entrar com Google". São públicas, ficam na raiz do endereço principal, não chamam a API e não são
 * ligadas a partir de nenhuma outra tela: só abrem pelo próprio endereço (e uma aponta para a outra).
 */

function PaginaLegal({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <article className="mx-auto max-w-2xl space-y-5 rounded-lg border border-border bg-card p-6 sm:p-8">
        <h1 className="font-titulo text-2xl">{titulo}</h1>
        {children}
      </article>
    </main>
  );
}

function Subtitulo({ children }: { children: ReactNode }) {
  return <h2 className="font-bold">{children}</h2>;
}

export function Privacidade() {
  return (
    <PaginaLegal titulo="Política de privacidade">
      <section className="space-y-1">
        <Subtitulo>Quem somos.</Subtitulo>
        {/* padrão-dos-textos: manter (texto aprovado pela dona) */}
        <p>O Encomendas é o sistema de encomendas dos buffets em menu.festasalva.com.br, mantido pela Regra 3. Contato: regratech@gmail.com.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>O que guardamos.</Subtitulo>
        <ul className="list-disc space-y-1 pl-5">
          <li>Ao criar a conta ou entrar com o Google: o seu nome e o seu e-mail.</li>
          <li>Nas encomendas: o seu WhatsApp, o endereço de entrega, os itens pedidos e o comprovante de pagamento que você envia.</li>
        </ul>
      </section>
      <section className="space-y-1">
        <Subtitulo>Para que usamos.</Subtitulo>
        <p>Para identificar a sua conta, preparar e entregar as encomendas e avisar por e-mail sobre o andamento do pedido.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Entrar com o Google.</Subtitulo>
        <p>Recebemos do Google só o seu nome e o seu e-mail. Não temos acesso a mais nada da sua conta Google.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Com quem compartilhamos.</Subtitulo>
        <ul className="list-disc space-y-1 pl-5">
          <li>Os dados da encomenda ficam só com o buffet em que você comprou.</li>
          {/* padrão-dos-textos: manter (texto aprovado pela dona) */}
          <li>O sistema usa serviços que o fazem funcionar: Vercel (hospedagem), Supabase (dados e login), Resend (e-mails) e Google Maps (cálculo do frete).</li>
          <li>Não vendemos os seus dados.</li>
        </ul>
      </section>
      <section className="space-y-1">
        <Subtitulo>Os seus direitos.</Subtitulo>
        <p>Você pode pedir para corrigir ou apagar os seus dados pelo e-mail regratech@gmail.com.</p>
      </section>
      <p className="text-sm text-muted-foreground">Atualizada em 05/11/2026.</p>
      <p>
        <Link to="/termos" className="underline">
          Termos de serviço
        </Link>
      </p>
    </PaginaLegal>
  );
}

export function Termos() {
  return (
    <PaginaLegal titulo="Termos de serviço">
      <section className="space-y-1">
        <Subtitulo>O que é.</Subtitulo>
        {/* padrão-dos-textos: manter (texto aprovado pela dona) */}
        <p>O Encomendas é o sistema em menu.festasalva.com.br em que cada buffet mostra a sua vitrine e recebe encomendas. É mantido pela Regra 3. Contato: regratech@gmail.com.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>A encomenda.</Subtitulo>
        <p>Os produtos, os preços, o frete, as datas de entrega ou retirada e as formas de pagamento são definidos por cada buffet. A encomenda é um acordo entre você e o buffet em que você comprou.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>A sua conta.</Subtitulo>
        <p>Você entra com e-mail e senha ou com o Google. Guarde a sua senha. Você responde pelo que for feito na sua conta.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Pagamento.</Subtitulo>
        <p>O pagamento é feito diretamente ao buffet, pelas formas que ele informa. O comprovante enviado pelo sistema serve para o buffet confirmar o pagamento.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Cancelamentos e trocas.</Subtitulo>
        <p>As regras de cancelamento, troca e devolução são as de cada buffet. Fale com o buffet pelos contatos da vitrine.</p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Privacidade.</Subtitulo>
        <p>
          {/* padrão-dos-textos: manter (texto aprovado pela dona) */}
          Os seus dados são tratados como explica a Política de privacidade, em{' '}
          <Link to="/privacidade" className="underline">
            menu.festasalva.com.br/privacidade
          </Link>
          .
        </p>
      </section>
      <section className="space-y-1">
        <Subtitulo>Mudanças.</Subtitulo>
        <p>Estes termos podem mudar. A data abaixo mostra a última atualização.</p>
      </section>
      <p className="text-sm text-muted-foreground">Atualizados em 05/11/2026.</p>
    </PaginaLegal>
  );
}
