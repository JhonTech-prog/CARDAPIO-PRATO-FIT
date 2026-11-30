import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Clock3, Minus, Plus, ShoppingBag, Utensils, UserRound } from 'lucide-react';
import { CartItem } from '../types';
import {
  ALERTA_MESMA_OPCAO_KIT_20,
  AVISO_DISPONIBILIDADE_KIT_20,
  HORARIO_ALMOCO,
  KIT_20,
  OfertaPrato,
} from '../data/ofertas';
import { loadAdminSettings } from '../data/adminSettings';

interface OfertasDoDiaProps {
  statusOfertas: Record<string, boolean>;
  onAdd: (item: CartItem) => void;
  onOpenAccount: () => void;
  onOpenCart: () => void;
  onVerCardapio: () => void;
  quantidadeCarrinho: number;
  displayMode?: 'pagina' | 'kits';
}

const moeda = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const horaDecimal = (valor: string) => {
  const [hora, minuto] = valor.split(':').map(Number);
  return (hora || 0) + (minuto || 0) / 60;
};

const criarItemOferta = (
  id: string,
  title: string,
  description: string,
  price: number,
  orderAlert?: string,
): CartItem => ({
  id,
  externalProductId: '',
  title,
  description,
  price,
  serving: 'Oferta do dia',
  imageUrl: '',
  category: 'Ofertas do Dia',
  stock: 999,
  available: true,
  quantity: 1,
  isOffer: true,
  orderAlert,
});

export const horarioAlmocoStatus = (horario = HORARIO_ALMOCO) => {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: HORARIO_ALMOCO.fusoHorario,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hora = Number(partes.find((parte) => parte.type === 'hour')?.value ?? 0);
  const minuto = Number(partes.find((parte) => parte.type === 'minute')?.value ?? 0);
  const minutosDoDia = hora * 60 + minuto;
  if (minutosDoDia < horario.inicio * 60) return 'antes';
  if (minutosDoDia >= horario.fim * 60) return 'depois';
  return 'aberto';
};

