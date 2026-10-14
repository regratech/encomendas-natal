import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { Voltar } from '@/componentes/voltar';
import { emailValido } from '@/dominio/contas';
import { CartaoDeAcesso } from './area-de-acesso';

export function RecuperarSenha() {
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState(false);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!emailValido(email)) {
      setErro('E-mail inválido.');
      return;
    }
    // REGRA PENDENTE: envio real do e-mail depende do servidor.
    setErro('');
    setEnviado(true);
  }

  return (
    <CartaoDeAcesso titulo="Recuperar senha" voltar={<Voltar destino="/entrar" />}>
      {enviado ? (
        <div className="space-y-4">
          <p role="status">Se houver conta com esse e-mail, o link para trocar a senha chega em instantes.</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/entrar">Voltar para entrar</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={enviar} noValidate className="space-y-4">
          <p className="text-muted-foreground">Informe o e-mail usado no cadastro.</p>
          <Campo rotulo="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erro} />
          <Button type="submit" size="lg" className="w-full">
            Enviar link
          </Button>
        </form>
      )}
    </CartaoDeAcesso>
  );
}
