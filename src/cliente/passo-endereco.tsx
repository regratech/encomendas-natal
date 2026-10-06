import { useId, useState, type FormEvent } from 'react';
import { Campo } from '@/componentes/campo';
import { Button } from '@/componentes/ui/button';
import { Label } from '@/componentes/ui/label';
import { errosDoEndereco, mascararCep, UFS, type Endereco } from '@/dominio/contas';

export function PassoEndereco(props: { valor: Endereco; aoMudar(e: Endereco): void; aoContinuar(): void }) {
  const { valor, aoMudar, aoContinuar } = props;
  const [erros, setErros] = useState<ReturnType<typeof errosDoEndereco>>({});
  const idEstado = useId();
  const mudar = (campo: keyof Endereco, texto: string) => aoMudar({ ...valor, [campo]: texto });

  function continuar(e: FormEvent) {
    e.preventDefault();
    const novos = errosDoEndereco(valor);
    setErros(novos);
    if (Object.keys(novos).length === 0) aoContinuar();
  }

  return (
    <form onSubmit={continuar} noValidate className="cartao grid gap-4 p-5">
      <h2 className="text-lg font-semibold">Endereço</h2>
      <div className="sm:max-w-[200px]">
        <Campo rotulo="CEP" inputMode="numeric" autoComplete="postal-code" value={valor.cep} onChange={(e) => mudar('cep', mascararCep(e.target.value))} erro={erros.cep} />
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
          <select
            id={idEstado}
            className="campo-caixa px-2.5"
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
          </select>
          {erros.uf && (
            <p id={`${idEstado}-erro`} className="text-[13px] text-destructive">
              {erros.uf}
            </p>
          )}
        </div>
      </div>
      <Button type="submit" size="lg" className="w-full sm:w-auto sm:justify-self-end">
        Continuar
      </Button>
    </form>
  );
}
