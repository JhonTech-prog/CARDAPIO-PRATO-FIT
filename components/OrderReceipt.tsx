import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface ReceiptOrderItem {
  title: string;
  quantity: number;
  price: number;
  complements: Array<string | { name?: string; nome?: string; price?: number; preco?: number }>;
  details?: string;
}

export interface ReceiptOrder {
  _id: string;
  code: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: ReceiptOrderItem[];
  total: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
}

interface OrderReceiptProps {
  order: ReceiptOrder;
  pickupAddress: string;
  onPrint: () => void;
}

const formatCurrency = (value: number) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const complementLabel = (complement: ReceiptOrderItem['complements'][number]) => {
  if (typeof complement === 'string') return complement;
  return complement.name || complement.nome || '';
};

const formatPhone = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return value || 'Não informado';
};

const OrderReceipt: React.FC<OrderReceiptProps> = ({ order, pickupAddress, onPrint }) => {
  const [copyFeedback, setCopyFeedback] = useState('');
  const [manualCopyText, setManualCopyText] = useState('');
  const copyFeedbackTimeoutRef = useRef<number | null>(null);

  const orderDisplayCode = order.code || order.orderCode;
  const isPickupOrder = order.customerAddress.toLocaleLowerCase('pt-BR').startsWith('retirada na loja');
  const deliveryAddress = order.customerAddress && !isPickupOrder
    ? order.customerAddress
    : 'Endereço de entrega não informado';
  const mapsAddress = isPickupOrder ? pickupAddress : deliveryAddress;
  const printedAddress = isPickupOrder ? pickupAddress : order.customerAddress || 'Retirada na loja';
  const orderItemsSummary = useMemo(() => order.items.map((item) => {
    const complements = item.complements
      .map(complementLabel)
      .filter(Boolean);
    return `${item.quantity}x ${item.title}${complements.length ? ` (${complements.join(', ')})` : ''}`;
  }).join(' + '), [order.items]);
  const copyText = [
    `PratoFIT - Pedido #${orderDisplayCode}`,
    `Retirada: ${pickupAddress}`,
    `Entrega: ${deliveryAddress}`,
    `Cliente: ${order.customerName || 'Não informado'} - ${formatPhone(order.customerPhone)}`,
    `Obs: ${orderItemsSummary || 'Itens do pedido não informados'}`,
  ].join('\n');

  useEffect(() => () => {
    if (copyFeedbackTimeoutRef.current !== null) {
      window.clearTimeout(copyFeedbackTimeoutRef.current);
    }
  }, []);

  const handleCopyAddress = async () => {
    setManualCopyText('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API indisponível.');
      await navigator.clipboard.writeText(copyText);
      setCopyFeedback('Endereço copiado! Cole no Uber');
      if (copyFeedbackTimeoutRef.current !== null) window.clearTimeout(copyFeedbackTimeoutRef.current);
      copyFeedbackTimeoutRef.current = window.setTimeout(() => setCopyFeedback(''), 2000);
    } catch (error) {
      console.error('Não foi possível copiar o endereço do pedido:', error);
      setCopyFeedback('A cópia automática foi bloqueada. Copie o texto abaixo.');
      setManualCopyText(copyText);
    }
  };

  const openMaps = () => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsAddress)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const openWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(copyText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const downloadAddressFile = () => {
    const file = new Blob([copyText], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    const safeCode = orderDisplayCode.replace(/[^a-z0-9-]/gi, '-');
    link.href = objectUrl;
    link.download = `pedido-${safeCode}-endereco.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  return (
  <>
    <style>{`
      @media print {
        @page { size: 58mm auto; margin: 0; }
        body * { visibility: hidden !important; }
        .receipt-print, .receipt-print * { visibility: visible !important; }
        .receipt-print {
          position: absolute;
          top: 0;
          left: 0;
          width: 58mm;
          margin: 0;
          padding: 2mm;
          color: #000;
          background: #fff;
          border-color: #000 !important;
          font-family: monospace;
          font-size: 12px;
          box-sizing: border-box;
        }
        .receipt-no-print { display: none !important; }
      }
    `}</style>
    <section className="receipt-print mt-5 w-[58mm] max-w-full border-t border-dashed border-slate-300 pt-4 font-mono text-xs text-slate-950">
      <div className="receipt-no-print mb-4 flex flex-wrap gap-2 font-sans">
        <button type="button" onClick={onPrint} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-bold text-white">
          Imprimir Nota
        </button>
        <button type="button" onClick={() => void handleCopyAddress()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white">
          📋 Copiar endereço p/ Uber
        </button>
      </div>
      <div className="receipt-no-print mb-4 flex flex-wrap gap-2 font-sans">
        <button type="button" onClick={openMaps} disabled={!mapsAddress} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-800 disabled:opacity-50">
          Abrir no Uber
        </button>
        <button type="button" onClick={openWhatsApp} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-800">
          Abrir WhatsApp do motoboy
        </button>
        <button type="button" onClick={downloadAddressFile} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-800">
          Baixar arquivo .txt
        </button>
      </div>
      {copyFeedback && <p role="status" className="receipt-no-print mb-3 font-sans text-sm font-bold text-emerald-800">{copyFeedback}</p>}
      {manualCopyText && (
        <label className="receipt-no-print mb-4 block font-sans text-sm font-semibold text-slate-700">
          Copie manualmente:
          <textarea
            readOnly
            value={manualCopyText}
            onFocus={(event) => event.currentTarget.select()}
            rows={6}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
          />
        </label>
      )}
      <div className="text-center font-bold">
        <p>PratoFIT - CAMPINA GRANDE</p>
        <p className="mt-1">Pedido #{orderDisplayCode}</p>
      </div>
      <div className="my-3 border-t border-dashed border-black" />
      <p>Cliente: {order.customerName || 'Não informado'}</p>
      <p>Tel: {order.customerPhone || 'Não informado'}</p>
      <p className="break-words">Endereço: {printedAddress}</p>
      <div className="my-3 border-t border-dashed border-black" />
      <div className="space-y-2">
        {order.items.map((item, index) => (
          <div key={`${item.title}-${index}`}>
            <p>{item.quantity}x {item.title} - {formatCurrency(item.price * item.quantity)}</p>
            {item.complements.map((complement, complementIndex) => {
              const label = complementLabel(complement);
              return label ? <p key={`${label}-${complementIndex}`} className="pl-4">+ {label}</p> : null;
            })}
            {!item.complements.length && item.details && <p className="whitespace-pre-line pl-4">{item.details}</p>}
          </div>
        ))}
      </div>
      <div className="my-3 border-t border-dashed border-black" />
      <p className="font-bold">Total: {formatCurrency(order.total)}</p>
      <p>Pagamento: {order.paymentMethod === 'cartao' ? 'Cartão (Pago)' : 'Pix (Pago)'}</p>
      <div className="my-3 border-t border-dashed border-black" />
      <p className="text-center font-bold">Obrigado! PratoFIT</p>
    </section>
  </>
  );
};

export default OrderReceipt;
