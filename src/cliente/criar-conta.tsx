import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { destinoDepoisDeEntrar } from '@/dominio/destinos';
import { emTitulo } from '@/lib/titulo';
import { CartaoDeAcesso, comVoltar, LINK_DO_RODAPE, Separador, voltarDoEndereco } from './area-de-acesso';

type Erros = Partial<Record<'nome' | 'sobrenome' | 'email' | 'senha', string>>;

export function CriarConta() {
  const { criarConta } = useSessaoCliente();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [parametros] = useSearchParams();
  const voltar = voltarDoEndereco(parametros, state);
  const [dados, setDados] = useState({ nome: '', sobrenome: '', email: '', senha: '' });
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const mudar = (campo: keyof typeof dados) => (e: ChangeEvent<HTMLInputElement>) => setDados((d) => ({ ...d, [campo]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: Erros = {};
    if (!dados.nome.trim()) novos.nome = 'Informe o Nome.';
    if (!dados.sobrenome.trim()) novos.sobrenome = 'Informe o Sobrenome.';
    if (!emailValido(dados.email)) novos.email = 'E-mail Inválido.';
    if (dados.senha.length < 6) novos.senha = 'Use pelo Menos 6 Caracteres.';
    setErros(novos);
    setErroGeral('');
    if (Object.keys(novos).length > 0) return;
    setEnviando(true);
    try {
      await criarConta({ ...dados, nome: dados.nome.trim(), sobrenome: dados.sobrenome.trim() });
      navegar(destinoDepoisDeEntrar('cliente', voltar), { replace: true });
    } catch (erro) {
      setErroGeral(erro instanceof Error ? emTitulo(erro.message) : 'Não Foi Possível Criar a Conta.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Criar Conta"
      rodape={
        <>
          Já Tem Conta?{' '}
          <Link to={comVoltar('/entrar', voltar)} className={LINK_DO_RODAPE}>
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={enviar} noValidate className="space-y-4">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nome" autoComplete="given-name" value={dados.nome} onChange={mudar('nome')} erro={erros.nome} />
          <Campo rotulo="Sobrenome" autoComplete="family-name" value={dados.sobrenome} onChange={mudar('sobrenome')} erro={erros.sobrenome} />
        </div>
        <Campo rotulo="E-mail" type="email" autoComplete="email" value={dados.email} onChange={mudar('email')} erro={erros.email} />
        <Campo rotulo="Senha" type="password" autoComplete="new-password" value={dados.senha} onChange={mudar('senha')} erro={erros.senha} placeholder="Use pelo Menos 6 Caracteres" />
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Criar Conta
        </Button>
      </form>
      <Separador />
      <EntrarComGoogle voltar={voltar} />
    </CartaoDeAcesso>
  );
}
