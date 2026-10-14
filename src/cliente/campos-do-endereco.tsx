import { useEffect, useId, useRef, useState, type MutableRefObject } from 'react';
import { Campo } from '@/componentes/campo';
import { Label } from '@/componentes/ui/label';
import { Seletor } from '@/componentes/ui/seletor';
import { buscarCep, CEP_NAO_ENCONTRADO } from '@/dados/cep';
import { errosDoEndereco, mascararCep, UFS, type Endereco } from '@/dominio/contas';
import { emTitulo } from '@/lib/titulo';

export const MAXIMO_DO_PONTO_DE_REFERENCIA = 200;

/**
 * Os campos do endereço. Ao completar os 8 números do CEP, busca no ViaCEP e completa endereço, bairro, cidade e UF,
 * sem nunca escrever por cima do que o cliente já digitou (`digitados`): a busca só preenche campo vazio ou que o
 * cliente ainda não mexeu. Se não achar o CEP (ou vier só uma parte), avisa e tudo continua livre para digitar.
 * O ponto de referência é opcional.
 */
export function CamposDoEndereco(props: {
  valor: Endereco;
  aoMudar(e: Endereco): void;
  erros: ReturnType<typeof errosDoEndereco>;
  /** Quem monta a tela pode guardar aqui o que foi digitado, para valer também depois de sair e voltar ao passo. */
  digitados?: MutableRefObject<Set<keyof Endereco>>;
  /** O CEP só completa os campos ainda vazios: o que já está preenchido (digitado agora ou guardado antes) fica (Configurações do ADM). */
  manterDigitado?: boolean;
  /** O aviso de quando o CEP não é achado, se a tela o escreve de outro jeito. */
  avisoDeCepNaoEncontrado?: string;
}) {
  const { valor, aoMudar, erros, manterDigitado = false, avisoDeCepNaoEncontrado = emTitulo(CEP_NAO_ENCONTRADO) } = props;
  const idEstado = useId();
  const [avisoDoCep, setAvisoDoCep] = useState('');
  // A resposta do CEP chega depois: ela completa o endereço mais recente, não o da hora em que a busca saiu.
  const atual = useRef(valor);
  useEffect(() => {
    atual.current = valor;
  }, [valor]);
  const digitadosDaqui = useRef(new Set<keyof Endereco>());
  const digitados = props.digitados ?? digitadosDaqui;

  function mudar(campo: keyof Endereco, texto: string) {
    // Campo que o cliente apagou volta a aceitar o que o CEP trouxer.
    if (texto.trim()) digitados.current.add(campo);
    else digitados.current.delete(campo);
    const novo = { ...valor, [campo]: texto };
    atual.current = novo;
    aoMudar(novo);
  }

  async function mudarCep(texto: string) {
    const cep = mascararCep(texto);
    const novo = { ...valor, cep };
    atual.current = novo;
    aoMudar(novo);
    setAvisoDoCep('');
    if (cep.replace(/\D/g, '').length !== 8 || cep === valor.cep) return;
    const achado = await buscarCep(cep);
    if (atual.current.cep !== cep) return; // o CEP mudou enquanto buscava
    if (!achado) {
      setAvisoDoCep(avisoDeCepNaoEncontrado);
      return;
    }
    // Só entra o que o ViaCEP trouxe preenchido (CEP de cidade pequena vem sem rua nem bairro) e só onde o cliente não
    // digitou; com `manterDigitado`, só onde ainda está vazio.
    const agora = atual.current;
    const preenchido = Object.fromEntries(
      Object.entries(achado).filter(([campo, v]) => {
        const chave = campo as keyof Endereco;
        return v && !((manterDigitado || digitados.current.has(chave)) && String(agora[chave] ?? '').trim());
      }),
    );
    const completo = { ...agora, ...preenchido };
    atual.current = completo;
    aoMudar(completo);
  }

  return (
    <>
      <div className="sm:max-w-[200px]">
        <Campo rotulo="CEP" inputMode="numeric" autoComplete="postal-code" value={valor.cep} onChange={(e) => void mudarCep(e.target.value)} erro={erros.cep} />
        {!erros.cep && avisoDoCep && (
          <p role="status" className="mt-1.5 text-[13px] text-muted-foreground">
            {avisoDoCep}
          </p>
        )}
      </div>
      <Campo rotulo="Endereço" autoComplete="address-line1" value={valor.logradouro} onChange={(e) => mudar('logradouro', e.target.value)} erro={erros.logradouro} />
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <Campo rotulo="Número" value={valor.numero} onChange={(e) => mudar('numero', e.target.value)} erro={erros.numero} />
        <Campo rotulo="Complemento" autoComplete="address-line2" value={valor.complemento} onChange={(e) => mudar('complemento', e.target.value)} />
      </div>
      <Campo rotulo="Bairro" value={valor.bairro} onChange={(e) => mudar('bairro', e.target.value)} erro={erros.bairro} />
      <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
        <Campo rotulo="Cidade" autoComplete="address-level2" value={valor.cidade} onChange={(e) => mudar('cidade', e.target.value)} erro={erros.cidade} />
        <div className="space-y-1.5">
          <Label htmlFor={idEstado}>Estado</Label>
          <Seletor
            id={idEstado}
            className="pl-3 pr-8"
            autoComplete="address-level1"
            value={valor.uf}
            onChange={(e) => mudar('uf', e.target.value)}
            aria-invalid={erros.uf ? true : undefined}
            aria-describedby={erros.uf ? `${idEstado}-erro` : undefined}
          >
            <option value="">UF</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </Seletor>
          {erros.uf && (
            <p id={`${idEstado}-erro`} className="text-[13px] text-destructive">
              {erros.uf}
            </p>
          )}
        </div>
      </div>
      <Campo
        rotulo="Ponto de Referência"
        autoComplete="off"
        maxLength={MAXIMO_DO_PONTO_DE_REFERENCIA}
        value={valor.referencia ?? ''}
        onChange={(e) => mudar('referencia', e.target.value)}
      />
    </>
  );
}
