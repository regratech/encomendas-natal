import { ArrowRight, Lock, Mail, User } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useSessaoCliente } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { EntrarComGoogle } from '@/componentes/entrar-com-google';
import { Alerta } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { emailValido } from '@/dominio/contas';
import { destinoDepoisDeEntrar } from '@/dominio/destinos';
import { emFrase } from '@/lib/titulo';
import { BotaoVerSenha, CartaoDeAcesso, comVoltar, NotaDeSeguranca, Separador, voltarDoEndereco } from './area-de-acesso';

type Erros = Partial<Record<'nome' | 'sobrenome' | 'email' | 'senha', string>>;

export function CriarConta() {
  const { criarConta } = useSessaoCliente();
  const navegar = useNavigate();
  const { state } = useLocation();
  const [parametros] = useSearchParams();
  const voltar = voltarDoEndereco(parametros, state);
  const [dados, setDados] = useState({ nome: '', sobrenome: '', email: '', senha: '' });
  const [verSenha, setVerSenha] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const mudar = (campo: keyof typeof dados) => (e: ChangeEvent<HTMLInputElement>) => setDados((d) => ({ ...d, [campo]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: Erros = {};
    if (!dados.nome.trim()) novos.nome = 'Informe o nome.';
    if (!dados.sobrenome.trim()) novos.sobrenome = 'Informe o sobrenome.';
    if (!emailValido(dados.email)) novos.email = 'E-mail inválido.';
    if (dados.senha.length < 6) novos.senha = 'Use pelo menos 6 caracteres.';
    setErros(novos);
    setErroGeral('');
    if (Object.keys(novos).length > 0) return;
    setEnviando(true);
    try {
      await criarConta({ ...dados, nome: dados.nome.trim(), sobrenome: dados.sobrenome.trim() });
      navegar(destinoDepoisDeEntrar('cliente', voltar), { replace: true });
    } catch (erro) {
      setErroGeral(erro instanceof Error ? emFrase(erro.message) : 'Não foi possível criar a conta.');
      setEnviando(false);
    }
  }

  return (
    <CartaoDeAcesso
      titulo="Criar conta"
      subtitulo="Preencha os dados abaixo para começar."
      painel={{ frase: 'Vamos começar sua encomenda?', texto: 'Crie sua conta para encomendar e acompanhar tudo em um só lugar.' }}
      troca={{ pergunta: 'Já tem conta?', perguntaNoComputador: 'Já tem conta?', rotulo: 'Entrar', para: comVoltar('/entrar', voltar) }}
    >
      <form onSubmit={enviar} noValidate className="space-y-5">
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo rotulo="Nome" autoComplete="given-name" value={dados.nome} onChange={mudar('nome')} erro={erros.nome} icone={<User />} className="h-12" />
          <Campo rotulo="Sobrenome" autoComplete="family-name" value={dados.sobrenome} onChange={mudar('sobrenome')} erro={erros.sobrenome} icone={<User />} className="h-12" />
        </div>
        <Campo rotulo="E-mail" type="email" autoComplete="email" autoCapitalize="none" value={dados.email} onChange={mudar('email')} erro={erros.email} icone={<Mail />} className="h-12" />
        <Campo
          rotulo="Senha"
          type={verSenha ? 'text' : 'password'}
          autoComplete="new-password"
          value={dados.senha}
          onChange={mudar('senha')}
          erro={erros.senha}
          dica="Mínimo de 6 caracteres"
          icone={<Lock />}
          acao={<BotaoVerSenha visivel={verSenha} aoTrocar={() => setVerSenha((v) => !v)} />}
          className="h-12"
        />
        <NotaDeSeguranca className="justify-start">Sua conta com segurança.</NotaDeSeguranca>
        {/* os links dos Termos de Uso e da Política de Privacidade entram aqui quando a dona tiver os textos (o sistema ainda não tem essas páginas) */}
        <Button type="submit" size="lg" className="h-12 w-full" disabled={enviando}>
          Criar minha conta
          <ArrowRight aria-hidden />
        </Button>
      </form>
      <Separador />
      <EntrarComGoogle voltar={voltar} />
    </CartaoDeAcesso>
  );
}
