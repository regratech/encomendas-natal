import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { CartaoDeAcesso, destinoDepoisDeEntrar } from './area-de-acesso';

type Erros = Partial<Record<'nome' | 'sobrenome' | 'email' | 'senha', string>>;

export function CriarConta() {
  const { criarConta } = useSessaoCliente();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [dados, setDados] = useState({ nome: '', sobrenome: '', email: '', senha: '' });
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const mudar = (campo: keyof typeof dados) => (e: ChangeEvent<HTMLInputElement>) => setDados((d) => ({ ...d, [campo]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: Erros = {};
    if (!dados.nome.trim()) novos.nome = 'Informe o nome';
    if (!dados.sobrenome.trim()) novos.sobrenome = 'Informe o sobrenome';
    if (!emailValido(dados.email)) novos.email = 'E-mail inválido';
    if (dados.senha.length < 6) novos.senha = 'Use pelo menos 6 caracteres';
    setErros(novos);
    setErroGeral('');
    if (Object.keys(novos).length > 0) return;
    setEnviando(true);
    try {
      await criarConta({ ...dados, nome: dados.nome.trim(), sobrenome: dados.sobrenome.trim() });
      navegar(destinoDepoisDeEntrar(state), { replace: true });
    } catch (erro) {
      setErroGeral(erro instanceof Error ? erro.message : 'Não foi possível criar a conta.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso titulo="Criar conta">
      <form onSubmit={enviar} noValidate className="space-y-4">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nome" autoComplete="given-name" value={dados.nome} onChange={mudar('nome')} erro={erros.nome} />
          <Campo rotulo="Sobrenome" autoComplete="family-name" value={dados.sobrenome} onChange={mudar('sobrenome')} erro={erros.sobrenome} />
        </div>
        <Campo rotulo="E-mail" type="email" autoComplete="email" value={dados.email} onChange={mudar('email')} erro={erros.email} />
        <Campo rotulo="Senha" type="password" autoComplete="new-password" value={dados.senha} onChange={mudar('senha')} erro={erros.senha} placeholder="Use pelo menos 6 caracteres" />
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Criar conta
        </Button>
      </form>
      <div className="my-4 flex items-center gap-3 text-[13px] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou
        <span className="h-px flex-1 bg-border" />
      </div>
      <EntrarComGoogle texto="Criar conta com o Google" />
      <p className="mt-4 text-center">
        <Button asChild variant="link" size="sm">
          <Link to="/entrar" state={state}>
            Já tenho conta
          </Link>
        </Button>
      </p>
    </CartaoDeAcesso>
  );
}
