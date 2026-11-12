import { useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { errosDosDados, mascararTelefone, type DadosPessoais } from '@/dominio/contas';
import { emFrase } from '@/lib/titulo';

/** `emailFixo` (o pedido de teste, 12/11/2026): o e-mail aparece mas não muda (o servidor usa o da sessão). */
export function PassoDados(props: { valor: DadosPessoais; aoMudar(d: DadosPessoais): void; aoContinuar(): void; emailFixo?: boolean }) {
  const { valor, aoMudar, aoContinuar } = props;
  const [erros, setErros] = useState<ReturnType<typeof errosDosDados>>({});

  function continuar(e: FormEvent) {
    e.preventDefault();
    const novos = errosDosDados(valor);
    setErros(Object.fromEntries(Object.entries(novos).map(([campo, texto]) => [campo, emFrase(texto)])));
    if (Object.keys(novos).length === 0) aoContinuar();
  }

  return (
    <form onSubmit={continuar} noValidate className="cartao grid gap-5 p-5 sm:p-7">
      <div>
        <p className="sobretitulo">Passo 1 de 3</p>
        <h2 className="mt-1 text-xl font-semibold">Seus dados</h2>
      </div>
      <Campo rotulo="Nome completo" autoComplete="name" value={valor.nomeCompleto} onChange={(e) => aoMudar({ ...valor, nomeCompleto: e.target.value })} erro={erros.nomeCompleto} />
      <Campo rotulo="E-mail" type="email" autoComplete="email" readOnly={props.emailFixo} value={valor.email} onChange={(e) => aoMudar({ ...valor, email: e.target.value })} erro={erros.email} />
      <Campo
        rotulo="WhatsApp"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="(11) 98765-4321"
        value={valor.whatsapp}
        onChange={(e) => aoMudar({ ...valor, whatsapp: mascararTelefone(e.target.value) })}
        erro={erros.whatsapp}
      />
      <Button type="submit" size="lg" className="w-full sm:w-auto sm:justify-self-end">
        Continuar
      </Button>
    </form>
  );
}
