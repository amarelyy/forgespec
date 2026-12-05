import { ReactNode } from 'react';
import { WsIcon } from '../workspace/icons';

/**
 * The payment page of checkout. Interface only for now: nothing here is sent anywhere or stored,
 * and the card number never leaves this component's state.
 */
export type PayKind = 'card' | 'ewallet';
export type CardBrand = 'visa' | 'mastercard' | 'jcb';
export type Wallet = 'gopay' | 'ovo' | 'dana' | 'shopeepay' | 'linkaja';

export interface PaymentDraft {
  kind: PayKind;
  brand: CardBrand;
  funding: 'credit' | 'debit';
  holder: string;
  number: string;
  expiry: string;
  cvv: string;
  wallet: Wallet;
  /** The number the bank or e-wallet reaches you on. */
  phone: string;
  terms: boolean;
}

export const emptyPayment = (): PaymentDraft => ({
  kind: 'card',
  brand: 'visa',
  funding: 'credit',
  holder: '',
  number: '',
  expiry: '',
  cvv: '',
  wallet: 'gopay',
  phone: '',
  terms: false,
});

const BRANDS: { id: CardBrand; label: string }[] = [
  { id: 'visa', label: 'Visa' },
  { id: 'mastercard', label: 'Mastercard' },
  { id: 'jcb', label: 'JCB' },
];
const WALLETS: { id: Wallet; label: string }[] = [
  { id: 'gopay', label: 'GoPay' },
  { id: 'ovo', label: 'OVO' },
  { id: 'dana', label: 'DANA' },
  { id: 'shopeepay', label: 'ShopeePay' },
  { id: 'linkaja', label: 'LinkAja' },
];

const digits = (s: string) => s.replace(/\D/g, '');
/** 0812…, +62812… and 62812… are the same number. */
export const samePhone = (a: string, b: string) => {
  const n = (s: string) => digits(s).replace(/^(62|0)/, '');
  return n(a).length >= 8 && n(a) === n(b);
};
const groups = (s: string) => digits(s).slice(0, 19).replace(/(.{4})/g, '$1 ').trim();
const expiryText = (s: string) => {
  const d = digits(s).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
const brandOf = (n: string): CardBrand | null => (/^4/.test(n) ? 'visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'mastercard' : /^35/.test(n) ? 'jcb' : null);

export const cardOk = (p: PaymentDraft) => {
  const [mm = '', yy = ''] = p.expiry.split('/');
  const month = Number(mm);
  const live = yy.length === 2 && month >= 1 && month <= 12 && (2000 + Number(yy)) * 12 + month > new Date().getFullYear() * 12 + new Date().getMonth();
  return p.holder.trim().length >= 2 && digits(p.number).length >= 13 && live && /^\d{3,4}$/.test(p.cvv);
};
export const phoneOk = (p: PaymentDraft) => digits(p.phone).length >= 9;
/** Every box on the page is filled in. */
export const detailsOk = (p: PaymentDraft) => (p.kind === 'card' ? cardOk(p) : true) && phoneOk(p);
export const payReady = (p: PaymentDraft) => detailsOk(p) && p.terms;

// ---------------------------------------------------------------------------------------------------------------------

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: string }[]; onPick: (id: T) => void }) {
  return (
    <div className="sh-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`sh-choice-${o.id}`} onClick={() => onPick(o.id)}>
          <span>{o.label}</span>
          {value === o.id && (
            <i aria-hidden="true">
              <WsIcon name="check" />
            </i>
          )}
        </button>
      ))}
    </div>
  );
}

/** One line of the checklist: a ticked circle, and a real checkbox when the buyer can flip it. */
function Tick({ done, children, onToggle, id }: { done: boolean; children: ReactNode; onToggle?: (on: boolean) => void; id: string }) {
  return (
    <li className={done ? 'is-done' : ''}>
      {onToggle ? (
        <label htmlFor={id}>
          <input id={id} type="checkbox" checked={done} onChange={(e) => onToggle(e.target.checked)} />
          <span className="sh-tick" aria-hidden="true">
            <WsIcon name="check" />
          </span>
          <span>{children}</span>
        </label>
      ) : (
        <>
          <span className="sh-tick" aria-hidden="true">
            <WsIcon name="check" />
          </span>
          <span>
            {children}
            <span className="sh-vh">{done ? ' (done)' : ' (not yet)'}</span>
          </span>
        </>
      )}
    </li>
  );
}