const OfertasDoDia: React.FC<OfertasDoDiaProps> = ({
  statusOfertas,
  onAdd,
  onOpenAccount,
  onOpenCart,
  onVerCardapio,
  quantidadeCarrinho,
  displayMode = 'pagina',
}) => {
  const embeddedKits = displayMode === 'kits';
  const ContentContainer = embeddedKits ? 'div' : 'main';
  const [montandoKit20, setMontandoKit20] = useState(false);
  const [quantidades, setQuantidades] = useState<Record<string, number>>({});
  const [adminSettings] = useState(loadAdminSettings);
  const kit5 = adminSettings.kit5;
  const kit20 = adminSettings.kit20;
  const horario = {
    inicio: horaDecimal(adminSettings.horario.inicio),
    fim: horaDecimal(adminSettings.horario.fim),
    fusoHorario: HORARIO_ALMOCO.fusoHorario,
  };
  const [horarioStatus, setHorarioStatus] = useState(() => horarioAlmocoStatus(horario));
  const pratosKit20Ativos = adminSettings.pratosKit20.filter(
    (prato) => kit20.pratosIds.includes(prato.id),
  ).filter(
    (prato) => statusOfertas[prato.id] ?? prato.ativo,
  );
  const totalKit20 = useMemo(
    () => Object.values(quantidades).reduce((total, quantidade) => total + quantidade, 0),
    [quantidades],
  );
  const pratosQuentesAtivos = adminSettings.pratosQuentes.filter(
    (prato) => statusOfertas[prato.id] ?? prato.ativo,
  );

  useEffect(() => {
    const timer = window.setInterval(() => setHorarioStatus(horarioAlmocoStatus(horario)), 30_000);
    return () => window.clearInterval(timer);
  }, [adminSettings.horario.inicio, adminSettings.horario.fim]);

  const alterarQuantidade = (prato: OfertaPrato, delta: number) => {
    setQuantidades((anteriores) => {
      const atual = anteriores[prato.id] ?? 0;
      const totalAnterior = Object.values(anteriores).reduce((total, quantidade) => total + quantidade, 0);
      if (delta > 0 && totalAnterior >= 20) return anteriores;
      return { ...anteriores, [prato.id]: Math.max(0, atual + delta) };
    });
  };

  const adicionarKit20 = () => {
    if (totalKit20 !== 20) return;
    const linhas = pratosKit20Ativos
      .filter((prato) => (quantidades[prato.id] ?? 0) > 0)
      .map((prato) => `${quantidades[prato.id]}x ${prato.nome}`);
    const mesmaOpcao = Object.values(quantidades).some((quantidade) => quantidade === 20);
    onAdd(criarItemOferta(
      kit20.id,
      kit20.nome,
      linhas.join('\n'),
      kit20.preco,
      mesmaOpcao ? ALERTA_MESMA_OPCAO_KIT_20 : undefined,
    ));
    setQuantidades({});
    setMontandoKit20(false);
  };

  return (
    <div className={embeddedKits ? 'text-slate-900' : 'min-h-screen bg-[#f7f8f6] text-slate-900'}>
      {!embeddedKits && <header className="sticky top-0 z-20 border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-[480px] items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <img src="https://i.postimg.cc/C1mfH4ML/LOGO-2.png" alt="PratoFit" className="h-10 w-auto" />
            <span className="text-sm font-black text-emerald-700">OFERTAS DO DIA</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onOpenAccount} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-slate-50 px-2 text-xs font-bold text-slate-700" aria-label="Abrir Meus Dados">
              <UserRound size={18} /><span>Meus Dados</span>
            </button>
            <button onClick={onOpenCart} className="relative rounded-xl bg-emerald-50 p-3 text-emerald-700" aria-label="Abrir carrinho">
              <ShoppingBag size={22} />
              {quantidadeCarrinho > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange-500 px-1.5 text-xs font-bold text-white">{quantidadeCarrinho}</span>}
            </button>
          </div>
        </div>
      </header>}

      <ContentContainer className={embeddedKits ? 'space-y-4' : 'mx-auto max-w-[480px] space-y-5 px-4 py-5'}>
        {montandoKit20 ? (
          <section>
            <button onClick={() => setMontandoKit20(false)} className="mb-4 flex min-h-11 items-center gap-2 font-bold text-emerald-700">
              <ArrowLeft size={18} /> Voltar às ofertas
            </button>
            <div className="mb-4 rounded-2xl bg-emerald-700 p-5 text-white shadow-lg">
              <p className="text-sm font-bold uppercase tracking-wide">Montar meu Kit 20</p>
              <p className="mt-2 text-2xl font-black">Você escolheu: {totalKit20} / 20</p>
              <p className="mt-1 text-sm font-semibold">Preço fixo: {moeda(kit20.preco)} · Entrega grátis</p>
            </div>
            <div className="mb-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-sm font-semibold leading-relaxed text-amber-950">
              {AVISO_DISPONIBILIDADE_KIT_20}
            </div>
            <div className="space-y-3">
              {pratosKit20Ativos.map((prato) => (
                <div key={prato.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
                  <span className="font-bold leading-snug">{prato.nome}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <button onClick={() => alterarQuantidade(prato, -1)} disabled={!quantidades[prato.id]} className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 text-emerald-700 disabled:opacity-30" aria-label={`Diminuir ${prato.nome}`}><Minus size={18} /></button>
                    <span className="w-5 text-center font-black">{quantidades[prato.id] ?? 0}</span>
                    <button onClick={() => alterarQuantidade(prato, 1)} disabled={totalKit20 >= 20} className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white disabled:bg-slate-200" aria-label={`Aumentar ${prato.nome}`}><Plus size={18} /></button>
                  </div>
                </div>
              ))}
            </div>
            <button onClick={adicionarKit20} disabled={totalKit20 !== 20} className="mt-5 min-h-14 w-full rounded-2xl bg-emerald-700 px-4 font-black text-white shadow-lg disabled:bg-slate-300">
              {totalKit20 === 20 ? `ADICIONAR KIT 20 - ${moeda(kit20.preco)}` : `Faltam ${20 - totalKit20} marmitas`}
            </button>
          </section>
        ) : (
          <>
            {!embeddedKits && <section className="rounded-3xl bg-emerald-700 p-5 text-white shadow-lg">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-100">Comida de verdade, sem complicação</p>
              <h1 className="mt-2 text-3xl font-black">Ofertas do Dia</h1>
              <p className="mt-2 text-sm text-emerald-50">Escolha sua oferta e peça direto pelo WhatsApp.</p>
            </section>}

            {!adminSettings.deletedComboIds.includes(kit5.id) && (statusOfertas[kit5.id] ?? kit5.ativo) && (
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <p className="text-xs font-black uppercase tracking-widest text-emerald-700">Kit fechado · sem substituições</p>
                <h2 className="mt-2 text-2xl font-black">{kit5.nome}</h2>
                <p className="mt-1 text-sm text-slate-500">{kit5.descricao}</p>
                <ul className="my-4 space-y-2 rounded-2xl bg-slate-50 p-4 text-sm font-semibold">
                  {kit5.composicao.map((prato, index) => <li key={`${index}-${prato}`}>• {prato}</li>)}
                </ul>
                <button onClick={() => onAdd(criarItemOferta(kit5.id, kit5.nome, kit5.composicao.join('\n'), kit5.preco))} className="min-h-14 w-full rounded-2xl bg-emerald-700 px-3 text-sm font-black text-white shadow-md">
                  ADICIONAR KIT 5 - {moeda(kit5.preco)}
                </button>
              </section>
            )}

            {!adminSettings.deletedComboIds.includes(kit20.id) && (statusOfertas[kit20.id] ?? KIT_20.ativo) && (
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <p className="text-xs font-black uppercase tracking-widest text-emerald-700">Monte do seu jeito · entrega grátis</p>
                <h2 className="mt-2 text-2xl font-black">{kit20.nome}</h2>
                <p className="mt-1 text-sm text-slate-500">{kit20.descricao}</p>
                <div className="my-4 flex items-center justify-between rounded-2xl bg-emerald-50 p-4">
                  <span className="text-2xl font-black text-emerald-800">{moeda(kit20.preco)}</span>
                  <span className="rounded-full bg-emerald-700 px-3 py-1 text-xs font-black text-white">ENTREGA GRÁTIS</span>
                </div>
                <button onClick={() => setMontandoKit20(true)} className="min-h-14 w-full rounded-2xl bg-emerald-700 px-3 font-black text-white shadow-md">
                  MONTAR MEU KIT 20
                </button>
              </section>
            )}

            {!embeddedKits && pratosQuentesAtivos.length > 0 && (
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <Utensils className="text-emerald-700" size={21} />
                  <h2 className="text-xl font-black">Pratos quentes</h2>
                </div>
                <p className="mt-1 text-sm text-slate-500">Almoço disponível somente das {adminSettings.horario.inicio} às {adminSettings.horario.fim}.</p>
                {horarioStatus !== 'aberto' && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">
                    <Clock3 size={18} />
                    {horarioStatus === 'antes' ? `Almoço abre às ${adminSettings.horario.inicio}` : `Encerrado hoje, volta amanhã às ${adminSettings.horario.inicio}`}
                  </div>
                )}
                <div className="mt-4 space-y-3">
                  {pratosQuentesAtivos.map((prato) => (
                    <div key={prato.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 p-4">
                      <div>
                        <h3 className="font-bold">{prato.nome}</h3>
                        <p className="mt-1 text-sm text-slate-500">{moeda(prato.preco)}</p>
                      </div>
                      <button disabled={horarioStatus !== 'aberto'} onClick={() => onAdd(criarItemOferta(prato.id, prato.nome, prato.descricao, prato.preco))} className="min-h-11 shrink-0 rounded-xl bg-emerald-700 px-4 text-xs font-black text-white disabled:bg-slate-300">
                        + ADICIONAR
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!embeddedKits && <button onClick={onVerCardapio} className="min-h-14 w-full rounded-2xl border-2 border-emerald-700 bg-white px-4 font-black text-emerald-800">
              VER CARDÁPIO COMPLETO
            </button>}
          </>
        )}
      </ContentContainer>
    </div>
  );
};

export default OfertasDoDia;
