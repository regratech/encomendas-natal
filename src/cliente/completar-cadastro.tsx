import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSessao } from '@/autenticacao/sessao';
import { Campo } from '@/componentes/campo';
import { Alerta, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useAcesso } from '@/dados/contexto';
import { mascararTelefone } from '@/dominio/contas';
import { ErroDeAcesso } from '@/dominio/erros';
import { CartaoDeAcesso } from './area-de-acesso';

type Erros = Partial<Record<'nome' | 'sobrenome' | 'whatsapp', string>>;

/**
 * `/completar-cadastro` (rodada 5): quem entrou pelo Google pela primeira vez, sem conta no sistema, confirma o nome e
 * o WhatsApp antes de a conta de cliente ser criada. O e-mail é o do Google (não muda aqui). Cancelar desfaz tudo.
 */
export function CompletarCadastro() {
  const acesso = useAcesso();
  const { concluirGoogle } = useSessao();
  const navegar = useNavigate();
  const pendente = useQuery({ queryKey: ['google-pendente'], queryFn: () => acesso.googlePendente(), retry: false, staleTime: Infinity });
  const [nome, setNome] = useState('');
  const [sobrenome, setSobrenome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  // o nome que o Google mandou já vem preenchido (dá para corrigir)
  useEffect(() => {
    const completo = pendente.data?.nome.trim();
    if (!completo) return;
    const [primeiro, ...resto] = completo.split(/\s+/);
    setNome((n) => n || primeiro);
    setSobrenome((s) => s || resto.join(' '));
  }, [pendente.data]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: Erros = {};
    if (!nome.trim()) novos.nome = 'Informe o nome.';
    if (!sobrenome.trim()) novos.sobrenome = 'Informe o sobrenome.';
    const digitos = whatsapp.replace(/\D/g, '').length;
    if (digitos !== 10 && digitos !== 11) novos.whatsapp = 'WhatsApp com DDD.';
    setErros(novos);
    setErroGeral('');
    if (Object.keys(novos).length) return;
    setEnviando(true);
    try {
      const { destino } = await concluirGoogle({ nome: nome.trim(), sobrenome: sobrenome.trim(), whatsapp });
      navegar(destino, { replace: true });
    } catch (falha) {
      setErroGeral(falha instanceof ErroDeAcesso ? falha.message : 'Não foi possível criar a conta agora. Tente novamente.');
      setEnviando(false);
    }
  }

  async function cancelar() {
    await acesso.cancelarGoogle().catch(() => undefined);
    navegar('/entrar', { replace: true });
  }

  if (pendente.isLoading) return <Carregando />;
  if (!pendente.data)
    return (
      <CartaoDeAcesso titulo="Criar conta">
        <div className="space-y-4">
          <Alerta>O tempo para concluir expirou. Entre novamente pelo Google.</Alerta>
          <Button asChild size="lg" className="w-full">
            <Link to="/entrar">Voltar para entrar</Link>
          </Button>
        </div>
      </CartaoDeAcesso>
    );

  return (
    <CartaoDeAcesso titulo="Criar conta">
      <form onSubmit={(e) => void enviar(e)} noValidate className="space-y-4">
        <p className="text-sm text-muted-foreground">Confirme seus dados para criar a conta com o Google.</p>
        {erroGeral && <Alerta>{erroGeral}</Alerta>}
        <Campo rotulo="E-mail" type="email" value={pendente.data.email} readOnly disabled />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Nome" autoComplete="given-name" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
          <Campo rotulo="Sobrenome" autoComplete="family-name" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} erro={erros.sobrenome} />
        </div>
        <Campo
          rotulo="WhatsApp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          className="numeros"
          placeholder="(11) 91234-5678"
          value={whatsapp}
          onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))}
          erro={erros.whatsapp}
        />
        <Button type="submit" size="lg" className="w-full" disabled={enviando}>
          Criar minha conta
        </Button>
        <Button type="button" variant="ghost" className="w-full" disabled={enviando} onClick={() => void cancelar()}>
          Cancelar
        </Button>
      </form>
    </CartaoDeAcesso>
  );
}