/** A small "same as the delivery page" box, right under the field it fills. */
function Same({ id, on, onToggle, children }: { id: string; on: boolean; onToggle: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="sh-same" htmlFor={id}>
      <input id={id} type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** The last thing before the button: small print with ticks. Ordering stays locked until the terms are accepted. */
export function PaymentChecklist({ value: p, onChange }: { value: PaymentDraft; onChange: (p: PaymentDraft) => void }) {
  return (
    <div className="sh-terms">
      <ul className="sh-checklist">
        <Tick done={detailsOk(p)} id="pay-details">
          {p.kind === 'card' ? 'Card details are complete' : 'E-money number is filled in'}
        </Tick>
        <Tick id="pay-terms" done={p.terms} onToggle={(terms) => onChange({ ...p, terms })}>
          I have read and agree to the terms and conditions and the returns policy
        </Tick>
      </ul>
      <p className="sh-hint">{p.terms ? 'Demo only: nothing is charged and these details are not saved or sent anywhere.' : 'Accept the terms to unlock Place order. Demo only: nothing is charged.'}</p>
    </div>
  );
}

export function PaymentForm({
  value,
  onChange,
  recipient,
  phone,
}: {
  value: PaymentDraft;
  onChange: (p: PaymentDraft) => void;
  /** Name and phone from the delivery page, to offer "same as". */
  recipient: string;
  phone: string;
}) {
  const p = value;
  const set = (patch: Partial<PaymentDraft>) => onChange({ ...p, ...patch });
  const card = p.kind === 'card';
  const sameName = p.holder.trim() !== '' && p.holder.trim().toLowerCase() === recipient.trim().toLowerCase();
  const same = samePhone(p.phone, phone);

  return (
    <div className="sh-pay">
      <h3 className="sh-co-h">Payment method</h3>
      <Choice<PayKind>
        label="Pay with"
        value={p.kind}
        options={[
          { id: 'card', label: 'Credit / debit card' },
          { id: 'ewallet', label: 'E-money' },
        ]}
        onPick={(kind) => set({ kind })}
      />

      {card ? (
        <>
          <div className="sh-pay-stack">
            <div className="sh-field">
              <span>Card type</span>
              <Choice<CardBrand> label="Card type" value={p.brand} options={BRANDS} onPick={(brand) => set({ brand })} />
            </div>
            <div className="sh-field">
              <span>Funding</span>
              <Choice<'credit' | 'debit'>
                label="Credit or debit"
                value={p.funding}
                options={[
                  { id: 'credit', label: 'Credit' },
                  { id: 'debit', label: 'Debit' },
                ]}
                onPick={(funding) => set({ funding })}
              />
            </div>
          </div>
          <label className="sh-field">
            Name on card
            <input value={p.holder} maxLength={60} autoComplete="cc-name" placeholder="As printed on the card" onChange={(e) => set({ holder: e.target.value })} />
          </label>
          <Same id="pay-name" on={sameName} onToggle={(on) => set({ holder: on ? recipient : '' })}>
            Name on card is the same as the recipient{recipient ? ` (${recipient})` : ''}
          </Same>
          <label className="sh-field">
            Card number
            <input
              value={p.number}
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="1234 5678 9101 0121"
              onChange={(e) => {
                const number = groups(e.target.value);
                set({ number, brand: brandOf(digits(number)) ?? p.brand });
              }}
            />
          </label>
          <div className="sh-pay-row">
            <label className="sh-field">
              Expiration date
              <input value={p.expiry} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" maxLength={5} onChange={(e) => set({ expiry: expiryText(e.target.value) })} />
            </label>
            <label className="sh-field">
              CVV
              <input value={p.cvv} type="password" inputMode="numeric" autoComplete="cc-csc" placeholder="•••" maxLength={4} onChange={(e) => set({ cvv: digits(e.target.value).slice(0, 4) })} />
            </label>
          </div>
        </>
      ) : (
        <div className="sh-field">
          <span>E-money</span>
          <Choice<Wallet> label="E-money" value={p.wallet} options={WALLETS} onPick={(wallet) => set({ wallet })} />
        </div>
      )}

      <label className="sh-field">
        {card ? 'Phone number for the bank’s one-time code' : `${WALLETS.find((w) => w.id === p.wallet)!.label} phone number`}
        <input value={p.phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="0812 3456 7890" maxLength={20} onChange={(e) => set({ phone: e.target.value })} />
      </label>
      <Same id="pay-phone" on={same} onToggle={(on) => set({ phone: on ? phone : '' })}>
        Phone number is the same as the delivery details{phone ? ` (${phone})` : ''}
      </Same>
      {!card && <p className="sh-hint">You will get a payment request in the app after you place the order.</p>}
    </div>
  );
}
