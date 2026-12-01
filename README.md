<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1-tHUdx4mxIdEbUo9Lrd6Ztu29MV7MYIE

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key.
3. If the ERP is available, configure its connection in `.env.local`:
   ```env
   VITE_ERP_API_URL=https://erp.example.com
   VITE_API_URL=
   ```
   `VITE_ERP_API_URL` is optional and, when set, must point to PRATOFIT-ADMIN. The public menu uses `GET /api/online-menu`; checkout attempts to reserve stock through `POST /api/online-orders/reservations`. If the ERP is not configured or a connection/server error occurs, the app uses the local menu and allows checkout without an ERP reservation. ERP 4xx responses (including stock or validation errors) still block the order. The cardápio does not confirm a reservation automatically: payment confirmation must be handled by the ERP through `POST /api/online-orders/:reservationId/confirm`. The ERP must allow this frontend origin through CORS.
4. Run the app:
   `npm run dev`

## Test payments with Mercado Pago

The repository root `.env` must contain the test keys you provide:

```env
MP_PUBLIC_KEY=[COLOQUE_SUA_PUBLIC_KEY_DE_TESTE_AQUI]
MP_ACCESS_TOKEN=[COLOQUE_SEU_ACCESS_TOKEN_DE_TESTE_AQUI]
```

Only the public key is exposed to Vite. The access token is read by `server/index.js` and must never be prefixed with `VITE_`. The `.env` files are ignored by Git.

Run the backend from the repository root in one terminal (it loads the root `.env` and `server/.env`):

```bash
node server/index.js
```

Then start Vite in another terminal with `npm run dev`. In development, `/api` is proxied to the backend on port `3001`; on Vercel, `/api` is rewritten to the Render backend. The browser uses its current origin instead of a localhost API URL. `VITE_ERP_API_URL` may be omitted to use the local menu.

Use Mercado Pago **test seller credentials** and a **test buyer account**. To test Pix, create an order, display the generated QR/copy-and-paste code, and complete the test payment with the buyer account. To test cards, use the test card data and expected payment status from the Mercado Pago Developers panel; never use real card details in sandbox. The checkout polls payment status every five seconds and only enables the WhatsApp confirmation after approval.

## Customer profiles and access protection

Customer PINs are four digits and are stored only as bcrypt hashes in MongoDB. After three incorrect attempts in five minutes, access is blocked for five minutes. PIN creation is tied to an approved first payment or an authenticated customer session. PIN recovery sends a short-lived code to the registered email through Resend; configure `CUSTOMER_AUTH_SECRET`, `RESEND_API_KEY`, and `CUSTOMER_OTP_FROM_EMAIL` in `server/.env` (see [server/.env.example](server/.env.example)); the sender address must be verified with Resend.

The browser never stores the PIN. A trusted device keeps the customer profile locally; a successful PIN login can also cache only the card brand and last four digits. MongoDB may store those same masked card details after an approved card payment. The full card number, expiry, CVV, CPF, and card token are never stored. The CVV remains mandatory on every purchase. When the backend or Resend is unavailable, the browser-local profile remains available, but PIN verification and recovery require the backend.

Admin login and the customer list are validated by the backend. Set `ADMIN_PASSWORD` (at least 6 characters) in `server/.env`; do not put it in frontend environment variables. `ADMIN_SESSION_SECRET` is optional: if missing or shorter than 32 characters, the backend generates a random secret for that server session. This invalidates admin sessions when the backend restarts; set a random secret of at least 32 characters to keep sessions valid across restarts.

## Menu categories and complements

The Admin panel stores categories, dish assignments, and complements in browser `localStorage` through `data/adminSettings.ts`; synchronizing this catalog to MongoDB is still a TODO. Create categories in the **Categorias** tab, then edit a dish to add optional complements or required radio groups. The full menu displays active categories as filters and collects the selected complements in the cart, receipt, checkout summary, and WhatsApp order.

The public home page uses active catalog categories for its product sections and horizontal shortcuts. In **Admin > Ofertas do Dia > Destaques da página inicial**, add up to three banner slides by choosing a dish, title, subtitle, and active state. Category links use `/categoria/<slug>` and can be shared directly; category settings and highlights remain local to the browser.

## Order manager

Open `/gestor` and sign in with the backend `ADMIN_PASSWORD`. The page refreshes orders every five seconds, groups them by **Novo**, **Em preparo**, **Pronto**, and **Entregue**, and offers an optional browser sound alert. Checkout orders are saved as **Novo**; order listing and status changes require the admin session.
