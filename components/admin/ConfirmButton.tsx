'use client';

import type { ButtonHTMLAttributes } from 'react';

/** A submit button that asks first. For deletions: the form posts only when the admin confirms. */
export function ConfirmButton({ message, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { message: string }) {
  return (
    <button
      type="submit"
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
