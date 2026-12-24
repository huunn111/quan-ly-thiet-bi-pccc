import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from '../lib/utils';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { id: string };

function EyeIcon({ off }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

/** Ô nhập mật khẩu / PIN có nút hiện–ẩn (biểu tượng mắt). */
export function PasswordField({ id, className, ...rest }: Props) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} className={cn('field pr-12', className)} {...rest} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        aria-pressed={show}
        aria-controls={id}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-slate-500 hover:text-pccc-ink"
      >
        <EyeIcon off={show} />
      </button>
    </div>
  );
}
