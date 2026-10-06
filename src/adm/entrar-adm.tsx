import { useState, type FormEvent } from 'react';
import { useSessaoAdm } from '@/autenticacao/sessao';
import { CartaoDeAcesso } from '@/cliente/area-de-acesso';
import { Campo } from '@/componentes/campo';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';

/** Formulário de acesso à administração; fica no lugar de qualquer tela de `/adm` enquanto não há sessão. */
export function EntrarAdm() {
  const { entrar } = useSessaoAdm();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');

  function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(entrar(email, senha) ? '' : 'E-mail ou senha incorretos.');
  }

  return (
    <CartaoDeAcesso titulo="Acesso administrativo">
      <form onSubmit={enviar} noValidate className="space-y-4">
        {erro && <Alerta>{erro}</Alerta>}
        <Campo rotulo="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo rotulo="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <Button type="submit" size="lg" className="w-full">
          Entrar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
