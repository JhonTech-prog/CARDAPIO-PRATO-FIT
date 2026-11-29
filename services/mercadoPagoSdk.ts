export interface MercadoPagoCardToken {
  id: string;
  payment_method_id?: string | null;
  issuer_id?: string | number;
}

interface CardTokenData {
  cardNumber: string;
  cardholderName: string;
  cardExpirationMonth: string;
  cardExpirationYear: string;
  securityCode: string;
  identificationType: 'CPF';
  identificationNumber: string;
}

interface MercadoPagoClient {
  createCardToken(data: CardTokenData): Promise<MercadoPagoCardToken>;
}

interface MercadoPagoConstructor {
  new (publicKey: string, options: { locale: string }): MercadoPagoClient;
}

declare global {
  interface Window {
    MercadoPago?: MercadoPagoConstructor;
  }
}

let sdkPromise: Promise<void> | null = null;

export const loadMercadoPagoSdk = (): Promise<void> => {
  if (window.MercadoPago) return Promise.resolve();
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://sdk.mercadopago.com/js/v2';
    script.async = true;
    script.onload = () => {
      if (window.MercadoPago) {
        resolve();
      } else {
        sdkPromise = null;
        reject(new Error('O SDK do Mercado Pago não foi carregado corretamente.'));
      }
    };
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error('Não foi possível carregar o SDK do Mercado Pago.'));
    };
    document.head.appendChild(script);
  });

  return sdkPromise;
};

export const tokenizeCard = async (
  publicKey: string,
  card: CardTokenData,
): Promise<MercadoPagoCardToken> => {
  await loadMercadoPagoSdk();
  if (!window.MercadoPago) {
    throw new Error('SDK do Mercado Pago indisponível.');
  }

  const mercadoPago = new window.MercadoPago(publicKey, { locale: 'pt-BR' });
  return mercadoPago.createCardToken(card);
};
