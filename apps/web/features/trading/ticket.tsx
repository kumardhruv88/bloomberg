'use client';

import { Button, cx, Segmented } from '@/features/site/ui';
import { tradingApi, type Contract, type OrderReply } from '@/lib/api/trading';
import { useEffect, useId, useState } from 'react';
import { applyReply, heldQuantity, useAccount } from './account';
import { errorText, money, NumberField } from './parts';

type OrderType = 'market' | 'limit' | 'stop';

/** Places a practice order. The API prices it with real fees; the account stays in this browser. */
export function Ticket({
  symbol,
  currency,
  price,
  option,
  multiplier = 1,
  suggested,
}: {
  symbol: string;
  currency: string;
  price: number;
  option?: Contract;
  multiplier?: number;
  suggested?: number;
}) {
  const id = useId();
  const { account, set } = useAccount();
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [type, setType] = useState<OrderType>('market');
  const [quantity, setQuantity] = useState('');
  const [trigger, setTrigger] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<OrderReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const held = heldQuantity(account, symbol, option);
  const cash = account.cash[currency];
  const n = Number(quantity);
  const level = Number(trigger);
  const ready = n > 0 && (type === 'market' || level > 0);
  const unit = option ? 'contracts' : 'shares or units';

  useEffect(() => {
    setReply(null);
    setError(null);
  }, [side, type, quantity, trigger, option?.strike, option?.kind, option?.expiry]);

  if (cash === undefined)
    return (
      <p className="text-[14px] text-site-ink-muted">
        The practice account holds dollars, so it cannot trade something priced in {currency}.
      </p>
    );

  const submit = async () => {
    setBusy(true);
    setError(null);
    const request = {
      symbol,
      side,
      quantity: n,
      order_type: type,
      trigger: type === 'market' ? null : level,
      option: option ?? null,
    };
    try {
      const { data } = await tradingApi.order({ ...request, cash, held });
      const at = new Date().toISOString();
      set((a) => applyReply(a, request, data, crypto.randomUUID(), at));
      setReply(data);
    } catch (e) {
      setError(errorText(e, 'The order could not be priced. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-labelledby={id}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void submit();
      }}
    >
      <h3 id={id} className="text-[15px] font-semibold text-site-ink">
        Practice order
      </h3>
      <p className="mt-1 text-[13px] text-site-ink-muted">
        Pretend money. {money(cash, currency)} available
        {held > 0 && `, ${held.toLocaleString()} held`}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Segmented
          label="Side"
          size="sm"
          value={side}
          onChange={setSide}
          options={[
            { key: 'buy', label: 'Buy' },
            {
              key: 'sell',
              label: 'Sell',
              disabled: held <= 0,
              title: held <= 0 ? 'You can only sell what you hold' : undefined,
            },
          ]}
        />
        <Segmented
          label="Order type"
          size="sm"
          value={type}
          onChange={setType}
          options={[
            { key: 'market', label: 'Market' },
            { key: 'limit', label: 'Limit' },
            { key: 'stop', label: 'Stop' },
          ]}
        />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <NumberField
          label={`Quantity (${unit})`}
          value={quantity}
          onChange={setQuantity}
          hint={
            side === 'sell' ? (
              <Fill onClick={() => setQuantity(String(held))}>Use all {held.toLocaleString()}</Fill>
            ) : suggested && suggested > 0 ? (
              <Fill onClick={() => setQuantity(String(suggested))}>
                Use the calculated size, {suggested.toLocaleString()}
              </Fill>
            ) : multiplier > 1 ? (
              `Each contract covers ${multiplier}`
            ) : undefined
          }
        />
        {type !== 'market' && (
          <NumberField
            label={type === 'limit' ? 'Limit price' : 'Stop price'}
            value={trigger}
            onChange={setTrigger}
            hint={
              type === 'limit'
                ? 'Trades at this price or better'
                : 'Becomes an order once the price passes this level'
            }
          />
        )}
      </div>
      {ready && !reply && (
        <p className="tabular mt-3 text-[14px] text-site-ink-muted">
          About {money(n * multiplier * (type === 'market' ? price : level), currency)} before fees
        </p>
      )}
      <Button type="submit" className="mt-4" block disabled={!ready} loading={busy}>
        {side === 'buy' ? 'Buy' : 'Sell'} {symbol.split(' ')[0]}
        {option && ` ${option.strike} ${option.kind}`}
      </Button>
      {error && (
        <p role="alert" className="mt-3 text-[14px] text-site-coral">
          {error}
        </p>
      )}
      {reply && <Receipt r={reply} />}
    </form>
  );
}

function Fill({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="link-slide text-site-tide">
      {children}
    </button>
  );
}

function Receipt({ r }: { r: OrderReply }) {
  const rows: [string, string][] = [
    ['Filled at', money(r.fill_price, r.currency)],
    ['Value', money(r.gross, r.currency, 2)],
    ...r.fees.map((f): [string, string] => [f.name, money(f.amount, r.currency, 2)]),
    ['Lost to the spread', money(r.slippage_cost, r.currency, 2)],
    ['Change in cash', money(r.cash_change, r.currency, 2)],
  ];
  return (
    <div
      role="status"
      className={cx(
        'mt-4 rounded-[14px] p-4 text-[14px]',
        r.status === 'rejected' ? 'bg-site-coral-soft' : 'bg-site-tint',
      )}
    >
      <p className="font-medium text-site-ink">
        {r.status === 'filled'
          ? 'Filled'
          : r.status === 'waiting'
            ? 'Waiting. KUBER checks it each time you open the practice account.'
            : 'Not accepted'}
      </p>
      {r.reason && r.status === 'rejected' && <p className="mt-1 text-site-ink">{r.reason}</p>}
      {r.status === 'filled' && (
        <dl className="tabular mt-2 space-y-1">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-site-ink-muted">{k}</dt>
              <dd className="text-site-ink">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.status === 'filled' && !r.price_is_live && (
        <p className="mt-2 text-[12.5px] text-site-ink-muted">
          Priced from the close on {r.price_date}, the latest KUBER has.
        </p>
      )}
    </div>
  );
}
