
import React, { useState } from 'react';
import { MenuItem } from '../types';
import { Plus, Minus, ImageOff, Lock, AlertTriangle } from 'lucide-react';

const moeda = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

interface MenuCardProps {
  item: MenuItem;
  onSelect: (item: MenuItem) => void;
  onQuickAdd?: (item: MenuItem) => void;
  onRemove: (item: MenuItem) => void;
  isLimitReached: boolean;
  quantity: number;
  displayContext?: 'kit' | 'catalog';
}

const MenuCard: React.FC<MenuCardProps> = ({ item, onSelect, onQuickAdd, onRemove, isLimitReached, quantity, displayContext = 'kit' }) => {
  const [imgError, setImgError] = useState(false);
  const isOutOfStock = !item.available || item.stock <= 0;
  const isLowStock = item.stock > 0 && item.stock <= 5;
  const hasReachedStockLimit = quantity >= item.stock;

  return (
    <div className={`relative bg-white border rounded-2xl p-4 transition-all duration-300 h-full shadow-sm hover:shadow-md group
      ${quantity > 0 ? 'border-emerald-200 ring-1 ring-emerald-50 bg-emerald-50/10' : 'border-slate-100'} 
      ${isOutOfStock ? 'opacity-75' : ''}`}>
      <button
        type="button"
        onClick={() => onSelect(item)}
        disabled={isOutOfStock}
        className="flex w-full justify-between gap-4 text-left disabled:cursor-not-allowed"
        aria-label={`Personalizar ${item.title}`}
      >
        <div className="flex flex-1 flex-col justify-between">
          <div>
            <h3 className={`mb-1 text-base font-black leading-tight ${isOutOfStock ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
              {item.title}
            </h3>
            <p className="mb-3 line-clamp-2 text-xs font-medium text-slate-500 opacity-80 sm:text-sm">{item.description}</p>
            <p className="mb-2 text-sm font-black text-emerald-700">{item.price > 0 ? moeda(item.price) : 'Incluído no kit'}</p>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-slate-400">{item.serving}</span>
              {isLowStock && !isOutOfStock && (
                <span className="flex animate-pulse items-center gap-1 rounded border border-orange-100 bg-orange-50 px-2 py-0.5 text-[10px] font-black text-orange-600">
                  <AlertTriangle size={10} /> SÓ RESTAM {item.stock}
                </span>
              )}
            </div>
          </div>
          <div className="mt-auto flex flex-wrap gap-1">
            {item.tags?.map(tag => (
              <span key={tag} className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-700">{tag}</span>
            ))}
          </div>
        </div>
        <div className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-slate-50 shadow-inner sm:h-32 sm:w-32 ${isOutOfStock ? 'grayscale opacity-50' : ''}`}>
          {!imgError ? (
            <img src={item.imageUrl} alt={item.title} onError={() => setImgError(true)} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110" />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-2 text-center text-slate-300">
              <ImageOff size={20} className="mb-1 opacity-50" />
              <span className="text-[10px] font-black uppercase tracking-tighter opacity-50">Sem Imagem</span>
            </div>
          )}
          {isOutOfStock && <div className="absolute inset-0 flex rotate-[-12deg] items-center justify-center bg-slate-800/80 text-[10px] font-black uppercase tracking-widest text-white shadow-lg">Esgotado</div>}
        </div>
      </button>

      <div className="mt-3 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => onRemove(item)}
          disabled={quantity === 0}
          aria-label={`Remover ${item.title} do ${displayContext === 'kit' ? 'kit' : 'carrinho'}`}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-all hover:bg-red-50 hover:text-red-500 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus size={18} />
        </button>
        <span className="min-w-5 text-center text-sm font-bold text-slate-800" aria-live="polite">{quantity}</span>
        <button
          type="button"
          onClick={() => (onQuickAdd ?? onSelect)(item)}
          disabled={isOutOfStock || hasReachedStockLimit || isLimitReached}
          aria-label={`Adicionar ${item.title} ao carrinho`}
          className={`flex items-center justify-center rounded-full border p-2.5 shadow-xl transition-all ${isOutOfStock || hasReachedStockLimit || isLimitReached
            ? 'cursor-not-allowed border-slate-300 bg-slate-200 text-slate-400'
            : 'border-emerald-700 bg-emerald-600 text-white hover:scale-105 hover:bg-emerald-700 active:scale-90'}`}
        >
          {isOutOfStock || hasReachedStockLimit ? <Lock size={18} /> : <Plus size={18} />}
        </button>
      </div>
    </div>
  );
};

export default MenuCard;
