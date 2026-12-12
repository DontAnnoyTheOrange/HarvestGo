import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'danger' | 'secondary' | 'outline' | 'unstyled';

const buttonBase =
  'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-55';

export const buttonStyles: Record<Exclude<ButtonVariant, 'unstyled'>, string> = {
  primary: `${buttonBase} bg-button-primary text-white hover:bg-button-primary-hover active:bg-button-primary-hover focus-visible:ring-button-primary/40`,
  danger: `${buttonBase} bg-button-danger text-white hover:bg-button-danger-hover active:bg-button-danger-hover focus-visible:ring-button-danger/35`,
  secondary: `${buttonBase} bg-button-secondary text-slate-800 hover:bg-button-secondary-hover active:bg-button-secondary-hover focus-visible:ring-slate-400/40`,
  outline: `${buttonBase} border border-button-outline-border bg-white text-slate-700 hover:bg-button-outline-hover active:bg-slate-100 focus-visible:ring-slate-400/40`,
};

const unstyledButton =
  'cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-600/70 disabled:cursor-not-allowed disabled:opacity-55';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className = '', disabled = false, variant, ...props },
  ref,
) {
  const resolvedVariant = variant ?? (className ? 'unstyled' : 'outline');
  const variantClasses = resolvedVariant === 'unstyled' ? unstyledButton : buttonStyles[resolvedVariant];
  const allClasses = `${variantClasses} ${className}`;
  const classes = disabled
    ? allClasses.split(/\s+/).filter((name) => name !== 'group' && !/(^|:)hover:|(^|:)active:/.test(name)).join(' ')
    : allClasses;

  return <button ref={ref} disabled={disabled} className={classes} {...props} />;
});
