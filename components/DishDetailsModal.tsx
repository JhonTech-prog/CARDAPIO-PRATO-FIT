import React, { useMemo, useState } from 'react';
import { ArrowRight, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { CartItem, MenuComplement, MenuItem } from '../types';

interface DishDetailsModalProps {
  item: MenuItem;
  maxQuantity: number;
  onClose: () => void;
  onAdd: (item: CartItem) => void;
  onBuyNow: (item: CartItem) => void;
  quantityLimitContext?: string;
  promotionLabel?: string | null;
}

const moeda = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const grupoObrigatorio = (complement: MenuComplement) => complement.grupo.trim() || 'Escolha obrigatória';

const DishDetailsModal: React.FC<DishDetailsModalProps> = ({
  item,
  maxQuantity,
  onClose,
  onAdd,
  onBuyNow,
  quantityLimitContext = 'neste kit',
  promotionLabel = null,
}) => {
  const [selectedRequired, setSelectedRequired] = useState<Record<string, string>>({});
  const [selectedOptional, setSelectedOptional] = useState<Record<string, boolean>>({});
  const [observation, setObservation] = useState('');
  const [quantity, setQuantity] = useState(1);
  const complements = (item.complements ?? []).filter((complement) => complement.ativo);
  const requiredGroups = useMemo(() => {
    const groups = new Map<string, MenuComplement[]>();
    complements.filter((complement) => complement.tipo === 'obrigatorio').forEach((complement) => {
      const group = grupoObrigatorio(complement);
      groups.set(group, [...(groups.get(group) ?? []), complement]);
    });
    return [...groups.entries()];
  }, [complements]);
  const selectedComplements = complements.filter((complement) =>
    complement.tipo === 'obrigatorio'
      ? selectedRequired[grupoObrigatorio(complement)] === complement.id
      : selectedOptional[complement.id],
  );
  const canAdd = requiredGroups.every(([group]) => Boolean(selectedRequired[group]));
  const unitPrice = item.price + selectedComplements.reduce((total, complement) => total + complement.preco, 0);
  const totalPrice = unitPrice * quantity;

  const createCartItem = (): CartItem | null => {
    if (!canAdd) return null;
    const normalizedObservation = observation.trim();
    const selectedIds = selectedComplements.map((complement) => complement.id).sort();
    const cartId = `${item.id}::${item.price}::${promotionLabel ?? ''}::${JSON.stringify(selectedIds)}::${normalizedObservation}`;
    return {
      ...item,
      title: promotionLabel ? `${item.title} - ${promotionLabel}` : item.title,
      id: cartId,
      sourceItemId: item.id,
      basePrice: item.price,
      price: unitPrice,
      quantity,
      selectedComplements,
      itemObservation: normalizedObservation,
    };
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
      <button type="button" className="absolute inset-0" onClick={onClose} aria-label="Fechar detalhes do prato" />
      <section role="dialog" aria-modal="true" aria-labelledby="dish-details-title" className="relative max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <button type="button" onClick={onClose} aria-label="Fechar" className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-2 text-slate-700 shadow">
          <X size={20} />
        </button>
        {item.imageUrl && <img src={item.imageUrl} alt={item.title} className="h-52 w-full object-cover sm:h-64" />}
        <div className="space-y-5 p-5">
          <div>
            <h2 id="dish-details-title" className="text-2xl font-black text-slate-900">{item.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{item.description}</p>
            {promotionLabel && <span className="mt-3 inline-flex rounded-full bg-red-100 px-3 py-1 text-xs font-black text-red-700">{promotionLabel}</span>}
            <p className="mt-3 text-lg font-black text-emerald-800">{item.price > 0 ? moeda(item.price) : 'Preço incluído no kit'}</p>
          </div>

          {requiredGroups.map(([group, options]) => (
            <fieldset key={group} className="space-y-2 rounded-xl border border-emerald-200 p-3">
              <legend className="px-1 text-sm font-black text-slate-900">{group} <span className="text-red-600">*</span></legend>
              {options.map((complement) => (
                <label key={complement.id} className="flex min-h-11 items-center gap-3">
                  <input
                    type="radio"
                    name={`required-${item.id}-${group}`}
                    checked={selectedRequired[group] === complement.id}
                    onChange={() => setSelectedRequired((current) => ({ ...current, [group]: complement.id }))}
                    className="h-5 w-5 accent-emerald-700"
                  />
                  <span className="flex-1 text-sm font-semibold text-slate-700">{complement.nome}</span>
                  {complement.preco > 0 && <span className="text-sm font-bold text-emerald-800">+ {moeda(complement.preco)}</span>}
                </label>
              ))}
            </fieldset>
          ))}

          {complements.some((complement) => complement.tipo !== 'obrigatorio') && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-black text-slate-900">Complementos opcionais</legend>
              {complements.filter((complement) => complement.tipo !== 'obrigatorio').map((complement) => (
                <label key={complement.id} className="flex min-h-11 items-center gap-3 rounded-lg bg-slate-50 px-3">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedOptional[complement.id])}
                    onChange={(event) => setSelectedOptional((current) => ({ ...current, [complement.id]: event.target.checked }))}
                    className="h-5 w-5 accent-emerald-700"
                  />
                  <span className="flex-1 text-sm font-semibold text-slate-700">{complement.nome}</span>
                  {complement.tipo === 'adicional' && complement.preco > 0
                    ? <span className="text-sm font-bold text-emerald-800">+ {moeda(complement.preco)}</span>
                    : <span className="text-xs text-slate-500">Sem custo</span>}
                </label>
              ))}
            </fieldset>
          )}

          <label className="block text-sm font-bold text-slate-800">Observação do prato
            <textarea value={observation} onChange={(event) => setObservation(event.target.value)} maxLength={240} placeholder="Ex.: retirar cebola, molho à parte..." className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-3 font-normal" />
          </label>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
            <div className="flex min-h-12 items-center justify-between rounded-xl border border-slate-200 px-3 sm:w-36">
              <button type="button" onClick={() => setQuantity((current) => Math.max(1, current - 1))} disabled={quantity <= 1} aria-label="Diminuir quantidade" className="p-2 text-slate-600 disabled:opacity-40"><Minus size={18} /></button>
              <span className="font-black">{quantity}</span>
              <button type="button" onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))} disabled={quantity >= maxQuantity} aria-label="Aumentar quantidade" className="p-2 text-emerald-700 disabled:opacity-40"><Plus size={18} /></button>
            </div>
            <div className="grid flex-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => { const cartItem = createCartItem(); if (cartItem) onAdd(cartItem); }}
                disabled={!canAdd}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-emerald-700 px-3 text-sm font-black text-emerald-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"
              >
                <ShoppingBag size={18} /> {canAdd ? `Adicionar ao carrinho - ${moeda(totalPrice)}` : 'Selecione as opções obrigatórias'}
              </button>
              <button
                type="button"
                onClick={() => { const cartItem = createCartItem(); if (cartItem) onBuyNow(cartItem); }}
                disabled={!canAdd}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {canAdd ? <>Comprar agora - {moeda(totalPrice)} <ArrowRight size={17} /></> : 'Selecione as opções obrigatórias'}
              </button>
            </div>
          </div>
          {quantity >= maxQuantity && <p className="text-xs text-slate-500">Quantidade máxima disponível para este prato {quantityLimitContext}.</p>}
        </div>
      </section>
    </div>
  );
};

export default DishDetailsModal;
