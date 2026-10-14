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
      setErro('E-mail Inválido.');
      return;
    }
    // REGRA PENDENTE: envio real do e-mail depende do servidor.
    setErro('');
    setEnviado(true);
  }

  return (
    <CartaoDeAcesso titulo="Recuperar Senha" voltar={<Voltar destino="/entrar" />}>
      {enviado ? (
        <div className="space-y-4">
          <p role="status">Se Houver Conta com Esse E-mail, o Link para Trocar a Senha Chega em Instantes.</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/entrar">Voltar para Entrar</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={enviar} noValidate className="space-y-4">
          <p className="text-muted-foreground">Informe o E-mail Usado no Cadastro.</p>
          <Campo rotulo="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erro} />
          <Button type="submit" size="lg" className="w-full">
            Enviar Link
          </Button>
        </form>
      )}
    </CartaoDeAcesso>
  );
}
