import React from 'react';
import { ArrowRight, CheckCircle, X } from 'lucide-react';

interface AddedToCartDialogProps {
  itemName: string;
  onContinueShopping: () => void;
  onCheckout: () => void;
  onClose: () => void;
}

const AddedToCartDialog: React.FC<AddedToCartDialogProps> = ({
  itemName,
  onContinueShopping,
  onCheckout,
  onClose,
}) => (
  <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="added-to-cart-title" className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
      <div className="flex items-start gap-3">
        <CheckCircle className="mt-1 shrink-0 text-emerald-700" size={24} />
        <div className="flex-1">
          <h2 id="added-to-cart-title" className="font-black text-slate-900">{itemName} adicionado! ✅</h2>
          <p className="mt-1 text-sm text-slate-600">O item já está no seu carrinho.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={onContinueShopping} className="min-h-12 rounded-xl border-2 border-emerald-700 px-3 text-sm font-black text-emerald-800">
          Continuar comprando
        </button>
        <button type="button" onClick={onCheckout} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-sm font-black text-white">
          Finalizar compra <ArrowRight size={17} />
        </button>
      </div>
    </section>
  </div>
);

export default AddedToCartDialog;
