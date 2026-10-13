import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { ContatoDoResponsavelPeloBuffet } from '@/adm/contato-do-buffet';
import { SecaoIdentidadeVisual } from '@/adm/identidade-visual';
import { SecaoNotificacoesPorEmail } from '@/adm/notificacoes';
import { SecaoAcessosDaEquipe } from '@/adm/usuarios';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/dominio/notificacoes';
import { CamposDoEndereco } from '@/cliente/campos-do-endereco';
import { Campo } from '@/componentes/campo';
import { Alerta, Cabecalho, Carregando } from '@/componentes/pagina';
import { Button } from '@/componentes/ui/button';
import { useConfiguracao } from '@/dados/consultas';
import { useRepositorios } from '@/dados/contexto';
import { ENDERECO_VAZIO, mascararTelefone, type Endereco } from '@/dominio/contas';
import { linkDoWhatsApp } from '@/dominio/pagamentos';

/** Cada campo sem os espaços das pontas. */
const aparar = (e: Endereco) => Object.fromEntries(Object.entries(e).map(([campo, texto]) => [campo, texto.trim()])) as unknown as Endereco;

/** `/adm/configuracoes`: a chave PIX, o WhatsApp e o endereço de retirada que os clientes veem. */
export function Configuracoes() {
  const { configuracao } = useRepositorios();
  const consultas = useQueryClient();
  const atual = useConfiguracao();
  const [chavePix, setChavePix] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  // Os mesmos campos do endereço do cliente. Todos vazios: sem retirada no local.
  const [retirada, setRetirada] = useState<Endereco>(ENDERECO_VAZIO);
  const [erro, setErro] = useState<string>();
  const [erroDoCep, setErroDoCep] = useState<string>();
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (atual.data) {
      setChavePix(atual.data.chavePix);
      setWhatsapp(atual.data.whatsapp ? mascararTelefone(atual.data.whatsapp) : '');
      setRetirada(atual.data.retirada);
    }
  }, [atual.data]);

  const salvar = useMutation({
    // O que a tela não edita (guardado por outras telas) continua como está.
    mutationFn: () => configuracao.salvar({ ...atual.data, chavePix: chavePix.trim(), whatsapp, retirada: aparar(retirada) }),
    onSuccess: () => {
      setSalvo(true);
      void consultas.invalidateQueries({ queryKey: ['configuracao'] });
    },
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvo(false);
    // Vazio é permitido (não configurado); preenchido precisa ser um número com DDD.
    const whatsappRuim = whatsapp !== '' && linkDoWhatsApp(whatsapp, '') === null;
    // O CEP também pode ficar vazio; preenchido, tem 8 números.
    const cepRuim = retirada.cep.trim() !== '' && retirada.cep.replace(/\D/g, '').length !== 8;
    setErro(whatsappRuim ? 'WhatsApp Com DDD' : undefined);
    setErroDoCep(cepRuim ? 'CEP Com 8 Números' : undefined);
    if (whatsappRuim || cepRuim) return;
    salvar.mutate();
  }

  return (
    <>
      <Cabecalho titulo="Configurações" />
      {/* os responsáveis por cada departamento (Cozinha e Entrega) e os acessos deles */}
      <SecaoAcessosDaEquipe />
      {atual.isLoading ? (
        <Carregando />
      ) : (
        <form onSubmit={enviar} className="cartao grid max-w-lg gap-4 p-5" noValidate>
          <Campo
            rotulo="Chave PIX"
            value={chavePix}
            onChange={(e) => {
              setChavePix(e.target.value);
              setSalvo(false);
            }}
          />
          <Campo
            rotulo="WhatsApp Para Contato"
            type="tel"
            inputMode="tel"
            value={whatsapp}
            onChange={(e) => {
              setWhatsapp(mascararTelefone(e.target.value));
              setSalvo(false);
            }}
            erro={erro}
          />
          <fieldset className="grid gap-4">
            <legend className="sobretitulo mb-1">Endereço De Retirada</legend>
            <p className="text-[13px] text-muted-foreground">Vazio: Sem Retirada No Local.</p>
            <CamposDoEndereco
              valor={retirada}
              aoMudar={(novo) => {
                setRetirada(novo);
                setErroDoCep(undefined);
                setSalvo(false);
              }}
              erros={{ cep: erroDoCep }}
              manterDigitado
              avisoDeCepNaoEncontrado="CEP Não Encontrado"
            />
          </fieldset>
          {salvar.isError && <Alerta>Não Foi Possível Salvar.</Alerta>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={salvar.isPending}>
              Salvar
            </Button>
            {salvo && (
              <span role="status" className="text-sm text-muted-foreground">
                Salvo
              </span>
            )}
          </div>
        </form>
      )}
      {/* parte separada, com o próprio Salvar: o contato que o entregador vê */}
      <ContatoDoResponsavelPeloBuffet />
      <SecaoIdentidadeVisual />
      {/* pendente: só aparece quando a chave das notificações por e-mail for ligada */}
      {NOTIFICACOES_POR_EMAIL_LIGADAS && <SecaoNotificacoesPorEmail />}
    </>
  );
}
