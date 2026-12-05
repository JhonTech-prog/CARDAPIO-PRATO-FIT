export interface MercadoPagoCardToken {
  id: string;
  token?: string;
  payment_method_id?: string | null;
  issuer_id?: string | number;
}

interface MercadoPagoCardTokenResponse {
  id?: string;
  token?: string;
  payment_method_id?: string | null;
  issuer_id?: string | number;
  error?: unknown;
  cause?: unknown;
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
  createCardToken(data: CardTokenData): Promise<MercadoPagoCardTokenResponse | null | void>;
  getPaymentMethod?(data: { bin: string }): Promise<MercadoPagoPaymentMethod | null>;
  getPaymentMethods?(data: { bin: string }): Promise<{ results?: MercadoPagoPaymentMethod[] }>;
}

interface MercadoPagoPaymentMethod {
  id?: string;
  payment_method_id?: string;
  results?: MercadoPagoPaymentMethod[];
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

export const detectCardBrandFromBin = (bin: string): string | null => {
  const cleanNumber = bin.replace(/\D/g, '');
  if (/^(?:4011|4312|4389|4514|4576|5041|5067|5090|6277|6362|6504|6505|6516|6550)/.test(cleanNumber)) {
    return 'elo';
  }
  if (/^606282/.test(cleanNumber)) return 'hipercard';
  if (/^3[47]/.test(cleanNumber)) return 'amex';
  if (/^4/.test(cleanNumber)) return 'visa';
  if (/^5[1-5]/.test(cleanNumber)) return 'master';
  const first4 = Number(cleanNumber.slice(0, 4));
  if (first4 >= 2221 && first4 <= 2720) return 'master';
  return null;
};

const paymentMethodIdFromResult = (result: MercadoPagoPaymentMethod | null | undefined) =>
  result?.id ?? result?.payment_method_id ?? result?.results?.[0]?.id ?? result?.results?.[0]?.payment_method_id ?? null;

export const detectCardBrand = async (publicKey: string, bin: string): Promise<string | null> => {
  await loadMercadoPagoSdk();
  if (!window.MercadoPago) throw new Error('SDK do Mercado Pago indisponível.');

  const mercadoPago = new window.MercadoPago(publicKey, { locale: 'pt-BR' });
  try {
    if (mercadoPago.getPaymentMethod) {
      const result = await mercadoPago.getPaymentMethod({ bin });
      const paymentMethodId = paymentMethodIdFromResult(result);
      if (paymentMethodId) return paymentMethodId.toLowerCase();
    } else if (mercadoPago.getPaymentMethods) {
      const result = await mercadoPago.getPaymentMethods({ bin });
      const paymentMethodId = paymentMethodIdFromResult(result);
      if (paymentMethodId) return paymentMethodId.toLowerCase();
    }
  } catch (error) {
    console.warn('O SDK não conseguiu identificar a bandeira pelo BIN; será usado o fallback local.', error);
  }

  return detectCardBrandFromBin(bin);
};

export const tokenizeCard = async (
  publicKey: string,
  card: CardTokenData,
  paymentMethodId?: string | null,
): Promise<MercadoPagoCardToken> => {
  await loadMercadoPagoSdk();
  if (!window.MercadoPago) {
    throw new Error('SDK do Mercado Pago indisponível.');
  }

  console.log('Public Key usada:', publicKey ? `${publicKey.slice(0, 12)}...` : '(vazia)');
  console.log('Payload token:', {
    cardholderName: card.cardholderName,
    expirationMonth: card.cardExpirationMonth,
    expirationYear: card.cardExpirationYear,
    identificationType: card.identificationType,
    identificationNumber: card.identificationNumber.replace(/\d(?=\d{2})/g, '*'),
    payment_method_id: paymentMethodId ?? null,
  });

  const mercadoPago = new window.MercadoPago(publicKey, { locale: 'pt-BR' });
  try {
    const result = await mercadoPago.createCardToken(card);
    const response = result && typeof result === 'object' ? result : null;
    try {
      console.log('Retorno createCardToken:', JSON.stringify(result, (key, value) => {
        if (typeof value === 'string' && ['id', 'token', 'cardNumber', 'securityCode', 'identificationNumber', 'identification_number', 'cardholderName', 'name'].includes(key)) {
          return '[REDACTED]';
        }
        return value;
      }, 2));
    } catch {
      console.log('Retorno createCardToken: resposta não serializável');
    }

    const tokenValue = typeof response?.id === 'string' && response.id.trim()
      ? response.id
      : typeof response?.token === 'string' && response.token.trim()
        ? response.token
        : '';
    if (!tokenValue) {
      const sdkError = response?.error;
      const sdkCause = response?.cause;
      const sdkErrorMessage = sdkError instanceof Error
        ? sdkError.message
        : typeof sdkError === 'string'
          ? sdkError
          : sdkError && typeof sdkError === 'object' && 'message' in sdkError && typeof sdkError.message === 'string'
            ? sdkError.message
            : sdkCause instanceof Error
              ? sdkCause.message
              : typeof sdkCause === 'string'
                ? sdkCause
                : '';
      throw new Error(sdkErrorMessage || 'O SDK retornou uma resposta sem identificador de token.');
    }
    return { ...(response ?? {}), id: tokenValue };
  } catch (error) {
    const errorForLog = error instanceof Error
      ? {
          ...error,
          name: error.name,
          message: error.message,
          cause: (error as Error & { cause?: unknown }).cause,
          stack: error.stack,
        }
      : error;
    try {
      console.error('Erro createCardToken completo:', JSON.stringify(errorForLog, null, 2));
    } catch {
      console.error('Erro createCardToken completo:', error);
    }
    throw error;
  }
};
